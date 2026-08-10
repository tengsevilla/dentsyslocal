"use client";

import useSWR from "swr";
import { getDashboard } from "@/lib/api/dashboard";

export function useDashboard() {
  const { data, error, isLoading, mutate } = useSWR("dashboard", getDashboard, {
    // Reception leaves this page open all day; a quiet refresh keeps today's
    // numbers honest without anyone hitting reload.
    refreshInterval: 60_000,
  });

  return { dashboard: data, error, isLoading, mutate };
}
