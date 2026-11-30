/**
 * Live job tracking: every job in the field with its technician and the time of each step.
 */

import { useNavigate } from 'react-router-dom';
import { Phone } from 'lucide-react';
import { useListState } from '@/hooks/useListState';
import { useJobTracking } from '@/hooks/useOperations';
import { useTechnicians } from '@/hooks/useApi';
import { ROUTES } from '@/constants/routes';
import { DATE_FORMATS, TRACKING_STEPS, JOB_TRACKING } from '@/constants/ui';
import { cn, formatDate, formatRelative, formatWith } from '@/lib/utils';
import type { TrackedJob } from '@/types';
import { PageHeader } from '@/components/common';
import { DataTable, type Column } from '@/components/DataTable';
import { DateRange, FilterBar, SearchInput, SelectFilter } from '@/components/Filters';
import { JobStepper } from '@/components/JobStepper';

const lastStepAt = (j: TrackedJob): string | null => j.steps.reduce<string | null>((last, s) => s.at ?? last, null);

export default function JobTrackingPage() {
  const navigate = useNavigate();
  const list = useListState();
  const { data: techs } = useTechnicians(list.query.branchId as number | undefined);
  const jobs = useJobTracking(list.query);
  const counts = (jobs.data?.meta as { counts?: Record<string, number> } | undefined)?.counts ?? {};
  const total = TRACKING_STEPS.reduce((sum, s) => sum + (counts[s.status] ?? 0), 0);
  const selected = list.state.filters.status ?? '';

  const columns: Column<TrackedJob>[] = [
    { key: 'booking', header: 'Job', cell: (j) => <div><p className="font-semibold text-brand-blue">{j.bookingNumber}</p><p className="max-w-[180px] truncate text-xs text-muted-foreground">{j.items[0]?.serviceName ?? j.problemDescription ?? 'Repair request'}</p></div> },
    {
      key: 'tech',
      header: 'Technician',
      cell: (j) => {
        const user = j.assignments[0]?.staff.user;
        return user ? (
          <div>
            <p className="font-semibold text-brand-navy">{user.name}</p>
            <a href={`tel:${user.mobile}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-xs text-brand-blue hover:underline"><Phone className="h-3 w-3" /> {user.mobile}</a>
          </div>
        ) : (
          <span className="text-muted-foreground">{JOB_TRACKING.NO_TECHNICIAN}</span>
        );
      },
    },
    { key: 'customer', header: 'Customer', cell: (j) => <div><p className="font-medium">{j.customer.fullName}</p><p className="text-xs text-muted-foreground">{[j.addressSnapshot.city, j.addressSnapshot.pincode].filter(Boolean).join(' · ')}</p></div> },
    { key: 'when', header: 'Scheduled', cell: (j) => <div><p>{formatDate(j.scheduledDate)}</p><p className="text-xs text-muted-foreground">{j.scheduledTime ?? ''}</p></div> },
    { key: 'progress', header: 'Live progress', cell: (j) => <JobStepper status={j.status} steps={j.steps} /> },
    { key: 'updated', header: JOB_TRACKING.UPDATED, cell: (j) => <span className="whitespace-nowrap text-xs text-muted-foreground">{formatRelative(lastStepAt(j))}</span> },
  ];

  const chip = (value: string, label: string, count: number) => (
    <button
      key={value || 'all'}
      type="button"
      aria-pressed={selected === value}
      onClick={() => list.setFilter('status', value)}
      className={cn('flex min-w-[120px] flex-1 items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 text-left transition-colors', selected === value ? 'border-brand-blue bg-brand-blue-50' : 'border-border hover:border-brand-blue-200')}
    >
      <span className="text-[13px] font-semibold text-slate-600">{label}</span>
      <span className="num font-display text-lg font-extrabold text-brand-navy">{count}</span>
    </button>
  );

  return (
    <>
      <PageHeader
        title={JOB_TRACKING.TITLE}
        description={JOB_TRACKING.DESCRIPTION}
        breadcrumbs={[{ label: 'Assignments', to: ROUTES.ASSIGNMENTS }, { label: JOB_TRACKING.TITLE }]}
        actions={
          <span className={cn('inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold', jobs.isError ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-brand-green-200 bg-brand-green-50 text-brand-green-700')} role="status">
            <span className={cn('h-2 w-2 rounded-full', jobs.isError ? 'bg-amber-500' : 'animate-pulse bg-brand-green-500')} />
            {jobs.isError ? JOB_TRACKING.OFFLINE : JOB_TRACKING.LIVE}
            {jobs.dataUpdatedAt > 0 && <span className="num font-medium opacity-80">· {JOB_TRACKING.UPDATED} {formatWith(new Date(jobs.dataUpdatedAt), DATE_FORMATS.TIME_SECONDS)}</span>}
          </span>
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        {chip('', JOB_TRACKING.ALL, total)}
        {TRACKING_STEPS.map((s) => chip(s.status, s.label, counts[s.status] ?? 0))}
      </div>
      <DataTable
        columns={columns}
        rows={jobs.data?.items}
        rowKey={(j) => j.id}
        loading={jobs.isLoading}
        // Keep the last known jobs on screen while the connection recovers.
        error={jobs.error && !jobs.data ? (jobs.error as Error).message : null}
        onRetry={jobs.refetch}
        meta={jobs.data?.meta}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onRowClick={(j) => navigate(ROUTES.BOOKING_DETAIL(j.id))}
        toolbar={
          <FilterBar right={<DateRange from={list.state.filters.from} to={list.state.filters.to} onChange={(from, to) => list.update({ from, to })} />}>
            <SearchInput value={list.state.search} onChange={list.setSearch} placeholder={JOB_TRACKING.SEARCH} />
            <SelectFilter searchable placeholder="All technicians" value={list.state.filters.staffId} onChange={(v) => list.setFilter('staffId', v)} options={(techs ?? []).map((t) => ({ value: t.id, label: t.user.name }))} />
          </FilterBar>
        }
        emptyTitle={JOB_TRACKING.EMPTY}
      />
    </>
  );
}
