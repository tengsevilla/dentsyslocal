import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, created, notFound, ok } from "../lib/http";
import { totalPages } from "../lib/utils";
import { DateOnly, IdParamSchema, PaginationSchema, validate } from "../lib/validate";
import * as Patients from "../models/patients.model";
import * as Records from "../models/records.model";

const finding = z.string().trim().max(45).nullish();
const flag = z.coerce.number().int().min(0).max(1);

const RecordBodySchema = z.object({
  oral_hyg: finding,
  tongue: finding,
  lips: finding,
  gingi: finding,
  circ_deposit: finding,
  muc_mem: finding,
  recommendation: z.string().trim().max(9999).nullish(),
  dent_oralex: flag.optional(),
  dent_oralprop: flag.optional(),
  dent_others: flag.optional(),
  dent_lcc: flag.optional(),
  dent_extract: flag.optional(),
  last_visit: DateOnly.nullish(),
});

export async function listByPatient(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const { page, limit } = validate(PaginationSchema, req.query);
  if (!(await Patients.exists(id))) throw notFound("Patient");

  const { rows, total } = await Records.findByPatient(id, page, limit);
  ok(res, rows, { page, limit, total, totalPages: totalPages(total, limit) });
}

export async function create_(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const body = validate(RecordBodySchema, req.body);
  if (!(await Patients.exists(id))) throw notFound("Patient");

  const recordId = await Records.create(id, body);
  created(res, await Records.findById(recordId));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const body = validate(RecordBodySchema.partial(), req.body);
  if (Object.keys(body).length === 0) throw new AppError(400, "No fields to update");

  const existing = await Records.findById(id);
  if (!existing) throw notFound("Record");

  await Records.update(id, body);
  ok(res, await Records.findById(id));
}
