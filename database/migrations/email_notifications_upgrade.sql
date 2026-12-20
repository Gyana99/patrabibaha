-- =====================================================================
-- E-mail notifications: delivery log + outbox
-- ---------------------------------------------------------------------
-- Adds ONE new table. Nothing existing is altered, emptied or dropped. Safe to run twice.
--
-- Why a new table: `notification` holds the in-app bell messages, is written by the browser and has
-- no place for delivery state. Password-reset tokens keep using the existing `password_resets`.
--
-- The table holds ids and states only: never addresses, message text, reset tokens or credentials.
--
-- Before running: take a backup and select the right database, e.g.
--   mysql -u USER -p DATABASE_NAME < email_notifications_upgrade.sql
-- Rollback: email_notifications_rollback.sql
-- =====================================================================

CREATE TABLE IF NOT EXISTS `email_notification_logs` (
  `id`                 BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `recipient_user_id`  VARCHAR(100)     NOT NULL COMMENT 'user_info.user_id',
  `sender_user_id`     VARCHAR(100)     DEFAULT NULL COMMENT 'who liked / wrote / viewed',
  `notification_type`  VARCHAR(40)      NOT NULL COMMENT 'registration, forgot_password, profile_like, new_message, profile_view',
  `event_reference_id` VARCHAR(100)     DEFAULT NULL COMMENT 'id of the like / message / view row',
  `status`             VARCHAR(20)      NOT NULL DEFAULT 'pending' COMMENT 'pending, processing, sent, failed, skipped',
  `attempt_count`      TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `error_message`      VARCHAR(255)     DEFAULT NULL COMMENT 'error code or skip reason only',
  `next_attempt_at`    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'due time; lease end while processing',
  `sent_at`            DATETIME         DEFAULT NULL,
  `created_at`         DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`         DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_enl_due` (`status`, `next_attempt_at`),
  KEY `idx_enl_dedupe` (`recipient_user_id`, `notification_type`, `sender_user_id`, `created_at`),
  KEY `idx_enl_sent` (`sent_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
