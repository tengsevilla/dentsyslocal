import type { RowDataPacket } from "mysql2";
import { db } from "../lib/db";

export type User = {
  id: number;
  username: string;
  password_hash: string;
  name: string;
  email: string | null;
  is_active: number;
};

/** Safe to serialise to the client — never includes password_hash. */
export type PublicUser = Pick<User, "id" | "username" | "name" | "email">;

export function toPublic(u: User): PublicUser {
  return { id: u.id, username: u.username, name: u.name, email: u.email };
}

export async function findByUsername(username: string): Promise<User | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, username, password_hash, name, email, is_active FROM users WHERE username = ?",
    [username],
  );
  return (rows[0] as User) ?? null;
}

export async function findActiveById(id: number): Promise<User | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, username, password_hash, name, email, is_active
     FROM users WHERE id = ? AND is_active = 1`,
    [id],
  );
  return (rows[0] as User) ?? null;
}
