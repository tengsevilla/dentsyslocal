"use client";

import { useState } from "react";
import { addMonths, format, startOfMonth, subMonths } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/common/PageHeader";
import { DayDialog } from "@/components/pages/calendar/DayDialog";
import { MonthGrid, monthGridRange } from "@/components/pages/calendar/MonthGrid";
import { useAppointments } from "@/hooks/api/useAppointments";
import { explainError } from "@/lib/errors";

export function CalendarPage() {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);

  const { gridStart, gridEnd, days } = monthGridRange(cursor);

  // The range covers the whole visible grid, not just the month, so the leading
  // and trailing days show their real counts instead of reading as empty.
  const { byDay, error, isLoading, mutate } = useAppointments(
    format(gridStart, "yyyy-MM-dd"),
    format(gridEnd, "yyyy-MM-dd"),
  );

  const selectedKey = selectedDay ? format(selectedDay, "yyyy-MM-dd") : null;

  return (
    <>
      <PageHeader
        title={format(cursor, "MMMM yyyy")}
        description={
          isLoading
            ? "Loading the appointments…"
            : "Tap any day to see who is booked in, or to book someone new."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="h-12 gap-1 px-4 text-base"
              onClick={() => setCursor((c) => subMonths(c, 1))}
            >
              <ChevronLeft className="size-5" aria-hidden />
              Month before
            </Button>
            <Button
              variant="outline"
              className="h-12 px-4 text-base"
              onClick={() => setCursor(startOfMonth(new Date()))}
            >
              This month
            </Button>
            <Button
              variant="outline"
              className="h-12 gap-1 px-4 text-base"
              onClick={() => setCursor((c) => addMonths(c, 1))}
            >
              Month after
              <ChevronRight className="size-5" aria-hidden />
            </Button>
          </div>
        }
      />

      {error ? (
        <p
          role="alert"
          className="m-4 rounded-lg border-2 border-destructive/40 bg-destructive/10 px-4 py-3 text-base text-destructive sm:m-6"
        >
          The appointments could not be loaded. {explainError(error)}
        </p>
      ) : null}

      <MonthGrid
        cursor={cursor}
        days={days}
        byDay={byDay}
        onSelectDay={setSelectedDay}
      />

      <DayDialog
        day={selectedDay}
        appointments={selectedKey ? (byDay.get(selectedKey) ?? []) : []}
        onClose={() => setSelectedDay(null)}
        onChanged={mutate}
      />
    </>
  );
}
