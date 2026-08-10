import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "../lib/db";
import type { FileKind } from "../lib/storage";

export type PatientFile = {
  id: number;
  patient_id: number;
  kind: FileKind;
  path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  thumb_path: string | null;
  uploaded_by: number | null;
  deleted_at: Date | null;
  created_at: Date;
};

/** The `path` columns are RELATIVE to STORAGE_ROOT. Never store an absolute path. */
export async function create(data: {
  patient_id: number;
  kind: FileKind;
  path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  thumb_path: string | null;
  uploaded_by: number | null;
}): Promise<number> {
  const [result] = await db.query<ResultSetHeader>(
    `INSERT INTO patient_files
       (patient_id, kind, path, original_name, mime_type, size_bytes, thumb_path, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.patient_id,
      data.kind,
      data.path,
      data.original_name,
      data.mime_type,
      data.size_bytes,
      data.thumb_path,
      data.uploaded_by,
    ],
  );
  return result.insertId;
}

export async function findById(id: number): Promise<PatientFile | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM patient_files WHERE id = ? AND deleted_at IS NULL",
    [id],
  );
  return (rows[0] as PatientFile) ?? null;
}

export async function findByPatient(
  patientId: number,
  kind?: FileKind,
): Promise<PatientFile[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, patient_id, kind, original_name, mime_type, size_bytes,
            thumb_path IS NOT NULL AS has_thumb, created_at
     FROM patient_files
     WHERE patient_id = ? AND deleted_at IS NULL${kind ? " AND kind = ?" : ""}
     ORDER BY created_at DESC`,
    kind ? [patientId, kind] : [patientId],
  );
  return rows as PatientFile[];
}

export async function softDelete(id: number): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE patient_files SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL",
    [id],
  );
  return result.affectedRows > 0;
}
