/**
 * One supplier: contact details, balance, ledger statement, purchase bills and payments.
 */

import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FilePlus2, IndianRupee, Landmark, Pencil, Receipt, Scale, Wallet } from 'lucide-react';
import { useListState } from '@/hooks/useListState';
import { usePurchaseList, useSupplier, useSupplierActions, useSupplierDueBills, useSupplierLedger, useSupplierPaymentActions, useSupplierPaymentList } from '@/hooks/usePurchases';
import { useAuth } from '@/hooks/useAuth';
import { useGoBack } from '@/hooks/useGoBack';
import { ROUTES } from '@/constants/routes';
import { PURCHASE } from '@/constants/ui';
import { formatDate, formatMoney, formatMoneyExact, humanize, toNumber } from '@/lib/utils';
import type { LedgerEntry, Purchase, SupplierPayment } from '@/types';
import { ActiveBadge, ErrorState, KeyValue, LoadingBlock, PageHeader, SectionCard, StatCard, StatusBadge } from '@/components/common';
import { DataTable, type Column } from '@/components/DataTable';
import { SupplierAdjustmentDialog, SupplierFormDialog, SupplierPaymentDialog } from '@/components/PurchaseWidgets';
import { Button } from '@/components/ui/primitives';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlays';

const methodLabel = (m: string) => PURCHASE.PAYMENT_METHODS.find((x) => x.value === m)?.label ?? humanize(m);

export default function SupplierDetailPage() {
  const id = Number(useParams().id);
  const goBack = useGoBack(ROUTES.SUPPLIERS);
  const navigate = useNavigate();
  const { can } = useAuth();
  const { data: supplier, isLoading, error, refetch } = useSupplier(id);
  const ledgerList = useListState();
  const ledger = useSupplierLedger(id, { page: ledgerList.query.page, pageSize: ledgerList.query.pageSize });
  const bills = usePurchaseList({ supplierId: id, pageSize: 50 });
  const payments = useSupplierPaymentList({ supplierId: id, pageSize: 50 });
  const actions = useSupplierActions();
  const payActions = useSupplierPaymentActions();
  const [dialog, setDialog] = useState<'edit' | 'pay' | 'adjust' | null>(null);
  const dueBills = useSupplierDueBills(dialog === 'pay' ? id : undefined);

  if (isLoading) return <LoadingBlock rows={8} />;
  if (error || !supplier) return <ErrorState message={(error as Error)?.message} onRetry={() => refetch()} />;
  const summary = ledger.data?.summary;

  const ledgerColumns: Column<LedgerEntry>[] = [
    { key: 'date', header: 'Date', cell: (e) => formatDate(e.entryDate) },
    { key: 'type', header: 'Type', cell: (e) => humanize(e.entryType) },
    { key: 'ref', header: 'Reference', cell: (e) => e.referenceNumber ?? '—' },
    { key: 'desc', header: 'Description', cell: (e) => <span className="text-slate-700">{e.description}</span> },
    { key: 'debit', header: 'Debit (paid)', align: 'right', cell: (e) => (toNumber(e.debit) ? <span className="num text-brand-green-700">{formatMoneyExact(e.debit)}</span> : '—') },
    { key: 'credit', header: 'Credit (owed)', align: 'right', cell: (e) => (toNumber(e.credit) ? <span className="num">{formatMoneyExact(e.credit)}</span> : '—') },
    { key: 'balance', header: 'Balance', align: 'right', cell: (e) => <span className="num font-semibold">{formatMoneyExact(e.balanceAfter)}</span> },
  ];
  const billColumns: Column<Purchase>[] = [
    { key: 'no', header: 'Purchase', cell: (p) => <div><p className="font-semibold text-brand-blue">{p.purchaseNumber}</p><p className="text-xs text-muted-foreground">{p.billNumber ? `Bill ${p.billNumber}` : '—'}</p></div> },
    { key: 'date', header: 'Bill date', cell: (p) => formatDate(p.billDate) },
    { key: 'branch', header: 'Branch', cell: (p) => p.branch.name },
    { key: 'total', header: 'Total', align: 'right', cell: (p) => <span className="num font-semibold">{formatMoney(p.grandTotal)}</span> },
    { key: 'due', header: 'Due', align: 'right', cell: (p) => <span className={`num ${toNumber(p.balanceDue) > 0 ? 'font-semibold text-red-600' : 'text-muted-foreground'}`}>{formatMoney(p.balanceDue)}</span> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
  ];
  const paymentColumns: Column<SupplierPayment>[] = [
    { key: 'no', header: 'Payment', cell: (p) => <span className="font-semibold text-brand-navy">{p.paymentNumber}</span> },
    { key: 'date', header: 'Paid on', cell: (p) => formatDate(p.paidAt) },
    { key: 'bill', header: 'Against', cell: (p) => p.purchase?.purchaseNumber ?? 'On account' },
    { key: 'method', header: 'Method', cell: (p) => methodLabel(p.method) },
    { key: 'ref', header: 'Reference', cell: (p) => p.referenceNumber ?? '—' },
    { key: 'amount', header: 'Amount', align: 'right', cell: (p) => <span className="num font-semibold">{formatMoney(p.amount)}</span> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
  ];

  return (
    <>
      <PageHeader
        onBack={goBack}
        title={supplier.name}
        description={`${supplier.supplierCode}${supplier.mobile ? ` · ${supplier.mobile}` : ''}${supplier.gstin ? ` · GSTIN ${supplier.gstin}` : ''}`}
        breadcrumbs={[{ label: 'Purchase', to: ROUTES.PURCHASES }, { label: 'Suppliers', to: ROUTES.SUPPLIERS }, { label: supplier.name }]}
        actions={
          <>
            {can('suppliers.edit') && (
              <Button variant="outline" onClick={() => setDialog('edit')}>
                <Pencil /> Edit
              </Button>
            )}
            {can('suppliers.edit') && (
              <Button variant="outline" onClick={() => setDialog('adjust')}>
                <Scale /> Adjust ledger
              </Button>
            )}
            {can('purchases.create') && supplier.isActive && (
              <Button variant="outline" onClick={() => navigate(`${ROUTES.PURCHASE_NEW}?supplierId=${supplier.id}`)}>
                <FilePlus2 /> New purchase
              </Button>
            )}
            {can('purchases.manage') && (
              <Button onClick={() => setDialog('pay')}>
                <IndianRupee /> Pay supplier
              </Button>
            )}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="We owe" value={formatMoney(supplier.balance)} icon={Wallet} tone={supplier.balance > 0 ? 'red' : 'green'} />
        <StatCard label="Total credit" value={formatMoney(summary?.totalCredit)} icon={Receipt} loading={ledger.isLoading} hint="bills, opening balance, reversals" />
        <StatCard label="Total debit" value={formatMoney(summary?.totalDebit)} icon={Landmark} tone="green" loading={ledger.isLoading} hint="payments, reversals" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Tabs defaultValue="ledger">
          <TabsList>
            <TabsTrigger value="ledger">Ledger</TabsTrigger>
            <TabsTrigger value="bills">Purchase bills</TabsTrigger>
            <TabsTrigger value="payments">Payments</TabsTrigger>
          </TabsList>
          <TabsContent value="ledger">
            <DataTable columns={ledgerColumns} rows={ledger.data?.items} rowKey={(e) => e.id} loading={ledger.isLoading} meta={ledger.data?.meta} onPageChange={ledgerList.setPage} onPageSizeChange={ledgerList.setPageSize} emptyTitle="No entries yet" />
          </TabsContent>
          <TabsContent value="bills">
            <DataTable columns={billColumns} rows={bills.data?.items} rowKey={(p) => p.id} loading={bills.isLoading} onRowClick={(p) => navigate(ROUTES.PURCHASE_DETAIL(p.id))} emptyTitle="No purchase bills" />
          </TabsContent>
          <TabsContent value="payments">
            <DataTable columns={paymentColumns} rows={payments.data?.items} rowKey={(p) => p.id} loading={payments.isLoading} emptyTitle="No payments yet" />
          </TabsContent>
        </Tabs>
        <SectionCard title="Details">
          <KeyValue
            columns={1}
            items={[
              { label: 'Status', value: <ActiveBadge active={supplier.isActive} /> },
              { label: 'Contact person', value: supplier.contactPerson ?? '—' },
              { label: 'Mobile', value: supplier.mobile ?? '—' },
              { label: 'Email', value: supplier.email ?? '—' },
              { label: 'GSTIN', value: supplier.gstin ?? '—' },
              { label: 'Address', value: supplier.address ?? '—' },
              { label: 'Notes', value: supplier.notes ?? '—' },
            ]}
          />
        </SectionCard>
      </div>
      <SupplierFormDialog open={dialog === 'edit'} onOpenChange={(o) => setDialog(o ? 'edit' : null)} supplier={supplier} submitting={actions.update.isPending} onSubmit={(body) => actions.update.mutateAsync({ id: supplier.id, body })} />
      <SupplierPaymentDialog
        open={dialog === 'pay'}
        onOpenChange={(o) => setDialog(o ? 'pay' : null)}
        suppliers={[{ id: supplier.id, name: supplier.name, supplierCode: supplier.supplierCode, balance: supplier.balance }]}
        supplierId={supplier.id}
        onSupplierChange={() => undefined}
        lockSupplier
        bills={dueBills.data ?? []}
        submitting={payActions.record.isPending}
        onSubmit={(body) => payActions.record.mutateAsync(body)}
      />
      <SupplierAdjustmentDialog
        open={dialog === 'adjust'}
        onOpenChange={(o) => setDialog(o ? 'adjust' : null)}
        supplierName={supplier.name}
        submitting={actions.adjust.isPending}
        onSubmit={(body) => actions.adjust.mutateAsync({ supplierId: supplier.id, entryType: 'ADJUSTMENT', ...body })}
      />
    </>
  );
}
