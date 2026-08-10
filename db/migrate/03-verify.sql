-- =============================================================================
-- dentsyslocal legacy migration — step 3 of 4: reconciliation
-- =============================================================================
-- Run against dentsyslocal AFTER 02-transform.sql, while the staging database
-- still exists (several checks compare the two). Every row must read PASS.
--
-- The expected numbers below were measured from the LOADED data, not parsed
-- from the dump text. Two of them differ from db/README.md — see the notes on
-- patient_records and treatments.
-- =============================================================================

USE `dentsyslocal`;

SELECT '--- row count reconciliation ---' AS check_name, '' AS got, '' AS expected, '' AS result
UNION ALL SELECT 'users',
  CAST(COUNT(*) AS CHAR), '1',
  CASE WHEN COUNT(*) = 1 THEN 'PASS' ELSE 'FAIL' END FROM `users`
UNION ALL SELECT 'patients',
  CAST(COUNT(*) AS CHAR), '14497',
  CASE WHEN COUNT(*) = 14497 THEN 'PASS' ELSE 'FAIL' END FROM `patients`

-- db/README.md predicted 16,550 here. 157 of those rows cannot satisfy the
-- foreign key (18 with a NULL idpatient, 139 pointing at deleted patients) and
-- are quarantined instead. 16,393 + 157 = 16,550: nothing is lost.
UNION ALL SELECT 'patient_records',
  CAST(COUNT(*) AS CHAR), '16393',
  CASE WHEN COUNT(*) = 16393 THEN 'PASS' ELSE 'FAIL' END FROM `patient_records`

-- db/README.md predicted 6,551 here. 31 rows point at deleted patients and are
-- quarantined. 6,520 + 31 = 6,551.
UNION ALL SELECT 'treatments',
  CAST(COUNT(*) AS CHAR), '6520',
  CASE WHEN COUNT(*) = 6520 THEN 'PASS' ELSE 'FAIL' END FROM `treatments`

UNION ALL SELECT '--- every legacy row accounted for ---', '', '', ''
UNION ALL SELECT 'patient_records + quarantine = legacy record',
  CAST((SELECT COUNT(*) FROM `patient_records`) + (SELECT COUNT(*) FROM `legacy_orphan_records`) AS CHAR),
  CAST((SELECT COUNT(*) FROM `dentsyslocal_staging`.`record`) AS CHAR),
  CASE WHEN (SELECT COUNT(*) FROM `patient_records`) + (SELECT COUNT(*) FROM `legacy_orphan_records`)
          = (SELECT COUNT(*) FROM `dentsyslocal_staging`.`record`) THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'treatments + quarantine = legacy record_tooth_log',
  CAST((SELECT COUNT(*) FROM `treatments`) + (SELECT COUNT(*) FROM `legacy_orphan_treatments`) AS CHAR),
  CAST((SELECT COUNT(*) FROM `dentsyslocal_staging`.`record_tooth_log`) AS CHAR),
  CASE WHEN (SELECT COUNT(*) FROM `treatments`) + (SELECT COUNT(*) FROM `legacy_orphan_treatments`)
          = (SELECT COUNT(*) FROM `dentsyslocal_staging`.`record_tooth_log`) THEN 'PASS' ELSE 'FAIL' END

UNION ALL SELECT '--- quarantine ---', '', '', ''
UNION ALL SELECT 'orphan records: null_patient_id',
  CAST(COUNT(*) AS CHAR), '18',
  CASE WHEN COUNT(*) = 18 THEN 'PASS' ELSE 'FAIL' END
  FROM `legacy_orphan_records` WHERE `reason` = 'null_patient_id'
UNION ALL SELECT 'orphan records: patient_not_found',
  CAST(COUNT(*) AS CHAR), '139',
  CASE WHEN COUNT(*) = 139 THEN 'PASS' ELSE 'FAIL' END
  FROM `legacy_orphan_records` WHERE `reason` = 'patient_not_found'
UNION ALL SELECT 'orphan treatments: patient_not_found',
  CAST(COUNT(*) AS CHAR), '31',
  CASE WHEN COUNT(*) = 31 THEN 'PASS' ELSE 'FAIL' END
  FROM `legacy_orphan_treatments`

UNION ALL SELECT '--- zero dates eliminated ---', '', '', ''
UNION ALL SELECT 'patients.birthdate = 0000-00-00',
  CAST(COUNT(*) AS CHAR), '0',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `patients` WHERE CAST(`birthdate` AS CHAR) = '0000-00-00'
UNION ALL SELECT 'treatments.treatment_date = 0000-00-00',
  CAST(COUNT(*) AS CHAR), '0',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `treatments` WHERE CAST(`treatment_date` AS CHAR) = '0000-00-00'
UNION ALL SELECT 'patient_records.last_visit = 0000-00-00',
  CAST(COUNT(*) AS CHAR), '0',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `patient_records` WHERE CAST(`last_visit` AS CHAR) = '0000-00-00'
-- 5,225 legacy NULLs + 33 converted zero dates
UNION ALL SELECT 'patients.birthdate IS NULL',
  CAST(COUNT(*) AS CHAR), '5258',
  CASE WHEN COUNT(*) = 5258 THEN 'PASS' ELSE 'FAIL' END
  FROM `patients` WHERE `birthdate` IS NULL
-- legacy had 0 NULL dates; these 10 are the converted zero dates
UNION ALL SELECT 'treatments.treatment_date IS NULL',
  CAST(COUNT(*) AS CHAR), '10',
  CASE WHEN COUNT(*) = 10 THEN 'PASS' ELSE 'FAIL' END
  FROM `treatments` WHERE `treatment_date` IS NULL

UNION ALL SELECT '--- text cleanup ---', '', '', ''
-- 57 empty strings + 11 literal 'null' strings
UNION ALL SELECT 'patients.marital_status IS NULL',
  CAST(COUNT(*) AS CHAR), '68',
  CASE WHEN COUNT(*) = 68 THEN 'PASS' ELSE 'FAIL' END
  FROM `patients` WHERE `marital_status` IS NULL
UNION ALL SELECT 'patients.marital_status literal ''null'' remaining',
  CAST(COUNT(*) AS CHAR), '0',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `patients` WHERE `marital_status` = 'null'
UNION ALL SELECT 'patients: any empty string left in a text column',
  CAST(COUNT(*) AS CHAR), '0',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `patients`
  WHERE `firstname` = '' OR `middlename` = '' OR `lastname` = '' OR `gender` = ''
     OR `address` = '' OR `contact` = '' OR `email` = '' OR `marital_status` = ''
     OR `nickname` = '' OR `nationality` = '' OR `occupation` = '' OR `religion` = ''

UNION ALL SELECT '--- encoding repair ---', '', '', ''
-- 46 patient rows carried a mojibake sequence before the repair; none may remain
UNION ALL SELECT 'patients: mojibake sequences remaining',
  CAST(COUNT(*) AS CHAR), '0',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `patients`
  WHERE CONCAT_WS('|', `firstname`, `middlename`, `lastname`, `address`,
                  `contact`, `email`, `occupation`, `nickname`, `religion`)
        COLLATE utf8mb4_bin REGEXP CONCAT('Ã', '|', 'â€', '|', 'Â', '|', 'Å')
UNION ALL SELECT 'patient 4321 middlename repaired',
  (SELECT `middlename` FROM `patients` WHERE `id` = 4321), 'Lepaña',
  CASE WHEN (SELECT `middlename` COLLATE utf8mb4_bin FROM `patients` WHERE `id` = 4321)
          = 'Lepaña' COLLATE utf8mb4_bin THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'patient 5632 middlename repaired',
  (SELECT `middlename` FROM `patients` WHERE `id` = 5632), 'Acuña',
  CASE WHEN (SELECT `middlename` COLLATE utf8mb4_bin FROM `patients` WHERE `id` = 5632)
          = 'Acuña' COLLATE utf8mb4_bin THEN 'PASS' ELSE 'FAIL' END

UNION ALL SELECT '--- history retained, not de-duplicated ---', '', '', ''
UNION ALL SELECT 'patient 12926 record count',
  CAST(COUNT(*) AS CHAR), '1613',
  CASE WHEN COUNT(*) = 1613 THEN 'PASS' ELSE 'FAIL' END
  FROM `patient_records` WHERE `patient_id` = 12926
UNION ALL SELECT 'patient 14329 record count',
  CAST(COUNT(*) AS CHAR), '1340',
  CASE WHEN COUNT(*) = 1340 THEN 'PASS' ELSE 'FAIL' END
  FROM `patient_records` WHERE `patient_id` = 14329

UNION ALL SELECT '--- ledger ---', '', '', ''
UNION ALL SELECT 'treatments attributed to ruthbuhat',
  CAST(COUNT(*) AS CHAR), '968',
  CASE WHEN COUNT(*) = 968 THEN 'PASS' ELSE 'FAIL' END
  FROM `treatments` t JOIN `users` u ON u.`id` = t.`created_by`
  WHERE u.`username` = 'ruthbuhat'
UNION ALL SELECT 'treatments with no attribution (created_by NULL)',
  CAST(COUNT(*) AS CHAR), '5552',
  CASE WHEN COUNT(*) = 5552 THEN 'PASS' ELSE 'FAIL' END
  FROM `treatments` WHERE `created_by` IS NULL
-- 82 legacy rows carry status '2', but 20 of them are among the 31 quarantined
-- orphans, so 62 land in treatments as soft-deleted.
UNION ALL SELECT 'treatments soft-deleted (legacy status 2)',
  CAST(COUNT(*) AS CHAR), '62',
  CASE WHEN COUNT(*) = 62 THEN 'PASS' ELSE 'FAIL' END
  FROM `treatments` WHERE `deleted_at` IS NOT NULL
UNION ALL SELECT 'quarantined treatments with legacy status 2',
  CAST(COUNT(*) AS CHAR), '20',
  CASE WHEN COUNT(*) = 20 THEN 'PASS' ELSE 'FAIL' END
  FROM `legacy_orphan_treatments` WHERE `legacy_status` = '2'

-- legacy_status is reference material: it must survive byte-for-byte, including
-- the NULL vs '1' distinction. Compared row by row against staging with
-- NULL-safe equality rather than against hardcoded totals, so it stays honest
-- even if the source dump is ever refreshed.
UNION ALL SELECT 'treatments.legacy_status matches staging row for row',
  CAST(COUNT(*) AS CHAR), '0 mismatches',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `treatments` t
  JOIN `dentsyslocal_staging`.`record_tooth_log` s ON s.`id_toothlog` = t.`id`
  WHERE NOT (t.`legacy_status` <=> NULLIF(TRIM(s.`status`), ''))
UNION ALL SELECT 'treatments.legacy_status = 2 agrees with deleted_at',
  CAST(COUNT(*) AS CHAR), '0 disagreements',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `treatments`
  WHERE (`legacy_status` = '2') <> (`deleted_at` IS NOT NULL)

UNION ALL SELECT '--- legacy ids and counters preserved ---', '', '', ''
UNION ALL SELECT 'MAX(patients.id)',
  CAST(MAX(`id`) AS CHAR), '14744',
  CASE WHEN MAX(`id`) = 14744 THEN 'PASS' ELSE 'FAIL' END FROM `patients`
UNION ALL SELECT 'MAX(treatments.id)',
  CAST(MAX(`id`) AS CHAR), '6600',
  CASE WHEN MAX(`id`) = 6600 THEN 'PASS' ELSE 'FAIL' END FROM `treatments`
UNION ALL SELECT 'patients AUTO_INCREMENT',
  CAST(`AUTO_INCREMENT` AS CHAR), '14745',
  CASE WHEN `AUTO_INCREMENT` = 14745 THEN 'PASS' ELSE 'FAIL' END
  FROM `information_schema`.`TABLES`
  WHERE `TABLE_SCHEMA` = 'dentsyslocal' AND `TABLE_NAME` = 'patients'
UNION ALL SELECT 'treatments AUTO_INCREMENT',
  CAST(`AUTO_INCREMENT` AS CHAR), '6601',
  CASE WHEN `AUTO_INCREMENT` = 6601 THEN 'PASS' ELSE 'FAIL' END
  FROM `information_schema`.`TABLES`
  WHERE `TABLE_SCHEMA` = 'dentsyslocal' AND `TABLE_NAME` = 'treatments'

UNION ALL SELECT '--- schema invariants ---', '', '', ''
UNION ALL SELECT 'every table is InnoDB/utf8mb4_0900_ai_ci',
  CAST(COUNT(*) AS CHAR), '0 non-conforming',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `information_schema`.`TABLES`
  WHERE `TABLE_SCHEMA` = 'dentsyslocal'
    AND (`ENGINE` <> 'InnoDB' OR `TABLE_COLLATION` <> 'utf8mb4_0900_ai_ci')
UNION ALL SELECT 'every table has a primary key',
  CAST(COUNT(*) AS CHAR), '0 without',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `information_schema`.`TABLES` t
  WHERE t.`TABLE_SCHEMA` = 'dentsyslocal' AND t.`TABLE_TYPE` = 'BASE TABLE'
    AND NOT EXISTS (
      SELECT 1 FROM `information_schema`.`STATISTICS` s
      WHERE s.`TABLE_SCHEMA` = t.`TABLE_SCHEMA`
        AND s.`TABLE_NAME` = t.`TABLE_NAME` AND s.`INDEX_NAME` = 'PRIMARY')
UNION ALL SELECT 'no patient_records row without a patient',
  CAST(COUNT(*) AS CHAR), '0',
  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END
  FROM `patient_records` r LEFT JOIN `patients` p ON p.`id` = r.`patient_id`
  WHERE p.`id` IS NULL;


-- =============================================================================
-- Search plan — must be a FULLTEXT / range read, never a full scan of 14k rows.
-- =============================================================================

-- 1. The primary search path: FULLTEXT, boolean mode, trailing wildcard.
EXPLAIN
SELECT `id`, `firstname`, `middlename`, `lastname`
FROM `patients`
WHERE MATCH(`firstname`, `middlename`, `lastname`) AGAINST ('buha*' IN BOOLEAN MODE)
  AND `deleted_at` IS NULL
LIMIT 20;

-- 2. The short-term fallback (1-2 characters, below innodb_ft_min_token_size).
--    Must be a PREFIX LIKE so it can range-scan idx_patients_active_name.
EXPLAIN
SELECT `id`, `firstname`, `lastname`
FROM `patients`
WHERE `deleted_at` IS NULL AND `lastname` LIKE 'Uy%'
ORDER BY `lastname`, `firstname`
LIMIT 20;

-- 3. Phone lookup.
EXPLAIN
SELECT `id`, `firstname`, `lastname`, `contact`
FROM `patients`
WHERE `contact` LIKE '0921%'
LIMIT 20;

-- 4. The default paginated list.
EXPLAIN
SELECT `id`, `firstname`, `lastname`
FROM `patients`
WHERE `deleted_at` IS NULL
ORDER BY `lastname`, `firstname`
LIMIT 20 OFFSET 0;

-- 5. A patient's ledger, newest first.
EXPLAIN
SELECT `id`, `treatment`, `debit`, `credit`, `balance`, `treatment_date`
FROM `treatments`
WHERE `patient_id` = 12926 AND `deleted_at` IS NULL
ORDER BY `treatment_date` DESC
LIMIT 50;
