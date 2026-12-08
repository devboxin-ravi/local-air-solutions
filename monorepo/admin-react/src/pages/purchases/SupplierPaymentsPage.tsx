/**
 * Purchase → Supplier Payments: money paid out to suppliers, against a bill or on account.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IndianRupee } from 'lucide-react';
import { useListState } from '@/hooks/useListState';
import { useSupplierDueBills, useSupplierLookup, useSupplierPaymentActions, useSupplierPaymentList } from '@/hooks/usePurchases';
import { useAuth } from '@/hooks/useAuth';
import { ROUTES } from '@/constants/routes';
import { PURCHASE, ROW_ACTIONS } from '@/constants/ui';
import { formatDate, formatMoney, humanize } from '@/lib/utils';
import type { SupplierPayment } from '@/types';
import { ConfirmDialog, PageHeader, StatusBadge } from '@/components/common';
import { DataTable, type Column } from '@/components/DataTable';
import { DateRange, FilterBar, SearchInput, SelectFilter } from '@/components/Filters';
import { SupplierPaymentDialog } from '@/components/PurchaseWidgets';
import { Button } from '@/components/ui/primitives';

const methodLabel = (m: string) => PURCHASE.PAYMENT_METHODS.find((x) => x.value === m)?.label ?? humanize(m);

export default function SupplierPaymentsPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const list = useListState();
  const { data, isLoading, error, refetch } = useSupplierPaymentList(list.query);
  const suppliers = useSupplierLookup();
  const actions = useSupplierPaymentActions();
  const [payOpen, setPayOpen] = useState(false);
  const [payFor, setPayFor] = useState<number | undefined>();
  const dueBills = useSupplierDueBills(payOpen ? payFor : undefined);
  const [toCancel, setToCancel] = useState<SupplierPayment | null>(null);

  const columns: Column<SupplierPayment>[] = [
    { key: 'no', header: 'Payment', cell: (p) => <span className="font-semibold text-brand-navy">{p.paymentNumber}</span> },
    { key: 'date', header: 'Paid on', cell: (p) => formatDate(p.paidAt) },
    {
      key: 'supplier',
      header: 'Supplier',
      cell: (p) => (
        <div>
          <p className="font-medium">{p.supplier?.name ?? '—'}</p>
          <p className="text-xs text-muted-foreground">{p.supplier?.supplierCode}</p>
        </div>
      ),
    },
    {
      key: 'bill',
      header: 'Against',
      cell: (p) =>
        p.purchase ? (
          <button
            type="button"
            className="text-brand-blue hover:underline"
            onClick={(e) => {
              e.stopPropagation();
              navigate(ROUTES.PURCHASE_DETAIL(p.purchase!.id));
            }}
          >
            {p.purchase.purchaseNumber}
          </button>
        ) : (
          <span className="text-muted-foreground">On account</span>
        ),
    },
    { key: 'method', header: 'Method', cell: (p) => methodLabel(p.method) },
    { key: 'ref', header: 'Reference', cell: (p) => p.referenceNumber ?? '—' },
    { key: 'amount', header: 'Amount', align: 'right', cell: (p) => <span className="num font-semibold">{formatMoney(p.amount)}</span> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'actions',
      header: ROW_ACTIONS.HEADER,
      align: 'right',
      cell: (p) =>
        can('purchases.manage') && p.status === 'PAID' ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-red-600"
            onClick={(e) => {
              e.stopPropagation();
              setToCancel(p);
            }}
          >
            Cancel
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Supplier Payments"
        description="Money paid to suppliers. Each payment lowers what you owe them."
        breadcrumbs={[{ label: 'Purchase', to: ROUTES.PURCHASES }, { label: 'Supplier Payments' }]}
        actions={
          can('purchases.manage') && (
            <Button
              onClick={() => {
                setPayFor(undefined);
                setPayOpen(true);
              }}
            >
              <IndianRupee /> Pay supplier
            </Button>
          )
        }
      />
      <DataTable
        columns={columns}
        rows={data?.items}
        rowKey={(p) => p.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={refetch}
        meta={data?.meta}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onRowClick={(p) => navigate(ROUTES.SUPPLIER_DETAIL(p.supplierId))}
        emptyTitle="No supplier payments yet"
        toolbar={
          <FilterBar right={<DateRange from={list.state.filters.from} to={list.state.filters.to} onChange={(from, to) => list.update({ from, to })} />}>
            <SearchInput value={list.state.search} onChange={list.setSearch} placeholder="Payment no., supplier, reference…" />
            <SelectFilter
              searchable
              placeholder="All suppliers"
              value={list.state.filters.supplierId}
              onChange={(v) => list.setFilter('supplierId', v)}
              options={(suppliers.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
              className="sm:w-52"
            />
          </FilterBar>
        }
      />
      <SupplierPaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        suppliers={suppliers.data ?? []}
        supplierId={payFor}
        onSupplierChange={setPayFor}
        bills={dueBills.data ?? []}
        submitting={actions.record.isPending}
        onSubmit={(body) => actions.record.mutateAsync(body)}
      />
      <ConfirmDialog
        open={!!toCancel}
        onOpenChange={(o) => !o && setToCancel(null)}
        title={`Cancel payment ${toCancel?.paymentNumber}?`}
        description={PURCHASE.PAYMENT_CANCEL_NOTE}
        confirmLabel="Cancel payment"
        destructive
        requireReason
        loading={actions.cancel.isPending}
        onConfirm={(reason) => toCancel && actions.cancel.mutate({ id: toCancel.id, reason }, { onSuccess: () => setToCancel(null) })}
      />
    </>
  );
}
