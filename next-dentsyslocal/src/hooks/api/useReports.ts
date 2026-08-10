"use client";

import useSWR from "swr";
import {
  getIncomeReport,
  getNewPatientsReport,
  getOutstandingReport,
  getPatientStatement,
  type IncomeGroupBy,
  type IncomeMeta,
} from "@/lib/api/reports";

export function useIncomeReport(from: string, to: string, groupBy: IncomeGroupBy) {
  const { data, error, isLoading } = useSWR(
    ["report-income", from, to, groupBy] as const,
    ([, f, t, g]) => getIncomeReport({ from: f, to: t, groupBy: g }),
    { keepPreviousData: true },
  );

  return {
    rows: data?.data ?? [],
    // Totals ride in meta rather than in the body.
    totals: data?.meta as IncomeMeta | undefined,
    error,
    isLoading,
  };
}

/** No date range — this is "who owes money right now". */
export function useOutstandingReport() {
  const { data, error, isLoading } = useSWR(
    "report-outstanding",
    getOutstandingReport,
  );
  return { rows: data ?? [], error, isLoading };
}

export function useNewPatientsReport(from: string, to: string) {
  const { data, error, isLoading } = useSWR(
    ["report-new-patients", from, to] as const,
    ([, f, t]) => getNewPatientsReport({ from: f, to: t, groupBy: "month" }),
    { keepPreviousData: true },
  );

  return {
    rows: data?.data ?? [],
    total: (data?.meta as { total?: number } | undefined)?.total ?? 0,
    error,
    isLoading,
  };
}

export function usePatientStatement(patientId: string | number | null) {
  const { data, error, isLoading } = useSWR(
    patientId ? (["report-statement", String(patientId)] as const) : null,
    ([, id]) => getPatientStatement(id),
  );
  return { statement: data, error, isLoading };
}
