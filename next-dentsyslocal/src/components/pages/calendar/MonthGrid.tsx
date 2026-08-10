"use client";

import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { Appointment } from "@/lib/api/appointments";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function monthGridRange(cursor: Date) {
  const gridStart = startOfWeek(startOfMonth(cursor));
  const gridEnd = endOfWeek(endOfMonth(cursor));
  return {
    gridStart,
    gridEnd,
    days: eachDayOfInterval({ start: gridStart, end: gridEnd }),
  };
}

export function MonthGrid({
  cursor,
  days,
  byDay,
  onSelectDay,
}: {
  cursor: Date;
  days: Date[];
  byDay: Map<string, Appointment[]>;
  onSelectDay: (day: Date) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-7 border-b bg-card">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="px-2 py-2.5 text-center text-sm font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {day}
          </div>
        ))}
      </div>

      <div className="grid flex-1 auto-rows-fr grid-cols-7">
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          const appointments = byDay.get(key) ?? [];
          const outside = !isSameMonth(day, cursor);
          const count = appointments.length;

          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectDay(day)}
              className={cn(
                // min-h-24 keeps every cell a comfortable tap target on a tablet.
                "flex min-h-24 flex-col items-start gap-1 border-b border-r p-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground",
                outside && "bg-muted/40 text-muted-foreground",
              )}
              aria-label={
                count === 0
                  ? `${format(day, "d MMMM yyyy")}. Nobody booked. Tap to book someone in.`
                  : `${format(day, "d MMMM yyyy")}. ${count} ${count === 1 ? "person" : "people"} booked. Tap to see them.`
              }
            >
              <span
                className={cn(
                  "flex size-9 items-center justify-center rounded-full text-base tabular-nums",
                  isToday(day) &&
                    "bg-primary font-semibold text-primary-foreground",
                )}
              >
                {format(day, "d")}
              </span>

              {count > 0 ? (
                <>
                  <span className="rounded bg-secondary px-1.5 py-0.5 text-sm font-medium text-secondary-foreground">
                    {count} booked
                  </span>
                  <span className="hidden w-full truncate text-sm text-muted-foreground sm:block">
                    from {format(new Date(appointments[0].starts_at), "h:mm a")}
                  </span>
                </>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
