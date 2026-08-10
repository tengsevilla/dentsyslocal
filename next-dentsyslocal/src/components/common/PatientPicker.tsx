"use client";

import { useState } from "react";
import { Check, Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { usePatients } from "@/hooks/api/usePatients";
import { useDebounce } from "@/hooks/common/useDebounce";
import { formatPatientName } from "@/lib/format";
import type { Patient } from "@/lib/api/patients";
import { cn } from "@/lib/utils";

/**
 * Typeahead used wherever a screen needs to point at one patient out of 14,497
 * — booking an appointment, pulling a statement. Server-side search only; the
 * full list is never loaded.
 */
export function PatientPicker({
  value,
  onSelect,
  placeholder = "Type a name or a mobile number",
}: {
  value: Patient | null;
  onSelect: (patient: Patient | null) => void;
  placeholder?: string;
}) {
  const [term, setTerm] = useState("");
  const debounced = useDebounce(term);
  const { patients, isLoading } = usePatients({
    search: debounced,
    page: 1,
    limit: 8,
  });

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3">
        <span className="flex min-w-0 items-center gap-2">
          <Check className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-base font-medium">
            {formatPatientName(value)}
          </span>
          <span className="shrink-0 text-base text-muted-foreground">
            Patient no. {value.id}
          </span>
        </span>
        <button
          type="button"
          className="shrink-0 text-base font-medium underline underline-offset-4"
          onClick={() => {
            onSelect(null);
            setTerm("");
          }}
        >
          Choose someone else
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={placeholder}
          className="h-12 pl-9 text-base"
          autoComplete="off"
        />
        {isLoading && debounced ? (
          <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        ) : null}
      </div>

      {debounced ? (
        <ul className="max-h-64 overflow-y-auto rounded-lg border">
          {patients.length === 0 && !isLoading ? (
            <li className="px-4 py-3 text-base text-muted-foreground">
              No patient found for “{debounced}”. Check the spelling, or try just
              the family name.
            </li>
          ) : null}
          {patients.map((patient, index) => (
            <li key={patient.id}>
              <button
                type="button"
                onClick={() => onSelect(patient)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-accent",
                  index > 0 && "border-t",
                )}
              >
                <span className="truncate text-base">
                  {formatPatientName(patient)}
                </span>
                <span className="shrink-0 text-base text-muted-foreground">
                  {patient.contact || `Patient no. ${patient.id}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
