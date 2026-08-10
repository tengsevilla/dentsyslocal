import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, created, notFound, ok } from "../lib/http";
import { totalPages } from "../lib/utils";
import {
  DateOnly,
  IdParamSchema,
  LocalDateTime,
  PaginationSchema,
  validate,
} from "../lib/validate";
import * as Appointments from "../models/appointments.model";
import * as Patients from "../models/patients.model";

const RangeSchema = PaginationSchema.extend({
  from: DateOnly,
  to: DateOnly,
}).refine((r) => r.from <= r.to, { error: "`from` must not be after `to`" });

const CreateSchema = z.object({
  patient_id: z.coerce.number().int().positive(),
  starts_at: LocalDateTime,
  note: z.string().trim().max(255).nullish(),
  status: z.enum(Appointments.APPOINTMENT_STATUSES).optional(),
});

const UpdateSchema = z.object({
  starts_at: LocalDateTime.optional(),
  note: z.string().trim().max(255).nullish(),
  status: z.enum(Appointments.APPOINTMENT_STATUSES).optional(),
});

export async function list(req: Request, res: Response): Promise<void> {
  const q = validate(RangeSchema, req.query);
  // `to` is inclusive for the caller, so extend to the end of that day.
  const { rows, total } = await Appointments.findInRange(
    `${q.from} 00:00:00`,
    `${q.to} 23:59:59`,
    q.page,
    q.limit,
  );
  ok(res, rows, {
    page: q.page,
    limit: q.limit,
    total,
    totalPages: totalPages(total, q.limit),
  });
}

export async function create_(req: Request, res: Response): Promise<void> {
  const body = validate(CreateSchema, req.body);
  if (!(await Patients.exists(body.patient_id))) throw notFound("Patient");

  const id = await Appointments.create({
    patient_id: body.patient_id,
    starts_at: body.starts_at,
    note: body.note ?? null,
    ...(body.status ? { status: body.status } : {}),
    created_by: req.user?.sub ?? null,
  });
  created(res, await Appointments.findById(id));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const body = validate(UpdateSchema, req.body);
  if (Object.keys(body).length === 0) throw new AppError(400, "No fields to update");

  if (!(await Appointments.findById(id))) throw notFound("Appointment");
  await Appointments.update(id, body);
  ok(res, await Appointments.findById(id));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  if (!(await Appointments.remove(id))) throw notFound("Appointment");
  ok(res, { id, deleted: true });
}
