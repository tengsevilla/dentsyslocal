"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { PatientTable } from "@/components/pages/patients/PatientTable";
import { usePatients, type PatientSort } from "@/hooks/api/usePatients";
import { useDebounce } from "@/hooks/common/useDebounce";
import { explainError } from "@/lib/errors";

const PAGE_SIZE = 25;

export function PatientsPage() {
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<PatientSort>("-created_at");
  const search = useDebounce(term);

  // A new search restarts at page 1 — otherwise a narrower result set lands the
  // user on an empty page 7. Reset on the keystroke rather than on the debounced
  // value, so it happens before the request goes out.
  function handleSearchChange(value: string) {
    setTerm(value);
    setPage(1);
  }

  function handleSortChange(next: PatientSort) {
    setSort(next);
    setPage(1);
  }

  const { patients, total, pageCount, error, isLoading, isValidating } =
    usePatients({ search, page, limit: PAGE_SIZE, sort });

  return (
    <>
      <PageHeader
        title="Patients"
        // Suppressed while the request is failing: SWR keeps the previous page
        // so the counts are still on screen, and "14,497 patients match what
        // you typed" is a lie when nothing came back.
        description={
          error || total === 0
            ? undefined
            : search
              ? `${total.toLocaleString()} patients match what you typed`
              : `${total.toLocaleString()} patients on file`
        }
        actions={
          <Button asChild className="h-12 gap-2 px-5 text-base">
            <Link href="/patients/new">
              <UserPlus className="size-5" aria-hidden />
              Add a new patient
            </Link>
          </Button>
        }
      />

      {/* The big, labelled search box is the supported way to find someone.
          The Ctrl+K palette in the shell is a shortcut for whoever wants one,
          never a replacement for this. */}
      <div className="border-b bg-card p-4 sm:p-6">
        <div className="max-w-xl">
          <Label htmlFor="patient-search" className="text-base font-medium">
            Search for a patient
          </Label>
          <div className="relative mt-1.5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="patient-search"
              value={term}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Type a name or a mobile number"
              autoComplete="off"
              autoFocus
              className="h-14 pl-11 text-base"
            />
            {isValidating ? (
              <Loader2
                className="absolute right-3 top-1/2 size-5 -translate-y-1/2 animate-spin text-muted-foreground"
                aria-hidden
              />
            ) : null}
          </div>
          <p className="mt-1.5 text-base text-muted-foreground">
            You can type just part of a name — for example “Cruz”.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="text-base text-muted-foreground">Put in order of</span>
          <Button
            variant={sort === "-created_at" ? "default" : "outline"}
            className="h-11 px-4 text-base"
            aria-pressed={sort === "-created_at"}
            onClick={() => handleSortChange("-created_at")}
          >
            Newest first
          </Button>
          <Button
            variant={sort === "name" ? "default" : "outline"}
            className="h-11 px-4 text-base"
            aria-pressed={sort === "name"}
            onClick={() => handleSortChange("name")}
          >
            Family name A–Z
          </Button>
        </div>
      </div>

      <div className="flex-1">
        {error ? (
          <p
            role="alert"
            className="m-4 rounded-lg border-2 border-destructive/40 bg-destructive/10 px-4 py-3 text-base text-destructive sm:m-6"
          >
            The list of patients could not be loaded. {explainError(error)}
          </p>
        ) : (
          <PatientTable
            patients={patients}
            isLoading={isLoading}
            searchTerm={search}
          />
        )}
      </div>

      {error ? null : (
        <Pagination
          page={page}
          pageCount={pageCount}
          total={total}
          limit={PAGE_SIZE}
          noun="patients"
          onPageChange={setPage}
        />
      )}
    </>
  );
}
