/**
 * Purchase → Suppliers: vendors with what the company owes each (sundry creditors), add / edit / pay.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IndianRupee, Plus } from 'lucide-react';
import { useListState } from '@/hooks/useListState';
import { useSupplierActions, useSupplierDueBills, useSupplierList, useSupplierLookup, useSupplierPaymentActions } from '@/hooks/usePurchases';
import { useAuth } from '@/hooks/useAuth';
import { ROUTES } from '@/constants/routes';
import { ROW_ACTIONS } from '@/constants/ui';
import { formatMoney, formatRelative } from '@/lib/utils';
import type { SupplierRow } from '@/types';
import { ActiveBadge, ConfirmDialog, PageHeader } from '@/components/common';
import { DataTable, RowActions, type Column } from '@/components/DataTable';
import { FilterBar, SearchInput, SelectFilter } from '@/components/Filters';
import { SupplierFormDialog, SupplierPaymentDialog } from '@/components/PurchaseWidgets';
import { Button } from '@/components/ui/primitives';

export default function SuppliersPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const list = useListState();
  const { data, isLoading, error, refetch } = useSupplierList(list.query);
  const actions = useSupplierActions();
  const payActions = useSupplierPaymentActions();
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<SupplierRow | null>(null);
  const [payFor, setPayFor] = useState<number | undefined>();
  const [payOpen, setPayOpen] = useState(false);
  const lookup = useSupplierLookup();
  const dueBills = useSupplierDueBills(payOpen ? payFor : undefined);

  const columns: Column<SupplierRow>[] = [
    {
      key: 'name',
      header: 'Supplier',
      cell: (s) => (
        <div>
          <p className="font-semibold text-brand-navy">{s.name}</p>
          <p className="text-xs text-muted-foreground">{s.supplierCode}</p>
        </div>
      ),
    },
    { key: 'mobile', header: 'Mobile', cell: (s) => s.mobile ?? '—' },
    { key: 'gstin', header: 'GSTIN', cell: (s) => s.gstin ?? '—' },
    { key: 'billed', header: 'Total credit', align: 'right', cell: (s) => <span className="num">{formatMoney(s.totalCredit)}</span> },
    { key: 'paid', header: 'Total debit', align: 'right', cell: (s) => <span className="num">{formatMoney(s.totalDebit)}</span> },
    { key: 'balance', header: 'We owe', align: 'right', cell: (s) => <span className={`num font-bold ${s.balance > 0 ? 'text-red-600' : 'text-muted-foreground'}`}>{formatMoney(s.balance)}</span> },
    { key: 'last', header: 'Last activity', cell: (s) => (s.lastEntry ? formatRelative(s.lastEntry) : '—') },
    { key: 'status', header: 'Status', cell: (s) => <ActiveBadge active={s.isActive} /> },
    {
      key: 'actions',
      header: ROW_ACTIONS.HEADER,
      align: 'right',
      cell: (s) => (
        <div className="flex items-center justify-end gap-1">
          {can('purchases.manage') && s.balance > 0 && (
            <Button
              size="sm"
              variant="soft"
              onClick={(e) => {
                e.stopPropagation();
                setPayFor(s.id);
                setPayOpen(true);
              }}
            >
              <IndianRupee /> Pay
            </Button>
          )}
          <RowActions onView={() => navigate(ROUTES.SUPPLIER_DETAIL(s.id))} onDelete={can('suppliers.delete') && s.isActive ? () => setToDelete(s) : undefined} />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Vendors you buy spare parts and material from, and how much you owe each."
        breadcrumbs={[{ label: 'Purchase', to: ROUTES.PURCHASES }, { label: 'Suppliers' }]}
        actions={
          can('suppliers.create') && (
            <Button onClick={() => setAdding(true)}>
              <Plus /> Add supplier
            </Button>
          )
        }
      />
      <DataTable
        columns={columns}
        rows={data?.items}
        rowKey={(s) => s.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={refetch}
        meta={data?.meta}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onRowClick={(s) => navigate(ROUTES.SUPPLIER_DETAIL(s.id))}
        emptyTitle="No suppliers yet"
        emptyDescription="Add the vendors you buy from to record purchase bills."
        toolbar={
          <FilterBar>
            <SearchInput value={list.state.search} onChange={list.setSearch} placeholder="Name, code, mobile, GSTIN…" />
            <SelectFilter placeholder="All suppliers" value={list.state.filters.payableOnly} onChange={(v) => list.setFilter('payableOnly', v)} options={[{ value: 'true', label: 'With balance due' }]} className="sm:w-44" />
          </FilterBar>
        }
      />
      <SupplierFormDialog open={adding} onOpenChange={setAdding} supplier={null} submitting={actions.create.isPending} onSubmit={(body) => actions.create.mutateAsync(body)} />
      <SupplierPaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        suppliers={lookup.data ?? []}
        supplierId={payFor}
        onSupplierChange={setPayFor}
        bills={dueBills.data ?? []}
        submitting={payActions.record.isPending}
        onSubmit={(body) => payActions.record.mutateAsync(body)}
      />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Deactivate ${toDelete?.name}?`}
        description={ROW_ACTIONS.DEACTIVATE_NOTE}
        confirmLabel="Deactivate"
        destructive
        loading={actions.remove.isPending}
        onConfirm={() => toDelete && actions.remove.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
    </>
  );
}
