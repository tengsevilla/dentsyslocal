"use client";

import useSWR from "swr";
import { listRecords, type PatientRecord } from "@/lib/api/records";

/**
 * This endpoint paginates, and it has to: patient 12926 alone has 1,613 rows
 * because the legacy app inserted on every save. The API returns them newest
 * first, so page one is the current view and the rest is history.
 *
 * No client-side re-sorting here — reordering a single page of 20 out of 1,613
 * would look like a full ordering and be wrong.
 */
export function usePatientRecords(patientId: string | number) {
  const { data, error, isLoading, mutate } = useSWR(
    ["patient-records", String(patientId)] as const,
    ([, id]) => listRecords(id),
  );

  const records: PatientRecord[] = data?.data ?? [];

  return {
    records,
    total: data?.meta?.total ?? records.length,
    error,
    isLoading,
    mutate,
  };
}
