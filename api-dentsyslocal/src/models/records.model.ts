import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "../lib/db";

/**
 * The oral examination. ONE-TO-MANY against patients, deliberately — the legacy
 * app inserted on every save, so patient 12926 has 1,613 rows and the clinic
 * asked to keep that history. Never assume a single row per patient.
 *
 * Order by last_visit (the clinical date), NOT created_at: created_at on
 * migrated rows is the migration timestamp, because legacy `record` carried no
 * timestamps at all.
 *
 * Worth knowing before building UI on this: 16,430 of the 16,550 legacy rows
 * have a NULL oral_hyg. The table is 99.3% empty.
 */
export type PatientRecord = {
  id: number;
  patient_id: number;
  oral_hyg: string | null;
  tongue: string | null;
  lips: string | null;
  gingi: string | null;
  circ_deposit: string | null;
  muc_mem: string | null;
  recommendation: string | null;
  dent_oralex: number;
  dent_oralprop: number;
  dent_others: number;
  dent_lcc: number;
  dent_extract: number;
  last_visit: string | null;
  created_at: Date;
  updated_at: Date;
};

export const WRITABLE_COLUMNS = [
  "oral_hyg",
  "tongue",
  "lips",
  "gingi",
  "circ_deposit",
  "muc_mem",
  "recommendation",
  "dent_oralex",
  "dent_oralprop",
  "dent_others",
  "dent_lcc",
  "dent_extract",
  "last_visit",
] as const;
export type WritableColumn = (typeof WRITABLE_COLUMNS)[number];

export async function findByPatient(
  patientId: number,
  page: number,
  limit: number,
): Promise<{ rows: PatientRecord[]; total: number }> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM patient_records WHERE patient_id = ?
     ORDER BY last_visit DESC, id DESC LIMIT ? OFFSET ?`,
    [patientId, limit, (page - 1) * limit],
  );
  const [countRows] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM patient_records WHERE patient_id = ?",
    [patientId],
  );
  return {
    rows: rows as PatientRecord[],
    total: Number(countRows[0]?.total ?? 0),
  };
}

export async function findById(id: number): Promise<PatientRecord | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM patient_records WHERE id = ?",
    [id],
  );
  return (rows[0] as PatientRecord) ?? null;
}

export async function create(
  patientId: number,
  data: Partial<Record<WritableColumn, unknown>>,
): Promise<number> {
  const cols = WRITABLE_COLUMNS.filter((c) => data[c] !== undefined);
  const [result] = await db.query<ResultSetHeader>(
    `INSERT INTO patient_records (patient_id${cols.length ? ", " + cols.join(", ") : ""})
     VALUES (?${cols.map(() => ", ?").join("")})`,
    [patientId, ...cols.map((c) => data[c])],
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
    `UPDATE patient_records SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
    [...cols.map((c) => data[c]), id],
  );
  return result.affectedRows > 0;
}
