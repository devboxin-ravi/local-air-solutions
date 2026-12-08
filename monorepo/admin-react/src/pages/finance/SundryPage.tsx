/**
 * Accounts → Sundry Debtors & Creditors: customers who owe the company (receivable) and suppliers
 * the company owes (payable), side by side with totals and the net position.
 */

import { useNavigate } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Scale } from 'lucide-react';
import { useOutstanding } from '@/hooks/useFinance';
import { useSupplierList } from '@/hooks/usePurchases';
import { useBranchScope } from '@/hooks/useBranchScope';
import { ROUTES } from '@/constants/routes';
import { QUERY } from '@/constants/api';
import { SUNDRY } from '@/constants/ui';
import { formatMoney, formatRelative } from '@/lib/utils';
import type { SupplierRow } from '@/types';
import { PageHeader, SectionCard, StatCard } from '@/components/common';
import { DataTable, type Column } from '@/components/DataTable';

type DebtorRow = { customerId: number; customerCode: string; fullName: string; mobile: string; balance: number; lastEntry: string };

export default function SundryPage() {
  const navigate = useNavigate();
  const { branchId } = useBranchScope();
  const debtors = useOutstanding({ branchId, pageSize: QUERY.LOOKUP_PAGE_SIZE });
  const creditors = useSupplierList({ payableOnly: true, pageSize: QUERY.LOOKUP_PAGE_SIZE });
  const receivable = debtors.data?.meta.totalBalance ?? 0;
  const payable = creditors.data?.meta.totalBalance ?? 0;
  const net = receivable - payable;

  const debtorColumns: Column<DebtorRow>[] = [
    { key: 'customer', header: 'Customer', cell: (r) => <div><p className="font-semibold text-brand-navy">{r.fullName}</p><p className="text-xs text-muted-foreground">{r.customerCode} · {r.mobile}</p></div> },
    { key: 'last', header: 'Last activity', cell: (r) => formatRelative(r.lastEntry) },
    { key: 'balance', header: 'Receivable', align: 'right', cell: (r) => <span className="num font-bold text-brand-green-700">{formatMoney(r.balance)}</span> },
  ];
  const creditorColumns: Column<SupplierRow>[] = [
    { key: 'supplier', header: 'Supplier', cell: (s) => <div><p className="font-semibold text-brand-navy">{s.name}</p><p className="text-xs text-muted-foreground">{s.supplierCode}{s.mobile ? ` · ${s.mobile}` : ''}</p></div> },
    { key: 'last', header: 'Last activity', cell: (s) => (s.lastEntry ? formatRelative(s.lastEntry) : '—') },
    { key: 'balance', header: 'Payable', align: 'right', cell: (s) => <span className="num font-bold text-red-600">{formatMoney(s.balance)}</span> },
  ];

  return (
    <>
      <PageHeader title={SUNDRY.TITLE} description={SUNDRY.DESCRIPTION} breadcrumbs={[{ label: 'Accounts', to: ROUTES.INVOICES }, { label: SUNDRY.TITLE }]} />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label={SUNDRY.DEBTORS} value={formatMoney(receivable)} icon={ArrowDownLeft} tone="green" loading={debtors.isLoading} hint={`${debtors.data?.meta.total ?? 0} customers · ${SUNDRY.DEBTORS_HINT.toLowerCase()}`} to={ROUTES.OUTSTANDING} />
        <StatCard label={SUNDRY.CREDITORS} value={formatMoney(payable)} icon={ArrowUpRight} tone="red" loading={creditors.isLoading} hint={`${creditors.data?.meta.total ?? 0} suppliers · ${SUNDRY.CREDITORS_HINT.toLowerCase()}`} to={`${ROUTES.SUPPLIERS}?payableOnly=true`} />
        <StatCard label={SUNDRY.NET} value={`${net < 0 ? '−' : ''}${formatMoney(Math.abs(net))}`} icon={Scale} tone={net >= 0 ? 'blue' : 'amber'} loading={debtors.isLoading || creditors.isLoading} hint={SUNDRY.NET_HINT} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title={SUNDRY.DEBTORS} description={SUNDRY.DEBTORS_HINT}>
          <DataTable
            columns={debtorColumns}
            rows={debtors.data?.items as DebtorRow[] | undefined}
            rowKey={(r) => r.customerId}
            loading={debtors.isLoading}
            error={debtors.error ? (debtors.error as Error).message : null}
            onRetry={debtors.refetch}
            onRowClick={(r) => navigate(`${ROUTES.FINANCE_LEDGER}?customerId=${r.customerId}`)}
            emptyTitle="No debtors"
            emptyDescription="Every customer is fully paid up."
          />
        </SectionCard>
        <SectionCard title={SUNDRY.CREDITORS} description={SUNDRY.CREDITORS_HINT}>
          <DataTable
            columns={creditorColumns}
            rows={creditors.data?.items}
            rowKey={(s) => s.id}
            loading={creditors.isLoading}
            error={creditors.error ? (creditors.error as Error).message : null}
            onRetry={creditors.refetch}
            onRowClick={(s) => navigate(ROUTES.SUPPLIER_DETAIL(s.id))}
            emptyTitle="No creditors"
            emptyDescription="Nothing is owed to any supplier."
          />
        </SectionCard>
      </div>
    </>
  );
}
