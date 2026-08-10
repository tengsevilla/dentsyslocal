-- =============================================================================
-- dentsyslocal legacy migration — step 1 of 4: create the staging database
-- =============================================================================
-- The legacy dump is loaded into a THROWAWAY database and transformed from
-- there. db/legacy/dental_db_v2_2.sql is never modified and never restored
-- directly into dentsyslocal.
--
-- The load itself is a client-level operation (the dump is piped in), so it
-- lives in run.ps1 rather than here. It must be run with:
--
--     SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'
--
-- because the server's pinned sql_mode includes NO_ZERO_DATE, which would
-- reject the 43 '0000-00-00' values in the dump and abort the import.
-- (The dump also sets SQL_MODE = "NO_AUTO_VALUE_ON_ZERO" on its own first
-- line, which has the same effect — the explicit --init-command is belt and
-- braces, so the load does not depend on a detail of phpMyAdmin's output.)
--
-- Re-running this drops any previous staging attempt. That is safe: staging
-- holds no data that does not come straight back from the read-only dump.
-- =============================================================================

DROP DATABASE IF EXISTS `dentsyslocal_staging`;

CREATE DATABASE `dentsyslocal_staging`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;
