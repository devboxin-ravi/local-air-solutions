/**
 * Suppliers, purchases (supplier bills), payments to suppliers and the supplier ledger — data access only.
 */

import { Prisma } from '@prisma/client';
import { Db, prisma } from './db';

export const purchaseInclude = {
  supplier: { select: { id: true, supplierCode: true, name: true, mobile: true, gstin: true } },
  branch: { select: { id: true, name: true } },
  items: { include: { stockItem: { select: { id: true, code: true, unit: true } } } },
  payments: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.PurchaseInclude;

export type PurchaseDetail = Prisma.PurchaseGetPayload<{ include: typeof purchaseInclude }>;

const purchaseListInclude = {
  supplier: { select: { id: true, supplierCode: true, name: true, mobile: true } },
  branch: { select: { id: true, name: true } },
} satisfies Prisma.PurchaseInclude;

export const supplierPaymentInclude = {
  supplier: { select: { id: true, supplierCode: true, name: true } },
  purchase: { select: { id: true, purchaseNumber: true, billNumber: true } },
} satisfies Prisma.SupplierPaymentInclude;

/** One row of the supplier balance list (raw SQL). */
export interface SupplierBalanceRow {
  id: number;
  supplier_code: string;
  name: string;
  mobile: string | null;
  gstin: string | null;
  is_active: number | boolean;
  balance: Prisma.Decimal | null;
  total_debit: Prisma.Decimal | null;
  total_credit: Prisma.Decimal | null;
  last_entry: Date | null;
}

export class PurchaseRepository {
  // ─── Suppliers ───
  async listSuppliers(where: Prisma.SupplierWhereInput, skip: number, take: number, db: Db = prisma) {
    const [items, total] = await Promise.all([db.supplier.findMany({ where, orderBy: { name: 'asc' }, skip, take }), db.supplier.count({ where })]);
    return { items, total };
  }
  findSupplier(id: number, db: Db = prisma) {
    return db.supplier.findUnique({ where: { id } });
  }
  createSupplier(data: Prisma.SupplierUncheckedCreateInput, db: Db = prisma) {
    return db.supplier.create({ data });
  }
  updateSupplier(id: number, data: Prisma.SupplierUncheckedUpdateInput, db: Db = prisma) {
    return db.supplier.update({ where: { id }, data });
  }

  /**
   * Suppliers with their ledger position (latest balance_after, 0 when no entries).
   * `payableOnly`: only suppliers the company still owes (sundry creditors).
   */
  async supplierBalances(q: { search?: string; payableOnly?: boolean; activeOnly?: boolean }, skip: number, take: number, db: Db = prisma) {
    const like = q.search ? `%${q.search}%` : null;
    const filters = [
      like ? Prisma.sql`(s.name LIKE ${like} OR s.supplier_code LIKE ${like} OR s.mobile LIKE ${like} OR s.gstin LIKE ${like})` : null,
      q.payableOnly ? Prisma.sql`COALESCE(l.balance_after, 0) > 0` : null,
      q.activeOnly ? Prisma.sql`s.is_active = 1` : null,
    ].filter((f): f is Prisma.Sql => !!f);
    const where = filters.length ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}` : Prisma.empty;
    const from = Prisma.sql`
      FROM suppliers s
      LEFT JOIN supplier_ledger l ON l.id = (SELECT MAX(id) FROM supplier_ledger WHERE supplier_id = s.id)
      LEFT JOIN (SELECT supplier_id, SUM(debit) AS total_debit, SUM(credit) AS total_credit FROM supplier_ledger GROUP BY supplier_id) t ON t.supplier_id = s.id
      ${where}`;
    const rows = await db.$queryRaw<SupplierBalanceRow[]>`
      SELECT s.id, s.supplier_code, s.name, s.mobile, s.gstin, s.is_active, l.balance_after AS balance, t.total_debit, t.total_credit, l.entry_date AS last_entry
      ${from}
      ORDER BY COALESCE(l.balance_after, 0) DESC, s.name ASC
      LIMIT ${take} OFFSET ${skip}`;
    const count = await db.$queryRaw<Array<{ total: bigint; amount: Prisma.Decimal | null }>>`SELECT COUNT(*) AS total, SUM(COALESCE(l.balance_after, 0)) AS amount ${from}`;
    return { items: rows, total: Number(count[0]?.total ?? 0), amount: count[0]?.amount ?? null };
  }

  // ─── Supplier ledger ───
  async lockSupplierLedgerTail(supplierId: number, db: Db) {
    // Serialises postings per supplier: lock the supplier row, then read the last entry.
    await db.$queryRaw`SELECT id FROM suppliers WHERE id = ${supplierId} FOR UPDATE`;
    return db.supplierLedger.findFirst({ where: { supplierId }, orderBy: { id: 'desc' } });
  }
  appendSupplierLedger(data: Prisma.SupplierLedgerUncheckedCreateInput, db: Db) {
    return db.supplierLedger.create({ data });
  }
  async listSupplierLedger(where: Prisma.SupplierLedgerWhereInput, skip: number, take: number, db: Db = prisma) {
    const [items, total] = await Promise.all([db.supplierLedger.findMany({ where, orderBy: { id: 'desc' }, skip, take }), db.supplierLedger.count({ where })]);
    return { items, total };
  }
  supplierLedgerTotals(supplierId: number, db: Db = prisma) {
    return db.supplierLedger.aggregate({ where: { supplierId }, _sum: { debit: true, credit: true } });
  }
  latestSupplierLedgerEntry(supplierId: number, db: Db = prisma) {
    return db.supplierLedger.findFirst({ where: { supplierId }, orderBy: { id: 'desc' } });
  }

  // ─── Purchases ───
  async listPurchases(where: Prisma.PurchaseWhereInput, orderBy: Prisma.PurchaseOrderByWithRelationInput, skip: number, take: number, db: Db = prisma) {
    const [items, total] = await Promise.all([db.purchase.findMany({ where, orderBy: [orderBy, { id: 'desc' }], skip, take, include: purchaseListInclude }), db.purchase.count({ where })]);
    return { items, total };
  }
  findPurchase(id: number, db: Db = prisma) {
    return db.purchase.findUnique({ where: { id }, include: purchaseInclude });
  }
  findPurchaseByBill(supplierId: number, billNumber: string, db: Db = prisma) {
    return db.purchase.findFirst({ where: { supplierId, billNumber } });
  }
  async lockPurchase(id: number, db: Db) {
    await db.$queryRaw`SELECT id FROM purchases WHERE id = ${id} FOR UPDATE`;
    return db.purchase.findUnique({ where: { id } });
  }
  createPurchase(data: Prisma.PurchaseUncheckedCreateInput, items: Omit<Prisma.PurchaseItemCreateManyInput, 'purchaseId'>[], db: Db) {
    return db.purchase.create({ data: { ...data, items: { createMany: { data: items } } } });
  }
  updatePurchase(id: number, data: Prisma.PurchaseUncheckedUpdateInput, db: Db = prisma) {
    return db.purchase.update({ where: { id }, data });
  }

  // ─── Supplier payments ───
  async listSupplierPayments(where: Prisma.SupplierPaymentWhereInput, skip: number, take: number, db: Db = prisma) {
    const [items, total] = await Promise.all([
      db.supplierPayment.findMany({ where, orderBy: [{ paidAt: 'desc' }, { id: 'desc' }], skip, take, include: supplierPaymentInclude }),
      db.supplierPayment.count({ where }),
    ]);
    return { items, total };
  }
  findSupplierPayment(id: number, db: Db = prisma) {
    return db.supplierPayment.findUnique({ where: { id }, include: supplierPaymentInclude });
  }
  async lockSupplierPayment(id: number, db: Db) {
    await db.$queryRaw`SELECT id FROM supplier_payments WHERE id = ${id} FOR UPDATE`;
    return db.supplierPayment.findUnique({ where: { id } });
  }
  createSupplierPayment(data: Prisma.SupplierPaymentUncheckedCreateInput, db: Db) {
    return db.supplierPayment.create({ data, include: supplierPaymentInclude });
  }
  updateSupplierPayment(id: number, data: Prisma.SupplierPaymentUncheckedUpdateInput, db: Db) {
    return db.supplierPayment.update({ where: { id }, data });
  }
}
