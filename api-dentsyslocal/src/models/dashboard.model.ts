import type { RowDataPacket } from "mysql2";
import { db } from "../lib/db";

/** Overview page: today's appointments, today's income, active patients, recent ledger. */
export async function summary(): Promise<{
  todaysAppointments: RowDataPacket[];
  todaysIncome: RowDataPacket | null;
  activePatients: number;
  recentTreatments: RowDataPacket[];
}> {
  const [todaysAppointments] = await db.query<RowDataPacket[]>(
    `SELECT a.id, a.starts_at, a.note, a.status,
            p.id AS patient_id, p.firstname, p.lastname, p.contact
     FROM appointments a JOIN patients p ON p.id = a.patient_id
     WHERE a.starts_at >= CURDATE() AND a.starts_at < CURDATE() + INTERVAL 1 DAY
     ORDER BY a.starts_at ASC`,
  );

  const [incomeRows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS entries, COALESCE(SUM(debit),0) AS charged,
            COALESCE(SUM(credit),0) AS collected
     FROM treatments WHERE deleted_at IS NULL AND treatment_date = CURDATE()`,
  );

  const [patientRows] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM patients WHERE deleted_at IS NULL",
  );

  const [recentTreatments] = await db.query<RowDataPacket[]>(
    `SELECT t.id, t.treatment, t.debit, t.credit, t.balance, t.treatment_date,
            p.id AS patient_id, p.firstname, p.lastname
     FROM treatments t JOIN patients p ON p.id = t.patient_id
     WHERE t.deleted_at IS NULL
     ORDER BY t.treatment_date DESC, t.id DESC LIMIT 10`,
  );

  return {
    todaysAppointments,
    todaysIncome: incomeRows[0] ?? null,
    activePatients: Number(patientRows[0]?.total ?? 0),
    recentTreatments,
  };
}
