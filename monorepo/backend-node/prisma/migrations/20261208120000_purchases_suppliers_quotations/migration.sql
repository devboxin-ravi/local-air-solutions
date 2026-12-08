-- AlterTable
ALTER TABLE `stock_items` ADD COLUMN `purchase_price` DECIMAL(12, 2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `suppliers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `supplier_code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `contact_person` VARCHAR(100) NULL,
    `mobile` VARCHAR(15) NULL,
    `email` VARCHAR(254) NULL,
    `gstin` VARCHAR(15) NULL,
    `address` VARCHAR(500) NULL,
    `notes` VARCHAR(1000) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `suppliers_supplier_code_key`(`supplier_code`),
    INDEX `suppliers_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchases` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `purchase_number` VARCHAR(30) NOT NULL,
    `supplier_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `bill_number` VARCHAR(50) NULL,
    `bill_date` DATE NOT NULL,
    `subtotal` DECIMAL(12, 2) NOT NULL,
    `discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `taxable_amount` DECIMAL(12, 2) NOT NULL,
    `apply_gst` BOOLEAN NOT NULL DEFAULT true,
    `is_inter_state` BOOLEAN NOT NULL DEFAULT false,
    `cgst` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `sgst` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `igst` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `gst_total` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `round_off` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `grand_total` DECIMAL(12, 2) NOT NULL,
    `amount_paid` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `balance_due` DECIMAL(12, 2) NOT NULL,
    `status` ENUM('UNPAID', 'PARTIALLY_PAID', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'UNPAID',
    `notes` VARCHAR(1000) NULL,
    `created_by_id` INTEGER NULL,
    `cancelled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `purchases_purchase_number_key`(`purchase_number`),
    INDEX `purchases_branch_id_bill_date_idx`(`branch_id`, `bill_date`),
    INDEX `purchases_status_idx`(`status`),
    UNIQUE INDEX `purchases_supplier_id_bill_number_key`(`supplier_id`, `bill_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `purchase_id` INTEGER NOT NULL,
    `stock_item_id` INTEGER NULL,
    `description` VARCHAR(500) NOT NULL,
    `hsn_code` VARCHAR(20) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `rate` DECIMAL(12, 2) NOT NULL,
    `discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `gst_rate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `amount` DECIMAL(12, 2) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_payments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `payment_number` VARCHAR(30) NOT NULL,
    `supplier_id` INTEGER NOT NULL,
    `purchase_id` INTEGER NULL,
    `method` ENUM('RAZORPAY', 'UPI_MANUAL', 'CASH', 'BANK_TRANSFER') NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `reference_number` VARCHAR(100) NULL,
    `paid_at` DATE NOT NULL,
    `notes` VARCHAR(1000) NULL,
    `status` ENUM('PAID', 'CANCELLED') NOT NULL DEFAULT 'PAID',
    `cancelled_at` DATETIME(3) NULL,
    `created_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `supplier_payments_payment_number_key`(`payment_number`),
    INDEX `supplier_payments_supplier_id_idx`(`supplier_id`),
    INDEX `supplier_payments_paid_at_idx`(`paid_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_ledger` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `supplier_id` INTEGER NOT NULL,
    `entry_type` ENUM('OPENING_BALANCE', 'PURCHASE', 'PAYMENT', 'ADJUSTMENT', 'REVERSAL') NOT NULL,
    `reference_type` VARCHAR(30) NULL,
    `reference_id` INTEGER NULL,
    `reference_number` VARCHAR(50) NULL,
    `description` VARCHAR(500) NOT NULL,
    `debit` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `credit` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `balance_after` DECIMAL(12, 2) NOT NULL,
    `entry_date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `supplier_ledger_supplier_id_id_idx`(`supplier_id`, `id`),
    INDEX `supplier_ledger_entry_date_idx`(`entry_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `quotation_number` VARCHAR(30) NOT NULL,
    `quotation_date` DATE NOT NULL,
    `valid_until` DATE NOT NULL,
    `customer_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `subject` VARCHAR(200) NULL,
    `subtotal` DECIMAL(12, 2) NOT NULL,
    `discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `taxable_amount` DECIMAL(12, 2) NOT NULL,
    `apply_gst` BOOLEAN NOT NULL DEFAULT true,
    `is_inter_state` BOOLEAN NOT NULL DEFAULT false,
    `cgst` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `sgst` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `igst` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `gst_total` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `round_off` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `grand_total` DECIMAL(12, 2) NOT NULL,
    `status` ENUM('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'CONVERTED') NOT NULL DEFAULT 'DRAFT',
    `snapshot` JSON NOT NULL,
    `notes` VARCHAR(1000) NULL,
    `terms` VARCHAR(2000) NULL,
    `invoice_id` INTEGER NULL,
    `created_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `quotations_quotation_number_key`(`quotation_number`),
    INDEX `quotations_customer_id_idx`(`customer_id`),
    INDEX `quotations_branch_id_quotation_date_idx`(`branch_id`, `quotation_date`),
    INDEX `quotations_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `quotation_id` INTEGER NOT NULL,
    `service_id` INTEGER NULL,
    `stock_item_id` INTEGER NULL,
    `description` VARCHAR(500) NOT NULL,
    `hsn_sac` VARCHAR(20) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `rate` DECIMAL(12, 2) NOT NULL,
    `discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `gst_rate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `amount` DECIMAL(12, 2) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `purchases` ADD CONSTRAINT `purchases_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchases` ADD CONSTRAINT `purchases_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_items` ADD CONSTRAINT `purchase_items_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_items` ADD CONSTRAINT `purchase_items_stock_item_id_fkey` FOREIGN KEY (`stock_item_id`) REFERENCES `stock_items`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_payments` ADD CONSTRAINT `supplier_payments_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_payments` ADD CONSTRAINT `supplier_payments_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_ledger` ADD CONSTRAINT `supplier_ledger_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotation_items` ADD CONSTRAINT `quotation_items_quotation_id_fkey` FOREIGN KEY (`quotation_id`) REFERENCES `quotations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotation_items` ADD CONSTRAINT `quotation_items_service_id_fkey` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotation_items` ADD CONSTRAINT `quotation_items_stock_item_id_fkey` FOREIGN KEY (`stock_item_id`) REFERENCES `stock_items`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Permissions for Suppliers, Purchases and Quotations, granted to the system admin roles
-- (the seed does not add new codes to roles that already have permissions).
INSERT IGNORE INTO `permissions` (`code`, `module`, `action`) VALUES
  ('suppliers.view', 'suppliers', 'view'),
  ('suppliers.create', 'suppliers', 'create'),
  ('suppliers.edit', 'suppliers', 'edit'),
  ('suppliers.delete', 'suppliers', 'delete'),
  ('purchases.view', 'purchases', 'view'),
  ('purchases.create', 'purchases', 'create'),
  ('purchases.delete', 'purchases', 'delete'),
  ('purchases.manage', 'purchases', 'manage'),
  ('quotations.view', 'quotations', 'view'),
  ('quotations.create', 'quotations', 'create'),
  ('quotations.edit', 'quotations', 'edit'),
  ('quotations.delete', 'quotations', 'delete');
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
  SELECT r.`id`, p.`id` FROM `roles` r JOIN `permissions` p ON p.`module` IN ('suppliers', 'purchases', 'quotations')
  WHERE r.`code` IN ('SUPER_ADMIN', 'COMPANY_ADMIN') OR (r.`code` = 'BRANCH_MANAGER' AND p.`code` <> 'suppliers.delete');
