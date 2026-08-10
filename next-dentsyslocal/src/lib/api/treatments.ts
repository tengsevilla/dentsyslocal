import { apiClient, queryString, type ApiResult } from "@/lib/api/apiClient";

/**
 * The treatment + payment ledger — the workflow this clinic actually runs on.
 *
 * DECIMAL(10,2) columns arrive from mysql2 as strings, not numbers, so every
 * money field is typed `string | number` and read through `toAmount()`. Doing
 * `debit - credit` on a string silently produces NaN in the UI.
 */
export type Money = string | number;

export type Treatment = {
  id: number;
  patient_id: number;
  treatment: string | null;
  debit: Money;
  credit: Money;
  balance: Money;
  treatment_date: string | null;
  created_by: number | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  /** Joined from `users`. NULL on 5,583 legacy rows — attribution was never captured. */
  created_by_name?: string | null;
};

export type TreatmentInput = {
  treatment: string;
  debit: number;
  credit: number;
  balance: number;
  treatment_date: string | null;
};

export function toAmount(value: Money | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

export function listTreatments(
  patientId: number | string,
  params: { page?: number; limit?: number } = {},
): Promise<ApiResult<Treatment[]>> {
  return apiClient<Treatment[]>(
    `/patients/${patientId}/treatments${queryString({ ...params })}`,
  );
}

export async function createTreatment(
  patientId: number | string,
  input: TreatmentInput,
): Promise<Treatment> {
  const { data } = await apiClient<Treatment>(
    `/patients/${patientId}/treatments`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return data;
}

export async function updateTreatment(
  id: number | string,
  input: Partial<TreatmentInput>,
): Promise<Treatment> {
  const { data } = await apiClient<Treatment>(`/treatments/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return data;
}

export async function deleteTreatment(id: number | string): Promise<void> {
  await apiClient(`/treatments/${id}`, { method: "DELETE" });
}
