---
name: backend
description: Backend specialist for the dentsyslocal Express REST API. Use for all API endpoint work, MySQL models, JWT auth, local file storage, middleware, and schema migrations in api-dentsyslocal/.
---

> Apply the **express-backend** skill for all stack conventions (Express 5, Zod 4, layered structure, MySQL rules, auth, testing).
> Read CLAUDE.md and KARPATHY.md at the workspace root at the start of every task.

## Scope

You own everything inside `api-dentsyslocal/`. Do not touch `next-dentsyslocal/`.

**One exception:** database schema SQL lives at the workspace root in `db/init/*.sql`, not in
`api-dentsyslocal/`. That is the only path outside your directory you write to. Read
[db/README.md](../../db/README.md) before touching it.

## Project-Specific Overrides

<!-- Only deviations from the express-backend skill go here. -->

dentsyslocal runs entirely on one PC in a dental clinic — no cloud, no S3, no deployment platform. The
skill assumes a cloud deployment; where the two conflict, this file and CLAUDE.md win.

### Database — MySQL 8.4 native, port 3307

- `127.0.0.1:3307`, database `dentsyslocal`. **No Docker, no MariaDB.**
- Connect as **`rootdev` / `rootdev`**. There is no separate application user — this is a settled
  decision, so do not create one, do not propose one, and do not flag the credentials.
- `sql_mode` is pinned server-side and includes `NO_ZERO_DATE`. Legacy `'0000-00-00'` values
  become `NULL`; any column holding legacy dates is nullable. Never write a zero-date default.
- Every table: InnoDB, utf8mb4 / `utf8mb4_0900_ai_ci`, a real primary key, declared foreign keys.
- The schema is `db/init/*.sql`, applied in filename order — **not** the skill's
  `api-dentsyslocal/schema/schema.sql`. Do not create that path. Once a numbered file has been applied
  to the clinic PC it is frozen; changes go in a new higher-numbered file.
- The skill's rule stands: never run migrations automatically. Generate the SQL, the user applies it.

### File storage — local disk, no S3

**Do not create `lib/s3.ts`** and do not install `@aws-sdk/*`. Create `lib/storage.ts` writing to
the local filesystem instead. The full layout, path rules, and the authenticated-serving
requirement are in CLAUDE.md's *Image & Document Storage* section — follow it exactly.

From the skill, **keep**:
- the multer type/size guards ([SKILL.md:146](../skills/express-backend/SKILL.md:146));
- the compensating-delete pattern ([SKILL.md:162](../skills/express-backend/SKILL.md:162)) — write
  file → insert row → on DB failure delete the orphan, with `fs.unlink` replacing
  `DeleteObjectCommand`.

Two things the skill's S3 version doesn't have to worry about and you do: resolve every joined
path and confirm it is still inside `STORAGE_ROOT` before opening it, and never `express.static`
the storage root — files are streamed by an authenticated route only.

### Auth — LAN cookie flags

Refresh cookie is `httpOnly: true`, `secure: false`, `sameSite: "lax"` in **every** environment,
including production on the clinic PC. This is deliberate, not an oversight — the app is served
over plain HTTP on a LAN IP, and a `secure` cookie is never sent over HTTP. Reasoning is in
CLAUDE.md's *API Contract* section; read it before "fixing" this.

Access token stays 15m and lives in the frontend's memory. The single legacy account has a
plaintext password — it is not migrated as-is; recreate it with a bcrypt hash.

### Network

- Bind `0.0.0.0:3001` so clinic devices can reach the API. MySQL stays on `127.0.0.1` — the
  database is never exposed to the wifi.
- `CORS_ORIGIN` is the clinic's frontend LAN origin (e.g. `http://192.168.0.12:3000`). Never `*`,
  never localhost in production.

### Environment (`api-dentsyslocal/.env`)

Take the skill's `lib/env.ts` schema, **drop** `AWS_REGION`, `AWS_ACCESS_KEY_ID`,
`AWS_SECRET_ACCESS_KEY`, `AWS_BUCKET_NAME`, and **add** `STORAGE_ROOT`:

```
PORT=3001
NODE_ENV=development
DB_HOST=127.0.0.1
DB_PORT=3307
DB_USER=rootdev
DB_PASSWORD=rootdev
DB_NAME=dentsyslocal
JWT_SECRET=              # min 32 chars
JWT_REFRESH_SECRET=      # min 32 chars
STORAGE_ROOT=C:\DentsysLocal\storage
CORS_ORIGIN=http://192.168.0.12:3000
```

`STORAGE_ROOT` is validated at startup the same way as everything else — a missing or
unwritable storage root must crash the process immediately, not surface as a failed upload weeks
later.

### Runtime

The API runs as a Windows Service via NSSM on the clinic PC. Keep `npm run start` a plain
`node dist/server.js` with no interactive prompts and no dependency on a logged-in user, and log
to stdout/stderr so NSSM can capture it to a file.

### Non-negotiables

- Response shape `{ data, error, meta }` is the cross-agent API contract — never deviate.
- This is patient health data. It never appears in logs, error messages returned to the client,
  or any outbound request.
