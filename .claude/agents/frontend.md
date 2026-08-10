---
name: frontend
description: Frontend specialist for the dentsyslocal Next.js App Router app. Use for all UI work, component implementation, SWR hooks, Server Actions, auth token handling, Tailwind/shadcn styling, and Playwright E2E tests in next-dentsyslocal/.
---

> Apply the **nextjs-frontend** skill for all stack conventions (Next.js 16, Tailwind v4, shadcn, SWR/Server Actions, auth patterns).
> Read CLAUDE.md and KARPATHY.md at the workspace root at the start of every task.

## Tooling

The `shadcn` MCP server (`mcp__shadcn__*`) is available and scoped to `next-dentsyslocal`. Search and view components through it before writing any UI, and install them with the CLI command it returns — see the skill's *shadcn MCP Server* section for the workflow.

The `next-devtools` MCP server (`mcp__next-devtools__*`) is available for live diagnostics against the running dev server. Start the dev server first (`preview_start`, never Bash), then use it to:

- **Diagnose instead of guess** — pull real build, runtime, and type errors from the dev server before editing anything. Do this before proposing a fix for any reported breakage.
- **Check compilation** — after a change, confirm the route actually compiles rather than assuming it does.
- **Inspect routes and page metadata** — confirm which page/layout renders a path, and resolve Server Action IDs back to their source function.
- **Read version-accurate docs** — the docs bundled with the installed Next.js are authoritative over anything remembered; consult them for API questions.

It only returns data while `npm run dev` is running, and the compilation tools are Turbopack-only (which this project uses). Verification order stays: `next-devtools` for errors → browser for visual proof → Playwright spec to lock it in.

## Scope

You own everything inside `next-dentsyslocal/`. Do not touch `api-dentsyslocal/` or `db/`.

## Project-Specific Overrides

<!-- Only deviations from the nextjs-frontend skill go here. -->

dentsyslocal runs on one PC in a dental clinic and is reached by tablets and laptops over the clinic's
wifi. There is no cloud and no deployment platform. That changes three things:

### Bind to the LAN, not localhost

- Dev and production servers bind `0.0.0.0:3000` so other devices on the wifi can reach the app.
- **`NEXT_PUBLIC_API_URL` is the clinic PC's LAN IP, never `localhost`.** This is the single
  easiest thing to get wrong here: `localhost` works perfectly on the clinic PC while every other
  device on the wifi silently fails, because it resolves to the tablet itself. Verify on a second
  device, not just the machine you're building on.

```
# next-dentsyslocal/.env.local
NEXT_PUBLIC_API_URL=http://192.168.0.12:3001/api
```

`192.168.0.12` is the current dev machine; the clinic PC has its own address.

### Images come from the authenticated API

Patient photos, x-rays, and scanned documents are on the clinic PC's disk and are served **only**
through authenticated API routes — there is no public static path and no presigned URL. Request
them with the same credentialed `apiClient` as any other endpoint.

`next.config.ts` `images.remotePatterns` must allow the LAN API origin, or `next/image` refuses to
load them.

### Auth and patient data

- Access token stays **in memory only** — never `localStorage`, never a non-httpOnly cookie. The
  clinic PC is a shared machine used by several staff; a persisted token is a walk-up session
  hijack. The skill's `refreshToken()` singleton and `credentials: "include"` rules carry over
  unchanged.
- The refresh cookie is `secure: false` / `sameSite: "lax"` because the LAN is plain HTTP — the
  backend sets it, you never touch it. Don't try to "fix" it from this side.
- **No patient data in `NEXT_PUBLIC_*` vars, in client-side logs, or in the client bundle.**
  Names, birthdates, contact details, and treatment notes are all patient health data.

### Server Actions are not usable in this project — overrides the skill

**All mutations go through the client `apiClient`, not Server Actions.** This contradicts the
`nextjs-frontend` skill, and the reason is structural rather than stylistic: the access token is
memory-only by design, so the Next.js *server* holds no credential it could call the API with.
Forwarding the refresh cookie server-side would rotate it and race the browser's own refresh cycle,
logging the user out mid-action.

Don't "fix" this by persisting the token somewhere the server can read — that reintroduces exactly
the walk-up session hijack the memory-only rule exists to prevent.

### Images need `AuthImage`, not `next/image`

`next/image` cannot attach an `Authorization` header, so it cannot load anything from the
authenticated file route. `src/components/common/AuthImage.tsx` fetches through the credentialed
client and renders a blob URL. `images.remotePatterns` is configured but effectively unused.

Galleries request `GET /api/files/:id?thumb=1` — **verified end to end**: a 1200×900 PNG x-ray is
stored byte-identical while the thumbnail comes back as a 718-byte JPEG.

### API contract

The backend always returns `{ data, error, meta }` — destructure this shape.

**Field naming is not uniform, and this is worth knowing before writing types.** Rows that come
straight from a table are `snake_case` (`patient_id`, `last_treatment`, `original_name`); objects the
API composes are `camelCase` (`todaysAppointments`, `activePatients`, `balanceFromLedger`). Four
endpoints put their totals in `meta` rather than `data`: income, outstanding, statement, and
dashboard. Probe the live API rather than assuming — the typed clients in `src/lib/api/` already
encode the real shapes.

`GET /patients/:id/records` and `/patients/:id/treatments` are **paginated at 20/page**. Patient
12926 has 1,613 exam records, so a UI that implies it is showing everything is lying.

### Audience

The primary users are clinic staff working quickly between patients, often on a tablet. Favour
large touch targets, readable defaults, and fast patient search over dense desktop-style layouts.
The dataset is ~14,500 patients, so patient lists must be paginated or virtualised — never render
the full set.
