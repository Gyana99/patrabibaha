-- =====================================================================
-- Rollback of admin_functionality_upgrade.sql
-- ---------------------------------------------------------------------
-- The upgrade only adds the table `advertisement`. The previous code never needed it, so going back
-- to the old code does NOT require this script: leaving the table in place is harmless.
--
-- The table is renamed, not dropped, so banners added in the meantime are kept.
-- WARNING: do not run this where `advertisement` existed before the upgrade (the upgrade skipped it).
-- =====================================================================

RENAME TABLE `advertisement` TO `advertisement_rolled_back`;

-- To bring it back:
--   RENAME TABLE `advertisement_rolled_back` TO `advertisement`;
-- To remove it for good, only after checking that it is empty or no longer needed:
--   DROP TABLE `advertisement_rolled_back`;
