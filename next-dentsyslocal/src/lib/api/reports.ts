import { apiClient, queryString, type ApiResult } from "@/lib/api/apiClient";
import type { Money } from "@/lib/api/treatments";

/**
 * All four report shapes are verified against the live API.
 *
 * The common pattern: `data` is the row array and the aggregate totals ride in
 * `meta` alongside the echoed query, rather than being wrapped in an envelope
 * object. Money arrives as numbers here, but every value still goes through
 * `toAmount()` so a future mysql2 config change that hands back DECIMAL strings
 * cannot quietly turn a total into NaN.
 */

export type IncomeGroupBy = "day" | "month";

export type IncomeRow = {
  /** "2026-08-09" for groupBy=day, "2026-08" for groupBy=month. */
  period: string;
  entries: number;
  charged: Money;
  collected: Money;
};

export type IncomeMeta = {
  from: string;
  to: string;
  groupBy: IncomeGroupBy;
  totalCharged: Money;
  totalCollected: Money;
};

export function getIncomeReport(params: {
  from: string;
  to: string;
  groupBy: IncomeGroupBy;
}): Promise<ApiResult<IncomeRow[]>> {
  return apiClient<IncomeRow[]>(`/reports/income${queryString({ ...params })}`);
}

export type OutstandingRow = {
  patient_id: number;
  firstname: string | null;
  lastname: string | null;
  contact: string | null;
  outstanding: Money;
  charged: Money;
  paid: Money;
  last_treatment: string | null;
};

export async function getOutstandingReport(): Promise<OutstandingRow[]> {
  const { data } = await apiClient<OutstandingRow[]>("/reports/outstanding");
  return data;
}

export type NewPatientsRow = {
  period: string;
  count: number;
};

export function getNewPatientsReport(params: {
  from: string;
  to: string;
  groupBy?: IncomeGroupBy;
}): Promise<ApiResult<NewPatientsRow[]>> {
  return apiClient<NewPatientsRow[]>(
    `/reports/new-patients${queryString({ ...params })}`,
  );
}

export type StatementLine = {
  id: number;
  treatment: string | null;
  debit: Money;
  credit: Money;
  balance: Money;
  treatment_date: string | null;
};

export type PatientStatement = {
  patient: {
    id: number;
    firstname: string | null;
    middlename: string | null;
    lastname: string | null;
    contact: string | null;
    address: string | null;
  };
  lines: StatementLine[];
  totals: {
    entries: number;
    charged: Money;
    paid: Money;
    /** Sum of the per-row balances. */
    balanceFromLedger: Money;
    /** The balance the clinic last actually wrote down. */
    latestRecordedBalance: Money;
    first_treatment: string | null;
    last_treatment: string | null;
  };
};

export async function getPatientStatement(
  patientId: number | string,
): Promise<PatientStatement> {
  const { data } = await apiClient<PatientStatement>(
    `/patients/${patientId}/statement`,
  );
  return data;
}
