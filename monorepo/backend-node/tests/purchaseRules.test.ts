/**
 * Unit tests for purchase totals, quotation status rules and the new permission codes.
 */

process.env.DATABASE_URL = process.env.DATABASE_URL ?? 'mysql://test:test@localhost:3306/test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? 'x'.repeat(40);

import { calculatePurchase } from '../src/services/purchaseService';
import { calculateInvoice } from '../src/services/invoiceService';
import { QuotationRules } from '../src/constants/domain';
import { ALL_PERMISSION_CODES, DEFAULT_ROLE_PERMISSIONS } from '../src/constants/roles';
import { supplierPaymentSchema, supplierSchema, purchaseCreateSchema, quotationCreateSchema } from '../src/validations/purchase';

describe('calculatePurchase', () => {
  const opts = { applyGst: true, isInterState: false, discount: 0 };

  it('uses invoice GST maths with a CGST/SGST split', () => {
    const t = calculatePurchase([{ stockItemId: 1, description: 'Capacitor', quantity: 10, rate: 100, gstRate: 18 }], opts);
    expect(t.subtotal).toBe(1000);
    expect(t.cgst).toBe(90);
    expect(t.sgst).toBe(90);
    expect(t.grandTotal).toBe(1180);
  });

  it('rounds the grand total to the nearest rupee (down as well as up)', () => {
    const down = calculatePurchase([{ description: 'Pipe', quantity: 1, rate: 100.4, gstRate: 0 }], opts);
    expect(down.grandTotal).toBe(100);
    expect(down.roundOff).toBe(-0.4);
    const up = calculatePurchase([{ description: 'Pipe', quantity: 1, rate: 100.6, gstRate: 0 }], opts);
    expect(up.grandTotal).toBe(101);
    expect(up.roundOff).toBe(0.4);
  });

  it('invoices still round up', () => {
    const t = calculateInvoice([{ description: 'Pipe', quantity: 1, rate: 100.4, gstRate: 0 }], { applyGst: true, isInterState: false, discount: 0, isFreeService: false });
    expect(t.grandTotal).toBe(101);
  });

  it('uses IGST for an inter-state supplier and no tax when GST is off', () => {
    const lines = [{ description: 'Gas', quantity: 2, rate: 500, gstRate: 18 }];
    expect(calculatePurchase(lines, { ...opts, isInterState: true }).igst).toBe(180);
    expect(calculatePurchase(lines, { ...opts, applyGst: false }).gstTotal).toBe(0);
  });

  it('applies the bill discount before tax', () => {
    const t = calculatePurchase([{ description: 'Kit', quantity: 1, rate: 1000, gstRate: 18 }], { ...opts, discount: 100 });
    expect(t.taxableAmount).toBe(900);
    expect(t.gstTotal).toBe(162);
    expect(t.grandTotal).toBe(1062);
  });
});

describe('quotation status rules', () => {
  it('only draft and sent quotations are editable', () => {
    expect(QuotationRules.EDITABLE).toEqual(['DRAFT', 'SENT']);
  });
  it('rejected and converted quotations cannot be converted', () => {
    expect(QuotationRules.CONVERTIBLE).not.toContain('REJECTED');
    expect(QuotationRules.CONVERTIBLE).not.toContain('CONVERTED');
  });
  it('a converted quotation cannot change status by hand', () => {
    expect(QuotationRules.TRANSITIONS.CONVERTED).toEqual([]);
    Object.values(QuotationRules.TRANSITIONS).forEach((to) => expect(to).not.toContain('CONVERTED'));
  });
});

describe('permissions', () => {
  it('defines supplier, purchase and quotation permissions', () => {
    ['suppliers.view', 'suppliers.delete', 'purchases.create', 'purchases.manage', 'quotations.edit'].forEach((p) => expect(ALL_PERMISSION_CODES).toContain(p));
  });
  it('branch managers cannot delete suppliers', () => {
    expect(DEFAULT_ROLE_PERMISSIONS.BRANCH_MANAGER).toContain('purchases.create');
    expect(DEFAULT_ROLE_PERMISSIONS.BRANCH_MANAGER).not.toContain('suppliers.delete');
  });
});

describe('validation', () => {
  it('accepts a supplier with optional blanks and rejects a bad GSTIN', () => {
    expect(supplierSchema.safeParse({ name: 'Cool Parts', mobile: '', email: '', gstin: '' }).success).toBe(true);
    expect(supplierSchema.safeParse({ name: 'Cool Parts', gstin: 'ABC' }).success).toBe(false);
  });
  it('refuses a purchase dated in the future and a payment of zero', () => {
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    expect(purchaseCreateSchema.safeParse({ supplierId: 1, branchId: 1, billDate: future, lines: [{ description: 'Pipe', quantity: 1, rate: 10 }] }).success).toBe(false);
    expect(supplierPaymentSchema.safeParse({ supplierId: 1, method: 'CASH', amount: 0, paidAt: '2026-01-01' }).success).toBe(false);
  });
  it('refuses gateway payments to suppliers', () => {
    expect(supplierPaymentSchema.safeParse({ supplierId: 1, method: 'RAZORPAY', amount: 10, paidAt: '2026-01-01' }).success).toBe(false);
  });
  it('needs at least one quotation line', () => {
    expect(quotationCreateSchema.safeParse({ customerId: 1, branchId: 1, lines: [] }).success).toBe(false);
  });
});
