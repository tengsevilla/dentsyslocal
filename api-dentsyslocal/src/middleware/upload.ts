import multer from "multer";
import { MAX_UPLOAD_BYTES } from "../lib/storage";
import { ALLOWED_MIME } from "../lib/utils";

/**
 * Memory storage only — multer never writes to disk. lib/storage.ts owns every
 * byte that lands under STORAGE_ROOT, so the traversal check and the
 * compensating unlink have a single choke point.
 *
 * Two guards here (the skill's type + size pattern), and both are cheap
 * pre-filters rather than the real check:
 *  - `limits.fileSize` is the 20 MB hard cap; the tighter per-kind cap (photo
 *    is 5 MB) is enforced in the controller once the kind is known.
 *  - `fileFilter` rejects on the client-declared mimetype, which is attacker
 *    controlled. The authoritative check is sniffMimeType() on the actual
 *    bytes, in the controller.
 */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter(_req, file, cb) {
    cb(null, (ALLOWED_MIME as readonly string[]).includes(file.mimetype));
  },
});
