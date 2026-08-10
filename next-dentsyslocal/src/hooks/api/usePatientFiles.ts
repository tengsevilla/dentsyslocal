"use client";

import useSWR from "swr";
import { listFiles, type PatientFile } from "@/lib/api/files";

export function usePatientFiles(patientId: string | number) {
  const { data, error, isLoading, mutate } = useSWR(
    ["patient-files", String(patientId)] as const,
    ([, id]) => listFiles(id),
  );

  const files: PatientFile[] = data?.data ?? [];

  return {
    files,
    photo: files.find((f) => f.kind === "photo") ?? null,
    xrays: files.filter((f) => f.kind === "xray"),
    docs: files.filter((f) => f.kind === "doc"),
    error,
    isLoading,
    mutate,
  };
}
