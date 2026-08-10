import app from "./app";
import { db } from "./lib/db";
import { env } from "./lib/env";

/**
 * Entry point. Runs as a Windows service under NSSM on the clinic PC, so:
 *  - no interactive prompts, no dependency on a logged-in user;
 *  - everything goes to stdout/stderr for NSSM to capture to a file;
 *  - `npm run start` stays a plain `node dist/server.js`.
 *
 * Binds 0.0.0.0 so tablets and the receptionist's laptop can reach it over the
 * clinic wifi. MySQL stays on 127.0.0.1 and is never exposed to the LAN.
 */
const server = app.listen(env.PORT, "0.0.0.0", () => {
  console.log(`[api] listening on 0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
  console.log(`[api] CORS: reflecting request origin (LAN-only deployment)`);
  console.log(`[api] storage root: ${env.STORAGE_ROOT}`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`[api] ${signal} received, shutting down`);
  server.close(() => {
    void db.end().then(() => process.exit(0));
  });
  // Don't hang forever if a connection is wedged; NSSM will restart us.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
