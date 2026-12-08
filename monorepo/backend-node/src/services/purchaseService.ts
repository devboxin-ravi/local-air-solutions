/**
 * Purchases (supplier bills) and payments to suppliers.
 * Saving a purchase adds its stock lines to the branch's stock and credits the supplier's ledger;
 * cancelling takes the stock back out and reverses the ledger. Payments debit the ledger and, when
 * made against a bill, reduce its balance.
 */

import { Prisma } from '@prisma/client';
import { AuditActions, ErrorMessages, Limits, NumberPrefixes, ReferenceTypes } from '../constants';
import { PurchaseRepository } from '../repositories/purchaseRepository';
import { Db, nextSequence, runInTransaction } from '../repositories/db';
import type { AuthUser, InvoiceLineInput, RequestMeta } from '../models';
import { BusinessRuleError, ConflictError, NotFoundError } from '../utils/errors';
import { clip, formatDocNumber, formatInr, parseDateOnly, round2, todayIst, toPageMeta, toPageParams } from '../utils/helpers';
import { assertBranchAccess, resolveBranchScope } from './accessControl';
import { calculateInvoice } from './invoiceService';
import { SettingsService } from './settingsService';
import { StockService } from './stockService';
import { SupplierService } from './supplierService';

export interface PurchaseLineInput {
  stockItemId?: number | null;
  description: string;
  hsnCode?: string | null;
  quantity: number;
  rate: number;
  discount?: number;
  gstRate?: number;
}

export interface PurchaseOptions {
  applyGst: boolean;
  isInterState: boolean;
  discount: number;
}

export interface PurchaseInput extends PurchaseOptions {
  supplierId: number;
  branchId: number;
  billNumber?: string | null;
  billDate: string;
  lines: PurchaseLineInput[];
  notes?: string | null;
}

export interface SupplierPaymentInput {
  supplierId: number;
  purchaseId?: number | null;
  method: 'CASH' | 'UPI_MANUAL' | 'BANK_TRANSFER';
  amount: number;
  referenceNumber?: string | null;
  paidAt: string;
  notes?: string | null;
}

type PurchaseStatusValue = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const statusFor = (grandTotal: number, paid: number): PurchaseStatusValue => (paid <= 0 ? 'UNPAID' : paid >= grandTotal - 0.001 ? 'PAID' : 'PARTIALLY_PAID');

const asInvoiceLines = (lines: PurchaseLineInput[]): InvoiceLineInput[] =>
  lines.map((l) => ({ stockItemId: l.stockItemId ?? null, description: l.description, quantity: l.quantity, rate: l.rate, discount: l.discount ?? 0, gstRate: l.gstRate ?? 0 }));

/** Purchase totals: same GST maths as invoices, grand total rounded to the nearest rupee. */
export const calculatePurchase = (lines: PurchaseLineInput[], opts: PurchaseOptions) =>
  calculateInvoice(asInvoiceLines(lines), { ...opts, isFreeService: false, rounding: 'NEAREST' });

export class PurchaseService {
  constructor(
    private readonly repo: PurchaseRepository,
    private readonly suppliers: SupplierService,
    private readonly stock: StockService,
    private readonly settings: SettingsService,
  ) {}

  preview(lines: PurchaseLineInput[], opts: PurchaseOptions) {
    return calculatePurchase(lines, opts);
  }

  async list(actor: AuthUser, q: { page?: number; pageSize?: number; search?: string; sortOrder?: 'asc' | 'desc'; branchId?: number; supplierId?: number; status?: PurchaseStatusValue; from?: string; to?: string; dueOnly?: boolean }) {
    const branchId = resolveBranchScope(actor, q.branchId);
    const p = toPageParams(q.page, q.pageSize);
    const where: Prisma.PurchaseWhereInput = {
      ...(branchId ? { branchId } : {}),
      ...(q.supplierId ? { supplierId: q.supplierId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.dueOnly ? { balanceDue: { gt: 0 }, status: { in: ['UNPAID', 'PARTIALLY_PAID'] } } : {}),
      ...(q.from || q.to ? { billDate: { ...(q.from ? { gte: parseDateOnly(q.from) } : {}), ...(q.to ? { lte: parseDateOnly(q.to) } : {}) } } : {}),
      ...(q.search ? { OR: [{ purchaseNumber: { contains: q.search } }, { billNumber: { contains: q.search } }, { supplier: { name: { contains: q.search } } }] } : {}),
    };
    const { items, total } = await this.repo.listPurchases(where, { billDate: q.sortOrder ?? 'desc' }, p.skip, p.take);
    return { items, meta: toPageMeta(p, total) };
  }

  async get(actor: AuthUser, id: number) {
    const purchase = await this.repo.findPurchase(id);
    if (!purchase) throw new NotFoundError('Purchase');
    assertBranchAccess(actor, purchase.branchId);
    return purchase;
  }

  /** Saves a supplier bill: stock in, amount owed to the supplier. */
  async create(actor: AuthUser, input: PurchaseInput, meta: RequestMeta) {
    assertBranchAccess(actor, input.branchId);
    const supplier = await this.suppliers.get(input.supplierId);
    if (!supplier.isActive) throw new BusinessRuleError(ErrorMessages.SUPPLIER_INACTIVE);
    if (input.billNumber && (await this.repo.findPurchaseByBill(input.supplierId, input.billNumber))) throw new ConflictError(ErrorMessages.PURCHASE_BILL_EXISTS);

    const created = await runInTransaction(async (tx) => {
      const gst = await this.settings.gst(tx);
      const applyGst = input.applyGst && gst.enabled;
      const totals = calculatePurchase(input.lines, { ...input, applyGst });
      await this.stock.receive(tx, input.branchId, input.lines.map((l) => ({ stockItemId: l.stockItemId, quantity: l.quantity, rate: l.rate })));
      const hsn = await this.stock.hsnCodes(tx, input.lines);
      const year = new Date().getFullYear();
      const purchaseNumber = formatDocNumber(NumberPrefixes.PURCHASE, year, await nextSequence(tx, `PURCHASE-${year}`));
      const purchase = await this.repo
        .createPurchase(
          {
            purchaseNumber,
            supplierId: input.supplierId,
            branchId: input.branchId,
            billNumber: input.billNumber ?? null,
            billDate: parseDateOnly(input.billDate),
            subtotal: totals.subtotal,
            discount: totals.discount,
            taxableAmount: totals.taxableAmount,
            applyGst,
            isInterState: input.isInterState,
            cgst: totals.cgst,
            sgst: totals.sgst,
            igst: totals.igst,
            gstTotal: totals.gstTotal,
            roundOff: totals.roundOff,
            grandTotal: totals.grandTotal,
            amountPaid: 0,
            balanceDue: totals.grandTotal,
            status: totals.grandTotal > 0 ? 'UNPAID' : 'PAID',
            notes: input.notes ?? null,
            createdById: actor.id,
          },
          totals.lines.map((l, i) => ({
            stockItemId: l.stockItemId ?? null,
            description: l.description,
            hsnCode: input.lines[i].hsnCode || (l.stockItemId ? hsn.get(l.stockItemId) : null) || null,
            quantity: l.quantity,
            rate: round2(l.rate),
            discount: round2(l.discount),
            gstRate: round2(l.gstRate),
            amount: round2(l.amount),
          })),
          tx,
        )
        .catch((e: unknown) => {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictError(ErrorMessages.PURCHASE_BILL_EXISTS);
          throw e;
        });
      await this.suppliers.post(tx, {
        supplierId: input.supplierId,
        entryType: 'PURCHASE',
        referenceType: ReferenceTypes.PURCHASE,
        referenceId: purchase.id,
        referenceNumber: purchaseNumber,
        description: `Purchase ${purchaseNumber}${input.billNumber ? ` (bill ${input.billNumber})` : ''}`,
        credit: totals.grandTotal,
        createdById: actor.id,
      });
      return purchase;
    });
    await this.settings.audit(actor, AuditActions.CREATE, 'purchase', created.id, null, { purchaseNumber: created.purchaseNumber, supplierId: input.supplierId, grandTotal: created.grandTotal }, meta);
    return this.get(actor, created.id);
  }

  /** Cancels a bill entered by mistake: stock back out, ledger reversed. Payments must be cancelled first. */
  async cancel(actor: AuthUser, id: number, reason: string, meta: RequestMeta) {
    const purchase = await this.get(actor, id);
    if (purchase.status === 'CANCELLED') throw new BusinessRuleError(ErrorMessages.PURCHASE_CANCELLED);
    await runInTransaction(async (tx) => {
      const locked = await this.repo.lockPurchase(id, tx);
      if (!locked || locked.status === 'CANCELLED') throw new BusinessRuleError(ErrorMessages.PURCHASE_CANCELLED);
      if (Number(locked.amountPaid) > 0) throw new BusinessRuleError(ErrorMessages.PURCHASE_HAS_PAYMENTS);
      await this.stock.returnPurchased(tx, purchase.items);
      await this.repo.updatePurchase(id, { status: 'CANCELLED', cancelledAt: new Date(), balanceDue: 0, notes: clip(`${locked.notes ? `${locked.notes}\n` : ''}Cancelled: ${reason}`, Limits.NOTES_MAX) }, tx);
      await this.suppliers.post(tx, {
        supplierId: locked.supplierId,
        entryType: 'REVERSAL',
        referenceType: ReferenceTypes.PURCHASE,
        referenceId: id,
        referenceNumber: locked.purchaseNumber,
        description: `Reversal of ${locked.purchaseNumber}: ${reason}`,
        debit: locked.grandTotal,
        createdById: actor.id,
      });
    });
    await this.settings.audit(actor, AuditActions.STATUS_CHANGE, 'purchase', id, { status: purchase.status }, { status: 'CANCELLED', reason }, meta);
    return this.get(actor, id);
  }

  // ─── Payments to suppliers ───

  async listPayments(actor: AuthUser, q: { page?: number; pageSize?: number; supplierId?: number; purchaseId?: number; from?: string; to?: string; search?: string }) {
    const branchId = resolveBranchScope(actor, undefined);
    const p = toPageParams(q.page, q.pageSize);
    const where: Prisma.SupplierPaymentWhereInput = {
      ...(q.supplierId ? { supplierId: q.supplierId } : {}),
      ...(q.purchaseId ? { purchaseId: q.purchaseId } : {}),
      // Branch users see payments against their branch's bills and on-account payments.
      ...(branchId ? { OR: [{ purchaseId: null }, { purchase: { branchId } }] } : {}),
      ...(q.from || q.to ? { paidAt: { ...(q.from ? { gte: parseDateOnly(q.from) } : {}), ...(q.to ? { lte: parseDateOnly(q.to) } : {}) } } : {}),
      ...(q.search ? { AND: [{ OR: [{ paymentNumber: { contains: q.search } }, { referenceNumber: { contains: q.search } }, { supplier: { name: { contains: q.search } } }] }] } : {}),
    };
    const { items, total } = await this.repo.listSupplierPayments(where, p.skip, p.take);
    return { items, meta: toPageMeta(p, total) };
  }

  /** Records money paid to a supplier, against one bill (up to its balance) or on account. */
  async recordPayment(actor: AuthUser, input: SupplierPaymentInput, meta: RequestMeta) {
    await this.suppliers.get(input.supplierId);
    if (input.paidAt > todayIst().toISOString().slice(0, 10)) throw new BusinessRuleError('Payment date cannot be in the future.');
    const payment = await runInTransaction(async (tx) => {
      let purchaseNumber: string | null = null;
      if (input.purchaseId) {
        const bill = await this.repo.lockPurchase(input.purchaseId, tx);
        if (!bill) throw new NotFoundError('Purchase');
        assertBranchAccess(actor, bill.branchId);
        if (bill.supplierId !== input.supplierId) throw new BusinessRuleError(ErrorMessages.SUPPLIER_MISMATCH);
        if (bill.status === 'CANCELLED') throw new BusinessRuleError(ErrorMessages.PURCHASE_CANCELLED);
        if (input.amount > Number(bill.balanceDue) + 0.001) throw new BusinessRuleError(ErrorMessages.SUPPLIER_PAYMENT_EXCEEDS_BALANCE(formatInr(bill.balanceDue)));
        const paid = r2(Number(bill.amountPaid) + input.amount);
        const balance = Math.max(0, r2(Number(bill.grandTotal) - paid));
        await this.repo.updatePurchase(bill.id, { amountPaid: paid, balanceDue: balance, status: statusFor(Number(bill.grandTotal), paid) }, tx);
        purchaseNumber = bill.purchaseNumber;
      }
      const year = new Date().getFullYear();
      const paymentNumber = formatDocNumber(NumberPrefixes.SUPPLIER_PAYMENT, year, await nextSequence(tx, `SUPPLIER-PAYMENT-${year}`));
      const created = await this.repo.createSupplierPayment(
        {
          paymentNumber,
          supplierId: input.supplierId,
          purchaseId: input.purchaseId ?? null,
          method: input.method,
          amount: input.amount,
          referenceNumber: input.referenceNumber ?? null,
          paidAt: parseDateOnly(input.paidAt),
          notes: input.notes ?? null,
          createdById: actor.id,
        },
        tx,
      );
      await this.suppliers.post(tx, {
        supplierId: input.supplierId,
        entryType: 'PAYMENT',
        referenceType: ReferenceTypes.SUPPLIER_PAYMENT,
        referenceId: created.id,
        referenceNumber: paymentNumber,
        description: `Payment ${paymentNumber}${purchaseNumber ? ` for ${purchaseNumber}` : ' (on account)'}`,
        debit: input.amount,
        createdById: actor.id,
      });
      return created;
    });
    await this.settings.audit(actor, AuditActions.CREATE, 'supplierPayment', payment.id, null, { ...input, paymentNumber: payment.paymentNumber }, meta);
    return payment;
  }

  /** Voids a payment recorded by mistake: the bill's balance and the supplier ledger are restored. */
  async cancelPayment(actor: AuthUser, id: number, reason: string, meta: RequestMeta) {
    const existing = await this.repo.findSupplierPayment(id);
    if (!existing) throw new NotFoundError('Payment');
    await runInTransaction(async (tx) => {
      const locked = await this.repo.lockSupplierPayment(id, tx);
      if (!locked || locked.status === 'CANCELLED') throw new BusinessRuleError(ErrorMessages.SUPPLIER_PAYMENT_CANCELLED);
      if (locked.purchaseId) await this.unapply(tx, actor, locked.purchaseId, Number(locked.amount));
      await this.repo.updateSupplierPayment(id, { status: 'CANCELLED', cancelledAt: new Date(), notes: clip(`${locked.notes ? `${locked.notes}\n` : ''}Cancelled: ${reason}`, Limits.NOTES_MAX) }, tx);
      await this.suppliers.post(tx, {
        supplierId: locked.supplierId,
        entryType: 'REVERSAL',
        referenceType: ReferenceTypes.SUPPLIER_PAYMENT,
        referenceId: id,
        referenceNumber: locked.paymentNumber,
        description: `Reversal of ${locked.paymentNumber}: ${reason}`,
        credit: locked.amount,
        createdById: actor.id,
      });
    });
    await this.settings.audit(actor, AuditActions.STATUS_CHANGE, 'supplierPayment', id, { status: existing.status }, { status: 'CANCELLED', reason }, meta);
    return this.repo.findSupplierPayment(id);
  }

  private async unapply(tx: Db, actor: AuthUser, purchaseId: number, amount: number) {
    const bill = await this.repo.lockPurchase(purchaseId, tx);
    if (!bill) return;
    assertBranchAccess(actor, bill.branchId);
    const paid = Math.max(0, r2(Number(bill.amountPaid) - amount));
    const balance = bill.status === 'CANCELLED' ? 0 : r2(Number(bill.grandTotal) - paid);
    await this.repo.updatePurchase(purchaseId, { amountPaid: paid, balanceDue: balance, status: bill.status === 'CANCELLED' ? 'CANCELLED' : statusFor(Number(bill.grandTotal), paid) }, tx);
  }
}
