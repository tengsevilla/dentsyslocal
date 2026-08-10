import type { Request, Response } from "express";
import { ok } from "../lib/http";
import { toNumber } from "../lib/utils";
import * as Dashboard from "../models/dashboard.model";

export async function get(_req: Request, res: Response): Promise<void> {
  const s = await Dashboard.summary();

  ok(res, {
    todaysAppointments: s.todaysAppointments,
    todaysIncome: {
      entries: Number(s.todaysIncome?.entries ?? 0),
      charged: toNumber(s.todaysIncome?.charged as string),
      collected: toNumber(s.todaysIncome?.collected as string),
    },
    activePatients: s.activePatients,
    recentTreatments: s.recentTreatments.map((t) => ({
      ...t,
      debit: toNumber(t.debit as string),
      credit: toNumber(t.credit as string),
      balance: toNumber(t.balance as string),
    })),
  });
}
