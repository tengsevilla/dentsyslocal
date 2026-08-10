"use client";

import Link from "next/link";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { Patient } from "@/lib/api/patients";
import { formatDate, formatPatientName } from "@/lib/format";

export function PatientTable({
  patients,
  isLoading,
  searchTerm,
}: {
  patients: Patient[];
  isLoading: boolean;
  searchTerm: string;
}) {
  if (isLoading && patients.length === 0) {
    return (
      <div className="space-y-2 p-4 sm:p-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (patients.length === 0) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <p className="text-xl font-semibold">
          {searchTerm ? "No patient found" : "No patients yet"}
        </p>
        {/* Says what to do next, not just that the list is empty. */}
        <p className="mt-2 text-base text-muted-foreground">
          {searchTerm
            ? `Nothing matched “${searchTerm}”. Check the spelling, or try just the family name or the mobile number.`
            : "Add the first patient to get started."}
        </p>
        <Button asChild className="mt-5 h-12 gap-2 px-5 text-base">
          <Link href="/patients/new">
            <UserPlus className="size-5" aria-hidden />
            Add a new patient
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-24 text-base">Patient no.</TableHead>
          <TableHead className="text-base">Name</TableHead>
          <TableHead className="hidden text-base sm:table-cell">
            Mobile number
          </TableHead>
          <TableHead className="hidden text-base md:table-cell">Age</TableHead>
          <TableHead className="hidden text-base lg:table-cell">
            Added on
          </TableHead>
          <TableHead className="w-40 text-base">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {patients.map((patient) => (
          <TableRow key={patient.id}>
            <TableCell className="py-4 text-base tabular-nums text-muted-foreground">
              {patient.id}
            </TableCell>
            <TableCell className="py-4">
              <Link
                href={`/patients/${patient.id}`}
                className="text-base font-medium underline-offset-4 hover:underline"
              >
                {formatPatientName(patient)}
              </Link>
              <span className="mt-0.5 block text-base text-muted-foreground sm:hidden">
                {patient.contact || "No mobile number"}
              </span>
            </TableCell>
            <TableCell className="hidden py-4 text-base tabular-nums sm:table-cell">
              {patient.contact || "—"}
            </TableCell>
            <TableCell className="hidden py-4 text-base tabular-nums md:table-cell">
              {patient.age ?? "—"}
            </TableCell>
            <TableCell className="hidden py-4 text-base text-muted-foreground lg:table-cell">
              {formatDate(patient.created_at)}
            </TableCell>
            <TableCell className="py-4">
              {/* Visible at rest. Hover does not exist on the tablets this
                  runs on, so a hover-revealed action is an invisible one. */}
              <Button asChild variant="outline" className="h-11 px-4 text-base">
                <Link href={`/patients/${patient.id}`}>Open record</Link>
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
