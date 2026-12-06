-- ============================================================================
-- Procurement: an item may be shared between any number of suppliers
--
-- Until now each requested item went to one supplier (proc_request_items.
-- actual_quotation_id). Procurement may now split one item's quantity between
-- several suppliers — e.g. 100 T-shirts from one supplier and 60 from another.
--
-- proc_item_awards holds one row per (item, supplier) share and is the record
-- of what each supplier was awarded. Every award writes it, single supplier or
-- split. proc_request_items.actual_* stay as the per-item summary:
--   actual_total        — the sum of the item's shares
--   actual_unit_price   — the supplier's price (average when shared)
--   actual_quotation_id — the supplier, or the largest share's when shared
--
-- quantity / unit_price / line_total are in the supplier's quoted terms: a
-- supplier who quoted "1 lot × 2,710.00" for 160 T-shirts has quantity 1.
-- ============================================================================

CREATE TABLE IF NOT EXISTS `proc_item_awards` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `request_id` INT NOT NULL,
  `request_item_id` INT NOT NULL,
  `quotation_id` INT NOT NULL,
  `quantity` DECIMAL(10,2) NOT NULL,
  `unit_price` DECIMAL(15,2) NOT NULL,
  `line_total` DECIMAL(15,2) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_item_award` (`request_item_id`, `quotation_id`),
  KEY `idx_item_awards_request` (`request_id`),
  KEY `idx_item_awards_quotation` (`quotation_id`),
  CONSTRAINT `fk_item_awards_request` FOREIGN KEY (`request_id`) REFERENCES `proc_requests` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_item_awards_item` FOREIGN KEY (`request_item_id`) REFERENCES `proc_request_items` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_item_awards_quotation` FOREIGN KEY (`quotation_id`) REFERENCES `proc_quotations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Backfill every award that exists today: each awarded item has one share,
-- with the supplier's quoted quantity where the quotation line records it.
INSERT IGNORE INTO `proc_item_awards`
  (`request_id`, `request_item_id`, `quotation_id`, `quantity`, `unit_price`, `line_total`)
SELECT pri.request_id, pri.id, pri.actual_quotation_id,
       COALESCE(qi.quantity, pri.quantity),
       COALESCE(pri.actual_unit_price, 0),
       COALESCE(pri.actual_total, COALESCE(qi.quantity, pri.quantity) * COALESCE(pri.actual_unit_price, 0))
  FROM proc_request_items pri
  JOIN proc_quotations q ON q.id = pri.actual_quotation_id AND q.request_id = pri.request_id AND q.is_selected = 1
  LEFT JOIN proc_quotation_items qi ON qi.quotation_id = pri.actual_quotation_id AND qi.request_item_id = pri.id
 WHERE pri.is_available = 1
   AND pri.actual_quotation_id IS NOT NULL
   AND (pri.actual_total IS NOT NULL OR pri.actual_unit_price IS NOT NULL);
