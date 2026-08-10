import { apiClient, type ApiResult } from "@/lib/api/apiClient";

export type FileKind = "photo" | "xray" | "doc";

export type PatientFile = {
  id: number;
  patient_id: number;
  kind: FileKind;
  path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  thumb_path: string | null;
  uploaded_by: number | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * Files are streamed by an authenticated route — there is no public static path
 * and no presigned URL, so these endpoints are fetched with the same bearer
 * token as everything else (see `AuthImage`).
 *
 * ASSUMPTION: the thumbnail is the same resource with `?thumb=1`. The contract
 * fixed `GET /api/files/:id` but not how the generated thumbnail is addressed,
 * and the DB carries `thumb_path` on the same row, so a query flag is the
 * natural fit. If the backend exposes it differently this is the one line to
 * change.
 */
export function filePath(id: number | string, thumb = false): string {
  return `/files/${id}${thumb ? "?thumb=1" : ""}`;
}

export function listFiles(
  patientId: number | string,
  kind?: FileKind,
): Promise<ApiResult<PatientFile[]>> {
  return apiClient<PatientFile[]>(
    `/patients/${patientId}/files${kind ? `?kind=${kind}` : ""}`,
  );
}

export async function uploadFile(
  patientId: number | string,
  file: File,
  kind: FileKind,
): Promise<PatientFile> {
  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  const { data } = await apiClient<PatientFile>(`/patients/${patientId}/files`, {
    method: "POST",
    body: form,
  });
  return data;
}

export async function deleteFile(id: number | string): Promise<void> {
  await apiClient(`/files/${id}`, { method: "DELETE" });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
