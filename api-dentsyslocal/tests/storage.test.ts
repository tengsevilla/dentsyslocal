import path from "node:path";
import sharp from "sharp";
import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import { db } from "../src/lib/db";
import { env } from "../src/lib/env";
import { resolveStoragePath } from "../src/lib/storage";
import * as FilesModel from "../src/models/files.model";
import { listStoredFiles, login } from "./helpers";

let token: string;
beforeAll(async () => {
  ({ token } = await login());
});

const auth = () => `Bearer ${token}`;

const png = (w = 1200, h = 900) =>
  sharp({
    create: { width: w, height: h, channels: 3, background: { r: 10, g: 90, b: 160 } },
  })
    .png()
    .toBuffer();

describe("path traversal", () => {
  /**
   * A patient id and a stored path are untrusted input. resolveStoragePath is
   * the single choke point every read and unlink goes through.
   */
  it.each([
    "../../../etc/passwd",
    "..\\..\\..\\Windows\\System32\\config\\SAM",
    "patients/1/../../../../secrets.txt",
    "C:\\Windows\\System32\\drivers\\etc\\hosts",
    "/etc/shadow",
  ])("refuses to resolve %s", (evil) => {
    expect(() => resolveStoragePath(evil)).toThrow();
  });

  it("refuses a path containing a NUL byte", () => {
    expect(() => resolveStoragePath("patients/1/photo/a\0.png")).toThrow();
  });

  it("allows a legitimate relative path and keeps it inside STORAGE_ROOT", () => {
    const resolved = resolveStoragePath("patients/100/xrays/abc.jpg");
    expect(resolved.startsWith(env.STORAGE_ROOT)).toBe(true);
    expect(resolved).toBe(
      path.join(env.STORAGE_ROOT, "patients", "100", "xrays", "abc.jpg"),
    );
  });

  it("refuses to serve a row whose stored path escapes STORAGE_ROOT", async () => {
    // Simulates a tampered or corrupted row: the guard must hold even when the
    // bad path comes from the database rather than from the URL.
    const [result] = await db.query<import("mysql2").ResultSetHeader>(
      `INSERT INTO patient_files
         (patient_id, kind, path, original_name, mime_type, size_bytes)
       VALUES (100, 'doc', '../../../../evil.txt', 'evil.txt', 'application/pdf', 10)`,
    );
    const res = await request(app)
      .get(`/api/files/${result.insertId}`)
      .set("Authorization", auth());
    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();
  });
});

describe("upload rules", () => {
  it("re-encodes a patient photo to WebP at max 800px", async () => {
    const res = await request(app)
      .post("/api/patients/100/files")
      .set("Authorization", auth())
      .field("kind", "photo")
      .attach("file", await png(1200, 900), "portrait.png");

    expect(res.status).toBe(201);
    expect(res.body.data.mime_type).toBe("image/webp");

    const rows = await FilesModel.findById(res.body.data.id);
    const stored = resolveStoragePath(rows!.path);
    const meta = await sharp(stored).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(800);

    // Thumbnail generated for the gallery.
    expect(rows!.thumb_path).toBeTruthy();
    const thumb = await sharp(resolveStoragePath(rows!.thumb_path!)).metadata();
    expect(thumb.format).toBe("jpeg");
  });

  /**
   * X-rays are diagnostic images. Lossy re-encoding destroys exactly the detail
   * the dentist is looking at, so the stored bytes must be identical to what
   * was uploaded — this is the one place where saving disk space is wrong.
   */
  it("stores an x-ray byte for byte", async () => {
    const original = await png(1600, 1200);
    const res = await request(app)
      .post("/api/patients/100/files")
      .set("Authorization", auth())
      .field("kind", "xray")
      .attach("file", original, "panoramic.png");

    expect(res.status).toBe(201);
    const row = await FilesModel.findById(res.body.data.id);

    const served = await request(app)
      .get(`/api/files/${res.body.data.id}`)
      .set("Authorization", auth())
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });

    expect(Buffer.compare(served.body as Buffer, original)).toBe(0);
    expect(row!.size_bytes).toBe(original.length);
    // Still gets a thumbnail, so the gallery never pulls the full image.
    expect(row!.thumb_path).toBeTruthy();
  });

  it("serves the thumbnail with ?thumb=1, and it is much smaller", async () => {
    const original = await png(1600, 1200);
    const upload = await request(app)
      .post("/api/patients/100/files")
      .set("Authorization", auth())
      .field("kind", "xray")
      .attach("file", original, "pano.png");

    const thumb = await request(app)
      .get(`/api/files/${upload.body.data.id}?thumb=1`)
      .set("Authorization", auth());

    expect(thumb.status).toBe(200);
    expect(thumb.headers["content-type"]).toContain("image/jpeg");
    expect(Number(thumb.headers["content-length"] ?? 0)).toBeLessThan(original.length);
  });

  it("rejects a file whose bytes are not an accepted type, whatever it claims", async () => {
    const res = await request(app)
      .post("/api/patients/100/files")
      .set("Authorization", auth())
      .field("kind", "doc")
      // Declared image/png, actually a text file.
      .attach("file", Buffer.from("#!/bin/sh\nrm -rf /\n"), {
        filename: "payload.png",
        contentType: "image/png",
      });

    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();
  });

  it("rejects an unknown patient", async () => {
    const res = await request(app)
      .post("/api/patients/999999/files")
      .set("Authorization", auth())
      .field("kind", "xray")
      .attach("file", await png(50, 50), "x.png");
    expect(res.status).toBe(404);
  });

  it("requires authentication to read a file", async () => {
    const res = await request(app).get("/api/files/1");
    expect(res.status).toBe(401);
  });
});

describe("compensating delete on DB failure", () => {
  /**
   * Bytes land on disk before the row exists. If the insert fails and nothing
   * unlinks them, STORAGE_ROOT slowly fills with files nothing references —
   * the local-disk equivalent of orphaned S3 objects.
   */
  it("removes the written file when the DB insert fails", async () => {
    const before = listStoredFiles(env.STORAGE_ROOT);

    const spy = vi
      .spyOn(FilesModel, "create")
      .mockRejectedValueOnce(new Error("simulated DB failure"));

    const res = await request(app)
      .post("/api/patients/100/files")
      .set("Authorization", auth())
      .field("kind", "xray")
      .attach("file", await png(400, 300), "fail.png");

    expect(res.status).toBe(500);
    expect(res.body.data).toBeNull();
    // The generic message only — no stack trace, no storage path, nothing that
    // could identify a patient.
    expect(res.body.error).toBe("Internal server error");

    const after = listStoredFiles(env.STORAGE_ROOT);
    expect(after).toEqual(before);

    spy.mockRestore();
  });
});
