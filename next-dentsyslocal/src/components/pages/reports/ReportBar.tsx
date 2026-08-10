/**
 * A one-cell bar so a column of numbers reads as a shape at a glance.
 * Deliberately CSS rather than a charting library — four small reports do not
 * justify the bundle on a tablet over clinic wifi.
 */
export function ReportBar({
  value,
  max,
  series = 1,
}: {
  value: number;
  max: number;
  /** Which of the five theme chart colours to use. */
  series?: 1 | 2 | 3 | 4 | 5;
}) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  const colour = [
    "var(--chart-1)",
    "var(--chart-2)",
    "var(--chart-3)",
    "var(--chart-4)",
    "var(--chart-5)",
  ][series - 1];

  return (
    <div className="h-2.5 w-full rounded-full bg-muted" aria-hidden>
      <div
        className="h-full rounded-full"
        style={{ width: `${pct}%`, backgroundColor: colour }}
      />
    </div>
  );
}
