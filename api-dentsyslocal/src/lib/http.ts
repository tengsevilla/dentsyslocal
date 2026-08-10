import type { Response } from "express";

/**
 * The cross-agent API contract (CLAUDE.md). The frontend is built against this
 * exact shape — never deviate.
 *
 *   success: { data: T,    error: null, meta?: { ... } }
 *   error:   { data: null, error: "message" }
 */
export type Meta = {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  /** Per-field validation detail, so forms can highlight the offending inputs. */
  fieldErrors?: Record<string, string>;
  [key: string]: unknown;
};

export function ok<T>(res: Response, data: T, meta?: Meta): Response {
  return res.json(meta ? { data, error: null, meta } : { data, error: null });
}

export function created<T>(res: Response, data: T): Response {
  return res.status(201).json({ data, error: null });
}

export function fail(
  res: Response,
  status: number,
  error: string,
  meta?: Meta,
): Response {
  // `error` is ALWAYS a string, never an object — CLAUDE.md's API contract,
  // which outranks the skill's `error: fieldErrors` shape. Per-field detail
  // rides in meta instead.
  return res.status(status).json(meta ? { data: null, error, meta } : { data: null, error });
}

/**
 * Errors thrown with this carry an intended HTTP status. Anything else that
 * reaches the error handler is treated as a 500 and its message is NOT sent to
 * the client — this is patient health data and a raw SQL error can quote row
 * contents.
 *
 * `fieldErrors` is set only by validation failures and surfaces as
 * `meta.fieldErrors`.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (what: string) => new AppError(404, `${what} not found`);
