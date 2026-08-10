import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, created, notFound, ok } from "../lib/http";
import {
  openReadStream,
  removeQuietly,
  resolveStoragePath,
  SIZE_CAP,
  statFile,
  storeUpload,
  type FileKind,
} from "../lib/storage";
import { sniffMimeType } from "../lib/utils";
import { IdParamSchema, validate } from "../lib/validate";
import * as Files from "../models/files.model";
import * as Patients from "../models/patients.model";

const KindSchema = z.object({ kind: z.enum(["photo", "xray", "doc"]) });
const ListQuerySchema = z.object({ kind: z.enum(["photo", "xray", "doc"]).optional() });
const DownloadQuerySchema = z.object({
  thumb: z
    .enum(["0", "1"])
    .default("0")
    .transform((v) => v === "1"),
});

const MB = 1024 * 1024;

export async function listByPatient(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const { kind } = validate(ListQuerySchema, req.query);
  if (!(await Patients.exists(id))) throw notFound("Patient");
  ok(res, await Files.findByPatient(id, kind as FileKind | undefined));
}

export async function upload(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const { kind } = validate(KindSchema, req.body);

  const file = req.file;
  if (!file) throw new AppError(400, "No file uploaded, or the file type is not accepted");
  if (!(await Patients.exists(id))) throw notFound("Patient");

  /**
   * Authoritative type check: the actual leading bytes. The filename and the
   * client-supplied Content-Type are both attacker controlled, and multer's
   * fileFilter only saw the latter.
   */
  const mime = sniffMimeType(file.buffer);
  if (!mime) {
    throw new AppError(400, "Only JPEG, PNG, WebP and PDF files are accepted");
  }
  if (kind !== "doc" && mime === "application/pdf") {
    throw new AppError(400, "A PDF can only be uploaded as a document");
  }
  if (file.buffer.length > SIZE_CAP[kind]) {
    throw new AppError(
      400,
      `A ${kind} may be at most ${Math.floor(SIZE_CAP[kind] / MB)} MB`,
    );
  }

  const stored = await storeUpload(id, kind, file.buffer, mime);

  /**
   * Compensating delete — the local-disk equivalent of the skill's S3 rollback.
   * Bytes are on disk before the row exists, so a failed insert must unlink
   * them or STORAGE_ROOT slowly fills with files nothing references.
   */
  let fileId: number;
  try {
    fileId = await Files.create({
      patient_id: id,
      kind,
      path: stored.path,
      // Never used to build a path on disk — filenames are generated UUIDs.
      // Kept only so the UI can show what the user originally called it.
      original_name: file.originalname.slice(0, 255),
      mime_type: stored.mimeType,
      size_bytes: stored.sizeBytes,
      thumb_path: stored.thumbPath,
      uploaded_by: req.user?.sub ?? null,
    });
  } catch (err) {
    await removeQuietly(stored.path);
    await removeQuietly(stored.thumbPath);
    throw err;
  }

  // A patient has one current photo, so point the patient row at it and retire
  // any previous photo rows from the gallery.
  if (kind === "photo") {
    try {
      for (const prev of await Files.findByPatient(id, "photo")) {
        if (prev.id !== fileId) await Files.softDelete(prev.id);
      }
      await Patients.setPhotoPath(id, stored.path);
    } catch (err) {
      await removeQuietly(stored.path);
      await removeQuietly(stored.thumbPath);
      await Files.softDelete(fileId);
      throw err;
    }
  }

  created(res, await Files.findById(fileId));
}

/**
 * The ONLY way a stored file reaches a client.
 *
 * The storage root is never express.static-served: on shared clinic wifi that
 * would let any device walk directory listings and enumerate patient records.
 * Every read goes through this authenticated route, which looks the row up by
 * id and streams the path recorded in the database — the client never supplies
 * a path, and resolveStoragePath() re-checks containment inside STORAGE_ROOT
 * before the file is opened.
 */
export async function download(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const { thumb } = validate(DownloadQuerySchema, req.query);

  const file = await Files.findById(id);
  if (!file) throw notFound("File");

  const wantThumb = thumb && Boolean(file.thumb_path);
  const relativePath = wantThumb ? file.thumb_path! : file.path;

  /**
   * Validate the path and confirm the bytes exist BEFORE setting any response
   * header.
   *
   * Order matters: setting Content-Type first and failing afterwards leaves the
   * error JSON labelled `application/pdf`, so the client sees a 400 it cannot
   * parse. resolveStoragePath throws on traversal and statFile throws on a
   * missing file, both while the response is still uncommitted.
   */
  resolveStoragePath(relativePath);
  try {
    await statFile(relativePath);
  } catch {
    // The row exists but the bytes do not — a partial restore, or a file
    // removed by hand from STORAGE_ROOT.
    throw notFound("File");
  }

  res.setHeader("Content-Type", wantThumb ? "image/jpeg" : file.mime_type);
  // Patient data must not be cached by shared proxies on the clinic network.
  res.setHeader("Cache-Control", "private, max-age=0, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Disposition",
    `inline; filename*=UTF-8''${encodeURIComponent(file.original_name)}`,
  );

  const stream = openReadStream(relativePath);
  stream.on("error", () => {
    // Disappeared between the stat and the open. Nothing safe left to say.
    res.destroy();
  });
  stream.pipe(res);
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const file = await Files.findById(id);
  if (!file) throw notFound("File");

  await Files.softDelete(id);
  if (file.kind === "photo") await Patients.setPhotoPath(file.patient_id, null);

  /**
   * DELIBERATE: the row is soft-deleted and the bytes STAY ON DISK.
   *
   * Do not "fix" this into an fs.unlink. It is what makes the delete
   * recoverable, and it matches how patients and treatments already behave — an
   * x-ray deleted by mistake during a patient's appointment is recoverable by
   * clearing deleted_at, which is not true once the bytes are gone.
   *
   * Two known consequences, both accepted rather than overlooked:
   *  - there is no restore endpoint yet, so those bytes are currently
   *    unreachable through the API and accumulate under STORAGE_ROOT;
   *  - reclaiming them is therefore a maintenance job (a purge of rows
   *    soft-deleted more than N days ago, run against a backup that has been
   *    tested), not something an HTTP DELETE should do irreversibly on the
   *    strength of one click.
   *
   * The compensating unlink in upload() is a different case and must stay: it
   * removes bytes that no row ever referenced.
   */
  ok(res, { id, deleted: true });
}
