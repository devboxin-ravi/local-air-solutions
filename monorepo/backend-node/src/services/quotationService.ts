/**
 * Quotations / estimates for customers: GST-aware totals (same maths as invoices), validity date,
 * status (draft → sent → accepted / rejected) and conversion into an invoice. Nothing is billed,
 * numbered as an invoice or deducted from stock until the quotation is converted.
 */

import { Prisma, QuotationStatus } from '@prisma/client';
import { AuditActions, DocumentNumberDefaults, ErrorMessages, LINE_UNIT_LABELS, NumberPrefixes, QuotationRules } from '../constants';
import { QuotationRepository } from '../repositories/quotationRepository';
import { Db, nextSequence, runInTransaction } from '../repositories/db';
import type { AuthUser, InvoiceLineInput, RequestMeta } from '../models';
import { BusinessRuleError, NotFoundError } from '../utils/errors';
import { addDays, catalogLineDiscount, formatConfigurableDocNumber, moneyNumber, parseDateOnly, round2, todayIst, toDateOnlyString, toPageMeta, toPageParams } from '../utils/helpers';
import { assertBranchAccess, resolveBranchScope } from './accessControl';
import { calculateInvoice, InvoiceService } from './invoiceService';
import { SettingsService } from './settingsService';
import { StockService } from './stockService';

export interface QuotationContent {
  applyGst: boolean;
  isInterState: boolean;
  discount: number;
  showBankDetails?: boolean;
  lines: InvoiceLineInput[];
  quotationDate?: string | null;
  validUntil?: string | null;
  subject?: string | null;
  notes?: string | null;
  terms?: string | null;
}

export interface QuotationInput extends QuotationContent {
  customerId: number;
  branchId: number;
}

type ListQuery = { page?: number; pageSize?: number; search?: string; sortOrder?: 'asc' | 'desc'; branchId?: number; customerId?: number; status?: QuotationStatus; from?: string; to?: string };

export class QuotationService {
  constructor(
    private readonly repo: QuotationRepository,
    private readonly invoices: InvoiceService,
    private readonly stock: StockService,
    private readonly settings: SettingsService,
  ) {}

  async list(actor: AuthUser, q: ListQuery) {
    const branchId = resolveBranchScope(actor, q.branchId);
    const p = toPageParams(q.page, q.pageSize);
    const where: Prisma.QuotationWhereInput = {
      ...(branchId ? { branchId } : {}),
      ...(q.customerId ? { customerId: q.customerId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.from || q.to ? { quotationDate: { ...(q.from ? { gte: parseDateOnly(q.from) } : {}), ...(q.to ? { lte: parseDateOnly(q.to) } : {}) } } : {}),
      ...(q.search
        ? { OR: [{ quotationNumber: { contains: q.search } }, { subject: { contains: q.search } }, { customer: { fullName: { contains: q.search } } }, { customer: { mobile: { contains: q.search } } }] }
        : {}),
    };
    const { items, total } = await this.repo.list(where, { quotationDate: q.sortOrder ?? 'desc' }, p.skip, p.take);
    return { items, meta: toPageMeta(p, total) };
  }

  async get(actor: AuthUser, id: number) {
    const quotation = await this.repo.find(id);
    if (!quotation) throw new NotFoundError('Quotation');
    assertBranchAccess(actor, quotation.branchId);
    return this.invoices.withCompanyProfile(quotation);
  }

  /** Quotation for a signed public PDF link (no login). */
  async getForShareLink(id: number) {
    const quotation = await this.repo.find(id);
    if (!quotation) throw new NotFoundError('Quotation');
    return this.invoices.withCompanyProfile(quotation);
  }

  preview(lines: InvoiceLineInput[], opts: { applyGst: boolean; isInterState: boolean; discount: number }) {
    return calculateInvoice(lines, { ...opts, isFreeService: false });
  }

  /** Dates: quotation date defaults to today (IST), validity to DEFAULT_VALID_DAYS after it. */
  private dates(input: QuotationContent, current?: { quotationDate: Date; validUntil: Date }) {
    const quotationDate = input.quotationDate ? parseDateOnly(input.quotationDate) : current?.quotationDate ?? todayIst();
    const validUntil = input.validUntil ? parseDateOnly(input.validUntil) : current && !input.quotationDate ? current.validUntil : addDays(quotationDate, QuotationRules.DEFAULT_VALID_DAYS);
    if (validUntil < quotationDate) throw new BusinessRuleError('Valid until must be on or after the quotation date.');
    if (validUntil > addDays(quotationDate, QuotationRules.MAX_VALID_DAYS)) throw new BusinessRuleError(`A quotation can be valid for at most ${QuotationRules.MAX_VALID_DAYS} days.`);
    return { quotationDate, validUntil };
  }

  private async withCatalogDiscounts(tx: Db, lines: InvoiceLineInput[]): Promise<InvoiceLineInput[]> {
    const serviceIds = [...new Set(lines.map((l) => l.serviceId).filter((id): id is number => !!id))];
    const stockIds = [...new Set(lines.map((l) => l.stockItemId).filter((id): id is number => !!id))];
    const [services, stock] = await Promise.all([
      serviceIds.length ? tx.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true, discountType: true, discountValue: true } }) : Promise.resolve([]),
      stockIds.length ? tx.stockItem.findMany({ where: { id: { in: stockIds } }, select: { id: true, discountType: true, discountValue: true } }) : Promise.resolve([]),
    ]);
    const byService = new Map(services.map((s) => [s.id, s]));
    const byStock = new Map(stock.map((s) => [s.id, s]));
    return lines.map((l) => {
      if ((l.discount ?? 0) > 0) return { ...l, unitType: l.unitType ?? 'PCS' };
      const cat = l.serviceId ? byService.get(l.serviceId) : l.stockItemId ? byStock.get(l.stockItemId) : undefined;
      const discount = cat ? catalogLineDiscount(l.quantity, l.rate, cat.discountType, moneyNumber(cat.discountValue)) : 0;
      return { ...l, unitType: l.unitType ?? 'PCS', discount };
    });
  }

  /** Totals, columns and item rows shared by create and update. */
  private async priced(tx: Db, input: QuotationContent) {
    const gst = await this.settings.gst(tx);
    const docs = await this.settings.documents(tx);
    const applyGst = input.applyGst && gst.enabled;
    const lines = await this.withCatalogDiscounts(tx, input.lines);
    const totals = calculateInvoice(lines, { applyGst, isInterState: input.isInterState, discount: input.discount, isFreeService: false });
    const hsn = await this.stock.hsnCodes(tx, lines);
    const showBankDetails = input.showBankDetails ?? docs.showBankOnQuotationDefault ?? true;
    const columns = {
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
      subject: input.subject ?? null,
      notes: input.notes ?? null,
      terms: input.terms ?? null,
      showBankDetails,
    };
    const items = totals.lines.map((l) => ({
      serviceId: l.serviceId ?? null,
      stockItemId: l.stockItemId ?? null,
      description: l.description,
      hsnSac: (l.stockItemId ? hsn.get(l.stockItemId) : null) ?? gst.sacCode,
      quantity: l.quantity,
      unitType: l.unitType ?? 'PCS',
      rate: round2(l.rate),
      discount: round2(l.discount),
      gstRate: round2(l.gstRate),
      amount: round2(l.amount),
    }));
    return { gst, docs, columns, items };
  }

  async create(actor: AuthUser, input: QuotationInput, meta: RequestMeta) {
    assertBranchAccess(actor, input.branchId);
    const dates = this.dates(input);
    const created = await runInTransaction(async (tx) => {
      const { gst, docs, columns, items } = await this.priced(tx, input);
      const year = dates.quotationDate.getUTCFullYear();
      const quotationNumber = formatConfigurableDocNumber(
        docs.quotationPrefix || DocumentNumberDefaults.QUOTATION_PREFIX || NumberPrefixes.QUOTATION,
        year,
        await nextSequence(tx, `QUOTATION-${year}`),
        {
          separator: docs.quotationSeparator || DocumentNumberDefaults.QUOTATION_SEPARATOR,
          padLength: docs.quotationPadLength || DocumentNumberDefaults.QUOTATION_PAD_LENGTH,
        },
      );
      const snapshot = await this.invoices.buildSnapshot(
        input.customerId,
        input.branchId,
        { sacCode: gst.sacCode, showBankDetails: columns.showBankDetails, unitLabels: LINE_UNIT_LABELS },
        tx,
      );
      return this.repo.create(
        {
          ...columns,
          ...dates,
          quotationNumber,
          customerId: input.customerId,
          branchId: input.branchId,
          status: 'DRAFT',
          snapshot: JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue,
          createdById: actor.id,
        },
        items,
        tx,
      );
    });
    await this.settings.audit(actor, AuditActions.CREATE, 'quotation', created.id, null, { quotationNumber: created.quotationNumber, grandTotal: created.grandTotal }, meta);
    return this.get(actor, created.id);
  }

  async update(actor: AuthUser, id: number, input: QuotationContent, meta: RequestMeta) {
    const before = await this.get(actor, id);
    if (!QuotationRules.EDITABLE.includes(before.status)) throw new BusinessRuleError(ErrorMessages.QUOTATION_NOT_EDITABLE);
    const dates = this.dates(input, before);
    await runInTransaction(async (tx) => {
      const locked = await this.repo.lock(id, tx);
      if (!locked || !QuotationRules.EDITABLE.includes(locked.status)) throw new BusinessRuleError(ErrorMessages.QUOTATION_NOT_EDITABLE);
      const { gst, columns, items } = await this.priced(tx, input);
      // Customer details are refreshed so the PDF shows the current address and contact.
      const snapshot = await this.invoices.buildSnapshot(
        locked.customerId,
        locked.branchId,
        { sacCode: gst.sacCode, showBankDetails: columns.showBankDetails, unitLabels: LINE_UNIT_LABELS },
        tx,
      );
      await this.repo.update(id, { ...columns, ...dates, snapshot: JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue }, tx);
      await this.repo.replaceItems(id, items, tx);
    });
    const after = await this.get(actor, id);
    await this.settings.audit(
      actor,
      AuditActions.UPDATE,
      'quotation',
      id,
      { grandTotal: before.grandTotal, validUntil: toDateOnlyString(before.validUntil), lines: before.items.map((i) => `${i.description} x${i.quantity} @${i.rate}`) },
      { grandTotal: after.grandTotal, validUntil: toDateOnlyString(after.validUntil), lines: after.items.map((i) => `${i.description} x${i.quantity} @${i.rate}`) },
      meta,
    );
    return after;
  }

  /** Manual status change (sent / accepted / rejected / back to draft). */
  async setStatus(actor: AuthUser, id: number, status: QuotationStatus, meta: RequestMeta) {
    const q = await this.get(actor, id);
    if (q.status === status) return q;
    if (!(QuotationRules.TRANSITIONS[q.status] ?? []).includes(status)) throw new BusinessRuleError(ErrorMessages.INVALID_STATUS_TRANSITION(q.status, status));
    await this.repo.update(id, { status });
    await this.settings.audit(actor, AuditActions.STATUS_CHANGE, 'quotation', id, { status: q.status }, { status }, meta);
    return this.get(actor, id);
  }

  /** Shared with the customer: a draft becomes "sent". */
  async markSent(actor: AuthUser, id: number) {
    const q = await this.get(actor, id);
    if (q.status === 'DRAFT') await this.repo.update(id, { status: 'SENT' });
  }

  /**
   * Converts the quotation into an issued invoice with the same lines and totals. Stock lines are
   * deducted now (the conversion fails if stock is short).
   */
  async convert(actor: AuthUser, id: number, meta: RequestMeta) {
    const q = await this.get(actor, id);
    if (!QuotationRules.CONVERTIBLE.includes(q.status)) throw new BusinessRuleError(ErrorMessages.QUOTATION_NOT_CONVERTIBLE);
    const invoice = await runInTransaction(async (tx) => {
      const locked = await this.repo.lock(id, tx);
      if (!locked || !QuotationRules.CONVERTIBLE.includes(locked.status)) throw new BusinessRuleError(ErrorMessages.QUOTATION_NOT_CONVERTIBLE);
      const issued = await this.invoices.createInTx(tx, actor, {
        customerId: q.customerId,
        branchId: q.branchId,
        // Stored per-line discounts already include the quotation-level discount.
        lines: q.items.map((i) => ({
          serviceId: i.serviceId,
          stockItemId: i.stockItemId,
          description: i.description,
          quantity: i.quantity,
          unitType: i.unitType,
          rate: moneyNumber(i.rate),
          discount: moneyNumber(i.discount),
          gstRate: moneyNumber(i.gstRate),
        })),
        opts: {
          applyGst: q.applyGst,
          isInterState: q.isInterState,
          discount: 0,
          isFreeService: false,
          notes: q.notes,
          showBankDetails: q.showBankDetails,
        },
        snapshotExtra: { quotationNumber: q.quotationNumber },
      });
      await this.repo.update(id, { status: 'CONVERTED', invoiceId: issued.id }, tx);
      return issued;
    });
    await this.invoices.afterIssue(actor, invoice.id, meta);
    await this.settings.audit(actor, AuditActions.STATUS_CHANGE, 'quotation', id, { status: q.status }, { status: 'CONVERTED', invoiceId: invoice.id }, meta);
    return this.get(actor, id);
  }

  /** Deletes a quotation that was never converted (numbers are not reused). */
  async remove(actor: AuthUser, id: number, meta: RequestMeta) {
    const q = await this.get(actor, id);
    if (q.status === 'CONVERTED') throw new BusinessRuleError(ErrorMessages.QUOTATION_CONVERTED);
    await this.repo.delete(id);
    await this.settings.audit(actor, AuditActions.DELETE, 'quotation', id, { quotationNumber: q.quotationNumber, grandTotal: q.grandTotal, status: q.status }, null, meta);
  }
}
