/**
 * Purchase → Purchase Bills: supplier bills entered into the system (each one added stock), with what is still due.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import { useListState } from '@/hooks/useListState';
import { usePurchaseActions, usePurchaseList, useSupplierLookup } from '@/hooks/usePurchases';
import { useAuth } from '@/hooks/useAuth';
import { ROUTES } from '@/constants/routes';
import { PURCHASE, ROW_ACTIONS, STATUS_LABELS } from '@/constants/ui';
import { formatDate, formatMoney, humanize, toNumber } from '@/lib/utils';
import type { Purchase } from '@/types';
import { ConfirmDialog, PageHeader, StatusBadge } from '@/components/common';
import { DataTable, RowActions, type Column } from '@/components/DataTable';
import { DateRange, FilterBar, SearchInput, SelectFilter } from '@/components/Filters';
import { Button } from '@/components/ui/primitives';

export default function PurchasesPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const list = useListState();
  const { data, isLoading, error, refetch } = usePurchaseList(list.query);
  const suppliers = useSupplierLookup();
  const actions = usePurchaseActions();
  const [toCancel, setToCancel] = useState<Purchase | null>(null);

  const columns: Column<Purchase>[] = [
    {
      key: 'purchaseNumber',
      header: 'Purchase',
      cell: (p) => (
        <div>
          <p className="font-semibold text-brand-blue">{p.purchaseNumber}</p>
          <p className="text-xs text-muted-foreground">{p.billNumber ? `Bill ${p.billNumber}` : 'No bill no.'}</p>
        </div>
      ),
    },
    { key: 'date', header: 'Bill date', cell: (p) => formatDate(p.billDate) },
    {
      key: 'supplier',
      header: 'Supplier',
      cell: (p) => (
        <div>
          <p className="font-medium">{p.supplier.name}</p>
          <p className="text-xs text-muted-foreground">{p.supplier.supplierCode}</p>
        </div>
      ),
    },
    { key: 'branch', header: 'Branch', cell: (p) => p.branch.name },
    { key: 'total', header: 'Amount', align: 'right', cell: (p) => <span className="num font-semibold">{formatMoney(p.grandTotal)}</span> },
    { key: 'due', header: 'Due', align: 'right', cell: (p) => <span className={`num ${toNumber(p.balanceDue) > 0 && p.status !== 'CANCELLED' ? 'font-semibold text-red-600' : 'text-muted-foreground'}`}>{formatMoney(p.balanceDue)}</span> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'actions',
      header: ROW_ACTIONS.HEADER,
      align: 'right',
      cell: (p) => (
        <RowActions
          onView={() => navigate(ROUTES.PURCHASE_DETAIL(p.id))}
          onDelete={can('purchases.delete') && p.status !== 'CANCELLED' && toNumber(p.amountPaid) === 0 ? () => setToCancel(p) : undefined}
        />
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Purchase Bills"
        description="Bills from suppliers. Saving a bill adds its items to stock and to what you owe the supplier."
        breadcrumbs={[{ label: 'Purchase' }, { label: 'Purchase Bills' }]}
        actions={
          can('purchases.create') && (
            <Button onClick={() => navigate(ROUTES.PURCHASE_NEW)}>
              <FilePlus2 /> New purchase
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
        onRowClick={(p) => navigate(ROUTES.PURCHASE_DETAIL(p.id))}
        emptyTitle="No purchase bills yet"
        emptyDescription="Enter a supplier bill to add the material to stock."
        toolbar={
          <FilterBar right={<DateRange from={list.state.filters.from} to={list.state.filters.to} onChange={(from, to) => list.update({ from, to })} />}>
            <SearchInput value={list.state.search} onChange={list.setSearch} placeholder="Purchase no., bill no., supplier…" />
            <SelectFilter
              searchable
              placeholder="All suppliers"
              value={list.state.filters.supplierId}
              onChange={(v) => list.setFilter('supplierId', v)}
              options={(suppliers.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
              className="sm:w-52"
            />
            <SelectFilter placeholder="All statuses" value={list.state.filters.status} onChange={(v) => list.setFilter('status', v)} options={PURCHASE.STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] ?? humanize(s) }))} />
          </FilterBar>
        }
      />
      <ConfirmDialog
        open={!!toCancel}
        onOpenChange={(o) => !o && setToCancel(null)}
        title={`Cancel purchase ${toCancel?.purchaseNumber}?`}
        description={PURCHASE.CANCEL_NOTE}
        confirmLabel="Cancel purchase"
        destructive
        requireReason
        loading={actions.cancel.isPending}
        onConfirm={(reason) => toCancel && actions.cancel.mutate({ id: toCancel.id, reason }, { onSuccess: () => setToCancel(null) })}
      />
    </>
  );
}
