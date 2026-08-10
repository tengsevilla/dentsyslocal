"use client";

import useSWR from "swr";
import { getPatient } from "@/lib/api/patients";

export function usePatient(id: string | number | null) {
  const { data, error, isLoading, mutate } = useSWR(
    id ? (["patient", String(id)] as const) : null,
    ([, patientId]) => getPatient(patientId),
  );

  return { patient: data, error, isLoading, mutate };
}
