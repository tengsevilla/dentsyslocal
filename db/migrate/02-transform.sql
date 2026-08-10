-- =============================================================================
-- dentsyslocal legacy migration — step 2 of 4: transform staging -> dentsyslocal
-- =============================================================================
-- Prerequisites:
--   * db/init/01-schema.sql has been applied (dentsyslocal exists, tables empty)
--   * db/migrate/01-create-staging.sql has run and the dump has been loaded
--
-- Run ONCE. patients.id and treatments.id carry explicit legacy ids, so a
-- second run collides on the primary key rather than silently duplicating.
-- run.ps1 refuses to start if the target tables are not empty.
--
-- This file runs under the server's PINNED sql_mode (NO_ZERO_DATE included) on
-- purpose: if a zero date ever escaped the cleanup below, the insert must fail
-- loudly here rather than land in the clinic's database.
-- -----------------------------------------------------------------------------
-- ENCODING — read this before changing any CONVERT() below.
--
-- The legacy columns are declared latin1 but hold UTF-8 BYTES: patient 4321's
-- middlename is stored as 4C 65 70 61 C3 B1 61, and C3 B1 is UTF-8 for 'ñ'.
-- Transcoding those bytes latin1 -> utf8mb4 (which is what a plain
-- INSERT ... SELECT across the two databases does, and what
-- ALTER TABLE ... CONVERT TO CHARACTER SET would bake in permanently) turns
-- C3 B1 into C3 83 C2 B1 and renders as 'LepaÃ±a'. That is the corruption
-- db/README.md warns about.
--
-- The fix is to REINTERPRET the stored bytes as utf8mb4 instead of transcoding
-- them: CONVERT(BINARY(col) USING utf8mb4). It is byte-exact, it is the identity
-- function for the pure-ASCII majority, and it repairs all five affected
-- sequences in the dump uniformly:
--
--     stored bytes    transcoded (wrong)   reinterpreted (correct)
--     C3 B1           Ã±                   ñ
--     E2 80 99        â€™                  ’
--     E2 80 98        â€˜                  ‘
--     C2 B0           Â°                   °
--     C5 B7           Å·                   ŷ
--
-- Verified against the loaded staging data: 0 columns fail to convert (no
-- invalid UTF-8 anywhere), 46 patient rows carry one of these sequences before
-- the fix, and 0 carry one after. 03-verify.sql asserts that.
--
-- This is a targeted per-column repair, NOT a table-wide character set
-- conversion. Do not replace it with ALTER TABLE ... CONVERT TO CHARACTER SET.
-- -----------------------------------------------------------------------------
-- TEXT CLEANUP applied to every migrated text column:
--     NULLIF(TRIM(CONVERT(BINARY(col) USING utf8mb4)), '')
-- i.e. reinterpret bytes -> trim -> empty string becomes NULL. In this data
-- '' unambiguously means "not recorded" (nickname is blank on 14,145 of 14,497
-- rows), and NULL is the honest representation of absent.
--
-- patient.status additionally strips the 11 literal 'null' strings.
-- =============================================================================

USE `dentsyslocal`;

-- One timestamp for the whole run, so every row migrated in this pass is
-- identifiable and the soft-delete marks below all agree.
SET @migrated_at = NOW();

START TRANSACTION;


-- -----------------------------------------------------------------------------
-- 1. users  <- doctor
-- -----------------------------------------------------------------------------
-- The legacy password is plaintext ('ruthbuhat') and is NOT migrated. The
-- account is recreated with a bcrypt hash (cost 12) of the temporary password
--
--     ChangeMe!2026
--
-- which the clinic must replace on first login. The legacy `role` column
-- ('superdoc') is dropped: all users have equal permissions.
-- -----------------------------------------------------------------------------
INSERT INTO `users` (`username`, `password_hash`, `name`, `email`, `is_active`)
SELECT
  NULLIF(TRIM(CONVERT(BINARY(d.`username`) USING utf8mb4)), ''),
  '$2b$12$WZHkJjmddMzrYK5r/jznPOsdMuN0H7pXEEP7oYVz0uwR5fzdhNMNK',
  NULLIF(TRIM(CONVERT(BINARY(d.`name`) USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(d.`email`) USING utf8mb4)), ''),
  1
FROM `dentsyslocal_staging`.`doctor` d;


-- -----------------------------------------------------------------------------
-- 2. patients  <- patient
-- -----------------------------------------------------------------------------
-- Legacy ids preserved exactly. birthdate: the 33 '0000-00-00' values become
-- NULL, detected with YEAR(x) = 0.
--
-- Do NOT rewrite that test as NULLIF(x, '0000-00-00') — comparing a DATE
-- against the zero-date literal is itself rejected under NO_ZERO_DATE. And do
-- NOT route it through a string, e.g.
--     CAST(NULLIF(CAST(birthdate AS CHAR), '0000-00-00') AS DATE)
-- which looks correct, raises no error on its own, and silently returns NULL
-- for EVERY row — it nulls all 14,497 birthdates instead of 33. YEAR(x) = 0 is
-- a plain numeric test on a temporal value, with no string round trip to get
-- wrong; it yields exactly 5,258 NULLs (5,225 already NULL + 33 zero dates).
--
-- display_pic is dropped (100% NULL over all 14,497 rows); photo_path stays
-- NULL until a photo is uploaded.
-- -----------------------------------------------------------------------------
INSERT INTO `patients` (
  `id`, `firstname`, `middlename`, `lastname`, `age`, `gender`, `address`,
  `contact`, `email`, `marital_status`, `birthdate`, `nickname`, `nationality`,
  `occupation`, `religion`, `address_tel`, `office_address`,
  `office_address_tel`, `referred_by`, `referred_by_mobile`, `guardian`,
  `guardian_mobile`, `photo_path`, `deleted_at`, `created_at`, `updated_at`
)
SELECT
  p.`idpatient`,
  NULLIF(TRIM(CONVERT(BINARY(p.`firstname`)          USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`middlename`)         USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`lastname`)           USING utf8mb4)), ''),
  p.`age`,
  NULLIF(TRIM(CONVERT(BINARY(p.`gender`)             USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`address`)            USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`contact`)            USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`email`)              USING utf8mb4)), ''),
  -- marital status: '' -> NULL and the 11 literal 'null' strings -> NULL
  NULLIF(NULLIF(TRIM(CONVERT(BINARY(p.`status`)      USING utf8mb4)), ''), 'null'),
  IF(YEAR(p.`birthdate`) = 0, NULL, p.`birthdate`),
  NULLIF(TRIM(CONVERT(BINARY(p.`nickname`)           USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`nationality`)        USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`occupation`)         USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`religion`)           USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`address_tel`)        USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`office_address`)     USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`office_address_tel`) USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`referred_by`)        USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`referred_by_mobile`) USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`guardian`)           USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(p.`guardian_mobile`)    USING utf8mb4)), ''),
  NULL,                      -- photo_path: greenfield, nothing to extract
  NULL,                      -- deleted_at: legacy had no soft delete
  p.`date_created`,
  p.`last_modified`
FROM `dentsyslocal_staging`.`patient` p;


-- -----------------------------------------------------------------------------
-- 3. patient_records  <- record   (rows that have a real patient)
-- -----------------------------------------------------------------------------
-- ALL rows with a resolvable patient are migrated — no de-duplication and no
-- collapsing to the latest. Patient 12926 keeps all 1,613 of its rows.
--
-- created_at is the migration timestamp, not a clinical date: legacy `record`
-- carried no timestamps at all. last_visit is the clinical date; order by that.
-- -----------------------------------------------------------------------------
INSERT INTO `patient_records` (
  `patient_id`, `oral_hyg`, `tongue`, `lips`, `gingi`, `circ_deposit`,
  `muc_mem`, `recommendation`, `dent_oralex`, `dent_oralprop`, `dent_others`,
  `dent_lcc`, `dent_extract`, `last_visit`, `created_at`, `updated_at`
)
SELECT
  r.`idpatient`,
  NULLIF(TRIM(CONVERT(BINARY(r.`oral_hyg`)       USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`tongue`)         USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`lips`)           USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`gingi`)          USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`circ_deposit`)   USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`muc_mem`)        USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`recommendation`) USING utf8mb4)), ''),
  COALESCE(r.`dent_oralex`,   0),
  COALESCE(r.`dent_oralprop`, 0),
  COALESCE(r.`dent_others`,   0),
  COALESCE(r.`dent_lcc`,      0),
  COALESCE(r.`dent_extract`,  0),
  IF(YEAR(r.`last_visit`) = 0, NULL, r.`last_visit`),
  @migrated_at,
  @migrated_at
FROM `dentsyslocal_staging`.`record` r
JOIN `dentsyslocal_staging`.`patient` p ON p.`idpatient` = r.`idpatient`;


-- -----------------------------------------------------------------------------
-- 4. legacy_orphan_records  <- record   (rows with no patient to attach to)
-- -----------------------------------------------------------------------------
-- Quarantined for review, NEVER deleted. Two distinct reasons:
--   null_patient_id   —  18 rows, idpatient IS NULL          (in db/README.md)
--   patient_not_found — 139 rows, idpatient points at a patient that no longer
--                       exists (mostly ids 1-9, below the lowest surviving
--                       patient id of 10 — the legacy app deleted patients and
--                       left their exam rows behind). NOT in db/README.md;
--                       found by joining the loaded data.
-- 16,393 migrated + 157 quarantined = 16,550 legacy rows, all accounted for.
-- -----------------------------------------------------------------------------
INSERT INTO `legacy_orphan_records` (
  `reason`, `legacy_idpatient`, `oral_hyg`, `tongue`, `lips`, `gingi`,
  `circ_deposit`, `muc_mem`, `recommendation`, `dent_oralex`, `dent_oralprop`,
  `dent_others`, `dent_lcc`, `dent_extract`, `last_visit`, `quarantined_at`
)
SELECT
  CASE WHEN r.`idpatient` IS NULL THEN 'null_patient_id'
       ELSE 'patient_not_found' END,
  r.`idpatient`,
  NULLIF(TRIM(CONVERT(BINARY(r.`oral_hyg`)       USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`tongue`)         USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`lips`)           USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`gingi`)          USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`circ_deposit`)   USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`muc_mem`)        USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(r.`recommendation`) USING utf8mb4)), ''),
  r.`dent_oralex`, r.`dent_oralprop`, r.`dent_others`, r.`dent_lcc`,
  r.`dent_extract`,
  IF(YEAR(r.`last_visit`) = 0, NULL, r.`last_visit`),
  @migrated_at
FROM `dentsyslocal_staging`.`record` r
LEFT JOIN `dentsyslocal_staging`.`patient` p ON p.`idpatient` = r.`idpatient`
WHERE p.`idpatient` IS NULL;


-- -----------------------------------------------------------------------------
-- 5. treatments  <- record_tooth_log   (rows that have a real patient)
-- -----------------------------------------------------------------------------
-- id_toothlog preserved as id. debit/credit/balance INT -> DECIMAL(10,2).
-- The 10 '0000-00-00' dates become NULL.
--
-- username -> created_by: 'ruthbuhat' resolves to that user's id; the 5,583
-- blank rows resolve to NULL via the LEFT JOIN, because the attribution is
-- genuinely absent and inventing one would be worse than admitting it.
--
-- Legacy status: '2' (82 rows) means deleted -> deleted_at is set to the
-- migration timestamp, the only defensible value since legacy recorded no
-- deletion time.
--
-- The raw value is ALSO kept verbatim in legacy_status, so the '1' (3,069) vs
-- NULL (3,400) distinction survives as reference material. Nothing in this
-- migration is discarded.
-- -----------------------------------------------------------------------------
INSERT INTO `treatments` (
  `id`, `patient_id`, `treatment`, `debit`, `credit`, `balance`,
  `treatment_date`, `created_by`, `deleted_at`, `legacy_status`,
  `created_at`, `updated_at`
)
SELECT
  t.`id_toothlog`,
  t.`idpatient`,
  NULLIF(TRIM(CONVERT(BINARY(t.`treatment`) USING utf8mb4)), ''),
  COALESCE(t.`debit`,   0),
  COALESCE(t.`credit`,  0),
  COALESCE(t.`balance`, 0),
  IF(YEAR(t.`date`) = 0, NULL, t.`date`),
  u.`id`,
  CASE WHEN TRIM(t.`status`) = '2' THEN @migrated_at ELSE NULL END,
  NULLIF(TRIM(CONVERT(BINARY(t.`status`) USING utf8mb4)), ''),
  @migrated_at,
  @migrated_at
FROM `dentsyslocal_staging`.`record_tooth_log` t
JOIN `dentsyslocal_staging`.`patient` p ON p.`idpatient` = t.`idpatient`
LEFT JOIN `users` u
  ON u.`username` = NULLIF(TRIM(CONVERT(BINARY(t.`username`) USING utf8mb4)), '');


-- -----------------------------------------------------------------------------
-- 6. legacy_orphan_treatments  <- record_tooth_log   (no patient to attach to)
-- -----------------------------------------------------------------------------
-- 31 ledger rows point at patients that no longer exist. Also NOT documented in
-- db/README.md. Quarantined, not deleted.
-- 6,520 migrated + 31 quarantined = 6,551 legacy rows, all accounted for.
-- -----------------------------------------------------------------------------
INSERT INTO `legacy_orphan_treatments` (
  `reason`, `legacy_id`, `legacy_idpatient`, `treatment`, `debit`, `credit`,
  `balance`, `treatment_date`, `legacy_status`, `legacy_username`,
  `quarantined_at`
)
SELECT
  'patient_not_found',
  t.`id_toothlog`,
  t.`idpatient`,
  NULLIF(TRIM(CONVERT(BINARY(t.`treatment`) USING utf8mb4)), ''),
  t.`debit`, t.`credit`, t.`balance`,
  IF(YEAR(t.`date`) = 0, NULL, t.`date`),
  NULLIF(TRIM(CONVERT(BINARY(t.`status`)   USING utf8mb4)), ''),
  NULLIF(TRIM(CONVERT(BINARY(t.`username`) USING utf8mb4)), ''),
  @migrated_at
FROM `dentsyslocal_staging`.`record_tooth_log` t
LEFT JOIN `dentsyslocal_staging`.`patient` p ON p.`idpatient` = t.`idpatient`
WHERE p.`idpatient` IS NULL;


COMMIT;


-- -----------------------------------------------------------------------------
-- 7. Resume the legacy AUTO_INCREMENT counters.
-- -----------------------------------------------------------------------------
-- Inserting explicit ids already leaves these at max(id)+1, which is exactly
-- 14745 and 6601. Stated explicitly so the guarantee is visible rather than
-- incidental, and so it still holds if the source data ever changes.
-- (DDL, so it cannot participate in the transaction above.)
-- -----------------------------------------------------------------------------
ALTER TABLE `patients`   AUTO_INCREMENT = 14745;
ALTER TABLE `treatments` AUTO_INCREMENT = 6601;
