import jwt from "jsonwebtoken";
import { env } from "./env";

export type AccessPayload = { sub: number; username: string };
export type RefreshPayload = { sub: number };

const ACCESS_TTL = "15m";
const REFRESH_TTL_DAYS = 7;
export const REFRESH_COOKIE = "refresh_token";
export const REFRESH_MAX_AGE_MS = REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000;

export function signAccessToken(payload: AccessPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: ACCESS_TTL });
}

export function signRefreshToken(payload: RefreshPayload): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: `${REFRESH_TTL_DAYS}d`,
  });
}

/**
 * The claims are checked at runtime, not just cast. A token signed with the
 * right secret but the wrong shape (an older format, say) must be rejected
 * rather than flow through as `undefined` and become a query against user id
 * `undefined`.
 */
export function verifyAccessToken(token: string): AccessPayload {
  const claims = jwt.verify(token, env.JWT_SECRET) as unknown as Record<string, unknown>;
  if (typeof claims?.sub !== "number" || typeof claims?.username !== "string") {
    throw new Error("Malformed access token");
  }
  return { sub: claims.sub, username: claims.username };
}

export function verifyRefreshToken(token: string): RefreshPayload {
  const claims = jwt.verify(token, env.JWT_REFRESH_SECRET) as unknown as Record<
    string,
    unknown
  >;
  if (typeof claims?.sub !== "number") {
    throw new Error("Malformed refresh token");
  }
  return { sub: claims.sub };
}

/**
 * DELIBERATE DEVIATION from the skill's `secure: true` / `sameSite: "strict"`
 * production rule — see CLAUDE.md's "LAN cookie override".
 *
 * The clinic serves this over plain HTTP on a bare LAN IP. A `secure` cookie is
 * never sent over HTTP, so login would fail outright on the clinic PC. The
 * accepted tradeoff is unencrypted traffic *within the clinic's own wifi*;
 * nothing crosses the internet. If TLS is ever put in front of this, flip both
 * flags and revisit that CLAUDE.md paragraph.
 *
 * This is not an oversight. Do not "fix" it.
 */
export const refreshCookieOptions = {
  httpOnly: true,
  secure: false,
  sameSite: "lax",
  maxAge: REFRESH_MAX_AGE_MS,
  path: "/",
} as const;
