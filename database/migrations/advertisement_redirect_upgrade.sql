-- =====================================================================
-- Advertisement banners: redirect URL, title, display order, start date
-- ---------------------------------------------------------------------
-- Adds four NULL-able / defaulted columns to `advertisement`. Existing rows and
-- columns are not changed, so the old admin screens and old public queries keep working.
-- Safe to run twice (each column is added only when it is missing); works on MySQL 5.7+/8
-- and MariaDB.
--
--   mysql -u USER -p DATABASE_NAME < advertisement_redirect_upgrade.sql
-- Rollback: advertisement_redirect_rollback.sql
--
--   title         short label, used as the image alt text on the public site
--   redirect_url  where a click on the banner goes (http/https URL or a site path like /membership)
--   sort_order    lower numbers are shown first within a position (default 0)
--   start_date    YYYY-MM-DD; the banner is shown from this day (NULL = immediately)
--   updated_At    ISO time of the last edit from the admin panel
-- =====================================================================

SET @db := DATABASE();

SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'title') = 0,
  'ALTER TABLE `advertisement` ADD COLUMN `title` VARCHAR(150) NULL DEFAULT NULL AFTER `image`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'redirect_url') = 0,
  'ALTER TABLE `advertisement` ADD COLUMN `redirect_url` VARCHAR(500) NULL DEFAULT NULL AFTER `title`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'sort_order') = 0,
  'ALTER TABLE `advertisement` ADD COLUMN `sort_order` INT(11) NOT NULL DEFAULT 0 AFTER `type`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'start_date') = 0,
  'ALTER TABLE `advertisement` ADD COLUMN `start_date` VARCHAR(45) NULL DEFAULT NULL AFTER `created_At`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'updated_At') = 0,
  'ALTER TABLE `advertisement` ADD COLUMN `updated_At` VARCHAR(45) NULL DEFAULT NULL AFTER `start_date`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
