import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, created, notFound, ok } from "../lib/http";
import { toNumber, totalPages } from "../lib/utils";
import { DateOnly, IdParamSchema, PaginationSchema, validate } from "../lib/validate";
import * as Patients from "../models/patients.model";
import * as Treatments from "../models/treatments.model";

/**
 * Money arrives as a number and is stored in DECIMAL(10,2). Capped at the
 * column's real limit so an over-long value is a clean 400 rather than a
 * truncation the clinic only notices when a report is wrong.
 */
const money = z.coerce.number().min(-99_999_999.99).max(99_999_999.99);

const TreatmentBodySchema = z.object({
  treatment: z.string().trim().max(9999).nullish(),
  debit: money.optional(),
  credit: money.optional(),
  balance: money.optional(),
  treatment_date: DateOnly.nullish(),
});

/** DECIMAL comes back from mysql2 as a string; expose numbers to the client. */
function shape(row: Record<string, unknown>): Record<string, unknown> {
  return {
    ...row,
    debit: toNumber(row.debit as string),
    credit: toNumber(row.credit as string),
    balance: toNumber(row.balance as string),
  };
}

export async function listByPatient(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const { page, limit } = validate(PaginationSchema, req.query);
  if (!(await Patients.exists(id))) throw notFound("Patient");

  const { rows, total } = await Treatments.findByPatient(id, page, limit);
  ok(res, rows.map(shape), {
    page,
    limit,
    total,
    totalPages: totalPages(total, limit),
  });
}

export async function create_(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const body = validate(TreatmentBodySchema, req.body);
  if (!(await Patients.exists(id))) throw notFound("Patient");

  const treatmentId = await Treatments.create(id, req.user?.sub ?? null, body);
  const row = await Treatments.findById(treatmentId);
  created(res, row ? shape(row as unknown as Record<string, unknown>) : null);
}

export async function update(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const body = validate(TreatmentBodySchema.partial(), req.body);
  if (Object.keys(body).length === 0) throw new AppError(400, "No fields to update");

  if (!(await Treatments.findById(id))) throw notFound("Treatment");
  await Treatments.update(id, body);
  const row = await Treatments.findById(id);
  ok(res, row ? shape(row as unknown as Record<string, unknown>) : null);
}

export async function softDelete(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  if (!(await Treatments.softDelete(id))) throw notFound("Treatment");
  ok(res, { id, deleted: true });
}
