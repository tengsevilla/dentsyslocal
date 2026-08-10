import { apiClient, queryString, type ApiResult } from "@/lib/api/apiClient";

/**
 * Field names mirror the `patients` table in db/init/01-schema.sql, because the
 * backend selects rows and returns them as-is. snake_case is therefore the wire
 * format for entities; only hand-built payloads (e.g. `accessToken`) are camel.
 */
export type Patient = {
  id: number;
  firstname: string | null;
  middlename: string | null;
  lastname: string | null;
  age: number | null;
  gender: string | null;
  address: string | null;
  contact: string | null;
  email: string | null;
  marital_status: string | null;
  birthdate: string | null;
  nickname: string | null;
  nationality: string | null;
  occupation: string | null;
  religion: string | null;
  address_tel: string | null;
  office_address: string | null;
  office_address_tel: string | null;
  referred_by: string | null;
  referred_by_mobile: string | null;
  guardian: string | null;
  guardian_mobile: string | null;
  photo_path: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

/** Everything a form can send. Ids and timestamps are server-owned. */
export type PatientInput = Partial<
  Omit<Patient, "id" | "photo_path" | "deleted_at" | "created_at" | "updated_at">
>;

export type PatientListParams = {
  search?: string;
  page?: number;
  limit?: number;
  sort?: string;
};

export function listPatients(
  params: PatientListParams,
): Promise<ApiResult<Patient[]>> {
  return apiClient<Patient[]>(`/patients${queryString({ ...params })}`);
}

export async function getPatient(id: number | string): Promise<Patient> {
  const { data } = await apiClient<Patient>(`/patients/${id}`);
  return data;
}

export async function createPatient(input: PatientInput): Promise<Patient> {
  const { data } = await apiClient<Patient>("/patients", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data;
}

export async function updatePatient(
  id: number | string,
  input: PatientInput,
): Promise<Patient> {
  const { data } = await apiClient<Patient>(`/patients/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return data;
}

/** Soft delete — the row keeps its history and can be restored. */
export async function deletePatient(id: number | string): Promise<void> {
  await apiClient(`/patients/${id}`, { method: "DELETE" });
}

export async function restorePatient(id: number | string): Promise<void> {
  await apiClient(`/patients/${id}/restore`, { method: "POST" });
}
