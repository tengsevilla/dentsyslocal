"use client";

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
import { ReportBar } from "@/components/pages/reports/ReportBar";
import type { DateRange } from "@/components/pages/reports/DateRangePicker";
import { useIncomeReport } from "@/hooks/api/useReports";
import { toAmount } from "@/lib/api/treatments";
import type { IncomeGroupBy } from "@/lib/api/reports";
import { explainError } from "@/lib/errors";
import { formatMoney } from "@/lib/format";

export function IncomeReport({
  range,
  groupBy,
  onGroupByChange,
}: {
  range: DateRange;
  groupBy: IncomeGroupBy;
  onGroupByChange: (groupBy: IncomeGroupBy) => void;
}) {
  const { rows, totals, error, isLoading } = useIncomeReport(
    range.from,
    range.to,
    groupBy,
  );

  const maxCollected = Math.max(0, ...rows.map((r) => toAmount(r.collected)));
  const charged = toAmount(totals?.totalCharged);
  const collected = toAmount(totals?.totalCollected);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base text-muted-foreground">Show</span>
          <Button
            variant={groupBy === "day" ? "default" : "outline"}
            className="h-11 px-4 text-base"
            aria-pressed={groupBy === "day"}
            onClick={() => onGroupByChange("day")}
          >
            Day by day
          </Button>
          <Button
            variant={groupBy === "month" ? "default" : "outline"}
            className="h-11 px-4 text-base"
            aria-pressed={groupBy === "month"}
            onClick={() => onGroupByChange("month")}
          >
            Month by month
          </Button>
        </div>
        {totals ? (
          <p className="text-base">
            <span className="text-muted-foreground">Money received: </span>
            <span className="text-lg font-semibold tabular-nums">
              {formatMoney(collected)}
            </span>
            {charged !== collected ? (
              <span className="text-muted-foreground">
                {" "}
                out of {formatMoney(charged)} charged
              </span>
            ) : null}
          </p>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-base text-destructive">
          This report could not be loaded. {explainError(error)}
        </p>
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : rows.length === 0 ? (
        <p className="text-base text-muted-foreground">
          No treatments were written up between these two dates. Try a wider set
          of dates.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-36 text-base">
                {groupBy === "day" ? "Date" : "Month"}
              </TableHead>
              <TableHead className="w-1/3 text-base">Money received</TableHead>
              <TableHead className="text-right text-base">Charged</TableHead>
              <TableHead className="text-right text-base">Received</TableHead>
              <TableHead className="text-right text-base">Treatments</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.period}>
                <TableCell className="py-3 text-base tabular-nums">
                  {row.period}
                </TableCell>
                <TableCell className="py-3">
                  <ReportBar
                    value={toAmount(row.collected)}
                    max={maxCollected}
                    series={1}
                  />
                </TableCell>
                <TableCell className="py-3 text-right text-base tabular-nums">
                  {formatMoney(row.charged)}
                </TableCell>
                <TableCell className="py-3 text-right text-base font-semibold tabular-nums">
                  {formatMoney(row.collected)}
                </TableCell>
                <TableCell className="py-3 text-right text-base tabular-nums text-muted-foreground">
                  {row.entries}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
