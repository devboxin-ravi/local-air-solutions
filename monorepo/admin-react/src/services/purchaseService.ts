/**
 * Suppliers, purchase bills and supplier payment API calls.
 */

import { API } from '@/constants/api';
import type { InvoiceTotals, LedgerEntry, Purchase, QueryParams, Supplier, SupplierPayment, SupplierRow, SupplierStatement } from '@/types';
import { http } from './apiClient';

export const supplierService = {
  list: (params?: QueryParams) => http.page<SupplierRow>(API.SUPPLIERS, params),
  get: (id: number) => http.get<Supplier>(API.SUPPLIER(id)),
  create: (body: unknown) => http.post<Supplier>(API.SUPPLIERS, body),
  update: (id: number, body: unknown) => http.patch<Supplier>(API.SUPPLIER(id), body),
  remove: (id: number) => http.del(API.SUPPLIER(id)),
  ledger: (id: number, params?: QueryParams) => http.get<SupplierStatement>(API.SUPPLIER_LEDGER(id), params),
  adjust: (body: unknown) => http.post<LedgerEntry>(API.SUPPLIER_LEDGER_ADJUST, body),
};

export const purchaseService = {
  list: (params?: QueryParams) => http.page<Purchase>(API.PURCHASES, params),
  get: (id: number) => http.get<Purchase>(API.PURCHASE(id)),
  preview: (body: unknown) => http.post<InvoiceTotals>(API.PURCHASE_PREVIEW, body),
  create: (body: unknown) => http.post<Purchase>(API.PURCHASES, body),
  cancel: (id: number, reason: string) => http.post<Purchase>(API.PURCHASE_CANCEL(id), { reason }),
};

export const supplierPaymentService = {
  list: (params?: QueryParams) => http.page<SupplierPayment>(API.SUPPLIER_PAYMENTS, params),
  record: (body: unknown) => http.post<SupplierPayment>(API.SUPPLIER_PAYMENTS, body),
  cancel: (id: number, reason: string) => http.post<SupplierPayment>(API.SUPPLIER_PAYMENT_CANCEL(id), { reason }),
};
