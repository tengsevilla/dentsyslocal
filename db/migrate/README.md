# db/migrate — one-shot legacy import

Loads `db/legacy/dental_db_v2_2.sql` into a throwaway staging database, transforms it into
`dentsyslocal`, reconciles the result, and drops staging.

**Run once.** `patients.id` and `treatments.id` carry the original legacy ids, so a second pass
collides on the primary key rather than silently duplicating. `run.ps1` refuses to start if the
target tables already hold rows.

The legacy dump is a read-only historical artifact and is never modified. If a transform needs
different input, the transform changes — not the dump.

---

## How to run

```powershell
# 1. Apply the schema to an empty server (creates the dentsyslocal database)
$env:MYSQL_PWD='rootdev'
& 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe' --host=127.0.0.1 --port=3307 --user=rootdev --default-character-set=utf8mb4 -e "SOURCE C:/Apps/Coding/Projects Claude Code/dentsyslocal/db/init/01-schema.sql"

# 2. Run the migration
powershell -ExecutionPolicy Bypass -File db\migrate\run.ps1
```

`run.ps1 -KeepStaging` leaves `dentsyslocal_staging` in place for inspection. If any reconciliation
check reads FAIL the script stops, leaves staging alone, and exits 1.

| File | Step |
|---|---|
| `01-create-staging.sql` | Drop and recreate `dentsyslocal_staging` |
| *(run.ps1)* | Pipe the dump in with `sql_mode='NO_ENGINE_SUBSTITUTION'` |
| `02-transform.sql` | Staging → `dentsyslocal`, in one transaction |
| `03-verify.sql` | Reconciliation — every row must read PASS — plus `EXPLAIN` on the hot queries |
| `04-drop-staging.sql` | Drop `dentsyslocal_staging` |

---

## Reconciliation — measured, 2026-08-09

Every legacy row is accounted for: nothing is deleted, and anything that could not be attached to
a patient is quarantined rather than dropped.

| Legacy table | Rows | Migrated | Quarantined |
|---|---:|---:|---:|
| `patient` | 14,497 | 14,497 `patients` | — |
| `record` | 16,550 | 16,393 `patient_records` | 157 `legacy_orphan_records` |
| `record_tooth_log` | 6,551 | 6,520 `treatments` | 31 `legacy_orphan_treatments` |
| `doctor` | 1 | 1 `users` | — |
| `schedule` | 0 | — (`appointments` designed fresh) | — |
| `record_tooth` | 282 | **dropped, confirmed unused** | — |
| `patient_history` | 14,360 | **dropped, confirmed unused** | — |

### Two counts differ from `db/README.md`

`db/README.md` predicted 16,550 `patient_records` and 6,551 `treatments`. Those numbers came from
parsing the dump text; the loaded database disagrees, and it is the authority.

- **`record`: 139 extra orphans.** README documented 18 rows with a `NULL idpatient`. There are
  also **139 rows whose `idpatient` points at a patient that no longer exists** — mostly ids 1–9,
  below the lowest surviving patient id of 10, so the legacy app deleted patients and left their
  exam rows behind. 157 rows in total cannot satisfy the foreign key.
- **`record_tooth_log`: 31 orphans**, same cause, also undocumented.

They are quarantined in `legacy_orphan_records` / `legacy_orphan_treatments` with a `reason`
column, not deleted. `16,393 + 157 = 16,550` and `6,520 + 31 = 6,551`.

The alternative would have been to drop the foreign keys, which is what the legacy schema did and
exactly what CLAUDE.md's "every table declares its foreign keys" rule exists to prevent.

---

## What the transform does to each defect

| Defect | Handling | Verified |
|---|---|---|
| 43 zero dates | `'0000-00-00'` → `NULL` via `IF(YEAR(x)=0, NULL, x)` | 0 zero dates remain; `birthdate IS NULL` = 5,258 (5,225 already NULL + 33), `treatment_date IS NULL` = 10 |
| Empty strings | `NULLIF(TRIM(...), '')` on every text column | 0 empty strings remain |
| 11 literal `'null'` strings in `patient.status` | additionally stripped to `NULL` | `marital_status IS NULL` = 68 (57 blank + 11 `'null'`) |
| 18 + 139 orphan `record` rows | quarantined with a reason, never deleted | 18 / 139 |
| 31 orphan `record_tooth_log` rows | quarantined | 31 |
| `record_tooth_log.status = 2` | → `deleted_at`, and the raw value kept in `legacy_status` | 62 in `treatments` + 20 among the quarantined 31 = 82 |
| Blank `username` on 5,583 rows | → `created_by IS NULL` | 968 attributed to `ruthbuhat`, 5,552 NULL (the other 31 are quarantined) |
| Mojibake | byte reinterpretation, see below | 46 rows repaired, 0 remaining |
| Plaintext password | recreated as bcrypt cost 12 | legacy plaintext no longer authenticates |
| 16,550 repeated `record` rows | **kept in full, no de-duplication** | patient 12926 = 1,613 rows, 14329 = 1,340 |

### `patient.status` is marital status

It holds Single (9,602) / Married (4,588) / Widowed (239) — it was never a record state. It becomes
`patients.marital_status`. Soft delete is a new `deleted_at` column.

### Encoding — the important detail

`db/README.md` describes these characters as "already double-encoded at source". The loaded data
shows something slightly different, and the distinction changes what the correct fix is.

The legacy columns are declared **latin1 but hold UTF-8 bytes**. Patient 4321's middlename is
stored as `4C 65 70 61 C3 B1 61` — and `C3 B1` is UTF-8 for `ñ`. The bytes were right all along;
only the column's declared character set was wrong.

That means a plain `INSERT ... SELECT` across the two databases *transcodes* latin1 → utf8mb4,
turning `C3 B1` into `C3 83 C2 B1`, which renders as `LepaÃ±a`. `ALTER TABLE ... CONVERT TO
CHARACTER SET` does the same thing permanently — which is why `db/README.md` forbids it, and that
prohibition stands.

The fix is to **reinterpret** the stored bytes instead of transcoding them:

```sql
CONVERT(BINARY(col) USING utf8mb4)
```

It is byte-exact, it is the identity function for the pure-ASCII majority, and it repairs all five
affected sequences uniformly:

| stored bytes | transcoded (wrong) | reinterpreted (correct) | occurrences |
|---|---|---|---:|
| `C3 B1` | `Ã±` | `ñ` | 35 |
| `E2 80 99` | `â€™` | `’` | 9 |
| `E2 80 98` | `â€˜` | `‘` | 1 |
| `C2 B0` | `Â°` | `°` | 1 |
| `C5 B7` | `Å·` | `ŷ` | 1 |

Checked against the loaded data: no column anywhere fails to convert (there is no invalid UTF-8 in
the dump), 46 patient rows carry one of these sequences before the fix, and 0 carry one after.

This is a targeted per-column repair, not a table-wide character set conversion.

### The migrated account

`ruthbuhat` / **`ChangeMe!2026`** — bcrypt cost 12. The legacy plaintext password is not carried
over and no longer works. **The clinic must change this on first login.** The legacy `role` column
(`superdoc`) is dropped: all users have equal permissions.

---

## Nothing is discarded

Every legacy column that carried information is either mapped to a live column or preserved
verbatim. `record_tooth_log.status` drives `deleted_at` for `'2'` **and** is kept as-is in
`treatments.legacy_status`, so the `'1'` (3,069) versus `NULL` (3,400) distinction survives — the
client asked to keep this history as reference material for designing the next app, and the window
to do so closes when `01-schema.sql` is applied to the clinic PC and frozen.

`legacy_status` is reference material only. **The application must not read it** — `deleted_at` is
the live soft-delete flag. `03-verify.sql` checks it row for row against staging with NULL-safe
equality, not against a hardcoded total.

---

## Things that surprised the data, worth knowing downstream

- **`patients.age` is stored, not derived.** `birthdate` is NULL on 5,258 rows so it cannot be
  recomputed. At least one row has `age = 2017` — a year typed into the age field. Migrated as-is
  rather than silently "corrected".
- **`record` is 99.3% empty** — 16,430 of 16,550 rows have a NULL `oral_hyg`. Don't centre the UI
  on it.
- **`patient_records.created_at` is the migration timestamp**, not a clinical date — legacy
  `record` had no timestamps at all. Order by `last_visit`.
- **About 210 junk placeholder patients** exist (`firstname`/`lastname` of `00`, `0`, `oo`, `Xx`).
  They are migrated untouched; cleaning them up is a clinic decision, not a migration one.
