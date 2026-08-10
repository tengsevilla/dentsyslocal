import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";

/**
 * Builds a real `dentsyslocal_test` database from db/init/01-schema.sql before
 * the suite runs, and tears it down afterwards.
 *
 * A real database rather than a mocked lib/db.ts, which the skill also allows:
 * the bugs worth catching here are in SQL. A mocked pool would have happily
 * returned green while the zero-date conversion silently nulled all 14,497
 * birthdates during the Phase 1 migration.
 *
 * The production database is never touched — vitest.config.ts pins DB_NAME to
 * dentsyslocal_test and STORAGE_ROOT to a throwaway directory.
 */

const TEST_DB = "dentsyslocal_test";
const STORAGE_ROOT = path.resolve(__dirname, "..", ".tmp-test-storage");
const SCHEMA_FILE = path.resolve(
  __dirname,
  "..",
  "..",
  "db",
  "init",
  "01-schema.sql",
);

export const TEST_PASSWORD = "test-password";

function connectionConfig(database?: string) {
  return {
    host: process.env.DB_HOST ?? "127.0.0.1",
    port: Number(process.env.DB_PORT ?? 3307),
    user: process.env.DB_USER ?? "rootdev",
    password: process.env.DB_PASSWORD ?? "rootdev",
    multipleStatements: true,
    ...(database ? { database } : {}),
  };
}

export async function setup(): Promise<void> {
  fs.rmSync(STORAGE_ROOT, { recursive: true, force: true });
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });

  const root = await mysql.createConnection(connectionConfig());
  await root.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  await root.query(
    `CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );
  await root.end();

  // Reuse the real schema file so the tests cannot drift from what ships.
  // Strip its CREATE DATABASE / USE so it applies to the test database instead.
  const schema = fs
    .readFileSync(SCHEMA_FILE, "utf8")
    .replace(/CREATE DATABASE[\s\S]*?;/i, "")
    .replace(/USE\s+`?dentsyslocal`?\s*;/i, "");

  const conn = await mysql.createConnection(connectionConfig(TEST_DB));
  await conn.query(schema);
  await seed(conn);
  await conn.end();
}

async function seed(conn: mysql.Connection): Promise<void> {
  const hash = await bcrypt.hash(TEST_PASSWORD, 10);
  await conn.query(
    `INSERT INTO users (id, username, password_hash, name, email, is_active)
     VALUES (1, 'testdoc', ?, 'Test Doctor', 'test@example.invalid', 1),
            (2, 'inactive', ?, 'Inactive User', NULL, 0)`,
    [hash, hash],
  );

  // Names chosen to exercise the three search paths: a normal surname, an
  // accented one, and a two-character one that the FULLTEXT index cannot see.
  await conn.query(
    `INSERT INTO patients (id, firstname, middlename, lastname, gender, contact, marital_status, birthdate, created_at)
     VALUES
       (100, 'Maria',  'Santos',  'Dela Cruz', 'Female', '09171234567', 'Married', '1985-03-12', '2024-01-15 09:00:00'),
       (101, 'Jose',   'Reyes',   'Bautista',  'Male',   '09181234567', 'Single',  '1990-07-04', '2024-02-20 09:00:00'),
       (102, 'Ana',    'Acuña',   'Bagallon',  'Female', '09191234567', 'Single',  NULL,         '2024-03-05 09:00:00'),
       (103, 'Helen',  NULL,      'Sy',        'Female', '09201234567', 'Widowed', NULL,         '2025-01-10 09:00:00'),
       (104, 'Deleted','Person',  'Ghost',     'Male',   '09211234567', NULL,      NULL,         '2025-02-11 09:00:00')`,
  );
  await conn.query("UPDATE patients SET deleted_at = NOW() WHERE id = 104");

  // Ledger with arithmetic the income report test can verify by hand.
  await conn.query(
    `INSERT INTO treatments (id, patient_id, treatment, debit, credit, balance, treatment_date, created_by, deleted_at)
     VALUES
       (1, 100, 'Cleaning',   1500.00, 1500.00,    0.00, '2026-03-01', 1, NULL),
       (2, 100, 'Filling',    2500.00, 1000.00, 1500.00, '2026-03-01', 1, NULL),
       (3, 101, 'Extraction', 3000.00, 3000.00,    0.00, '2026-03-02', 1, NULL),
       (4, 101, 'Whitening',  8000.00, 8000.00,    0.00, '2026-04-15', 1, NULL),
       (5, 102, 'Voided',      999.00,  999.00,    0.00, '2026-03-01', 1, NOW())`,
  );

  await conn.query(
    `INSERT INTO patient_records (id, patient_id, oral_hyg, recommendation, last_visit)
     VALUES (1, 100, 'Good', 'Return in 6 months', '2026-03-01'),
            (2, 100, 'Fair', 'Watch lower molars', '2025-09-01')`,
  );

  await conn.query(
    `INSERT INTO appointments (id, patient_id, starts_at, note, status, created_by)
     VALUES (1, 100, '2026-03-10 09:00:00', 'Follow-up', 'booked', 1)`,
  );
}

export async function teardown(): Promise<void> {
  const root = await mysql.createConnection(connectionConfig());
  await root.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  await root.end();
  fs.rmSync(STORAGE_ROOT, { recursive: true, force: true });
}
