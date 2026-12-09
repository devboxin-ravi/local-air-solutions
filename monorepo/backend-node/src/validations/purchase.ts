/**
 * Schemas for suppliers, purchases (supplier bills), supplier payments and quotations.
 */

import { z } from 'zod';
import { Limits, Patterns, PurchaseRules, QuotationRules, SUPPLIER_PAYMENT_METHODS, ValidationMessages } from '../constants';
import { boolish, dateOnly, id, listQuery, money, name, notes, optionalEmail, optionalMobile, optionalTrimmed, pastOrToday, rupees, trimmed } from './common';
import { invoiceLineSchema } from './finance';

const gstin = z
  .union([z.literal(''), z.string().trim().toUpperCase().regex(Patterns.GSTIN, ValidationMessages.GSTIN)])
  .optional()
  .nullable()
  .transform((v) => v || null);

// ─── Suppliers ───
const supplierFields = {
  name: trimmed(Limits.NAME_MIN, 150).regex(Patterns.HAS_LETTER, ValidationMessages.NAME_LETTERS),
  contactPerson: optionalTrimmed(Limits.NAME_MAX),
  mobile: optionalMobile,
  email: optionalEmail,
  gstin,
  address: optionalTrimmed(Limits.ADDRESS_MAX),
  notes,
  isActive: z.boolean().default(true),
};
export const supplierSchema = z.object({ ...supplierFields, openingBalance: money.default(0) });
export const supplierUpdateSchema = z.object(supplierFields).partial();
export const supplierListQuery = listQuery.extend({ payableOnly: boolish.optional(), activeOnly: boolish.optional() });
export const supplierLedgerQuery = listQuery.extend({ from: dateOnly.optional(), to: dateOnly.optional() });
export const supplierAdjustmentSchema = z.object({
  supplierId: id,
  entryType: z.enum(['ADJUSTMENT', 'OPENING_BALANCE']),
  direction: z.enum(['DEBIT', 'CREDIT']),
  amount: money.refine((v) => v > 0, 'Amount must be greater than 0'),
  description: trimmed(3, Limits.LEDGER_TEXT_MAX),
});

// ─── Purchases ───
export const purchaseLineSchema = z.object({
  stockItemId: id.optional().nullable(),
  description: trimmed(2, 500),
  hsnCode: optionalTrimmed(20),
  quantity: z.coerce.number().int().min(1).max(100_000),
  rate: money,
  discount: money.default(0),
  gstRate: z.coerce.number().min(0).max(Limits.GST_RATE_MAX).default(0),
});
const purchaseOptions = {
  applyGst: z.boolean().default(true),
  isInterState: z.boolean().default(false),
  discount: money.default(0),
};
export const purchaseCreateSchema = z.object({
  supplierId: id,
  branchId: id,
  billNumber: optionalTrimmed(PurchaseRules.BILL_NUMBER_MAX),
  billDate: pastOrToday,
  lines: z.array(purchaseLineSchema).min(1).max(PurchaseRules.MAX_LINES),
  notes,
  ...purchaseOptions,
});
export const purchasePreviewSchema = z.object({ lines: z.array(purchaseLineSchema).min(1).max(PurchaseRules.MAX_LINES), ...purchaseOptions });
export const purchaseListQuery = listQuery.extend({
  supplierId: id.optional(),
  status: z.enum(['UNPAID', 'PARTIALLY_PAID', 'PAID', 'CANCELLED']).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  dueOnly: boolish.optional(),
});
export const reasonSchema = z.object({ reason: trimmed(3, Limits.NOTES_MAX) });

// ─── Supplier payments ───
export const supplierPaymentSchema = z.object({
  supplierId: id,
  purchaseId: id.optional().nullable(),
  method: z.enum(SUPPLIER_PAYMENT_METHODS),
  amount: rupees.refine((v) => v > 0, 'Amount must be greater than 0'),
  referenceNumber: optionalTrimmed(100),
  paidAt: pastOrToday,
  notes,
});
export const supplierPaymentListQuery = listQuery.extend({ supplierId: id.optional(), purchaseId: id.optional(), from: dateOnly.optional(), to: dateOnly.optional() });

// ─── Quotations ───
const quotationContent = {
  applyGst: z.boolean().default(true),
  isInterState: z.boolean().default(false),
  discount: money.default(0),
  showBankDetails: z.boolean().default(true),
  lines: z.array(invoiceLineSchema).min(1).max(50),
  quotationDate: dateOnly.optional().nullable(),
  validUntil: dateOnly.optional().nullable(),
  subject: optionalTrimmed(QuotationRules.SUBJECT_MAX),
  notes,
  terms: optionalTrimmed(QuotationRules.TERMS_MAX),
};
export const quotationCreateSchema = z.object({ customerId: id, branchId: id, ...quotationContent });
export const quotationUpdateSchema = z.object(quotationContent);
export const quotationPreviewSchema = z.object({ lines: quotationContent.lines, applyGst: quotationContent.applyGst, isInterState: quotationContent.isInterState, discount: quotationContent.discount });
export const quotationStatusSchema = z.object({ status: z.enum(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED']) });
export const quotationListQuery = listQuery.extend({
  customerId: id.optional(),
  status: z.enum(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'CONVERTED']).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
});
