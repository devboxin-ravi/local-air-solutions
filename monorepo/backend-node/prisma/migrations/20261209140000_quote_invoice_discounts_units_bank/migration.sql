-- Catalog-level discounts, line unit types, bank-on-document flags, longer quotation numbers.

ALTER TABLE `services`
  ADD COLUMN `discount_type` ENUM('NONE', 'PERCENTAGE', 'FIXED') NOT NULL DEFAULT 'NONE' AFTER `base_price`,
  ADD COLUMN `discount_value` DECIMAL(12, 2) NOT NULL DEFAULT 0 AFTER `discount_type`;

ALTER TABLE `stock_items`
  ADD COLUMN `discount_type` ENUM('NONE', 'PERCENTAGE', 'FIXED') NOT NULL DEFAULT 'NONE' AFTER `sale_price`,
  ADD COLUMN `discount_value` DECIMAL(12, 2) NOT NULL DEFAULT 0 AFTER `discount_type`;

ALTER TABLE `invoice_items`
  ADD COLUMN `unit_type` ENUM('PCS', 'RUNNING_FT') NOT NULL DEFAULT 'PCS' AFTER `quantity`;

ALTER TABLE `quotation_items`
  ADD COLUMN `unit_type` ENUM('PCS', 'RUNNING_FT') NOT NULL DEFAULT 'PCS' AFTER `quantity`;

ALTER TABLE `invoices`
  ADD COLUMN `show_bank_details` BOOLEAN NOT NULL DEFAULT true AFTER `notes`;

ALTER TABLE `quotations`
  ADD COLUMN `show_bank_details` BOOLEAN NOT NULL DEFAULT true AFTER `terms`,
  MODIFY COLUMN `quotation_number` VARCHAR(40) NOT NULL;
