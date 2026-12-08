/**
 * Quotations / estimates — data access only.
 */

import { Prisma } from '@prisma/client';
import { Db, prisma } from './db';

export const quotationInclude = {
  customer: { select: { id: true, fullName: true, mobile: true, countryCode: true, email: true, customerCode: true } },
  branch: { select: { id: true, name: true } },
  invoice: { select: { id: true, invoiceNumber: true, status: true } },
  items: true,
} satisfies Prisma.QuotationInclude;

export type QuotationDetail = Prisma.QuotationGetPayload<{ include: typeof quotationInclude }>;

const listInclude = {
  customer: { select: { id: true, fullName: true, mobile: true, customerCode: true } },
  branch: { select: { id: true, name: true } },
  invoice: { select: { id: true, invoiceNumber: true } },
} satisfies Prisma.QuotationInclude;

type ItemRow = Omit<Prisma.QuotationItemCreateManyInput, 'quotationId'>;

export class QuotationRepository {
  async list(where: Prisma.QuotationWhereInput, orderBy: Prisma.QuotationOrderByWithRelationInput, skip: number, take: number, db: Db = prisma) {
    const [items, total] = await Promise.all([db.quotation.findMany({ where, orderBy: [orderBy, { id: 'desc' }], skip, take, include: listInclude }), db.quotation.count({ where })]);
    return { items, total };
  }
  find(id: number, db: Db = prisma) {
    return db.quotation.findUnique({ where: { id }, include: quotationInclude });
  }
  async lock(id: number, db: Db) {
    await db.$queryRaw`SELECT id FROM quotations WHERE id = ${id} FOR UPDATE`;
    return db.quotation.findUnique({ where: { id } });
  }
  create(data: Prisma.QuotationUncheckedCreateInput, items: ItemRow[], db: Db) {
    return db.quotation.create({ data: { ...data, items: { createMany: { data: items } } } });
  }
  update(id: number, data: Prisma.QuotationUncheckedUpdateInput, db: Db = prisma) {
    return db.quotation.update({ where: { id }, data });
  }
  async replaceItems(quotationId: number, items: ItemRow[], db: Db) {
    await db.quotationItem.deleteMany({ where: { quotationId } });
    await db.quotationItem.createMany({ data: items.map((i) => ({ ...i, quotationId })) });
  }
  delete(id: number, db: Db = prisma) {
    return db.quotation.delete({ where: { id } });
  }
}
