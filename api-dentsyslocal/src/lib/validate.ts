import { z } from "zod";
import { AppError } from "./http";

/**
 * Validate at every controller boundary. Throws AppError(400) so Express 5's
 * automatic async forwarding carries it to the error handler.
 *
 * DEVIATION from the express-backend skill, which returns
 * `error: z.flattenError(err).fieldErrors` (an object). CLAUDE.md's API
 * contract — which the frontend is built against and which outranks the skill —
 * specifies `error` as ALWAYS a string, so the field errors are flattened into
 * one readable sentence.
 *
 * The same detail is also returned as a `meta.fieldErrors` map, so a form with
 * ~20 inputs can highlight the offending ones without re-parsing that sentence:
 *
 *   { data: null,
 *     error: "firstname: Required; age: Expected number",
 *     meta: { fieldErrors: { firstname: "Required", age: "Expected number" } } }
 *
 * Form-level errors (a schema-wide .refine(), say) belong to no single field, so
 * they appear in the sentence only.
 */
export function validate<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;

  const flat = z.flattenError(parsed.error) as {
    formErrors: string[];
    fieldErrors: Record<string, string[] | undefined>;
  };

  const fieldErrors: Record<string, string> = {};
  for (const [field, errs] of Object.entries(flat.fieldErrors)) {
    if (errs && errs.length > 0) fieldErrors[field] = errs.join(", ");
  }

  const parts = [
    ...flat.formErrors,
    ...Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`),
  ];

  throw new AppError(
    400,
    parts.join("; ") || "Invalid request",
    Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined,
  );
}

export const PaginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export const IdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

/**
 * A wall-clock datetime, "YYYY-MM-DD HH:mm[:ss]" or with a "T" separator.
 *
 * Deliberately NOT z.iso.datetime(), which demands a UTC offset. The column is
 * a plain DATETIME, the server runs at +08:00, and the clinic is one building
 * in one timezone — round-tripping through UTC here would only create a chance
 * to shift an appointment by 8 hours.
 */
export const LocalDateTime = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/,
    "Expected a datetime like 2026-08-10 09:30",
  )
  .transform((s) => {
    const normalised = s.replace("T", " ");
    return normalised.length === 16 ? `${normalised}:00` : normalised;
  });

/** "YYYY-MM-DD". Nullable everywhere, because legacy zero-dates became NULL. */
export const DateOnly = z.iso.date();
