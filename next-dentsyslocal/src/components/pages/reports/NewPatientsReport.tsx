"use client";

import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ReportBar } from "@/components/pages/reports/ReportBar";
import type { DateRange } from "@/components/pages/reports/DateRangePicker";
import { useNewPatientsReport } from "@/hooks/api/useReports";
import { explainError } from "@/lib/errors";

export function NewPatientsReport({ range }: { range: DateRange }) {
  const { rows, total, error, isLoading } = useNewPatientsReport(
    range.from,
    range.to,
  );

  const max = Math.max(0, ...rows.map((r) => r.count));

  return (
    <div className="space-y-4">
      <p className="text-base">
        <span className="text-lg font-semibold tabular-nums">
          {total.toLocaleString()}
        </span>
        <span className="text-muted-foreground">
          {" "}
          {total === 1 ? "new patient was" : "new patients were"} added between
          these two dates
        </span>
      </p>

      {error ? (
        <p role="alert" className="text-base text-destructive">
          This report could not be loaded. {explainError(error)}
        </p>
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : rows.length === 0 ? (
        <p className="text-base text-muted-foreground">
          No patients were added between these two dates. Note that every patient
          brought over from the old system counts as being added on the day the
          records were moved across, so they all land in that one month.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-36 text-base">Month</TableHead>
              <TableHead className="w-1/2 text-base">New patients</TableHead>
              <TableHead className="text-right text-base">How many</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.period}>
                <TableCell className="py-3 text-base tabular-nums">
                  {row.period}
                </TableCell>
                <TableCell className="py-3">
                  <ReportBar value={row.count} max={max} series={4} />
                </TableCell>
                <TableCell className="py-3 text-right text-base font-semibold tabular-nums">
                  {row.count.toLocaleString()}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
