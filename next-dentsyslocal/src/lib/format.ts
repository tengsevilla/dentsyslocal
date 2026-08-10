import type { Money } from "@/lib/api/treatments";
import { toAmount } from "@/lib/api/treatments";

type NamedParts = {
  firstname?: string | null;
  middlename?: string | null;
  lastname?: string | null;
};

/**
 * 609 patients have accented names (Lepaña, Daños, Acuña). Nothing here
 * normalizes, strips or transliterates — the strings pass through untouched.
 */
export function formatPatientName(p: NamedParts): string {
  const last = p.lastname?.trim();
  const first = p.firstname?.trim();
  const middle = p.middlename?.trim();
  const given = [first, middle].filter(Boolean).join(" ");
  if (last && given) return `${last}, ${given}`;
  return last || given || "Unnamed patient";
}

export function initials(p: NamedParts): string {
  const chars = [p.firstname?.trim()?.[0], p.lastname?.trim()?.[0]]
    .filter(Boolean)
    .join("");
  return chars.toUpperCase() || "?";
}

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  year: "numeric",
  month: "short",
  day: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("en-PH", {
  hour: "numeric",
  minute: "2-digit",
});

/** Legacy zero-dates migrated to NULL, so blank is a normal, expected value. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return dateFormatter.format(d);
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return timeFormatter.format(d);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${dateFormatter.format(d)}, ${timeFormatter.format(d)}`;
}

/** ASSUMPTION: the clinic bills in Philippine pesos. */
const moneyFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
});

export function formatMoney(value: Money | null | undefined): string {
  return moneyFormatter.format(toAmount(value));
}

/** `<input type="date">` needs bare yyyy-mm-dd, in local time, not an ISO UTC stamp. */
export function toDateInput(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const month = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

/** `<input type="datetime-local">` value, local time. */
export function toDateTimeInput(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const hours = `${d.getHours()}`.padStart(2, "0");
  const minutes = `${d.getMinutes()}`.padStart(2, "0");
  return `${toDateInput(d)}T${hours}:${minutes}`;
}
