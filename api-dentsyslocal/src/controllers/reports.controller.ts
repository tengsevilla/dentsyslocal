import type { Request, Response } from "express";
import { z } from "zod";
import { notFound, ok } from "../lib/http";
import { toNumber, totalPages } from "../lib/utils";
import { DateOnly, IdParamSchema, PaginationSchema, validate } from "../lib/validate";
import * as Patients from "../models/patients.model";
import * as Reports from "../models/reports.model";

const RangeSchema = z
  .object({ from: DateOnly, to: DateOnly })
  .refine((r) => r.from <= r.to, { error: "`from` must not be after `to`" });

const IncomeSchema = RangeSchema.safeExtend({
  groupBy: z.enum(["day", "month"]).default("day"),
});

export async function income(req: Request, res: Response): Promise<void> {
  const q = validate(IncomeSchema, req.query);
  const rows = await Reports.income(q.from, q.to, q.groupBy);

  const series = rows.map((r) => ({
    period: r.period as string,
    entries: Number(r.entries),
    charged: toNumber(r.charged as string),
    collected: toNumber(r.collected as string),
  }));

  ok(res, series, {
    from: q.from,
    to: q.to,
    groupBy: q.groupBy,
    totalCharged: series.reduce((s, r) => s + r.charged, 0),
    totalCollected: series.reduce((s, r) => s + r.collected, 0),
  });
}

export async function outstanding(req: Request, res: Response): Promise<void> {
  const { page, limit } = validate(PaginationSchema, req.query);
  const { rows, total } = await Reports.outstanding(page, limit);

  ok(
    res,
    rows.map((r) => ({
      patient_id: r.patient_id as number,
      firstname: r.firstname as string | null,
      lastname: r.lastname as string | null,
      contact: r.contact as string | null,
      outstanding: toNumber(r.outstanding as string),
      charged: toNumber(r.charged as string),
      paid: toNumber(r.paid as string),
      last_treatment: r.last_treatment as string | null,
    })),
    {
      page,
      limit,
      total,
      totalPages: totalPages(total, limit),
      // The legacy ledger supports more than one reading of "outstanding" —
      // see the note on Reports.outstanding(). Named here so the UI can label
      // the column honestly rather than implying a single audited figure.
      basis: "latest recorded balance per patient",
    },
  );
}

export async function newPatients(req: Request, res: Response): Promise<void> {
  const q = validate(RangeSchema, req.query);
  const rows = await Reports.newPatients(q.from, q.to);
  const series = rows.map((r) => ({
    period: r.period as string,
    count: Number(r.count),
  }));
  ok(res, series, {
    from: q.from,
    to: q.to,
    groupBy: "month",
    total: series.reduce((s, r) => s + r.count, 0),
  });
}

export async function statement(req: Request, res: Response): Promise<void> {
  const { id } = validate(IdParamSchema, req.params);
  const patient = await Patients.findById(id);
  if (!patient) throw notFound("Patient");

  const { lines, totals } = await Reports.statement(id);
  const charged = toNumber(totals?.charged as string);
  const paid = toNumber(totals?.paid as string);
  const lastBalance = lines.length ? toNumber(lines[lines.length - 1]?.balance as string) : 0;

  ok(res, {
    patient: {
      id: patient.id,
      firstname: patient.firstname,
      middlename: patient.middlename,
      lastname: patient.lastname,
      contact: patient.contact,
      address: patient.address,
    },
    lines: lines.map((l) => ({
      id: l.id as number,
      treatment: l.treatment as string | null,
      debit: toNumber(l.debit as string),
      credit: toNumber(l.credit as string),
      balance: toNumber(l.balance as string),
      treatment_date: l.treatment_date as string | null,
    })),
    totals: {
      entries: Number(totals?.entries ?? 0),
      charged,
      paid,
      // Both readings, because they disagree across the legacy data and the
      // clinic has not yet confirmed which one it means.
      balanceFromLedger: charged - paid,
      latestRecordedBalance: lastBalance,
      first_treatment: (totals?.first_treatment as string | null) ?? null,
      last_treatment: (totals?.last_treatment as string | null) ?? null,
    },
  });
}
