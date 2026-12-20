-- Rollback of advertisement_redirect_upgrade.sql: drops only the columns it added.
-- The data in those columns (titles, redirect URLs, order, start dates) is lost. Take a backup first.
SET @db := DATABASE();

SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'title') = 1,
  'ALTER TABLE `advertisement` DROP COLUMN `title`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'redirect_url') = 1,
  'ALTER TABLE `advertisement` DROP COLUMN `redirect_url`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'sort_order') = 1,
  'ALTER TABLE `advertisement` DROP COLUMN `sort_order`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'start_date') = 1,
  'ALTER TABLE `advertisement` DROP COLUMN `start_date`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @sql := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'advertisement' AND COLUMN_NAME = 'updated_At') = 1,
  'ALTER TABLE `advertisement` DROP COLUMN `updated_At`', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
