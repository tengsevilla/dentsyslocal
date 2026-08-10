import { apiClient } from "@/lib/api/apiClient";
import type { Appointment } from "@/lib/api/appointments";
import type { Money } from "@/lib/api/treatments";

/**
 * Verified against the live API, not guessed.
 *
 * Note the case split: entity rows keep their snake_case column names, but
 * hand-built response objects like this one are camelCase. `todaysIncome` is an
 * object rather than a scalar — it carries the charged/collected split, which
 * matters because they diverge on the 3% of ledger rows that carry a balance.
 */
export type DashboardTreatment = {
  id: number;
  patient_id: number;
  treatment: string | null;
  debit: Money;
  credit: Money;
  balance: Money;
  treatment_date: string | null;
  firstname: string | null;
  lastname: string | null;
};

export type Dashboard = {
  todaysAppointments: Appointment[];
  todaysIncome: {
    entries: number;
    charged: Money;
    collected: Money;
  };
  activePatients: number;
  recentTreatments: DashboardTreatment[];
};

export async function getDashboard(): Promise<Dashboard> {
  const { data } = await apiClient<Dashboard>("/dashboard");
  return data;
}
