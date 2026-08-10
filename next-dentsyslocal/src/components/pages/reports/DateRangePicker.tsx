"use client";

import { endOfMonth, endOfYear, format, startOfMonth, startOfYear, subMonths } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type DateRange = { from: string; to: string };

/** Smart default: the current month, which is what staff want nine times in ten. */
export function defaultRange(): DateRange {
  const now = new Date();
  return {
    from: format(startOfMonth(now), "yyyy-MM-dd"),
    to: format(endOfMonth(now), "yyyy-MM-dd"),
  };
}

const PRESETS: { label: string; build: () => DateRange }[] = [
  { label: "This month", build: defaultRange },
  {
    label: "Last month",
    build: () => {
      const previous = subMonths(new Date(), 1);
      return {
        from: format(startOfMonth(previous), "yyyy-MM-dd"),
        to: format(endOfMonth(previous), "yyyy-MM-dd"),
      };
    },
  },
  {
    label: "This year",
    build: () => {
      const now = new Date();
      return {
        from: format(startOfYear(now), "yyyy-MM-dd"),
        to: format(endOfYear(now), "yyyy-MM-dd"),
      };
    },
  },
];

export function DateRangePicker({
  range,
  onChange,
}: {
  range: DateRange;
  onChange: (range: DateRange) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
      <div>
        <Label htmlFor="range-from" className="text-base font-medium">
          From this date
        </Label>
        <Input
          id="range-from"
          type="date"
          value={range.from}
          max={range.to}
          onChange={(e) => onChange({ ...range, from: e.target.value })}
          className="mt-1.5 h-12 w-48 text-base"
        />
      </div>
      <div>
        <Label htmlFor="range-to" className="text-base font-medium">
          To this date
        </Label>
        <Input
          id="range-to"
          type="date"
          value={range.to}
          min={range.from}
          onChange={(e) => onChange({ ...range, to: e.target.value })}
          className="mt-1.5 h-12 w-48 text-base"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.label}
            variant="outline"
            className="h-12 px-4 text-base"
            onClick={() => onChange(preset.build())}
          >
            {preset.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
