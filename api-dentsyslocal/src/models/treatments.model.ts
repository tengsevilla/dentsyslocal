import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "../lib/db";

/**
 * The treatment + payment ledger.
 *
 * debit/credit/balance are DECIMAL(10,2) and mysql2 returns them as STRINGS to
 * protect precision. Convert with toNumber() at the response edge; never let
 * money round-trip through a float by accident.
 *
 * `legacy_status` is migration reference material only — do not read it here or
 * anywhere in the app. `deleted_at` is the live soft-delete flag.
 */
export type Treatment = {
  id: number;
  patient_id: number;
  treatment: string | null;
  debit: string;
  credit: string;
  balance: string;
  treatment_date: string | null;
  created_by: number | null;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export const WRITABLE_COLUMNS = [
  "treatment",
  "debit",
  "credit",
  "balance",
  "treatment_date",
] as const;
export type WritableColumn = (typeof WRITABLE_COLUMNS)[number];

const SELECT_COLUMNS = `t.id, t.patient_id, t.treatment, t.debit, t.credit, t.balance,
  t.treatment_date, t.created_by, t.deleted_at, t.created_at, t.updated_at,
  u.name AS created_by_name`;

export async function findByPatient(
  patientId: number,
  page: number,
  limit: number,
): Promise<{ rows: RowDataPacket[]; total: number }> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM treatments t LEFT JOIN users u ON u.id = t.created_by
     WHERE t.patient_id = ? AND t.deleted_at IS NULL
     ORDER BY t.treatment_date DESC, t.id DESC LIMIT ? OFFSET ?`,
    [patientId, limit, (page - 1) * limit],
  );
  const [countRows] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM treatments WHERE patient_id = ? AND deleted_at IS NULL",
    [patientId],
  );
  return { rows, total: Number(countRows[0]?.total ?? 0) };
}

export async function findById(id: number): Promise<Treatment | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM treatments WHERE id = ? AND deleted_at IS NULL",
    [id],
  );
  return (rows[0] as Treatment) ?? null;
}

export async function create(
  patientId: number,
  createdBy: number | null,
  data: Partial<Record<WritableColumn, unknown>>,
): Promise<number> {
  const cols = WRITABLE_COLUMNS.filter((c) => data[c] !== undefined);
  const [result] = await db.query<ResultSetHeader>(
    `INSERT INTO treatments (patient_id, created_by${cols.length ? ", " + cols.join(", ") : ""})
     VALUES (?, ?${cols.map(() => ", ?").join("")})`,
    [patientId, createdBy, ...cols.map((c) => data[c])],
  );
  return result.insertId;
}

export async function update(
  id: number,
  data: Partial<Record<WritableColumn, unknown>>,
): Promise<boolean> {
  const cols = WRITABLE_COLUMNS.filter((c) => data[c] !== undefined);
  if (cols.length === 0) return false;
  const [result] = await db.query<ResultSetHeader>(
    `UPDATE treatments SET ${cols.map((c) => `${c} = ?`).join(", ")}
     WHERE id = ? AND deleted_at IS NULL`,
    [...cols.map((c) => data[c]), id],
  );
  return result.affectedRows > 0;
}

export async function softDelete(id: number): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE treatments SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL",
    [id],
  );
  return result.affectedRows > 0;
}
