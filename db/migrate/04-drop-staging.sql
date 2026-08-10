-- =============================================================================
-- dentsyslocal legacy migration — step 4 of 4: drop the staging database
-- =============================================================================
-- Run only after 03-verify.sql reads PASS on every row.
--
-- Nothing is lost by dropping this: every staging row came from the read-only
-- db/legacy/dental_db_v2_2.sql, and the whole migration can be replayed from
-- that file. Rows that could not be migrated are already preserved in
-- dentsyslocal.legacy_orphan_records / legacy_orphan_treatments.
-- =============================================================================

DROP DATABASE IF EXISTS `dentsyslocal_staging`;
