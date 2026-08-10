/**
 * Where the API lives, worked out at runtime from whatever host the page was
 * served from.
 *
 * A baked-in address is the bug, not any particular value. With
 * `NEXT_PUBLIC_API_URL` pinned to the LAN IP, someone browsing the app at
 * `localhost:3000` talks to an API at `192.168.0.12:3001` — a different *site*
 * as far as the browser is concerned. The `sameSite: "lax"` refresh cookie is
 * then never attached to `/auth/refresh`, so sign-in succeeds, the redirect to
 * `/` happens, the refresh comes back 401, and the app bounces straight back to
 * `/login`. Forever, and with nothing wrong on the server: an HTTP client with
 * a cookie jar sees 200 from both origins, because only browsers implement
 * SameSite.
 *
 * Deriving the host at runtime means localhost, the LAN IP and any future
 * address all work, and the cookie is always same-site. This mirrors the
 * backend dropping its pinned CORS_ORIGIN in favour of reflecting the request
 * origin.
 */

/** The API always sits on this port, on the same machine that serves the app. */
const API_PORT = "3001";
const API_PATH = "/api";

/**
 * Used only where there is no browser to ask: server rendering, the production
 * build, and Node scripts. Nothing security-sensitive depends on it — the
 * pages that talk to the API are all client components.
 */
const SSR_FALLBACK = `http://192.168.0.12:${API_PORT}${API_PATH}`;

/**
 * Resolved per call rather than once at module load, so it cannot be captured
 * during a server render and then reused in the browser.
 */
export function apiBaseUrl(): string {
  // Still honoured if someone deliberately pins it, for a deployment where the
  // API is not on the same host. It is no longer required, and it is no longer
  // set in .env.local — pinning it is what caused the loop.
  const override = process.env.NEXT_PUBLIC_API_URL;
  if (override) return override;

  if (typeof window === "undefined") return SSR_FALLBACK;

  const { protocol, hostname } = window.location;
  return `${protocol}//${hostname}:${API_PORT}${API_PATH}`;
}
