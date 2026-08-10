/**
 * Access-token store — memory only.
 *
 * The clinic PC is a shared machine used by several staff, so the token must
 * never survive a tab close or be readable by another walk-up user. That rules
 * out localStorage, sessionStorage and non-httpOnly cookies. A module-scoped
 * variable dies with the page, which is exactly what we want.
 *
 * Durability across a page refresh comes from the httpOnly refresh cookie the
 * backend sets; `refreshToken()` trades it for a new access token.
 */

import { apiBaseUrl } from "@/lib/api/baseUrl";
import { reportReachable, reportUnreachable } from "@/lib/api/connection";

let accessToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/**
 * Singleton in-flight promise.
 *
 * Several SWR hooks mount at once and all get 401 on a cold load. Without this
 * guard each fires its own /auth/refresh; the first rotates the refresh cookie
 * and the rest present the now-stale one, which logs the user out mid-session.
 */
let refreshPromise: Promise<void> | null = null;

export function refreshToken(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${apiBaseUrl()}/auth/refresh`, {
      method: "POST",
      credentials: "include",
    })
      .then(
        async (res) => {
          // It answered, even if it said no — so the clinic PC is reachable.
          reportReachable();
          if (!res.ok) throw new Error("Refresh failed");
          const body = await res.json();
          const token = body?.data?.accessToken;
          if (!token) throw new Error("Refresh returned no access token");
          setAccessToken(token);
        },
        (err) => {
          // Only a rejected fetch means it never answered. This runs on the
          // cold-load refresh, so it is often the first thing to notice that
          // the clinic PC has gone away.
          reportUnreachable();
          throw err;
        },
      )
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}
