import type { RowDataPacket } from "mysql2";
import { db } from "../lib/db";

/**
 * Income over a date range.
 *
 * `collected` (SUM(credit)) is the money actually taken; `charged`
 * (SUM(debit)) is what was billed. They are equal on 6,296 of the 6,458 live
 * ledger rows — the clinic records payment as settled on the spot — so both are
 * returned rather than picking one and calling it "income".
 *
 * groupBy is a closed set mapped to a literal here; it never reaches SQL as
 * caller-supplied text.
 */
export async function income(
  from: string,
  to: string,
  groupBy: "day" | "month",
): Promise<RowDataPacket[]> {
  const period =
    groupBy === "day"
      ? "DATE_FORMAT(treatment_date, '%Y-%m-%d')"
      : "DATE_FORMAT(treatment_date, '%Y-%m')";
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${period} AS period,
            COUNT(*)     AS entries,
            SUM(debit)   AS charged,
            SUM(credit)  AS collected
     FROM treatments
     WHERE deleted_at IS NULL AND treatment_date >= ? AND treatment_date <= ?
     GROUP BY period ORDER BY period ASC`,
    [from, to],
  );
  return rows;
}

/**
 * Patients who still owe money.
 *
 * ---------------------------------------------------------------------------
 * NEEDS CLIENT CONFIRMATION BEFORE GO-LIVE. The legacy ledger supports three
 * different answers and they disagree on 117 patients:
 *
 *   SUM(debit) - SUM(credit) > 0        ->  85 patients
 *   latest row's balance     > 0        ->  62 patients   <-- implemented
 *   SUM(balance)             > 0        -> 125 patients   <-- definitely wrong
 *
 * SUM(balance) is wrong outright: `balance` is a per-row RUNNING total, so
 * summing it double counts (patient 4641 owes 30,000 but sums to 70,000).
 *
 * debit is unreliable: patient 5068 has a single row with debit 0, credit
 * 30,000 and balance 30,000 — a payment recorded with no matching charge. The
 * staff clearly maintained `balance` as "what they still owe" and often left
 * debit empty, so the latest balance is the closest thing to clinic intent.
 * Overall SUM(debit) - SUM(credit) is NEGATIVE (-169,160), which on its own
 * shows debit cannot be trusted as the billed total.
 *
 * charged/paid are returned alongside so any of the three can be reconciled
 * from the response without another query.
 * ---------------------------------------------------------------------------
 */
export async function outstanding(
  page: number,
  limit: number,
): Promise<{ rows: RowDataPacket[]; total: number }> {
  const base = `
    WITH latest AS (
      SELECT patient_id, balance,
             ROW_NUMBER() OVER (PARTITION BY patient_id
                                ORDER BY treatment_date DESC, id DESC) AS rn
      FROM treatments WHERE deleted_at IS NULL
    ), totals AS (
      SELECT patient_id, SUM(debit) AS charged, SUM(credit) AS paid,
             MAX(treatment_date) AS last_treatment
      FROM treatments WHERE deleted_at IS NULL GROUP BY patient_id
    )
    SELECT p.id AS patient_id, p.firstname, p.lastname, p.contact,
           l.balance AS outstanding, t.charged, t.paid, t.last_treatment
    FROM latest l
    JOIN totals   t ON t.patient_id = l.patient_id
    JOIN patients p ON p.id = l.patient_id
    WHERE l.rn = 1 AND l.balance > 0 AND p.deleted_at IS NULL`;

  const [rows] = await db.query<RowDataPacket[]>(
    `${base} ORDER BY l.balance DESC LIMIT ? OFFSET ?`,
    [limit, (page - 1) * limit],
  );
  const [countRows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM (${base}) x`,
  );
  return { rows, total: Number(countRows[0]?.total ?? 0) };
}

/**
 * New patients over time, bucketed by MONTH.
 *
 * Monthly rather than daily because the clinic's data spans 2010-2026; a daily
 * series would be ~6,000 mostly-empty buckets for the default range.
 */
export async function newPatients(from: string, to: string): Promise<RowDataPacket[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(created_at, '%Y-%m') AS period, COUNT(*) AS count
     FROM patients
     WHERE deleted_at IS NULL AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
     GROUP BY period ORDER BY period ASC`,
    [from, to],
  );
  return rows;
}

/** Full ledger for one patient, plus totals. Used by the printable statement. */
export async function statement(patientId: number): Promise<{
  lines: RowDataPacket[];
  totals: RowDataPacket | null;
}> {
  const [lines] = await db.query<RowDataPacket[]>(
    `SELECT id, treatment, debit, credit, balance, treatment_date
     FROM treatments WHERE patient_id = ? AND deleted_at IS NULL
     ORDER BY treatment_date ASC, id ASC`,
    [patientId],
  );
  const [totalRows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS entries, SUM(debit) AS charged, SUM(credit) AS paid,
            MIN(treatment_date) AS first_treatment, MAX(treatment_date) AS last_treatment
     FROM treatments WHERE patient_id = ? AND deleted_at IS NULL`,
    [patientId],
  );
  return { lines, totals: totalRows[0] ?? null };
}
