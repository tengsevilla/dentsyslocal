import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, ok } from "../lib/http";
import {
  REFRESH_COOKIE,
  refreshCookieOptions,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../lib/jwt";
import { validate } from "../lib/validate";
import * as Users from "../models/users.model";

const LoginSchema = z.object({
  username: z.string().min(1).max(32),
  password: z.string().min(1).max(200),
});

export async function login(req: Request, res: Response): Promise<void> {
  const { username, password } = validate(LoginSchema, req.body);

  const user = await Users.findByUsername(username);

  /**
   * One message for "no such user" and "wrong password", and the bcrypt compare
   * runs either way against a dummy hash so the response time does not reveal
   * whether the username exists.
   */
  const hash = user?.password_hash ?? "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";
  const passwordOk = await bcrypt.compare(password, hash);

  if (!user || !passwordOk || user.is_active !== 1) {
    // Never log the username or password on a failed attempt.
    throw new AppError(401, "Invalid username or password");
  }

  res.cookie(REFRESH_COOKIE, signRefreshToken({ sub: user.id }), refreshCookieOptions);
  ok(res, {
    accessToken: signAccessToken({ sub: user.id, username: user.username }),
    user: Users.toPublic(user),
  });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) throw new AppError(401, "Not authenticated");

  let sub: number;
  try {
    ({ sub } = verifyRefreshToken(token));
  } catch {
    throw new AppError(401, "Session expired");
  }

  const user = await Users.findActiveById(sub);
  if (!user) throw new AppError(401, "Session expired");

  // Rotate the refresh token as well, so a 7-day cookie does not outlive an
  // account that was deactivated mid-session.
  res.cookie(REFRESH_COOKIE, signRefreshToken({ sub: user.id }), refreshCookieOptions);
  ok(res, {
    accessToken: signAccessToken({ sub: user.id, username: user.username }),
    user: Users.toPublic(user),
  });
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions, maxAge: undefined });
  ok(res, { loggedOut: true });
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await Users.findActiveById(req.user!.sub);
  if (!user) throw new AppError(401, "Session expired");
  ok(res, Users.toPublic(user));
}
