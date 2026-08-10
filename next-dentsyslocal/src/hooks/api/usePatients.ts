"use client";

import useSWR from "swr";
import { listPatients, type Patient } from "@/lib/api/patients";

/**
 * `-created_at` (newest first) is the landing state, not name.
 *
 * 259 rows carry placeholder surnames — `0`, `00`, `.00`, `0°`, `Xx` — and they
 * sort ahead of every real surname, so a name-sorted first page is a screenful
 * of `0 / 00`. The client chose to leave the data alone and change the default,
 * so name ordering is offered as a toggle instead.
 */
export type PatientSort = "-created_at" | "name";

export type UsePatientsParams = {
  search: string;
  page: number;
  limit: number;
  sort?: PatientSort;
};

export function usePatients({
  search,
  page,
  limit,
  sort = "-created_at",
}: UsePatientsParams) {
  const { data, error, isLoading, isValidating, mutate } = useSWR(
    ["patients", search, page, limit, sort] as const,
    ([, s, p, l, sortBy]) =>
      listPatients({ search: s, page: p, limit: l, sort: sortBy }),
    {
      // Without this the table empties on every keystroke and the row height
      // collapses, which on a tablet reads as the app breaking.
      keepPreviousData: true,
    },
  );

  const patients: Patient[] = data?.data ?? [];
  const total = data?.meta?.total ?? 0;

  return {
    patients,
    total,
    pageCount: Math.max(1, Math.ceil(total / limit)),
    error,
    isLoading,
    isValidating,
    mutate,
  };
}
