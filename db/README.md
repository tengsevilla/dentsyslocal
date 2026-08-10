# db/ — dentsyslocal database

The database is **MySQL 8.4 LTS, installed natively on Windows**. No Docker. No MariaDB.
Service name `MySQL84`, listening on `127.0.0.1:3307` only.

```
db/
├── dentsyslocal.cnf     Server config — source of truth, pasted into my.ini
├── init/           Versioned schema. Applied in filename order to a fresh DB.
├── migrate/        One-shot legacy import (staging + transform). Run once, then never again.
└── legacy/         The original MariaDB export. Read-only historical artifact.
```

---

## The schema lives here, not in the live database

`db/init/*.sql` is the definition of the database. The running server is a *product* of these
files, never the reverse. That means:

- Never `ALTER TABLE` against the live DB and consider it done — edit the file, then apply it.
- Never reconstruct the schema by dumping the live DB.
- A fresh, correct `dentsyslocal` database must always be reproducible by applying `db/init/*.sql`
  in filename order to an empty server.

Files are numbered and applied in order: `01-schema.sql`, `02-seed.sql`, and so on. Once a
numbered file has been applied to the clinic PC it is **frozen** — later changes go into a new
higher-numbered file. Renumbering or editing an applied file breaks the guarantee that the
laptop and the clinic PC ran the same statements.

`init/01-schema.sql` and the `migrate/` scripts are authored and have been applied. The final run was a
full rebuild from a bare server, so the pair is proven reproducible. `migrate/` is one-shot — it has
already run; do not run it again against a populated database.

---

## Applying the server config

```bash
# 1. Paste the [mysqld] block from dentsyslocal.cnf into my.ini, then restart:
powershell -Command "Restart-Service MySQL84"
```

```bash
# 2. Verify it took:
mysql -h 127.0.0.1 -P 3307 -u rootdev -p -e "SELECT @@port, @@time_zone, @@collation_server, @@default_storage_engine, @@sql_mode\G"
```

Expect `3307`, `+08:00`, `utf8mb4_0900_ai_ci`, `InnoDB`, and the pinned `sql_mode`.
If the service refuses to start, the paste is malformed — `my.ini` is at
`C:\ProgramData\MySQL\MySQL Server 8.4\my.ini`.

---

## Database users

| User | Purpose |
|---|---|
| `rootdev` | Everything — maintenance, migration, schema application, **and the API's own connection**. Password `rootdev`. |

**There is no separate application user.** This is a deliberate, settled decision: the machine is
used only by the client and the assistant, and `bind-address = 127.0.0.1` keeps the server
unreachable from the network. Do not create a DML-only account, and do not flag the credentials.

The practical consequence is that the API's database account can run DDL, so nothing at the
database level stops a bad migration from dropping a table. Backups carry that weight instead —
test them by restoring, not by checking the file exists.

---

## The legacy import

`legacy/dental_db_v2_2.sql` is a 7 MB phpMyAdmin export from **MariaDB 10.1 / PHP 7.2**,
generated 2026-08-08. It is the historical record and is never modified — if a transform needs
different input, the transform changes, not this file.

The new schema is a clean redesign, not a copy of the old one, so the import is a
**staging-and-transform**: load the dump into a throwaway staging database, transform it into
the new tables, drop the staging database. Details of the transform belong in `migrate/` once
written; what follows is what the source data actually contains, verified against the dump.

### Tables carried forward

| legacy table | rows | engine | condition |
|---|---:|---|---|
| `patient` | 14,497 | MyISAM | PK `idpatient` sound, AUTO_INCREMENT at 14745. `display_pic` longblob is **100% NULL**. |
| `record` | 16,550 | MyISAM | **No primary key and no index at all.** |
| `record_tooth_log` | 6,551 | MyISAM | PK `id_toothlog` sound. Treatment text plus a debit/credit/balance ledger. |
| `schedule` | 0 | InnoDB | **No primary key declared**, and empty. Design fresh; nothing to migrate. |
| `doctor` | 1 | InnoDB | Plaintext password. One row: `ruthbuhat`, role `superdoc`. |

### Tables dropped

`record_tooth` (282 rows) and `patient_history` (14,360 rows) are **not** migrated — confirmed
unused. Note that `patient_history` accounts for the overwhelming majority of the dump's
`'0000-00-00'` values, so most of that problem disappears with it.

### Known defects in the source data

Each of these must be handled by the transform, and each will otherwise fail or corrupt silently:

1. **Zero dates — 43 rows.** 33 in `patient.birthdate`, 10 in `record_tooth_log.date`.
   `'0000-00-00'` is rejected outright by the pinned `NO_ZERO_DATE` mode. Convert to `NULL`;
   the target columns must be nullable. Never re-introduce a zero-date default.

2. **Repeated `record` rows — retained deliberately.** 16,550 rows covering only 13,290 distinct
   patients. Mostly 1:1, but patient `12926` has **1,613 rows** and patient `14329` has **1,340**,
   which looks like the old app inserting on every save rather than updating.

   **Migrate all 16,550 rows. Do not de-duplicate, do not collapse to latest.** The clinic wants
   this history kept as reference material for designing the new app.

   The consequence for the schema: `record` is **one-to-many** against `patient`. It gets its own
   surrogate primary key and a foreign key to `patient` — **not** a primary key or unique
   constraint on `idpatient`, which would reject the very rows we are keeping. Anything reading
   "the patient's current exam findings" must order by `last_visit` and take the latest rather
   than assuming a single row exists.

3. **Orphan rows — 157 in `record`, 31 in `record_tooth_log`.** Two distinct causes, and the second was
   only found once foreign keys were actually enforced:
   - 18 `record` rows have a `NULL` `idpatient`.
   - **139 `record` rows and 31 `record_tooth_log` rows point at a patient that no longer exists** —
     mostly ids 1–9, below the lowest surviving patient id of 10. The legacy app deleted patients and
     left their exam and ledger rows behind, and with no foreign key nothing complained.

   All are quarantined in `legacy_orphan_records` / `legacy_orphan_treatments` with a `reason` column,
   never deleted. The arithmetic still closes: 16,393 + 157 = 16,550 and 6,520 + 31 = 6,551.

4. **Blank `username` on 5,583 of 6,551 `record_tooth_log` rows.** Only 968 carry `ruthbuhat`.
   The "who recorded this" attribution is genuinely absent for most history — model it as
   nullable rather than inventing a value.

5. **Encoding — the legacy columns are declared latin1 but hold correct UTF-8 bytes.** Patient 4321's
   middlename is stored as `4C 65 70 61 C3 B1 61`, and `C3 B1` *is* UTF-8 for `ñ`. Nothing is corrupt
   at rest.

   The danger is that a plain `INSERT … SELECT` **transcodes** latin1→utf8mb4 and manufactures
   `LepaÃ±a` — the migration would introduce the corruption, not inherit it. The correct repair is
   `CONVERT(BINARY(col) USING utf8mb4)`, which reinterprets the bytes instead of converting them:
   byte-exact, identity for the ASCII majority, and it fixes all five observed sequences (`Ã±`→`ñ`,
   `â€™`→`’`, `â€˜`→`‘`, `Â°`→`°`, `Å·`→`ŷ`) in one pass.

   **Do not run `CONVERT TO CHARACTER SET`** — that bakes the corruption in permanently.

   Verified after migration: 0 rows contain the byte sequence `C383`, and 609 rows retain genuine
   multibyte characters. Note that checking this with `LIKE '%Ã%'` gives a false positive of ~13,700
   rows, because `utf8mb4_0900_ai_ci` is accent-insensitive and matches every name containing an `A`.
   Test at the byte level with `HEX(col) LIKE '%C383%'`.

6. **Plaintext password** on the single `doctor` row. It is not migrated as-is; the account is
   recreated with a bcrypt hash and the clinic sets a new password on first login.
