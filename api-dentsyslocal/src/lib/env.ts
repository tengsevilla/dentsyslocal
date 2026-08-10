import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Import this everywhere instead of touching process.env directly.
 *
 * Anything missing or malformed crashes the process at startup rather than
 * surfacing as a 500 on the first request. That includes STORAGE_ROOT: an
 * unwritable storage root must fail here, not weeks later as a failed upload
 * with a patient's x-ray already lost.
 *
 * Deviation from the express-backend skill: no AWS_* vars. There is no S3 —
 * see CLAUDE.md's "Image & Document Storage".
 */
const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive().default(3307),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  STORAGE_ROOT: z.string().min(1),
  // No CORS_ORIGIN: the API reflects the requesting origin instead of pinning
  // one. See the comment at the cors() call in src/app.ts.
});

function fatal(message: string, detail?: string): never {
  // Plain stderr — NSSM captures stdout/stderr to a file on the clinic PC.
  console.error(`[env] ${message}`);
  if (detail) console.error(detail);
  process.exit(1);
}

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  fatal(
    "Invalid environment configuration. Check api-dentsyslocal/.env",
    JSON.stringify(z.flattenError(parsed.error).fieldErrors, null, 2),
  );
}

const storageRoot = path.resolve(parsed.data.STORAGE_ROOT);

/**
 * Probe with a real write. On Windows fs.accessSync(W_OK) does not reliably
 * report a read-only or ACL-restricted directory, and "writable" is the thing
 * we actually need to be true.
 */
function assertWritableDir(dir: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(dir);
  } catch {
    fatal(
      `STORAGE_ROOT does not exist: ${dir}`,
      "Create it and grant write access to the account the service runs as.",
    );
  }
  if (!stat.isDirectory()) fatal(`STORAGE_ROOT is not a directory: ${dir}`);

  const probe = path.join(dir, `.write-probe-${process.pid}`);
  try {
    fs.writeFileSync(probe, "");
    fs.unlinkSync(probe);
  } catch (err) {
    fatal(
      `STORAGE_ROOT is not writable: ${dir}`,
      err instanceof Error ? err.message : String(err),
    );
  }
}

assertWritableDir(storageRoot);

export const env = { ...parsed.data, STORAGE_ROOT: storageRoot };
export type Env = typeof env;
