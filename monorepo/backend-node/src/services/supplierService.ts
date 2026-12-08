/**
 * Suppliers (sundry creditors): master records, opening balances, the append-only supplier ledger
 * and the creditor list. Balance > 0 means the company owes the supplier.
 */

import { Prisma, SupplierLedgerEntryType } from '@prisma/client';
import { AuditActions, Limits, NumberPrefixes, ReferenceTypes } from '../constants';
import { PurchaseRepository } from '../repositories/purchaseRepository';
import { Db, nextSequence, runInTransaction } from '../repositories/db';
import type { AuthUser, RequestMeta } from '../models';
import { NotFoundError } from '../utils/errors';
import { clip, formatCode, moneyNumber, parseDateOnly, round2, toDecimal, toPageMeta, toPageParams } from '../utils/helpers';
import { SettingsService } from './settingsService';

const LABEL = 'Supplier';
const AUDIT_ENTITY = 'supplier';

export interface SupplierLedgerPost {
  supplierId: number;
  entryType: SupplierLedgerEntryType;
  referenceType?: string | null;
  referenceId?: number | null;
  referenceNumber?: string | null;
  description: string;
  /** Money paid to the supplier (reduces what is owed). */
  debit?: number | Prisma.Decimal;
  /** A bill from the supplier (increases what is owed). */
  credit?: number | Prisma.Decimal;
  createdById?: number | null;
}

export interface SupplierInput {
  name: string;
  contactPerson?: string | null;
  mobile?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

export class SupplierService {
  constructor(
    private readonly repo: PurchaseRepository,
    private readonly settings: SettingsService,
  ) {}

  /** Suppliers with their current balance; `payableOnly` lists the sundry creditors. */
  async list(q: { page?: number; pageSize?: number; search?: string; payableOnly?: boolean; activeOnly?: boolean }) {
    const p = toPageParams(q.page, q.pageSize);
    const { items, total, amount } = await this.repo.supplierBalances({ search: q.search || undefined, payableOnly: q.payableOnly, activeOnly: q.activeOnly }, p.skip, p.take);
    return {
      items: items.map((r) => ({
        id: r.id,
        supplierCode: r.supplier_code,
        name: r.name,
        mobile: r.mobile,
        gstin: r.gstin,
        isActive: Boolean(r.is_active),
        balance: moneyNumber(r.balance ?? 0),
        totalDebit: moneyNumber(r.total_debit ?? 0),
        totalCredit: moneyNumber(r.total_credit ?? 0),
        lastEntry: r.last_entry,
      })),
      meta: { ...toPageMeta(p, total), totalBalance: moneyNumber(amount ?? 0) },
    };
  }

  async get(id: number) {
    const supplier = await this.repo.findSupplier(id);
    if (!supplier) throw new NotFoundError(LABEL);
    return { ...supplier, balance: await this.balance(id) };
  }

  async balance(supplierId: number, db?: Db): Promise<number> {
    const latest = await this.repo.latestSupplierLedgerEntry(supplierId, db);
    return moneyNumber(latest?.balanceAfter ?? 0);
  }

  /** Creates the supplier; an opening balance (what the company already owes) goes to its ledger. */
  async create(actor: AuthUser, input: SupplierInput & { openingBalance?: number }, meta: RequestMeta) {
    const { openingBalance, ...data } = input;
    const created = await runInTransaction(async (tx) => {
      const supplierCode = formatCode(NumberPrefixes.SUPPLIER, await nextSequence(tx, 'SUPPLIER'));
      const supplier = await this.repo.createSupplier({ ...data, supplierCode }, tx);
      if (openingBalance && openingBalance > 0) {
        await this.post(tx, {
          supplierId: supplier.id,
          entryType: 'OPENING_BALANCE',
          referenceType: ReferenceTypes.OPENING,
          description: 'Opening balance',
          credit: openingBalance,
          createdById: actor.id,
        });
      }
      return supplier;
    });
    await this.settings.audit(actor, AuditActions.CREATE, AUDIT_ENTITY, created.id, null, { ...created, openingBalance: openingBalance ?? 0 }, meta);
    return this.get(created.id);
  }

  async update(actor: AuthUser, id: number, data: Partial<SupplierInput>, meta: RequestMeta) {
    const before = await this.get(id);
    await this.repo.updateSupplier(id, data);
    await this.settings.audit(actor, AuditActions.UPDATE, AUDIT_ENTITY, id, before, data, meta);
    return this.get(id);
  }

  /** Soft delete: purchases and the ledger keep referring to the supplier. */
  async remove(actor: AuthUser, id: number, meta: RequestMeta) {
    await this.update(actor, id, { isActive: false }, meta);
  }

  /** Appends a supplier ledger entry. MUST be called inside a transaction (locks the supplier row). */
  async post(db: Db, entry: SupplierLedgerPost) {
    const tail = await this.repo.lockSupplierLedgerTail(entry.supplierId, db);
    const debit = round2(entry.debit ?? 0);
    const credit = round2(entry.credit ?? 0);
    const balanceAfter = round2(toDecimal(tail?.balanceAfter ?? 0).plus(credit).minus(debit));
    return this.repo.appendSupplierLedger(
      {
        supplierId: entry.supplierId,
        entryType: entry.entryType,
        referenceType: entry.referenceType ?? null,
        referenceId: entry.referenceId ?? null,
        referenceNumber: entry.referenceNumber ?? null,
        description: clip(entry.description, Limits.LEDGER_TEXT_MAX),
        debit,
        credit,
        balanceAfter,
        createdById: entry.createdById ?? null,
      },
      db,
    );
  }

  async statement(supplierId: number, q: { page?: number; pageSize?: number; from?: string; to?: string }) {
    const supplier = await this.repo.findSupplier(supplierId);
    if (!supplier) throw new NotFoundError(LABEL);
    const p = toPageParams(q.page, q.pageSize);
    const where: Prisma.SupplierLedgerWhereInput = {
      supplierId,
      ...(q.from || q.to ? { entryDate: { ...(q.from ? { gte: parseDateOnly(q.from) } : {}), ...(q.to ? { lte: new Date(`${q.to}T23:59:59.999Z`) } : {}) } } : {}),
    };
    const [{ items, total }, totals, latest] = await Promise.all([this.repo.listSupplierLedger(where, p.skip, p.take), this.repo.supplierLedgerTotals(supplierId), this.repo.latestSupplierLedgerEntry(supplierId)]);
    return {
      supplier: { id: supplier.id, name: supplier.name, supplierCode: supplier.supplierCode, mobile: supplier.mobile },
      summary: { totalDebit: moneyNumber(totals._sum.debit), totalCredit: moneyNumber(totals._sum.credit), balance: moneyNumber(latest?.balanceAfter ?? 0) },
      items,
      meta: toPageMeta(p, total),
    };
  }

  /** Manual correction / opening balance. CREDIT = company owes more, DEBIT = owes less. */
  async adjust(actor: AuthUser, input: { supplierId: number; entryType: 'ADJUSTMENT' | 'OPENING_BALANCE'; direction: 'DEBIT' | 'CREDIT'; amount: number; description: string }, meta: RequestMeta) {
    await this.get(input.supplierId);
    const entry = await runInTransaction((tx) =>
      this.post(tx, {
        supplierId: input.supplierId,
        entryType: input.entryType,
        referenceType: input.entryType === 'OPENING_BALANCE' ? ReferenceTypes.OPENING : ReferenceTypes.ADJUSTMENT,
        description: input.description,
        debit: input.direction === 'DEBIT' ? input.amount : 0,
        credit: input.direction === 'CREDIT' ? input.amount : 0,
        createdById: actor.id,
      }),
    );
    await this.settings.audit(actor, AuditActions.CREATE, 'supplierLedger', entry.id, null, input, meta);
    return entry;
  }
}
