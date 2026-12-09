/**
 * Accounts → Quotations / Estimates: list with status, validity, PDF and convert-to-invoice.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import { useListState } from '@/hooks/useListState';
import { isQuotationExpired, useQuotationActions, useQuotationList } from '@/hooks/useQuotations';
import { useAuth } from '@/hooks/useAuth';
import { ROUTES } from '@/constants/routes';
import { QUOTATION, ROW_ACTIONS, STATUS_LABELS } from '@/constants/ui';
import { formatDate, formatMoney, humanize } from '@/lib/utils';
import type { Quotation } from '@/types';
import { Badge, ConfirmDialog, PageHeader, StatusBadge } from '@/components/common';
import { DataTable, RowActions, type Column } from '@/components/DataTable';
import { DateRange, FilterBar, SearchInput, SelectFilter } from '@/components/Filters';
import { Button } from '@/components/ui/primitives';

export default function QuotationsPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const list = useListState();
  const { data, isLoading, error, refetch } = useQuotationList(list.query);
  const actions = useQuotationActions();
  const [toDelete, setToDelete] = useState<Quotation | null>(null);
  const [toConvert, setToConvert] = useState<Quotation | null>(null);

  const columns: Column<Quotation>[] = [
    {
      key: 'quotationNumber',
      header: 'Quotation',
      cell: (q) => (
        <div>
          <p className="font-semibold text-brand-blue">{q.quotationNumber}</p>
          <p className="max-w-[220px] truncate text-xs text-muted-foreground">{q.subject || '—'}</p>
        </div>
      ),
    },
    { key: 'date', header: 'Date', cell: (q) => formatDate(q.quotationDate) },
    {
      key: 'customer',
      header: 'Customer',
      cell: (q) => (
        <div>
          <p className="font-medium">{q.customer.fullName}</p>
          <p className="text-xs text-muted-foreground">{q.customer.mobile}</p>
        </div>
      ),
    },
    { key: 'branch', header: 'Branch', cell: (q) => q.branch.name },
    { key: 'total', header: 'Amount', align: 'right', cell: (q) => <span className="num font-semibold">{formatMoney(q.grandTotal)}</span> },
    { key: 'validUntil', header: 'Valid until', cell: (q) => formatDate(q.validUntil) },
    {
      key: 'status',
      header: 'Status',
      cell: (q) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge status={q.status} />
          {isQuotationExpired(q) && <Badge tone="amber">{QUOTATION.EXPIRED}</Badge>}
          {q.invoice && <Badge tone="blue">{q.invoice.invoiceNumber}</Badge>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: ROW_ACTIONS.HEADER,
      align: 'right',
      cell: (q) => (
        <RowActions
          onDownload={() => void actions.downloadPdf(q.id, q.quotationNumber)}
          onView={() => navigate(ROUTES.QUOTATION_DETAIL(q.id))}
          onEdit={can('quotations.edit') && QUOTATION.EDITABLE.includes(q.status) ? () => navigate(ROUTES.QUOTATION_EDIT(q.id)) : undefined}
          onConvert={
            QUOTATION.CONVERTIBLE.includes(q.status) && can('quotations.edit') && can('invoices.create')
              ? () => setToConvert(q)
              : undefined
          }
          onDelete={can('quotations.delete') && q.status !== 'CONVERTED' ? () => setToDelete(q) : undefined}
        />
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={QUOTATION.TITLE}
        description="Price quotes for customers. Share as PDF on WhatsApp and convert to an invoice once accepted."
        breadcrumbs={[{ label: 'Accounts', to: ROUTES.INVOICES }, { label: QUOTATION.TITLE }]}
        actions={
          can('quotations.create') && (
            <Button onClick={() => navigate(ROUTES.QUOTATION_NEW)}>
              <FilePlus2 /> New quotation
            </Button>
          )
        }
      />
      <DataTable
        columns={columns}
        rows={data?.items}
        rowKey={(q) => q.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={refetch}
        meta={data?.meta}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onRowClick={(q) => navigate(ROUTES.QUOTATION_DETAIL(q.id))}
        emptyTitle="No quotations yet"
        emptyDescription="Create a quotation to send a price estimate to a customer."
        toolbar={
          <FilterBar right={<DateRange from={list.state.filters.from} to={list.state.filters.to} onChange={(from, to) => list.update({ from, to })} />}>
            <SearchInput value={list.state.search} onChange={list.setSearch} placeholder="Quotation no., customer, mobile, subject…" />
            <SelectFilter
              placeholder="All statuses"
              value={list.state.filters.status}
              onChange={(v) => list.setFilter('status', v)}
              options={QUOTATION.STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] ?? humanize(s) }))}
            />
          </FilterBar>
        }
      />
      <ConfirmDialog
        open={!!toConvert}
        onOpenChange={(o) => !o && setToConvert(null)}
        title={QUOTATION.CONVERT_TITLE}
        description={
          toConvert
            ? `${toConvert.quotationNumber}: ${formatMoney(toConvert.grandTotal)} to ${toConvert.customer.fullName}. ${QUOTATION.CONVERT_NOTE}`
            : QUOTATION.CONVERT_NOTE
        }
        confirmLabel={QUOTATION.CONVERT}
        loading={actions.convert.isPending}
        onConfirm={() =>
          toConvert &&
          actions.convert.mutate(toConvert.id, {
            onSuccess: (r) => {
              setToConvert(null);
              if (r.invoiceId) navigate(ROUTES.INVOICE_DETAIL(r.invoiceId));
            },
          })
        }
      />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete quotation ${toDelete?.quotationNumber}?`}
        description={QUOTATION.DELETE_NOTE}
        confirmLabel="Delete"
        destructive
        loading={actions.remove.isPending}
        onConfirm={() => toDelete && actions.remove.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
    </>
  );
}
