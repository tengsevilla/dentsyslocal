import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "../lib/db";
import {
  escapeLike,
  FT_MIN_TOKEN_SIZE,
  looksLikePhone,
  resolveSort,
  toFulltextQuery,
} from "../lib/utils";

export type Patient = {
  id: number;
  firstname: string | null;
  middlename: string | null;
  lastname: string | null;
  age: number | null;
  gender: string | null;
  address: string | null;
  contact: string | null;
  email: string | null;
  marital_status: string | null;
  birthdate: string | null;
  nickname: string | null;
  nationality: string | null;
  occupation: string | null;
  religion: string | null;
  address_tel: string | null;
  office_address: string | null;
  office_address_tel: string | null;
  referred_by: string | null;
  referred_by_mobile: string | null;
  guardian: string | null;
  guardian_mobile: string | null;
  photo_path: string | null;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

/** Columns a client may write. Anything else is ignored by construction. */
export const WRITABLE_COLUMNS = [
  "firstname",
  "middlename",
  "lastname",
  "age",
  "gender",
  "address",
  "contact",
  "email",
  "marital_status",
  "birthdate",
  "nickname",
  "nationality",
  "occupation",
  "religion",
  "address_tel",
  "office_address",
  "office_address_tel",
  "referred_by",
  "referred_by_mobile",
  "guardian",
  "guardian_mobile",
] as const;
export type WritableColumn = (typeof WRITABLE_COLUMNS)[number];

const LIST_COLUMNS = `id, firstname, middlename, lastname, age, gender, contact,
  email, marital_status, birthdate, photo_path, deleted_at, created_at`;

/**
 * ORDER BY cannot be parameterised — whitelist only.
 *
 * The default is `-created_at` (newest first), NOT `name`. Sorting by name
 * ascending puts 259 active junk rows ahead of the first real surname —
 * ".00 / 00", "0 / 0", "0° / 00" and similar placeholders left by the legacy
 * app — so the clinic's patients page would open on a screen of garbage.
 * Those rows are still there and still searchable; they just no longer lead.
 * `sort=name` remains available.
 */
const SORTS = {
  name: "lastname ASC, firstname ASC",
  "-name": "lastname DESC, firstname DESC",
  created_at: "created_at ASC",
  "-created_at": "created_at DESC",
  id: "id ASC",
  "-id": "id DESC",
} as const;
export const SORT_KEYS = Object.keys(SORTS) as (keyof typeof SORTS)[];

/**
 * Patient search — the hottest query in the app, across 14,497 rows.
 *
 * Three indexed paths, and never `LIKE '%term%'`, which would scan the whole
 * table:
 *
 *  1. digits            -> contact LIKE '0921%'  (idx_patients_contact, range)
 *  2. term >= 3 chars   -> MATCH ... AGAINST boolean mode  (ft_patients_name)
 *  3. term  < 3 chars   -> lastname LIKE 'Sy%'  (idx_patients_active_name, range)
 *
 * Path 3 exists because `innodb_ft_min_token_size` is 3 on this server, so one-
 * and two-character terms are INVISIBLE to the fulltext index. That is not
 * hypothetical — measured against the migrated data, 6 patients are surnamed
 * "Sy" and 83 "So", and every one of them would be unfindable by surname
 * without this path.
 *
 * Known limit of path 3: it matches surname only. A 1-2 character *first* name
 * prefix would need its own index on (deleted_at, firstname); at 3+ characters
 * the fulltext index already covers all three name columns.
 */
function buildSearch(search: string | undefined): { sql: string; params: unknown[] } {
  const term = search?.trim();
  if (!term) return { sql: "", params: [] };

  if (looksLikePhone(term)) {
    const digits = term.replace(/\D/g, "");
    if (digits.length > 0) {
      return {
        sql: " AND contact LIKE ? ESCAPE '\\\\'",
        params: [`${escapeLike(digits)}%`],
      };
    }
  }

  if (term.length >= FT_MIN_TOKEN_SIZE) {
    const ft = toFulltextQuery(term);
    if (ft) {
      return {
        sql: " AND MATCH(firstname, middlename, lastname) AGAINST (? IN BOOLEAN MODE)",
        params: [ft],
      };
    }
  }

  return {
    sql: " AND lastname LIKE ? ESCAPE '\\\\'",
    params: [`${escapeLike(term)}%`],
  };
}

export type ListParams = {
  search?: string | undefined;
  page: number;
  limit: number;
  sort?: string | undefined;
  includeDeleted: boolean;
};

export async function findAll(
  p: ListParams,
): Promise<{ rows: Partial<Patient>[]; total: number }> {
  const search = buildSearch(p.search);
  const where = `WHERE 1=1${p.includeDeleted ? "" : " AND deleted_at IS NULL"}${search.sql}`;
  const order = resolveSort(SORTS, p.sort, "-created_at");
  const offset = (p.page - 1) * p.limit;

  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${LIST_COLUMNS} FROM patients ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...search.params, p.limit, offset],
  );
  const [countRows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM patients ${where}`,
    search.params,
  );

  return {
    rows: rows as Partial<Patient>[],
    total: Number(countRows[0]?.total ?? 0),
  };
}

export async function findById(
  id: number,
  includeDeleted = false,
): Promise<Patient | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM patients WHERE id = ?${includeDeleted ? "" : " AND deleted_at IS NULL"}`,
    [id],
  );
  return (rows[0] as Patient) ?? null;
}

export async function exists(id: number): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 1 FROM patients WHERE id = ? AND deleted_at IS NULL",
    [id],
  );
  return rows.length > 0;
}

export async function create(data: Partial<Record<WritableColumn, unknown>>): Promise<number> {
  const cols = WRITABLE_COLUMNS.filter((c) => data[c] !== undefined);
  if (cols.length === 0) throw new Error("No writable fields supplied");
  const [result] = await db.query<ResultSetHeader>(
    `INSERT INTO patients (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    cols.map((c) => data[c]),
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
    `UPDATE patients SET ${cols.map((c) => `${c} = ?`).join(", ")}
     WHERE id = ? AND deleted_at IS NULL`,
    [...cols.map((c) => data[c]), id],
  );
  return result.affectedRows > 0;
}

export async function setPhotoPath(id: number, photoPath: string | null): Promise<void> {
  await db.query("UPDATE patients SET photo_path = ? WHERE id = ?", [photoPath, id]);
}

export async function softDelete(id: number): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE patients SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL",
    [id],
  );
  return result.affectedRows > 0;
}

export async function restore(id: number): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE patients SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL",
    [id],
  );
  return result.affectedRows > 0;
}
