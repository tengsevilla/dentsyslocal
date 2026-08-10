import { apiClient, type ApiResult } from "@/lib/api/apiClient";

/**
 * The oral examination. One-to-many against a patient — the legacy app inserted
 * a fresh row on every save, and all 16,550 of those rows were kept. Readers
 * order by `last_visit` descending and treat the first as current findings.
 *
 * Worth knowing before designing around this: 99.3% of these rows are empty.
 */
export type PatientRecord = {
  id: number;
  patient_id: number;
  oral_hyg: string | null;
  tongue: string | null;
  lips: string | null;
  gingi: string | null;
  circ_deposit: string | null;
  muc_mem: string | null;
  recommendation: string | null;
  dent_oralex: number;
  dent_oralprop: number;
  dent_others: number;
  dent_lcc: number;
  dent_extract: number;
  last_visit: string | null;
  created_at: string;
  updated_at: string;
};

export type PatientRecordInput = Partial<
  Omit<PatientRecord, "id" | "patient_id" | "created_at" | "updated_at">
>;

/** True when a row carries any actual clinical finding. */
export function hasFindings(record: PatientRecord): boolean {
  return Boolean(
    record.oral_hyg ||
      record.tongue ||
      record.lips ||
      record.gingi ||
      record.circ_deposit ||
      record.muc_mem ||
      record.recommendation ||
      record.dent_oralex ||
      record.dent_oralprop ||
      record.dent_others ||
      record.dent_lcc ||
      record.dent_extract,
  );
}

export function listRecords(
  patientId: number | string,
): Promise<ApiResult<PatientRecord[]>> {
  return apiClient<PatientRecord[]>(`/patients/${patientId}/records`);
}

export async function createRecord(
  patientId: number | string,
  input: PatientRecordInput,
): Promise<PatientRecord> {
  const { data } = await apiClient<PatientRecord>(
    `/patients/${patientId}/records`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return data;
}

export async function updateRecord(
  id: number | string,
  input: PatientRecordInput,
): Promise<PatientRecord> {
  const { data } = await apiClient<PatientRecord>(`/records/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return data;
}
