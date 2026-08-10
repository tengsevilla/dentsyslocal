import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { AppError, fail } from "../lib/http";
import { MAX_UPLOAD_BYTES } from "../lib/storage";

/**
 * Global error handler. Express 5 forwards rejected async handlers here
 * automatically, so route handlers must not wrap themselves in try/catch just
 * to call next(err).
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    fail(
      res,
      err.status,
      err.message,
      err.fieldErrors ? { fieldErrors: err.fieldErrors } : undefined,
    );
    return;
  }

  if (err instanceof MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? `File exceeds the ${Math.floor(MAX_UPLOAD_BYTES / (1024 * 1024))} MB limit`
        : "Upload rejected";
    fail(res, 400, message);
    return;
  }

  /**
   * Anything unrecognised is a 500 with a fixed message.
   *
   * This is patient health data: a raw MySQL error can quote column values, and
   * a stack trace can leak file paths under STORAGE_ROOT. Neither may reach the
   * client. The detail goes to stderr only, which NSSM captures to a local file
   * on the clinic PC — it never leaves the machine.
   */
  console.error("[error]", err instanceof Error ? err.stack : err);
  fail(res, 500, "Internal server error");
}

export function notFoundHandler(_req: Request, res: Response): void {
  fail(res, 404, "Not found");
}
