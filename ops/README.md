# ops/ — clinic PC operations

Scripts for running dentsyslocal on the client's PC.

## Setting up a clinic PC

One command, run once, elevated, after cloning the repo and copying the legacy `.sql` dump onto
the machine:

```powershell
powershell -ExecutionPolicy Bypass -File ops\setup-clinic-pc.ps1
```

**It refuses to run on a development machine.** Dev hostnames are listed in the `$BlockedMachines`
parameter and the script stops before checking anything else. That guard exists because setup
changes the active network to Private, opens firewall ports, sets MySQL to start automatically and
installs two Windows services — all correct on a clinic PC that never leaves one network, all wrong
on a laptop that joins others.

It is safe to re-run. Prerequisites already present are skipped, the migration refuses to run twice
on its own, and **an existing `.env` is never overwritten** — regenerating it would rotate the JWT
secrets and sign every staff member out.

## Environment variables

There is deliberately **no `.env.example` in the repo.** `setup-clinic-pc.ps1` generates `.env` on
the clinic PC, and an "example" file that quietly picks up a real value is a well-worn way to
publish a secret. The variables it writes, for reference:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `3001` |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3307` |
| `DB_USER` / `DB_PASSWORD` | `rootdev` / `rootdev` |
| `DB_NAME` | `dentsyslocal` |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | **Generated per machine**, 64 hex chars from a crypto RNG. Never copied between machines. |
| `STORAGE_ROOT` | `C:\DentsysLocal\storage` |

Two things that must **not** appear:

- **`CORS_ORIGIN`** — removed in favour of reflecting the request origin. See CLAUDE.md.
- **`NEXT_PUBLIC_API_URL`** — the frontend derives the API host from `window.location` at runtime.
  Pinning it is exactly what caused the login loop, where sign-in succeeded and then bounced
  straight back to the login page forever.

## Available

| Script | Purpose |
|---|---|
| `setup-clinic-pc.ps1` | The whole clinic PC setup, above. Orchestrates the other scripts. |
| `backup.ps1` | Database dump plus a mirror of the patient files. Registered by setup as a daily task; safe to run by hand. |
| `apply-my-ini.ps1` | Sync `my.ini` with `db/dentsyslocal.cnf` and restart `MySQL84`. **Must run elevated** — `my.ini` grants write access only to SYSTEM and Administrators. Idempotent; backs up first; verifies after. |
| `configure-firewall.ps1` | Open inbound 3000/3001 to the local subnet only, Domain+Private profiles. **Must run elevated.** Idempotent. Verified needed: this machine had no rules for either port, so nothing on the wifi could reach the app. Deliberately does **not** open 3307 — MySQL stays loopback-only. |

There is no separate `install-services.ps1` — service registration is a phase inside
`setup-clinic-pc.ps1`, because it has to happen after the production build exists and there is no
sensible moment to run it on its own.

## Why Windows Services and not Task Scheduler

Both must come up when the PC boots, **before anyone logs in** — the clinic PC may sit at the
lock screen all morning. Services also restart on crash and are visible in `services.msc`
alongside `MySQL84`, so whoever supports the clinic has one place to look. Requires NSSM
installed on the target machine.

## Notes for whoever writes these

- The service account needs write access to `STORAGE_ROOT` and to the log directory. Verify by
  rebooting, not by starting the service by hand from an admin shell — that runs as you, not as
  the service account, and hides permission problems.
- Firewall rules for 3000/3001 are scoped to the local subnet, not `Any`.
- MySQL is not managed here. `MySQL84` is installed by the MySQL installer; only its start type
  changes (`Automatic` on the clinic PC).
- Test the backup by **restoring it**, ideally onto a different drive letter — that is what
  proves the "relative paths only" storage rule actually holds.
