import { apiClient } from "@/lib/api/apiClient";
import { setAccessToken } from "@/lib/auth/token";

export type SessionUser = {
  id: number;
  username: string;
  name: string;
  email: string | null;
};

/**
 * The backend sets the httpOnly refresh cookie on this response; the frontend
 * never reads or writes that cookie. Only the access token comes back in the
 * body, and it goes straight into memory.
 */
export async function login(
  username: string,
  password: string,
): Promise<SessionUser> {
  const { data } = await apiClient<{
    accessToken: string;
    user?: SessionUser;
  }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  setAccessToken(data.accessToken);
  // The login body is only guaranteed to carry `accessToken`; `/auth/me` is the
  // contract's own answer for "who is this", so fall back to it rather than
  // depending on an unspecified `user` field.
  return data.user ?? (await getMe());
}

export async function logout(): Promise<void> {
  try {
    await apiClient("/auth/logout", { method: "POST" });
  } finally {
    // Drop the in-memory token even if the network call failed — the local
    // session must not outlive the click.
    setAccessToken(null);
  }
}

export async function getMe(): Promise<SessionUser> {
  const { data } = await apiClient<SessionUser>("/auth/me");
  return data;
}
