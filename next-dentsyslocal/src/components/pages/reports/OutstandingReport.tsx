"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useOutstandingReport } from "@/hooks/api/useReports";
import { toAmount } from "@/lib/api/treatments";
import { explainError } from "@/lib/errors";
import { formatDate, formatMoney, formatPatientName } from "@/lib/format";

export function OutstandingReport() {
  const { rows, error, isLoading } = useOutstandingReport();

  const total = rows.reduce((sum, row) => sum + toAmount(row.outstanding), 0);

  return (
    <div className="space-y-4">
      <p className="text-base">
        <span className="text-muted-foreground">
          {rows.length.toLocaleString()}{" "}
          {rows.length === 1 ? "patient still owes" : "patients still owe"} money,{" "}
        </span>
        <span className="text-lg font-semibold tabular-nums">
          {formatMoney(total)}
        </span>
        <span className="text-muted-foreground"> in total</span>
      </p>

      {error ? (
        <p role="alert" className="text-base text-destructive">
          This report could not be loaded. {explainError(error)}
        </p>
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : rows.length === 0 ? (
        // Historically true: only 153 of 6,551 legacy rows ever carried one.
        <p className="text-base text-muted-foreground">
          Nobody owes anything. Patients here almost always pay on the day.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24 text-base">Patient no.</TableHead>
              <TableHead className="text-base">Name</TableHead>
              <TableHead className="hidden text-base md:table-cell">
                Mobile number
              </TableHead>
              <TableHead className="hidden text-base sm:table-cell">
                Last treatment
              </TableHead>
              <TableHead className="text-right text-base">Still owed</TableHead>
              <TableHead className="w-40 text-base">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.patient_id}>
                <TableCell className="py-4 text-base tabular-nums text-muted-foreground">
                  {row.patient_id}
                </TableCell>
                <TableCell className="py-4">
                  <Link
                    href={`/patients/${row.patient_id}`}
                    className="text-base font-medium underline-offset-4 hover:underline"
                  >
                    {formatPatientName(row)}
                  </Link>
                </TableCell>
                <TableCell className="hidden py-4 text-base tabular-nums text-muted-foreground md:table-cell">
                  {row.contact || "—"}
                </TableCell>
                <TableCell className="hidden py-4 text-base tabular-nums text-muted-foreground sm:table-cell">
                  {formatDate(row.last_treatment)}
                </TableCell>
                <TableCell className="py-4 text-right text-base font-semibold tabular-nums text-destructive">
                  {formatMoney(row.outstanding)}
                </TableCell>
                <TableCell className="py-4">
                  <Button asChild variant="outline" className="h-11 px-4 text-base">
                    <Link href={`/patients/${row.patient_id}`}>Open record</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
