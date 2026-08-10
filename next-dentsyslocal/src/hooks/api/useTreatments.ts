"use client";

import useSWR from "swr";
import { listTreatments, toAmount, type Treatment } from "@/lib/api/treatments";

export function useTreatments(patientId: string | number, limit = 100) {
  const { data, error, isLoading, mutate } = useSWR(
    ["treatments", String(patientId), limit] as const,
    ([, id, l]) => listTreatments(id, { limit: l }),
  );

  const treatments: Treatment[] = data?.data ?? [];

  const totals = treatments.reduce(
    (acc, t) => ({
      debit: acc.debit + toAmount(t.debit),
      credit: acc.credit + toAmount(t.credit),
      balance: acc.balance + toAmount(t.balance),
    }),
    { debit: 0, credit: 0, balance: 0 },
  );

  return {
    treatments,
    totals,
    total: data?.meta?.total ?? treatments.length,
    error,
    isLoading,
    mutate,
  };
}
