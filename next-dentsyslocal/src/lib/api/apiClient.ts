import { getAccessToken, refreshToken } from "@/lib/auth/token";
import { apiBaseUrl } from "@/lib/api/baseUrl";
import { reportReachable, reportUnreachable } from "@/lib/api/connection";

export type ApiMeta = {
  page?: number;
  limit?: number;
  total?: number;
  /**
   * Present on validation failures. `error` is still the human sentence; this
   * is the same information keyed by field so a form can mark the offending
   * inputs instead of parsing prose.
   */
  fieldErrors?: Record<string, string>;
};

export type ApiEnvelope<T> = {
  data: T | null;
  error: string | null;
  meta?: ApiMeta;
};

export type ApiResult<T> = {
  data: T;
  meta?: ApiMeta;
};

/**
 * The clinic PC did not answer at all — asleep, off, or the tablet has dropped
 * off the wifi. Distinct from `ApiError`, which means it *did* answer and said
 * no. Only this one means the user's work definitely did not save.
 */
export class NetworkError extends Error {
  constructor() {
    super("Could not reach the clinic computer");
    this.name = "NetworkError";
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    status: number,
    fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

function buildHeaders(init: HeadersInit | undefined, body: BodyInit | null | undefined) {
  const headers = new Headers(init);
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  // FormData must set its own multipart boundary — never override it.
  if (body !== undefined && body !== null && !(body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

async function rawFetch(
  endpoint: string,
  options: RequestInit = {},
  allowRetry = true,
): Promise<Response> {
  let res: Response;

  try {
    res = await fetch(`${apiBaseUrl()}${endpoint}`, {
      ...options,
      credentials: "include",
      headers: buildHeaders(options.headers, options.body),
    });
  } catch (err) {
    // `fetch` rejects with TypeError only when the request never got an answer.
    // An abort is a deliberate cancellation, not a dead clinic PC, so it must
    // not raise the banner.
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    reportUnreachable();
    throw new NetworkError();
  }

  // It answered. Whatever the status, the PC is up.
  reportReachable();

  if (res.status === 401 && allowRetry) {
    try {
      await refreshToken();
    } catch {
      throw new ApiError("Session expired", 401);
    }
    return rawFetch(endpoint, options, false);
  }

  return res;
}

/**
 * Every backend response is `{ data, error, meta }`. This unwraps it and turns
 * a non-null `error` into a throw, so callers only handle the happy path.
 */
export async function apiClient<T>(
  endpoint: string,
  options?: RequestInit,
): Promise<ApiResult<T>> {
  const res = await rawFetch(endpoint, options);

  let body: ApiEnvelope<T> | null = null;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    body = null;
  }

  if (!res.ok || body?.error) {
    throw new ApiError(
      body?.error ?? `Request failed (${res.status})`,
      res.status,
      body?.meta?.fieldErrors,
    );
  }

  return { data: body?.data as T, meta: body?.meta };
}

/**
 * Binary variant for patient photos, x-rays and scanned documents. Those routes
 * stream bytes rather than the JSON envelope, but need the same bearer token
 * and the same 401-refresh-retry, so they share `rawFetch`.
 */
export async function apiBlob(endpoint: string): Promise<Blob> {
  const res = await rawFetch(endpoint);
  if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
  return res.blob();
}

export function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}
