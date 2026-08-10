import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "../lib/db";

export const APPOINTMENT_STATUSES = [
  "booked",
  "completed",
  "cancelled",
  "no_show",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

const SELECT_COLUMNS = `a.id, a.patient_id, a.starts_at, a.note, a.status, a.created_by,
  a.created_at, a.updated_at,
  p.firstname AS patient_firstname, p.lastname AS patient_lastname,
  p.contact AS patient_contact`;

/**
 * Calendar read. `from`/`to` is a half-open range [from, to) so a caller can
 * pass midnight-to-midnight without double counting the boundary appointment.
 * Uses idx_appointments_starts_at as a range scan.
 */
export async function findInRange(
  from: string,
  to: string,
  page: number,
  limit: number,
): Promise<{ rows: RowDataPacket[]; total: number }> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM appointments a JOIN patients p ON p.id = a.patient_id
     WHERE a.starts_at >= ? AND a.starts_at < ?
     ORDER BY a.starts_at ASC LIMIT ? OFFSET ?`,
    [from, to, limit, (page - 1) * limit],
  );
  const [countRows] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM appointments WHERE starts_at >= ? AND starts_at < ?",
    [from, to],
  );
  return { rows, total: Number(countRows[0]?.total ?? 0) };
}

export async function findById(id: number): Promise<RowDataPacket | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?`,
    [id],
  );
  return rows[0] ?? null;
}

export async function create(data: {
  patient_id: number;
  starts_at: string;
  note?: string | null;
  status?: AppointmentStatus;
  created_by: number | null;
}): Promise<number> {
  const [result] = await db.query<ResultSetHeader>(
    `INSERT INTO appointments (patient_id, starts_at, note, status, created_by)
     VALUES (?, ?, ?, ?, ?)`,
    [
      data.patient_id,
      data.starts_at,
      data.note ?? null,
      data.status ?? "booked",
      data.created_by,
    ],
  );
  return result.insertId;
}

const UPDATABLE = ["starts_at", "note", "status"] as const;

export async function update(
  id: number,
  data: Partial<Record<(typeof UPDATABLE)[number], unknown>>,
): Promise<boolean> {
  const cols = UPDATABLE.filter((c) => data[c] !== undefined);
  if (cols.length === 0) return false;
  const [result] = await db.query<ResultSetHeader>(
    `UPDATE appointments SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
    [...cols.map((c) => data[c]), id],
  );
  return result.affectedRows > 0;
}

/**
 * Appointments are hard-deleted: the row carries no patient health information
 * beyond the link, and the calendar has an explicit 'cancelled' status for the
 * case where the clinic wants to keep the slot visible.
 */
export async function remove(id: number): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>("DELETE FROM appointments WHERE id = ?", [
    id,
  ]);
  return result.affectedRows > 0;
}
