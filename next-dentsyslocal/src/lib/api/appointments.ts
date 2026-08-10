import { apiClient, queryString, type ApiResult } from "@/lib/api/apiClient";

export type AppointmentStatus = "booked" | "completed" | "cancelled" | "no_show";

/**
 * `patient_firstname` / `patient_lastname` are not columns on `appointments` —
 * they come from the join the calendar needs to render a name without an N+1
 * fetch per day. Optional so a bare row still type-checks.
 */
export type Appointment = {
  id: number;
  patient_id: number;
  starts_at: string;
  note: string | null;
  status: AppointmentStatus;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  patient_firstname?: string | null;
  patient_lastname?: string | null;
};

export type AppointmentInput = {
  patient_id: number;
  starts_at: string;
  note?: string | null;
  status?: AppointmentStatus;
};

export function listAppointments(range: {
  from: string;
  to: string;
}): Promise<ApiResult<Appointment[]>> {
  return apiClient<Appointment[]>(`/appointments${queryString({ ...range })}`);
}

export async function createAppointment(
  input: AppointmentInput,
): Promise<Appointment> {
  const { data } = await apiClient<Appointment>("/appointments", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data;
}

export async function updateAppointment(
  id: number | string,
  input: Partial<AppointmentInput>,
): Promise<Appointment> {
  const { data } = await apiClient<Appointment>(`/appointments/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return data;
}

export async function deleteAppointment(id: number | string): Promise<void> {
  await apiClient(`/appointments/${id}`, { method: "DELETE" });
}
