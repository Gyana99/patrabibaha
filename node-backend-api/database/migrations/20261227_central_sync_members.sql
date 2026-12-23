-- ============================================================================
-- Central ChoiceMarriage sync over the integration API – CHILD WEBSITE database.
-- Run after 20261223_central_sync_outbox.sql. Never on ChoiceMarriage itself.
--
--   central_sync_member   per member: what the member agreed to share, the ChoiceMarriage user id,
--                         last successful sync and last problem (profile mapping)
--   central_sync_log      one row per request sent to ChoiceMarriage (history, never any personal data)
--   central_sync_outbox   + deliveries, last_code
--
-- Additive and safe to run more than once (MariaDB 10.0.2+). MySQL 8: *_mysql8.sql.
-- Rollback: 20261227_central_sync_members_rollback.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS `central_sync_member` (
  `user_id` varchar(100) NOT NULL COMMENT 'user_info.user_id on this website',
  `site_id` varchar(64) NOT NULL COMMENT 'CENTRAL_SYNC_SITE_ID',
  `consent_profile` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'member agreed to appear on ChoiceMarriage',
  `consent_documents` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'member agreed to share ID proof, salary slip and horoscope',
  `consent_at` datetime DEFAULT NULL COMMENT 'last decision of the member (UTC)',
  `consent_source` varchar(20) DEFAULT NULL COMMENT 'registration | settings',
  `central_member_id` varchar(100) DEFAULT NULL COMMENT 'ChoiceMarriage user id; NULL = not registered there',
  `last_sync_at` datetime DEFAULT NULL COMMENT 'last successful synchronization (UTC)',
  `last_status` varchar(20) DEFAULT NULL COMMENT 'outcome of the last event: sent | failed | refused | conflict',
  `last_error` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  KEY `idx_central_sync_member_site` (`site_id`, `last_status`),
  KEY `idx_central_sync_member_central` (`central_member_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `central_sync_log` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `site_id` varchar(64) NOT NULL,
  `outbox_id` bigint(20) unsigned NOT NULL,
  `user_id` varchar(100) NOT NULL,
  `activity` varchar(40) NOT NULL COMMENT 'activity of the integration API',
  `record_id` varchar(100) DEFAULT NULL COMMENT 'photo or document id',
  `api_event_id` char(36) DEFAULT NULL COMMENT 'X-Event-Id of the request',
  `http_status` smallint(5) unsigned DEFAULT NULL COMMENT 'NULL = no answer',
  `result` varchar(20) NOT NULL COMMENT 'applied | unchanged | duplicate | stale | kept | skipped | retry | refused | conflict',
  `code` varchar(40) DEFAULT NULL,
  `message` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_central_sync_log_outbox` (`outbox_id`),
  KEY `idx_central_sync_log_member` (`user_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

ALTER TABLE `central_sync_outbox`
  ADD COLUMN IF NOT EXISTS `deliveries` int(10) unsigned NOT NULL DEFAULT 0 COMMENT 'times it was sent, never reset (part of X-Record-Version)',
  ADD COLUMN IF NOT EXISTS `last_code` varchar(40) DEFAULT NULL COMMENT 'last error code';
