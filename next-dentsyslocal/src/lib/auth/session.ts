import { cookies } from "next/headers";

/**
 * Name of the httpOnly refresh cookie the backend sets. The frontend never
 * reads its value and never writes it — the layout gate only needs to know
 * whether one exists at all.
 *
 * ASSUMPTION: `refresh_token`. If the backend names it differently, this
 * constant is the only place to change.
 */
export const REFRESH_COOKIE = "refresh_token";

export type Session = { authenticated: true };

/**
 * Server-side gate for the (app) layout.
 *
 * Deliberately a presence check, not a validity check: the access token lives
 * in browser memory and the refresh token is httpOnly, so the Next server has
 * no way to verify a session without spending the single-use refresh token —
 * which would race the browser's own refresh and log the user out. Presence is
 * enough to keep the shell from flashing for someone who has never logged in;
 * the API's 401 is the real authority, and `AuthGate` acts on it.
 *
 * The cookie is visible here because cookie scope ignores ports: the API on
 * :3001 and the app on :3000 share the host `192.168.0.12`. Browsing the app on
 * `localhost:3000` instead would break that and is the failure this project
 * warns about.
 */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return store.has(REFRESH_COOKIE) ? { authenticated: true } : null;
}
