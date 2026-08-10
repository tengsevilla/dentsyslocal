"use client";

import useSWR from "swr";
import { listAppointments, type Appointment } from "@/lib/api/appointments";

/** `from` / `to` are yyyy-mm-dd and bound one visible calendar month. */
export function useAppointments(from: string, to: string) {
  const { data, error, isLoading, mutate } = useSWR(
    ["appointments", from, to] as const,
    ([, f, t]) => listAppointments({ from: f, to: t }),
    { keepPreviousData: true },
  );

  const appointments: Appointment[] = data?.data ?? [];

  /** Bucketed by local yyyy-mm-dd so the month grid is a map lookup per cell. */
  const byDay = new Map<string, Appointment[]>();
  for (const appointment of appointments) {
    const d = new Date(appointment.starts_at);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, "0")}-${`${d.getDate()}`.padStart(2, "0")}`;
    const bucket = byDay.get(key);
    if (bucket) bucket.push(appointment);
    else byDay.set(key, [appointment]);
  }
  for (const bucket of byDay.values()) {
    bucket.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }

  return { appointments, byDay, error, isLoading, mutate };
}
