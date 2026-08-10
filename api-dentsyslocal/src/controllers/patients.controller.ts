import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, created, notFound, ok } from "../lib/http";
import { totalPages } from "../lib/utils";
import { DateOnly, IdParamSchema, PaginationSchema, validate } from "../lib/validate";
import * as Patients from "../models/patients.model";

const ListQuerySchema = PaginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  sort: z.enum(Patients.SORT_KEYS as [string, ...string[]]).optional(),
  // Soft-deleted patients are hidden unless explicitly asked for.
  includeDeleted: z
    .enum(["0", "1"])
    .default("0")
    .transform((v) => v === "1"),
});

const text = (max: number) => z.string().trim().max(max).nullish();

const PatientBodySchema = z.object({
  firstname: text(45),
  middlename: text(45),
  lastname: text(45),
  age: z.coerce.number().int().min(0).max(200).nullish(),
  gender: text(45),
  address: text(120),
  contact: text(15),
  email: text(120),
  marital_status: text(45),
  birthdate: DateOnly.nullish(),
  nickname: text(64),
  nationality: text(64),
  occupation: text(64),
  religion: text(64),
  address_tel: text(64),
  office_address: text(64),
  office_address_tel: text(64),
  referred_by: text(64),
  referred_by_mobile: text(64),
  guardian: text(64),
  guardian_mobile: text(64),
});

// A new patient needs at least a name to be findable at all.
const CreateSchema = PatientBodySchema.refine(
  (d) => Boolean(d.firstname?.trim()) || Boolean(d.lastname?.trim()),
  { error: "A first name or last name is required" },
);
const UpdateSchema = PatientBodySchema.partial();

export async function list(req: Request, res: Response): Promise<void> {
  const q = validate(ListQuerySchema, req.query);
  const { rows, total } = await Patients.findAll({
    search: q.search,
    page: q.page,
    limit: q.limit,
    sort: q.sort,
    includeDeleted: q.includeDeleted,
  });
  ok(res, rows, {
    page: q.page,
    limit: q.limit,
    total,
    totalPages: totalPages(total, q.limit),
  });
}

export async function getOne(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const patient = await Patients.findById(id);
  if (!patient) throw notFound("Patient");
  ok(res, patient);
}

export async function create_(req: Request, res: Response): Promise<void> {
  const body = validate(CreateSchema, req.body);
  const id = await Patients.create(body);
  const patient = await Patients.findById(id);
  created(res, patient);
}

export async function update(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const body = validate(UpdateSchema, req.body);
  if (Object.keys(body).length === 0) throw new AppError(400, "No fields to update");

  const changed = await Patients.update(id, body);
  if (!changed && !(await Patients.exists(id))) throw notFound("Patient");
  ok(res, await Patients.findById(id));
}

export async function softDelete(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  if (!(await Patients.softDelete(id))) throw notFound("Patient");
  ok(res, { id, deleted: true });
}

export async function restore(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  if (!(await Patients.restore(id))) {
    throw notFound("Deleted patient");
  }
  ok(res, await Patients.findById(id));
}
