# CLAUDE.md — Orchestrator
> Read this and KARPATHY.md at the start of every session.

**dentsyslocal** — a dental clinic records system that runs entirely on one PC in the clinic.
There is no cloud. The database, the API, the web app, and every patient image live on that
machine. It replaces a legacy PHP/MariaDB system whose data is being carried forward.

**Not to be confused with `dentsys`**, a separate project in the directory alongside this one.
That one is hosted on Railway; this one is local because the client specifically asked for it.
Different codebase, different deployment, different database — never read from it, copy from it,
or apply its conventions here. The `local` suffix carries all the way through: the database is
`dentsyslocal` and the config is `db/dentsyslocal.cnf`.

---

## Multi-Agent Architecture

This workspace uses two specialized subagents for all feature work:

| Agent | Skill | Scope | Working directory |
|---|---|---|---|
| `frontend` | `nextjs-frontend` | Next.js App Router, UI, SWR, Server Actions | `next-dentsyslocal/` |
| `backend` | `express-backend` | Express API, MySQL, JWT, local file storage | `api-dentsyslocal/` |

The orchestrator (this session) owns **API contract design** and **task decomposition**. Agents own implementation within their scope.

**Precedence** (most specific wins): this file → the agent file (`.claude/agents/frontend.md` / `backend.md`) → the skill (`.claude/skills/nextjs-frontend/` / `express-backend/`). Skills carry the general stack conventions (Next.js 16 / Turbopack / Cache Components, Tailwind v4, shadcn CLI v4, Express 5, Zod 4, MySQL rules) — do not duplicate them here or in agent files; only project-specific deviations belong there.

The skills were written for a cloud deployment. Where this file contradicts them — S3, deployment
targets, cookie flags — **this file wins**, and the deviations are marked as such so they don't
read as mistakes.

---

## Local Hosting Topology

Everything runs on the clinic PC. Clinic devices (tablets, the receptionist's laptop) reach the
web app over the local wifi; nothing is exposed to the internet.

| Component | Bind | Port | Reachable from |
|---|---|---|---|
| MySQL 8.4 (`MySQL84`) | `127.0.0.1` | 3307 | The clinic PC only — **never** the LAN |
| Express API | `0.0.0.0` | 3001 | Any device on the clinic wifi |
| Next.js | `0.0.0.0` | 3000 | Any device on the clinic wifi |

Clinic devices browse to `http://<clinic-pc-LAN-IP>:3000`. On the current dev machine that
address is `http://192.168.0.12:3000`; the clinic PC will have its own, and it must be a **DHCP
reservation or static lease** — if the PC's address moves, every device's bookmark and the
frontend's `NEXT_PUBLIC_API_URL` break at once.

Fixed constraints:

- **MySQL 8.4 LTS, native Windows install.** No Docker. No MariaDB. Both machines identical.
- **Service `MySQL84`** — start type `Manual` on the dev laptop, `Automatic` on the clinic PC.
- The API and Next.js run as **Windows Services via NSSM** so they come up at boot before anyone
  logs in, and restart on crash. Scripts live in `ops/`.
- Windows Firewall allows inbound 3000 and 3001 **scoped to the local subnet**, not `Any`.

---

## Database

Full detail in [db/README.md](db/README.md). The rules agents must not break:

- **The schema lives in `db/init/*.sql`, not in the live database.** Applied in filename order to
  a fresh server. Never `ALTER` the live DB and call it done; never reconstruct the schema by
  dumping it. Once a numbered file has been applied to the clinic PC it is frozen — changes go in
  a new higher-numbered file.
- **`db/dentsyslocal.cnf` is the config source of truth.** `my.ini` is a copy of it. Fix drift by
  re-pasting, never by editing `my.ini`.
- Every table is **InnoDB / utf8mb4 / `utf8mb4_0900_ai_ci`**, has a **real primary key**, and
  declares its **foreign keys**. The legacy `record` table — 16,550 rows, no key of any kind,
  and 18 orphans — is what that rule exists to prevent.
- `sql_mode` is pinned in `dentsyslocal.cnf`, including `NO_ZERO_DATE`. Legacy `'0000-00-00'` becomes
  `NULL`; columns holding legacy dates are nullable.
- **The app connects as `rootdev` / `rootdev`.** There is no separate application user, and no
  DML-only account. This is settled — **do not create one, and do not re-raise it.** `rootdev@%`
  holds full superuser rights with a weak password; since `bind-address` is `127.0.0.1` it is
  unreachable from the network, and the client accepts the residual local risk because only they
  and the assistant use the machine.
- Because the app's DB account can run DDL, a working backup is what stands between a bad
  migration and data loss. See the go-live checklist.
- Migrations are never run automatically. Generate the SQL; the user applies it.

### Legacy migration

`db/legacy/dental_db_v2_2.sql` (MariaDB 10.1 export, 2026-08-08) is read-only. The new schema is
a clean redesign, so the import is a staging-and-transform, not a restore.

Carried forward: `patient` (14,497), `record` (16,550), `record_tooth_log` (6,551),
`doctor` (1). `schedule` is empty — design it fresh.
**Dropped, confirmed unused: `record_tooth` and `patient_history`.**

**`record` keeps every row — all 16,550, no de-duplication.** The clinic wants the repeated rows
as reference material for the new design. That makes `record` one-to-many against `patient`:
surrogate PK plus an FK, never a unique constraint on `idpatient`. Reads of "current exam
findings" order by `last_visit` and take the latest.

The source data's known defects — zero dates, duplicate and orphan `record` rows, missing
`username` attribution, pre-existing double-encoded characters — are enumerated with counts and
required handling in [db/README.md](db/README.md). Read that section before writing any transform;
several of them fail silently rather than loudly.

`patient.display_pic` is a longblob that is **100% NULL** across all 14,497 rows. Images are a
greenfield feature; there is nothing to extract.

---

## Image & Document Storage

Replaces the S3 contract in the `express-backend` skill entirely. There is no S3, no presigned
URL, and no `lib/s3.ts`.

Files live on local disk under `STORAGE_ROOT` (e.g. `C:\DentsysLocal\storage`) — deliberately
**outside both project directories**, so re-cloning or rebuilding either project can never
delete patient files.

`STORAGE_ROOT` sits under `C:\DentsysLocal\`, which also holds `backups\` and `logs\`. It is top-level
and visible on purpose: the service account needs write access, a backup tool needs to point at it, and
the clinic needs to be able to copy it to a USB drive without fighting ACLs.

```
storage/patients/{idpatient}/photo/{uuid}.webp        # 1 per patient — replaces display_pic
storage/patients/{idpatient}/xrays/{uuid}.{ext}       # many — original bytes, untouched
storage/patients/{idpatient}/docs/{uuid}.{ext}        # many — consent forms, referrals, lab slips
storage/patients/{idpatient}/thumbs/{uuid}.jpg        # generated, gallery only
```

Processing on upload:

- **Patient photos are re-encoded** to WebP, max 800 px on the long edge. 14,497 phone photos at source
  size would be ~20 GB; re-encoded it is nearer 2 GB.
- **X-rays are stored byte-for-byte and never re-compressed.** They are diagnostic images — lossy
  re-encoding destroys exactly the detail the dentist is looking at. Disk space is the wrong thing to
  optimise here.
- **Every image gets a small JPEG thumbnail**, and galleries request only thumbnails. A panoramic x-ray
  is 3–8 MB; a Record page loading six at full size over clinic wifi on a tablet is unusable.
- Caps: photo 5 MB, x-ray 20 MB, document 20 MB. Accept `image/jpeg`, `image/png`, `image/webp`,
  `application/pdf` only, enforced on the sniffed content type rather than the filename.

Rules:

- The DB stores the **relative path only** (`patients/412/xrays/<uuid>.jpg`). No absolute paths —
  the storage root must be movable, and a backup restored to a different drive letter must work.
- Filenames are generated UUIDs, never the client's original filename. Keep the original name in
  a DB column if it needs displaying.
- **Files are served only through an authenticated Express route** that looks up the row, checks
  the JWT, and streams from disk. Express must **never** `static`-serve the storage root — on a
  shared wifi that would let any device enumerate patient records by walking directory listings.
- Before opening any file, resolve the joined path and confirm it is still inside `STORAGE_ROOT`.
  A patient id arriving from a URL is untrusted input.
- Write file → insert row → **on DB failure, unlink the file**. Same compensating-delete shape as
  the skill's S3 rollback, with `fs.unlink` in place of `DeleteObjectCommand`.
- `STORAGE_ROOT` must exist and be writable by the account the NSSM service runs as.

---

## API Contract

All endpoints return this shape — agents must not deviate:

```ts
// Success
{ data: T, error: null, meta?: { page, total } }

// Error
{ data: null, error: "message" }

// Validation error — `error` is still a human-readable sentence, and the
// per-field detail rides in meta so forms can highlight the offending inputs.
{ data: null, error: "firstname: Required; age: Expected number",
  meta: { fieldErrors: { firstname: "Required", age: "Expected number" } } }
```

`error` is **always** a string, never an object — that rule is unchanged and outranks the skill's
`error: fieldErrors` shape. `meta.fieldErrors` is an optional addition for form highlighting: the
patient form has ~20 fields, and re-parsing a flattened sentence to find which one failed is worse
for everyone than shipping the map alongside it.

Auth: JWT access token (15m, memory only) + refresh token (httpOnly cookie, 7d). Backend sets the
cookie; frontend never touches it.

**LAN cookie override.** The refresh cookie is `httpOnly: true`, `secure: false`,
`sameSite: "lax"` — in every environment, including the clinic PC. This is a **deliberate
deviation** from the usual `secure: true` / `sameSite: "strict"` production rule: the app is
served over plain HTTP on a bare LAN IP, and a `secure` cookie is simply never sent over HTTP, so
login would fail outright. The tradeoff accepted is that traffic is unencrypted **within the
clinic's own wifi**; nothing crosses the internet. If the clinic later fronts this with TLS, flip
both flags back and revisit this paragraph.

---

## Cross-Agent Rules

- Never share code between projects — no symlinks, no shared `node_modules`.
- Secrets: each project has its own `.env.local` (frontend) / `.env` (backend). Never cross-reference.
- **CORS reflects the request origin** (`origin: true`, `credentials: true`). There is no
  `CORS_ORIGIN` variable to keep in sync. This is a deliberate LAN decision: the app is only ever
  reached from the clinic wifi, and pinning one origin meant every device broke the moment the
  clinic PC's address changed. Reflection also fixes `localhost` failing on the clinic PC itself.
  Note that literal `*` is **not** an option and never was — the browser forbids it on credentialed
  requests, and the refresh cookie makes every auth call credentialed. If this API is ever exposed
  beyond the LAN, reflection must be replaced with a real allowlist.
- Frontend stores the access token **in memory only** — never `localStorage`. The clinic PC is a
  shared machine used by multiple staff; a persisted token is a walk-up session hijack.
- No patient data in `NEXT_PUBLIC_*` vars, log lines, or client bundles.

---

## MCP Servers

Declared in `.mcp.json` at the workspace root (project-scoped).

| Server | Purpose | Owner |
|---|---|---|
| `shadcn` | Browse, inspect, and install shadcn/ui components and blocks from the registry | `frontend` agent |
| `next-devtools` | Live Next.js dev-server diagnostics: build/runtime/type errors, routes, page metadata, Server Action lookup, dev logs, version-accurate docs | `frontend` agent |

The `shadcn` server runs with `--cwd` pinned to `next-dentsyslocal`, because its tools read
`components.json`. Its tools error until the frontend agent has run `shadcn init` — expected until
the project is scaffolded.

The `next-devtools` server (Vercel's `next-devtools-mcp`) needs no `--cwd` — it discovers running Next.js dev servers by port and talks to the `/_next/mcp` endpoint that Next.js 16+ exposes automatically. Requires Next.js 16+ and Node 20.19+. Its runtime tools return nothing until `npm run dev` is running in `next-dentsyslocal/`, so start the dev server via `preview_start` first (see *Built-in Claude Browser* below).

The orchestrator does not call `mcp__shadcn__*` or `mcp__next-devtools__*` directly; that work is delegated to the `frontend` agent, which inherits both servers.

---

## Spawning Agents

Use the Agent tool to delegate work to the appropriate specialist:

```
# For frontend work
Agent(frontend): implement the [feature] UI — apply the nextjs-frontend skill; your agent file carries the project-specific overrides

# For backend work
Agent(backend): implement the [feature] API endpoint — apply the express-backend skill; your agent file carries the project-specific overrides

# Run both in parallel when the feature spans both sides
```

**Rules for the orchestrator**:
- Design the API contract (endpoint, request shape, response shape) before spawning agents.
- Never implement frontend or backend code directly — delegate to agents.
- After both agents complete, verify the integration with the built-in Claude browser.
- Resolve API contract disputes here, not inside agents.

---

## Built-in Claude Browser

Use the Claude App's built-in browser (Browser pane tools) to verify UI after agent work completes — no MCP server config needed.

- Start the dev server via `preview_start` with a `.claude/launch.json` entry (e.g. `npm run dev`, port 3000) — never run dev servers through Bash.
- `navigate` to the page, `read_page` to verify text/structure, `screenshot` as proof.
- Check `read_console_messages` and `read_network_requests` for errors before calling it done.

Workflow: `next-devtools` error check → browser verify → screenshot as proof → write a Playwright `.spec.ts` to lock it in.

---

## Go-Live Checklist

Run before handing the clinic PC over (orchestrator verifies, delegates fixes to agents):

**Database**
- [ ] `dentsyslocal.cnf` pasted into `my.ini`; `@@port`, `@@time_zone`, `@@sql_mode`, `@@collation_server` verified after a service restart
- [ ] `MySQL84` start type is `Automatic` on the clinic PC
- [ ] MySQL still bound to `127.0.0.1` — confirm it is **not** reachable from another device on the wifi
- [ ] All `db/init/*.sql` applied; the live schema matches the files
- [ ] Legacy migration run once and reconciled — row counts match, orphans reviewed, no `'0000-00-00'` survived
- [ ] Backup verified by an actual restore — the app runs as `rootdev`, so nothing at the DB level
      blocks a bad migration from dropping a table
- [ ] `EXPLAIN` verified on patient search and ledger list queries against the full 14k-patient dataset

**Services & network**
- [ ] Both NSSM services installed, start type `Automatic`, auto-restart on failure, verified by a full reboot
- [ ] Clinic PC has a static or DHCP-reserved LAN IP
- [ ] Firewall allows inbound 3000/3001 scoped to the local subnet, not `Any` — run
      `ops/configure-firewall.ps1` elevated. **There are no such rules by default**, and without
      them no clinic device can reach the app at all. Since CORS now reflects the request origin,
      **the subnet scope on these rules is a load-bearing security control**, not just tidiness —
      it is what keeps the API unreachable from anywhere a hostile origin could live.
- [ ] The clinic wifi's `NetworkCategory` is **Private**, not Public — the rules are scoped
      Domain+Private and silently do not apply on a Public network. Check with
      `Get-NetConnectionProfile`. This dev laptop's wifi is currently Public.
- [ ] MySQL's 3307 is **not** opened in the firewall — it stays loopback-only
- [ ] CORS reflects the request origin; no `CORS_ORIGIN` left in `.env` or the env schema
- [ ] `NEXT_PUBLIC_API_URL` is the LAN IP, and a **second device on the wifi** loads the app
- [ ] `/health` responding on the deployed backend

**Data & security**
- [ ] `STORAGE_ROOT` exists, is writable by the service account, and is outside both project dirs
- [ ] Storage root is not static-served — confirm a direct file URL 404s while the authenticated route works
- [ ] Automated backup covering both the database and `STORAGE_ROOT`, with a **restore actually tested**
- [ ] The legacy plaintext password is gone; the clinic account uses a bcrypt hash
- [ ] Rate limits on `/auth` endpoints
- [ ] No patient data in `NEXT_PUBLIC_*` vars or client bundles

**Build**
- [ ] `npm run build` + `typecheck` + `test` + `test:e2e` all green on both projects
