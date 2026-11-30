-- ============================================================================
-- Procurement: pay a split-award supplier's VAT / other charges, or not
--
-- A quotation can carry lines tied to no requested item: VAT, tourism levy,
-- delivery. Awarding a whole quotation pays them (its total_amount includes
-- them). In a split award, Procurement now chooses per supplier whether to
-- pay them; the amount is in proportion to the supplier's share of its own
-- quoted items. other_charges_awarded holds what is included in
-- awarded_amount for them; NULL = not paid (or a whole-quotation award).
-- ============================================================================
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'proc_quotations' AND COLUMN_NAME = 'other_charges_awarded');
SET @s := IF(@c = 0,
  'ALTER TABLE `proc_quotations` ADD COLUMN `other_charges_awarded` DECIMAL(15,2) NULL DEFAULT NULL AFTER `awarded_amount`',
  'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
