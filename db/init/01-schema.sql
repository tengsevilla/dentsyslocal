-- =============================================================================
-- dentsyslocal — 01-schema.sql
-- =============================================================================
-- Applied in filename order to a fresh MySQL 8.4 server (127.0.0.1:3307).
-- ONCE THIS FILE HAS BEEN APPLIED TO THE CLINIC PC IT IS FROZEN.
-- Later changes go in a new, higher-numbered file — never edit this one.
--
-- Conventions (db/README.md, CLAUDE.md):
--   * InnoDB, utf8mb4 / utf8mb4_0900_ai_ci, real primary key, declared FKs.
--   * sql_mode is pinned server-side and includes NO_ZERO_DATE. Every column
--     that holds a legacy date is NULL-able; no zero-date defaults anywhere.
--   * The API connects as rootdev. No application user is created here.
--
-- DELIBERATE DEVIATION from the express-backend skill's "CHAR(36) + UUID() for
-- all PKs" rule: patients.id and treatments.id carry the ORIGINAL legacy ids
-- forward, because the clinic refers to patients by number. That forces INT
-- keys, and INT is then used consistently across every table rather than
-- mixing key types. AUTO_INCREMENT resumes where the legacy system left off
-- (patients 14745, treatments 6601).
-- =============================================================================

CREATE DATABASE IF NOT EXISTS `dentsyslocal`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE `dentsyslocal`;


-- -----------------------------------------------------------------------------
-- users  <- legacy `doctor`
-- -----------------------------------------------------------------------------
-- No role column: the clinic decided every user has equal permissions.
-- The legacy plaintext password is NOT carried over; the account is recreated
-- with a bcrypt hash by db/migrate/02-transform.sql.
-- -----------------------------------------------------------------------------
CREATE TABLE `users` (
  `id`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username`      VARCHAR(32)  NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,          -- bcrypt, 60 chars today
  `name`          VARCHAR(64)  NOT NULL,
  `email`         VARCHAR(120) NULL,
  `is_active`     TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                        ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- -----------------------------------------------------------------------------
-- patients  <- legacy `patient`
-- -----------------------------------------------------------------------------
-- Column changes from legacy:
--   status      -> marital_status   (it holds Single/Married/Widowed; it was
--                                    never a record state)
--   display_pic -> photo_path       (the longblob is 100% NULL across all
--                                    14,497 rows; files now live on disk)
--   date_created  -> created_at
--   last_modified -> updated_at
--   NEW deleted_at                  (soft delete — legacy had no such concept)
--
-- Widths are kept at or above the legacy widths; the longest observed values
-- are address 60, contact 15, email 34, firstname 28, middlename 30,
-- lastname 15, so nothing truncates.
--
-- `age` is kept as stored rather than derived: birthdate is NULL on 5,225 rows
-- so it cannot be recomputed. It is SMALLINT because the legacy data contains
-- at least one row where a year (2017) was typed into the age field; that
-- value is migrated as-is rather than silently "corrected".
-- -----------------------------------------------------------------------------
CREATE TABLE `patients` (
  `id`                 INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `firstname`          VARCHAR(45)   NULL,
  `middlename`         VARCHAR(45)   NULL,
  `lastname`           VARCHAR(45)   NULL,
  `age`                SMALLINT UNSIGNED NULL,
  `gender`             VARCHAR(45)   NULL,
  `address`            VARCHAR(120)  NULL,
  `contact`            VARCHAR(15)   NULL,
  `email`              VARCHAR(120)  NULL,
  `marital_status`     VARCHAR(45)   NULL,
  `birthdate`          DATE          NULL,        -- 33 legacy zero-dates -> NULL
  `nickname`           VARCHAR(64)   NULL,
  `nationality`        VARCHAR(64)   NULL,
  `occupation`         VARCHAR(64)   NULL,
  `religion`           VARCHAR(64)   NULL,
  `address_tel`        VARCHAR(64)   NULL,
  `office_address`     VARCHAR(64)   NULL,
  `office_address_tel` VARCHAR(64)   NULL,
  `referred_by`        VARCHAR(64)   NULL,
  `referred_by_mobile` VARCHAR(64)   NULL,
  `guardian`           VARCHAR(64)   NULL,
  `guardian_mobile`    VARCHAR(64)   NULL,
  `photo_path`         VARCHAR(255)  NULL,        -- relative to STORAGE_ROOT
  `deleted_at`         DATETIME      NULL,
  `created_at`         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
                                              ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),

  -- Patient search is the hottest query in the app (14,497 rows and growing).
  -- Sanctioned search paths, in order of preference:
  --   1. term >= 3 chars : MATCH(firstname, middlename, lastname)
  --                        AGAINST ('term*' IN BOOLEAN MODE)
  --   2. term  < 3 chars : lastname LIKE 'te%' — a PREFIX match, which uses
  --                        idx_patients_active_name as a range scan.
  --                        innodb_ft_min_token_size is 3, so 1-2 character
  --                        terms are invisible to the FULLTEXT index and MUST
  --                        take this path. Measured on the migrated data:
  --                        6 patients surnamed "Sy", 83 surnamed "So".
  --   3. digits          : contact LIKE '0917%' via idx_patients_contact.
  -- LIKE '%term%' is never acceptable — it scans all 14k rows.
  FULLTEXT KEY `ft_patients_name` (`firstname`, `middlename`, `lastname`),

  -- Serves `sort=name`: WHERE deleted_at IS NULL ORDER BY lastname, firstname.
  -- Leading deleted_at is not a lone low-cardinality index — it is the composite
  -- that matches that query's WHERE + ORDER BY, and it also serves the
  -- short-term prefix fallback above.
  KEY `idx_patients_active_name` (`deleted_at`, `lastname`, `firstname`),

  KEY `idx_patients_contact` (`contact`),
  -- Serves BOTH the new-patients-over-time report and the DEFAULT patient list,
  -- which is `ORDER BY created_at DESC` (newest first). Name-ascending would
  -- open the page on 259 legacy junk rows sorting ahead of the first real
  -- surname, so it is an option rather than the default.
  KEY `idx_patients_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  AUTO_INCREMENT=14745;


-- -----------------------------------------------------------------------------
-- patient_records  <- legacy `record`  (the oral examination)
-- -----------------------------------------------------------------------------
-- ONE-TO-MANY, deliberately. 16,550 legacy rows cover only 13,290 distinct
-- patients: patient 12926 has 1,613 rows and 14329 has 1,340, because the old
-- app inserted on every save instead of updating. The clinic wants that history
-- kept, so this table gets a surrogate PK and an FK — and explicitly NO unique
-- constraint on patient_id, which would reject the very rows being kept.
-- Readers wanting "current findings" ORDER BY last_visit DESC and take the first.
--
-- Legacy `record` had no timestamps at all, so created_at is the migration
-- time, not the clinical date. last_visit is the clinical date — order by it.
-- -----------------------------------------------------------------------------
CREATE TABLE `patient_records` (
  `id`             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `patient_id`     INT UNSIGNED NOT NULL,
  `oral_hyg`       VARCHAR(45)  NULL,
  `tongue`         VARCHAR(45)  NULL,
  `lips`           VARCHAR(45)  NULL,
  `gingi`          VARCHAR(45)  NULL,
  `circ_deposit`   VARCHAR(45)  NULL,
  `muc_mem`        VARCHAR(45)  NULL,
  `recommendation` TEXT         NULL,
  `dent_oralex`    TINYINT(1)   NOT NULL DEFAULT 0,
  `dent_oralprop`  TINYINT(1)   NOT NULL DEFAULT 0,
  `dent_others`    TINYINT(1)   NOT NULL DEFAULT 0,
  `dent_lcc`       TINYINT(1)   NOT NULL DEFAULT 0,
  `dent_extract`   TINYINT(1)   NOT NULL DEFAULT 0,
  `last_visit`     DATE         NULL,
  `created_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                        ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_patient_records_patient_visit` (`patient_id`, `last_visit`),
  CONSTRAINT `fk_patient_records_patient`
    FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- -----------------------------------------------------------------------------
-- treatments  <- legacy `record_tooth_log`  (the treatment + payment ledger)
-- -----------------------------------------------------------------------------
-- Column changes from legacy:
--   id_toothlog -> id             (preserved; AUTO_INCREMENT resumes at 6601)
--   date        -> treatment_date (`date` is a keyword; the rename is for
--                                  readability, the values are unchanged)
--   debit/credit/balance INT -> DECIMAL(10,2). Money is never a float and
--                                  never an int. balance is signed: the legacy
--                                  data ranges -30,000 to 35,000.
--   username    -> created_by     FK to users, NULL-able. Attribution is
--                                  genuinely absent on 5,583 of 6,551 rows;
--                                  it is modelled as NULL rather than invented.
--   status      -> legacy_status, RETAINED verbatim as reference material,
--                                  with legacy status '2' additionally driving
--                                  deleted_at. See the column comment below.
-- -----------------------------------------------------------------------------
CREATE TABLE `treatments` (
  `id`             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `patient_id`     INT UNSIGNED  NOT NULL,
  `treatment`      TEXT          NULL,
  `debit`          DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `credit`         DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `balance`        DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `treatment_date` DATE          NULL,            -- 10 legacy zero-dates -> NULL
  `created_by`     INT UNSIGNED  NULL,
  `deleted_at`     DATETIME      NULL,
  -- Legacy `record_tooth_log`.status, kept verbatim as REFERENCE MATERIAL at
  -- the client's request ("keep the record and we will use this data as
  -- reference to build the next app"). Legend from the legacy column comment:
  -- 0 = temporary, 1 = logged, 2 = deleted. The observed distribution is
  -- NULL / '1' / '2' only; no row carries '0'.
  --
  -- The application must NOT read this column — deleted_at is the live soft
  -- delete flag and '2' is already reflected there. It exists only so the
  -- '1' vs NULL distinction is not destroyed, since that window closes the
  -- moment this file is applied to the clinic PC and frozen.
  `legacy_status`  VARCHAR(45)   NULL,
  `created_at`     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
                                          ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_treatments_patient_date` (`patient_id`, `treatment_date`),
  KEY `idx_treatments_date` (`treatment_date`),   -- daily/monthly income report
  KEY `idx_treatments_created_by` (`created_by`),
  CONSTRAINT `fk_treatments_patient`
    FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_treatments_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  AUTO_INCREMENT=6601;


-- -----------------------------------------------------------------------------
-- appointments  — replaces legacy `schedule`
-- -----------------------------------------------------------------------------
-- Legacy `schedule` was empty (0 rows) and had no primary key. Nothing is
-- migrated; this is designed fresh for the month-grid calendar.
-- -----------------------------------------------------------------------------
CREATE TABLE `appointments` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `patient_id` INT UNSIGNED NOT NULL,
  `starts_at`  DATETIME     NOT NULL,
  `note`       VARCHAR(255) NULL,
  `status`     ENUM('booked','completed','cancelled','no_show')
                            NOT NULL DEFAULT 'booked',
  `created_by` INT UNSIGNED NULL,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                     ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_appointments_starts_at` (`starts_at`),          -- calendar range read
  KEY `idx_appointments_patient_starts` (`patient_id`, `starts_at`),
  KEY `idx_appointments_created_by` (`created_by`),
  CONSTRAINT `fk_appointments_patient`
    FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_appointments_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- -----------------------------------------------------------------------------
-- patient_files  — new. Photos, x-rays, scanned documents.
-- -----------------------------------------------------------------------------
-- `path` and `thumb_path` are RELATIVE TO STORAGE_ROOT and must never be
-- absolute — the storage root has to stay movable, and a backup restored to a
-- different drive letter must still resolve. Example value:
--   patients/412/xrays/9f1c....jpg
-- Files are streamed by an authenticated Express route only; the storage root
-- is never express.static-served.
-- -----------------------------------------------------------------------------
CREATE TABLE `patient_files` (
  `id`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `patient_id`    INT UNSIGNED NOT NULL,
  `kind`          ENUM('photo','xray','doc') NOT NULL,
  `path`          VARCHAR(255) NOT NULL,
  `original_name` VARCHAR(255) NOT NULL,
  `mime_type`     VARCHAR(100) NOT NULL,
  `size_bytes`    INT UNSIGNED NOT NULL,
  `thumb_path`    VARCHAR(255) NULL,
  `uploaded_by`   INT UNSIGNED NULL,
  `deleted_at`    DATETIME     NULL,
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                        ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  -- Two rows can never point at the same file on disk; makes the compensating
  -- unlink on DB failure unambiguous.
  UNIQUE KEY `uq_patient_files_path` (`path`),
  KEY `idx_patient_files_patient_kind` (`patient_id`, `kind`, `deleted_at`),
  KEY `idx_patient_files_uploaded_by` (`uploaded_by`),
  CONSTRAINT `fk_patient_files_patient`
    FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_patient_files_uploaded_by`
    FOREIGN KEY (`uploaded_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- =============================================================================
-- Quarantine tables — legacy rows that cannot satisfy a foreign key.
-- =============================================================================
-- These live in db/init/ rather than being created by the migration so that a
-- fresh database built from db/init/*.sql alone still matches the live schema.
-- They are for human review, NOT for the application to read. Nothing is
-- deleted; a row lands here only because there is no patient to attach it to.
--
-- Deliberately no FK on legacy_idpatient — that is the entire point.
-- =============================================================================

CREATE TABLE `legacy_orphan_records` (
  `id`               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `reason`           ENUM('null_patient_id','patient_not_found') NOT NULL,
  `legacy_idpatient` INT          NULL,
  `oral_hyg`         VARCHAR(45)  NULL,
  `tongue`           VARCHAR(45)  NULL,
  `lips`             VARCHAR(45)  NULL,
  `gingi`            VARCHAR(45)  NULL,
  `circ_deposit`     VARCHAR(45)  NULL,
  `muc_mem`          VARCHAR(45)  NULL,
  `recommendation`   TEXT         NULL,
  `dent_oralex`      INT          NULL,
  `dent_oralprop`    INT          NULL,
  `dent_others`      INT          NULL,
  `dent_lcc`         INT          NULL,
  `dent_extract`     INT          NULL,
  `last_visit`       DATE         NULL,
  `quarantined_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_legacy_orphan_records_reason` (`reason`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `legacy_orphan_treatments` (
  `id`               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `reason`           ENUM('patient_not_found') NOT NULL,
  `legacy_id`        INT           NULL,          -- original id_toothlog
  `legacy_idpatient` INT           NULL,
  `treatment`        TEXT          NULL,
  `debit`            DECIMAL(10,2) NULL,
  `credit`           DECIMAL(10,2) NULL,
  `balance`          DECIMAL(10,2) NULL,
  `treatment_date`   DATE          NULL,
  `legacy_status`    VARCHAR(45)   NULL,
  `legacy_username`  VARCHAR(32)   NULL,
  `quarantined_at`   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_legacy_orphan_treatments_reason` (`reason`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
