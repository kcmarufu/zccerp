-- ============================================================================
-- Procurement: Finance may pay a different amount from the quotation, and
-- invoices are captured on the purchase request.
--
-- 1. proc_payment_lines — what Finance is actually paying for, line by line.
--    Prices change between the quotation and the invoice, so Finance may revise
--    the quantity and unit price of each awarded item and add charges (VAT,
--    delivery, a price increase). When a request has payment lines they — not
--    the award — are what the payment requisition (float) carries, what the
--    budget is reserved and charged for, and what is payable. A request without
--    payment lines is paid exactly as awarded, as before; no backfill needed.
--
--    request_item_id NULL marks a charge not tied to one item.
--
-- 2. proc_requests.payment_adjusted_* — who revised the figures, when and why.
--    Paying more than the award is an overpayment; it is worked out from these
--    figures and shown on the request.
--
-- 3. proc_invoices — supplier invoices, uploaded by Procurement or Finance,
--    with the invoice number, date and amount so the payment can be checked
--    against them.
-- ============================================================================

CREATE TABLE IF NOT EXISTS `proc_payment_lines` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `request_id` INT NOT NULL,
  `request_item_id` INT NULL DEFAULT NULL,
  `quotation_id` INT NULL DEFAULT NULL,
  `description` VARCHAR(500) NOT NULL,
  `quantity` DECIMAL(15,2) NOT NULL,
  `unit_of_measure` VARCHAR(50) NULL DEFAULT NULL,
  `unit_price` DECIMAL(15,2) NOT NULL,
  `line_total` DECIMAL(15,2) NOT NULL,
  `budget_line_id` INT NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_by` INT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_proc_payment_lines_request` (`request_id`),
  KEY `idx_proc_payment_lines_item` (`request_item_id`),
  KEY `idx_proc_payment_lines_budget_line` (`budget_line_id`),
  CONSTRAINT `fk_proc_payment_lines_request` FOREIGN KEY (`request_id`) REFERENCES `proc_requests` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_proc_payment_lines_item` FOREIGN KEY (`request_item_id`) REFERENCES `proc_request_items` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_proc_payment_lines_quotation` FOREIGN KEY (`quotation_id`) REFERENCES `proc_quotations` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_proc_payment_lines_budget_line` FOREIGN KEY (`budget_line_id`) REFERENCES `budget_lines` (`id`),
  CONSTRAINT `fk_proc_payment_lines_user` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'proc_requests' AND COLUMN_NAME = 'payment_adjusted_at');
SET @s := IF(@c = 0,
  'ALTER TABLE `proc_requests` ADD COLUMN `payment_adjusted_at` DATETIME NULL DEFAULT NULL, ADD COLUMN `payment_adjusted_by` INT NULL DEFAULT NULL, ADD COLUMN `payment_adjustment_reason` TEXT NULL',
  'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

CREATE TABLE IF NOT EXISTS `proc_invoices` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `request_id` INT NOT NULL,
  `quotation_id` INT NULL DEFAULT NULL,
  `vendor_name` VARCHAR(255) NULL DEFAULT NULL,
  `invoice_number` VARCHAR(100) NULL DEFAULT NULL,
  `invoice_date` DATE NULL DEFAULT NULL,
  `amount` DECIMAL(15,2) NULL DEFAULT NULL,
  `currency` VARCHAR(10) NOT NULL DEFAULT 'USD',
  `notes` VARCHAR(500) NULL DEFAULT NULL,
  `file_path` VARCHAR(500) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `file_type` VARCHAR(100) NULL DEFAULT NULL,
  `file_size` BIGINT NULL DEFAULT NULL,
  `uploaded_by` INT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_proc_invoices_request` (`request_id`),
  KEY `idx_proc_invoices_quotation` (`quotation_id`),
  CONSTRAINT `fk_proc_invoices_request` FOREIGN KEY (`request_id`) REFERENCES `proc_requests` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_proc_invoices_quotation` FOREIGN KEY (`quotation_id`) REFERENCES `proc_quotations` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_proc_invoices_user` FOREIGN KEY (`uploaded_by`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
