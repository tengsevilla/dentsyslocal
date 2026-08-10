import { afterAll } from "vitest";
import { db } from "../src/lib/db";

// Each test file gets its own module registry and therefore its own pool.
// Close it, or vitest hangs waiting on live connections.
afterAll(async () => {
  await db.end();
});
