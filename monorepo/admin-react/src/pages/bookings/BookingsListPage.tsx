/**
 * Bookings list (all / status views / repairs / customer service history). Composition only.
 */

import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarPlus, HardHat, Wrench } from 'lucide-react';
import { useListState } from '@/hooks/useListState';
import { useAssignAction, useBookingList, useBookingListActions, useSuggestions } from '@/hooks/useOperations';
import { AssignDialog } from '@/components/BookingWidgets';
import { useAuth } from '@/hooks/useAuth';
import { useServiceLookup } from '@/hooks/useApi';
import { BOOKING_VIEWS, ROUTES } from '@/constants/routes';
import { ASSIGNABLE_STATUSES, BOOKING_SOURCE, BOOKING_STATUSES, CANCELLABLE_STATUSES, ROW_ACTIONS, SOURCE_BADGE_CLASS, SOURCE_FILTER } from '@/constants/ui';
import { cn, formatDate, formatMoney, humanize } from '@/lib/utils';
import type { Booking } from '@/types';
import { Badge, ConfirmDialog, PageHeader, StatusBadge } from '@/components/common';
import { DataTable, RowActions, type Column } from '@/components/DataTable';
import { DateRange, FilterBar, SearchInput, SelectFilter } from '@/components/Filters';
import { Button } from '@/components/ui/primitives';

type Preset = 'repairs' | 'history';

const PRESETS: Record<Preset, { title: string; description: string; filters: Record<string, string> }> = {
  repairs: { title: 'Repairing Management', description: 'All repair requests with problem details and status.', filters: { bookingType: 'REPAIR' } },
  history: { title: 'Customer Service History', description: 'Completed services across all customers.', filters: { status: 'COMPLETED' } },
};

export default function BookingsListPage({ preset }: { preset?: Preset }) {
  const { view } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const viewDef = view ? BOOKING_VIEWS[view] : undefined;
  const presetDef = preset ? PRESETS[preset] : undefined;
  const lockedFilters = { ...(presetDef?.filters ?? {}), ...(viewDef?.status ? { status: viewDef.status } : {}) };

  const list = useListState({ sortBy: 'createdAt' });
  const { data, isLoading, isFetching, error, refetch } = useBookingList({ ...lockedFilters, ...list.query });
  const { data: services } = useServiceLookup(list.query.branchId as number | undefined);
  const actions = useBookingListActions();
  const [toCancel, setToCancel] = useState<Booking | null>(null);
  const [toAssign, setToAssign] = useState<Booking | null>(null);
  const suggestions = useSuggestions(toAssign?.id);
  const assign = useAssignAction();

  const title = presetDef?.title ?? viewDef?.title ?? 'All Bookings';
  const description = presetDef?.description ?? viewDef?.description ?? 'Every service and repair booking across branches.';

  const columns: Column<Booking>[] = [
    {
      key: 'bookingNumber',
      header: 'Booking',
      sortable: true,
      cell: (b) => (
        <div>
          <p className="font-semibold text-brand-blue">{b.bookingNumber}</p>
          <p className="text-xs text-muted-foreground">{b.bookingType === 'REPAIR' ? 'Repair' : 'Service'} · {b.branch.name}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      cell: (b) => {
        const source = BOOKING_SOURCE[b.source] ?? BOOKING_SOURCE.ADMIN;
        return (
          <div className="min-w-0">
            <p className={cn('flex items-center gap-1.5 font-semibold', source.text)}>
              <span className="truncate">{b.customer.fullName}</span>
              <span className={cn(SOURCE_BADGE_CLASS, source.badge)}>{source.label}</span>
            </p>
            <p className="text-xs text-muted-foreground">{b.customer.mobile}</p>
          </div>
        );
      },
    },
    {
      key: 'service',
      header: preset === 'repairs' ? 'Problem' : 'Service',
      cell: (b) => (
        <p className="max-w-[240px] truncate text-slate-700" title={b.problemDescription ?? undefined}>
          {preset === 'repairs' ? b.problemDescription ?? '—' : b.items.map((i) => i.serviceName).join(', ') || b.problemDescription || '—'}
        </p>
      ),
    },
    {
      key: 'scheduledDate',
      header: 'Schedule',
      sortable: true,
      cell: (b) => (
        <div>
          <p className="font-medium">{formatDate(b.scheduledDate)}</p>
          <p className="text-xs text-muted-foreground">{b.scheduledTime ?? 'Any time'}</p>
        </div>
      ),
    },
    { key: 'technician', header: 'Technician', cell: (b) => b.assignments[0]?.staff.user.name ?? <span className="text-muted-foreground">Unassigned</span> },
    { key: 'estimatedTotal', header: 'Amount', sortable: true, align: 'right', cell: (b) => <span className="num font-semibold">{formatMoney(b.estimatedTotal)}</span> },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      cell: (b) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={b.status} />
          {b.paymentStatus !== 'UNPAID' && <Badge tone={b.paymentStatus === 'PAID' ? 'green' : 'amber'}>{humanize(b.paymentStatus)}</Badge>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: ROW_ACTIONS.HEADER,
      align: 'right',
      cell: (b) => (
        <div className="flex items-center justify-end gap-1">
          {can('assignments.assign') && ASSIGNABLE_STATUSES.includes(b.status) && (
            <Button size="sm" variant="soft" onClick={(e) => { e.stopPropagation(); setToAssign(b); }}>
              <HardHat /> {b.assignments.length ? 'Reassign' : 'Assign'}
            </Button>
          )}
        <RowActions
          onView={() => navigate(ROUTES.BOOKING_DETAIL(b.id))}
          onEdit={can('bookings.edit') && b.status !== 'CANCELLED' && b.status !== 'COMPLETED' ? () => navigate(ROUTES.BOOKING_DETAIL(b.id)) : undefined}
          onCancel={can('bookings.edit') && CANCELLABLE_STATUSES.includes(b.status) ? () => setToCancel(b) : undefined}
        />
        </div>
      ),
    },
  ];

  const statusOptions = (viewDef?.status ? viewDef.status.split(',') : BOOKING_STATUSES).map((s) => ({ value: s, label: humanize(s) }));

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        breadcrumbs={[{ label: 'Bookings', to: ROUTES.BOOKINGS }, { label: title }]}
        actions={
          can('bookings.create') && (
            <Button onClick={() => navigate(ROUTES.BOOKING_NEW)}>
              {preset === 'repairs' ? <Wrench /> : <CalendarPlus />} New booking
            </Button>
          )
        }
      />
      <DataTable
        columns={columns}
        rows={data?.items}
        rowKey={(b) => b.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={refetch}
        meta={data?.meta}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        sortBy={list.state.sortBy}
        sortOrder={list.state.sortOrder}
        onSort={list.toggleSort}
        onRowClick={(b) => navigate(ROUTES.BOOKING_DETAIL(b.id))}
        className={isFetching && !isLoading ? 'opacity-80 transition-opacity' : undefined}
        emptyTitle="No bookings match"
        emptyAction={can('bookings.create') ? <Button variant="soft" onClick={() => navigate(ROUTES.BOOKING_NEW)}><CalendarPlus /> Create booking</Button> : undefined}
        toolbar={
          <FilterBar
            right={<DateRange from={list.state.filters.from} to={list.state.filters.to} onChange={(from, to) => list.update({ from, to, dateField: 'scheduledDate' })} />}
          >
            <SearchInput value={list.state.search} onChange={list.setSearch} placeholder="Booking no., customer, mobile…" />
            {preset !== 'history' && <SelectFilter placeholder="All statuses" value={list.state.filters.statusFilter} onChange={(v) => list.update({ statusFilter: v, status: v || undefined })} options={statusOptions} />}
            {preset !== 'repairs' && (
              <SelectFilter placeholder="All types" value={list.state.filters.bookingType} onChange={(v) => list.setFilter('bookingType', v)} options={[{ value: 'SERVICE', label: 'Service' }, { value: 'REPAIR', label: 'Repair' }]} className="sm:w-36" />
            )}
            <SelectFilter placeholder={SOURCE_FILTER.PLACEHOLDER} value={list.state.filters.source} onChange={(v) => list.setFilter('source', v)} options={SOURCE_FILTER.BOOKING_OPTIONS} className="sm:w-36" />
            <SelectFilter searchable placeholder="All services" value={list.state.filters.serviceId} onChange={(v) => list.setFilter('serviceId', v)} options={(services ?? []).map((s) => ({ value: s.id, label: s.name }))} />
          </FilterBar>
        }
      />
      <AssignDialog
        open={!!toAssign}
        onOpenChange={(o) => !o && setToAssign(null)}
        booking={toAssign}
        suggestions={suggestions.data}
        loading={suggestions.isLoading}
        submitting={assign.isPending}
        onAssign={(input) => toAssign && assign.mutate({ bookingId: toAssign.id, ...input }, { onSuccess: () => setToAssign(null) })}
      />
      <ConfirmDialog
        open={!!toCancel}
        onOpenChange={(o) => !o && setToCancel(null)}
        title={`Cancel booking ${toCancel?.bookingNumber}?`}
        description="The slot is released and any technician assignment is cancelled."
        confirmLabel="Cancel booking"
        destructive
        requireReason
        loading={actions.cancel.isPending}
        onConfirm={(reason) => toCancel && actions.cancel.mutate({ id: toCancel.id, reason }, { onSuccess: () => setToCancel(null) })}
      />
    </>
  );
}
