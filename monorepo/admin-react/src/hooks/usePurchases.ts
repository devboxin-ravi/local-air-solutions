/**
 * Suppliers, purchase bills and supplier payments: queries and actions for pages.
 */

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { purchaseService, supplierPaymentService, supplierService } from '@/services/purchaseService';
import { QUERY } from '@/constants/api';
import type { QueryParams } from '@/types';
import { useAction } from './useApi';

/** Everything a purchase or supplier payment changes (stock, balances, ledgers, dashboards). */
const PURCHASE_KEYS = [['suppliers'], ['supplier'], ['supplier-ledger'], ['purchases'], ['purchase'], ['supplier-payments'], ['stock-items']];

export const useSupplierList = (params: QueryParams) =>
  useQuery({ queryKey: ['suppliers', params], queryFn: () => supplierService.list(params), placeholderData: keepPreviousData });

/** Active suppliers for pickers (purchase form, payment dialog). */
export const useSupplierLookup = () =>
  useQuery({ queryKey: ['suppliers', 'lookup'], queryFn: () => supplierService.list({ activeOnly: true, pageSize: QUERY.LOOKUP_PAGE_SIZE }).then((p) => p.items), staleTime: 60_000 });

export const useSupplier = (id?: number) => useQuery({ queryKey: ['supplier', id], queryFn: () => supplierService.get(id as number), enabled: !!id });
export const useSupplierLedger = (id: number | undefined, params: QueryParams) =>
  useQuery({ queryKey: ['supplier-ledger', id, params], queryFn: () => supplierService.ledger(id as number, params), enabled: !!id, placeholderData: keepPreviousData });

export function useSupplierActions() {
  return {
    create: useAction((body: unknown) => supplierService.create(body), { success: (s) => `Supplier ${s.name} added`, invalidate: PURCHASE_KEYS, silentError: true }),
    update: useAction((v: { id: number; body: unknown }) => supplierService.update(v.id, v.body), { success: 'Supplier updated', invalidate: PURCHASE_KEYS, silentError: true }),
    remove: useAction((id: number) => supplierService.remove(id), { success: 'Supplier deactivated', invalidate: PURCHASE_KEYS }),
    adjust: useAction((body: unknown) => supplierService.adjust(body), { success: 'Ledger entry posted', invalidate: PURCHASE_KEYS, silentError: true }),
  };
}

export const usePurchaseList = (params: QueryParams) =>
  useQuery({ queryKey: ['purchases', params], queryFn: () => purchaseService.list(params), placeholderData: keepPreviousData });
export const usePurchase = (id?: number) => useQuery({ queryKey: ['purchase', id], queryFn: () => purchaseService.get(id as number), enabled: !!id });
export const usePurchasePreview = (body: unknown, enabled: boolean) =>
  useQuery({ queryKey: ['purchase-preview', body], queryFn: () => purchaseService.preview(body), enabled, placeholderData: keepPreviousData });

/** Open bills of one supplier (for paying against a bill). */
export const useSupplierDueBills = (supplierId?: number) =>
  useQuery({
    queryKey: ['purchases', 'due', supplierId],
    queryFn: () => purchaseService.list({ supplierId, dueOnly: true, pageSize: QUERY.LOOKUP_PAGE_SIZE, sortOrder: 'asc' }).then((p) => p.items),
    enabled: !!supplierId,
  });

export function usePurchaseActions() {
  return {
    create: useAction((body: unknown) => purchaseService.create(body), { success: (p) => `Purchase ${p.purchaseNumber} saved — stock updated`, invalidate: PURCHASE_KEYS }),
    cancel: useAction((v: { id: number; reason: string }) => purchaseService.cancel(v.id, v.reason), { success: 'Purchase cancelled — stock and supplier balance reversed', invalidate: PURCHASE_KEYS }),
  };
}

export const useSupplierPaymentList = (params: QueryParams) =>
  useQuery({ queryKey: ['supplier-payments', params], queryFn: () => supplierPaymentService.list(params), placeholderData: keepPreviousData });

export function useSupplierPaymentActions() {
  return {
    record: useAction((body: unknown) => supplierPaymentService.record(body), { success: (p) => `Payment ${p.paymentNumber} recorded`, invalidate: PURCHASE_KEYS, silentError: true }),
    cancel: useAction((v: { id: number; reason: string }) => supplierPaymentService.cancel(v.id, v.reason), { success: 'Payment cancelled', invalidate: PURCHASE_KEYS }),
  };
}
