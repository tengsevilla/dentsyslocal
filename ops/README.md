# ops/ — clinic PC operations

Scripts for running dentsyslocal on the client's PC.

## Available

| Script | Purpose |
|---|---|
| `apply-my-ini.ps1` | Sync `my.ini` with `db/dentsyslocal.cnf` and restart `MySQL84`. **Must run elevated** — `my.ini` grants write access only to SYSTEM and Administrators. Idempotent; backs up first; verifies after. |
| `configure-firewall.ps1` | Open inbound 3000/3001 to the local subnet only, Domain+Private profiles. **Must run elevated.** Idempotent. Verified needed: this machine had no rules for either port, so nothing on the wifi could reach the app. Deliberately does **not** open 3307 — MySQL stays loopback-only. |

## Planned

| Script | Purpose |
|---|---|
| `install-services.ps1` | Register the Express API and the Next.js server as Windows Services via NSSM. Start type `Automatic`, restart on failure, stdout/stderr to log files. |
| `backup.ps1` | `mysqldump` of `dentsyslocal` plus a copy of `STORAGE_ROOT`, on a Task Scheduler trigger. |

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
