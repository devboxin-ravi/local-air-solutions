-- AlterEnum: allow Sqft on quotation / invoice lines
ALTER TABLE `quotation_items` MODIFY `unit_type` ENUM('PCS', 'SQFT', 'RUNNING_FT') NOT NULL DEFAULT 'PCS';
ALTER TABLE `invoice_items` MODIFY `unit_type` ENUM('PCS', 'SQFT', 'RUNNING_FT') NOT NULL DEFAULT 'PCS';
