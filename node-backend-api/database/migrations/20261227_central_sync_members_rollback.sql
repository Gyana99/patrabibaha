-- Rollback of 20261227_central_sync_members.sql (child website database).
-- First set CENTRAL_SYNC_ENABLED=false, restart the API and take a backup.
-- No member, photo, plan or payment table is touched. What is lost: the consents, the ChoiceMarriage
-- user ids and the sync history. ChoiceMarriage still knows its own mapping.
DROP TABLE IF EXISTS `central_sync_log`;
DROP TABLE IF EXISTS `central_sync_member`;
ALTER TABLE `central_sync_outbox`
  DROP COLUMN IF EXISTS `deliveries`,
  DROP COLUMN IF EXISTS `last_code`;
