-- =====================================================================
-- Rollback of email_notifications_upgrade.sql
-- ---------------------------------------------------------------------
-- Going back to the old code does NOT require this script: the old code ignores the table.
-- Stop the API (or set MAIL_ENABLED=false) first. The table is renamed, not dropped, to keep history.
-- =====================================================================

RENAME TABLE `email_notification_logs` TO `email_notification_logs_rolled_back`;

-- To bring it back:
--   RENAME TABLE `email_notification_logs_rolled_back` TO `email_notification_logs`;
