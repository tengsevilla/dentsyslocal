import mysql from "mysql2/promise";
import { env } from "./env";

/**
 * The single mysql2 pool. Never create a connection anywhere else.
 *
 * Connects as rootdev per CLAUDE.md — there is no separate application user,
 * and that is a settled decision, not an oversight.
 */
export const db = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: "utf8mb4_0900_ai_ci",
  timezone: "+08:00",
  // The ledger uses DECIMAL(10,2). mysql2 hands DECIMAL back as a string by
  // default to avoid float rounding; keep that and convert deliberately at the
  // edge. Money must never round-trip through a JS float silently.
  decimalNumbers: false,
  dateStrings: ["DATE"],
});

/** Run a set of statements in one transaction; rolls back on any throw. */
export async function withTransaction<T>(
  fn: (conn: mysql.PoolConnection) => Promise<T>,
): Promise<T> {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
