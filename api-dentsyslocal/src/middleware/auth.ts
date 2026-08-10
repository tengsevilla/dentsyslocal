import type { NextFunction, Request, Response } from "express";
import { fail } from "../lib/http";
import { verifyAccessToken, type AccessPayload } from "../lib/jwt";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AccessPayload;
    }
  }
}

/** Every route except /health and /auth/login sits behind this. */
export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) {
    fail(res, 401, "Unauthorized");
    return;
  }
  try {
    req.user = verifyAccessToken(token);
    next();
  } catch {
    // Deliberately not distinguishing expired from malformed to the client.
    fail(res, 401, "Invalid or expired token");
  }
}
