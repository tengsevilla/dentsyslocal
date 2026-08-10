import { createReadStream, type ReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { env } from "./env";
import { AppError } from "./http";
import { extensionFor, isImage, type AllowedMime } from "./utils";

/**
 * Local-disk storage. Replaces the express-backend skill's lib/s3.ts entirely —
 * there is no S3, no bucket, and no presigned URL. See CLAUDE.md's
 * "Image & Document Storage" for the contract this implements.
 */

export type FileKind = "photo" | "xray" | "doc";

/** Directory names on disk, per CLAUDE.md's layout. Note plurals. */
const KIND_DIR: Record<FileKind, string> = {
  photo: "photo",
  xray: "xrays",
  doc: "docs",
};
const THUMB_DIR = "thumbs";

/** Per-kind size caps from CLAUDE.md. MAX_UPLOAD_BYTES is the multer hard cap. */
export const SIZE_CAP: Record<FileKind, number> = {
  photo: 5 * 1024 * 1024,
  xray: 20 * 1024 * 1024,
  doc: 20 * 1024 * 1024,
};
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const PHOTO_MAX_EDGE = 800;
const THUMB_MAX_EDGE = 320;

/**
 * Resolve a DB-stored relative path to an absolute one, refusing anything that
 * escapes STORAGE_ROOT.
 *
 * A patient id and a file path arriving from a URL are untrusted input. This is
 * the only place a storage path becomes absolute, so every read and unlink is
 * forced through the check. `path.resolve` also neutralises an absolute input
 * ("C:\Windows\...") because the result then fails the prefix test.
 */
export function resolveStoragePath(relativePath: string): string {
  if (!relativePath || relativePath.includes("\0")) {
    throw new AppError(400, "Invalid file path");
  }
  const full = path.resolve(env.STORAGE_ROOT, relativePath);
  const root = env.STORAGE_ROOT.endsWith(path.sep)
    ? env.STORAGE_ROOT
    : env.STORAGE_ROOT + path.sep;
  if (!full.startsWith(root)) {
    throw new AppError(400, "Invalid file path");
  }
  return full;
}

/** Relative POSIX-style path stored in the DB. Never absolute. */
function buildRelativePath(patientId: number, dir: string, filename: string): string {
  return `patients/${patientId}/${dir}/${filename}`;
}

async function writeRelative(relativePath: string, data: Buffer): Promise<void> {
  const full = resolveStoragePath(relativePath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, data);
}

/** Best-effort delete used for compensation; never throws. */
export async function removeQuietly(relativePath: string | null): Promise<void> {
  if (!relativePath) return;
  try {
    await fs.unlink(resolveStoragePath(relativePath));
  } catch {
    // Already gone, or never written. Nothing useful to do or log — the path
    // could identify a patient's file, and that must not reach the log.
  }
}

export function openReadStream(relativePath: string): ReadStream {
  return createReadStream(resolveStoragePath(relativePath));
}

export async function statFile(relativePath: string): Promise<{ size: number }> {
  const full = resolveStoragePath(relativePath);
  const s = await fs.stat(full);
  return { size: s.size };
}

export type StoredFile = {
  path: string;
  thumbPath: string | null;
  mimeType: AllowedMime;
  sizeBytes: number;
};

/**
 * Write an upload to disk and return what the DB row needs.
 *
 * Processing rules, straight from CLAUDE.md:
 *  - photo: re-encoded to WebP, max 800px on the long edge (14,497 phone photos
 *    at source size would be ~20 GB; re-encoded it is nearer 2 GB).
 *  - xray:  stored BYTE FOR BYTE, never re-compressed. These are diagnostic
 *    images — lossy re-encoding destroys the detail the dentist is looking at.
 *    Disk space is the wrong thing to optimise here.
 *  - doc:   stored byte for byte.
 *  - every image also gets a small JPEG thumbnail; galleries request only
 *    thumbnails, because a Record page pulling six 8 MB panoramics over clinic
 *    wifi on a tablet is unusable.
 *
 * The caller is responsible for the compensating delete if its DB insert fails.
 */
export async function storeUpload(
  patientId: number,
  kind: FileKind,
  buffer: Buffer,
  mime: AllowedMime,
): Promise<StoredFile> {
  const uuid = randomUUID();
  const written: string[] = [];

  try {
    let relPath: string;
    let bytes: Buffer;
    let storedMime: AllowedMime;

    if (kind === "photo") {
      // `rotate()` with no argument applies the EXIF orientation, so portrait
      // phone photos are not stored sideways.
      bytes = await sharp(buffer)
        .rotate()
        .resize({
          width: PHOTO_MAX_EDGE,
          height: PHOTO_MAX_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer();
      storedMime = "image/webp";
      relPath = buildRelativePath(patientId, KIND_DIR.photo, `${uuid}.webp`);
    } else {
      bytes = buffer;
      storedMime = mime;
      relPath = buildRelativePath(patientId, KIND_DIR[kind], `${uuid}${extensionFor(mime)}`);
    }

    await writeRelative(relPath, bytes);
    written.push(relPath);

    let thumbPath: string | null = null;
    if (isImage(storedMime)) {
      const thumb = await sharp(bytes)
        .rotate()
        .resize({
          width: THUMB_MAX_EDGE,
          height: THUMB_MAX_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: 70 })
        .toBuffer();
      thumbPath = buildRelativePath(patientId, THUMB_DIR, `${uuid}.jpg`);
      await writeRelative(thumbPath, thumb);
      written.push(thumbPath);
    }

    return { path: relPath, thumbPath, mimeType: storedMime, sizeBytes: bytes.length };
  } catch (err) {
    // Half-written set: drop whatever landed so no orphan bytes are left.
    await Promise.all(written.map(removeQuietly));
    if (err instanceof AppError) throw err;
    throw new AppError(400, "Could not process the uploaded file");
  }
}
