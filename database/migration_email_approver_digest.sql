-- ============================================================================
-- Approver email digest (2026-12-02)
-- ----------------------------------------------------------------------------
-- Department approvers (Leads / Heads of Department) complained about one
-- email per request. Their "on your desk" emails are now queued here and sent
-- as one summary at 08:00 and 14:00 (Harare time), listing only the items that
-- are still waiting when the summary goes out. The General Secretary and
-- Tafadzwa Chakuzira keep instant emails (INSTANT_EMAIL_USER_IDS in
-- workflowEmail.service.js).
--
-- Idempotent: safe to re-run.
-- ============================================================================

CREATE TABLE IF NOT EXISTS `email_digest_queue` (
  `id`               INT          NOT NULL AUTO_INCREMENT,
  `user_id`          INT          NOT NULL,
  `email`            VARCHAR(255) NOT NULL,
  -- float | reconciliation | proc_request | leave
  `kind`             VARCHAR(30)  NOT NULL,
  `ref_id`           INT          NOT NULL,
  -- comma-separated statuses at which the item is still on this person's desk
  `waiting_statuses` VARCHAR(255) NOT NULL,
  `item_type`        VARCHAR(100) NOT NULL,
  `reference`        VARCHAR(150) NULL,
  `raised_by`        VARCHAR(150) NULL,
  `amount`           VARCHAR(60)  NULL,
  `page`             VARCHAR(100) NOT NULL,
  `created_at`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `sent_at`          DATETIME     NULL,
  PRIMARY KEY (`id`),
  INDEX `email_digest_queue_pending_idx` (`sent_at`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
