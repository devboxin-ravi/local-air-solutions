/**
 * One purchase bill: supplier, items received into stock, totals, payments made against it.
 */

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { IndianRupee, XCircle } from 'lucide-react';
import { usePurchase, usePurchaseActions, useSupplier, useSupplierPaymentActions } from '@/hooks/usePurchases';
import { useAuth } from '@/hooks/useAuth';
import { useGoBack } from '@/hooks/useGoBack';
import { ROUTES } from '@/constants/routes';
import { PURCHASE, ROW_ACTIONS } from '@/constants/ui';
import { formatDate, formatMoney, formatMoneyExact, humanize, toNumber } from '@/lib/utils';
import type { PurchaseItem, SupplierPayment } from '@/types';
import { ConfirmDialog, ErrorState, KeyValue, LoadingBlock, PageHeader, SectionCard, StatusBadge } from '@/components/common';
import { DataTable, type Column } from '@/components/DataTable';
import { TotalsSummary } from '@/components/FinanceWidgets';
import { SupplierPaymentDialog } from '@/components/PurchaseWidgets';
import { Button } from '@/components/ui/primitives';

const methodLabel = (m: string) => PURCHASE.PAYMENT_METHODS.find((x) => x.value === m)?.label ?? humanize(m);

export default function PurchaseDetailPage() {
  const id = Number(useParams().id);
  const goBack = useGoBack(ROUTES.PURCHASES);
  const { can } = useAuth();
  const { data: p, isLoading, error, refetch } = usePurchase(id);
  // The supplier's whole balance (all bills + opening), shown in the pay dialog.
  const supplier = useSupplier(p?.supplierId);
  const actions = usePurchaseActions();
  const payActions = useSupplierPaymentActions();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [paymentToCancel, setPaymentToCancel] = useState<SupplierPayment | null>(null);

  if (isLoading) return <LoadingBlock rows={8} />;
  if (error || !p) return <ErrorState message={(error as Error)?.message} onRetry={() => refetch()} />;

  const cancelled = p.status === 'CANCELLED';
  const due = toNumber(p.balanceDue);
  const hasPayments = (p.payments ?? []).some((x) => x.status === 'PAID');

  const itemColumns: Column<PurchaseItem>[] = [
    {
      key: 'desc',
      header: 'Item',
      cell: (i) => (
        <div>
          <p className="font-medium">{i.description}</p>
          {i.stockItem && <p className="text-xs text-muted-foreground">Stock · {i.stockItem.code}</p>}
        </div>
      ),
    },
    { key: 'qty', header: 'Qty', align: 'right', cell: (i) => <span className="num">{i.quantity}{i.stockItem ? ` ${i.stockItem.unit}` : ''}</span> },
    { key: 'rate', header: 'Rate', align: 'right', cell: (i) => <span className="num">{formatMoneyExact(i.rate)}</span> },
    { key: 'gst', header: 'GST', align: 'right', cell: (i) => <span className="num">{toNumber(i.gstRate)}%</span> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (i) => <span className="num font-semibold">{formatMoneyExact(i.amount)}</span> },
  ];
  const paymentColumns: Column<SupplierPayment>[] = [
    { key: 'no', header: 'Payment', cell: (x) => <span className="font-semibold text-brand-navy">{x.paymentNumber}</span> },
    { key: 'date', header: 'Paid on', cell: (x) => formatDate(x.paidAt) },
    { key: 'method', header: 'Method', cell: (x) => methodLabel(x.method) },
    { key: 'ref', header: 'Reference', cell: (x) => x.referenceNumber ?? '—' },
    { key: 'amount', header: 'Amount', align: 'right', cell: (x) => <span className="num font-semibold">{formatMoney(x.amount)}</span> },
    { key: 'status', header: 'Status', cell: (x) => <StatusBadge status={x.status} /> },
    {
      key: 'actions',
      header: ROW_ACTIONS.HEADER,
      align: 'right',
      cell: (x) =>
        can('purchases.manage') && x.status === 'PAID' ? (
          <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setPaymentToCancel(x)}>
            Cancel
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        onBack={goBack}
        title={p.purchaseNumber}
        description={`${p.supplier.name}${p.billNumber ? ` · Bill ${p.billNumber}` : ''} · ${formatDate(p.billDate)}`}
        breadcrumbs={[{ label: 'Purchase', to: ROUTES.PURCHASES }, { label: 'Purchase Bills', to: ROUTES.PURCHASES }, { label: p.purchaseNumber }]}
        actions={
          <>
            {can('purchases.delete') && !cancelled && (
              <Button variant="outline" className="text-red-600" disabled={hasPayments} title={hasPayments ? PURCHASE.CANCEL_NOTE : undefined} onClick={() => setCancelOpen(true)}>
                <XCircle /> Cancel bill
              </Button>
            )}
            {can('purchases.manage') && !cancelled && due > 0 && (
              <Button onClick={() => setPayOpen(true)}>
                <IndianRupee /> Pay {formatMoney(due)}
              </Button>
            )}
          </>
        }
      />
      {cancelled && <p className="mb-4 rounded-lg bg-red-50 p-3 text-[13px] text-red-700">This purchase was cancelled. Its stock and supplier balance were reversed.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <SectionCard title="Items">
            <DataTable columns={itemColumns} rows={p.items} rowKey={(i) => i.id} emptyTitle="No items" />
            <p className="mt-3 text-xs text-muted-foreground">{PURCHASE.STOCK_HINT}</p>
          </SectionCard>
          <SectionCard title="Payments">
            <DataTable columns={paymentColumns} rows={p.payments ?? []} rowKey={(x) => x.id} emptyTitle="No payments against this bill" emptyDescription={PURCHASE.NO_BILL_PAYMENTS_HINT} />
          </SectionCard>
        </div>
        <div className="space-y-6">
          <SectionCard title="Totals">
            <TotalsSummary
              totals={{
                subtotal: toNumber(p.subtotal),
                discount: toNumber(p.discount),
                taxableAmount: toNumber(p.taxableAmount),
                cgst: toNumber(p.cgst),
                sgst: toNumber(p.sgst),
                igst: toNumber(p.igst),
                gstTotal: toNumber(p.gstTotal),
                roundOff: toNumber(p.roundOff),
                grandTotal: toNumber(p.grandTotal),
              }}
              applyGst={p.applyGst} isInterState={p.isInterState} />
            <div className="mt-4 space-y-1.5 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Paid</span>
                <span className="num font-semibold text-brand-green-700">{formatMoney(p.amountPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Balance due</span>
                <span className={`num font-bold ${due > 0 && !cancelled ? 'text-red-600' : ''}`}>{formatMoney(p.balanceDue)}</span>
              </div>
            </div>
          </SectionCard>
          <SectionCard title="Details">
            <KeyValue
              columns={1}
              items={[
                { label: 'Status', value: <StatusBadge status={p.status} /> },
                { label: 'Supplier', value: <Link className="text-brand-blue hover:underline" to={ROUTES.SUPPLIER_DETAIL(p.supplier.id)}>{p.supplier.name} · {p.supplier.supplierCode}</Link> },
                { label: 'Supplier GSTIN', value: p.supplier.gstin ?? '—' },
                { label: 'Branch (stock added to)', value: p.branch.name },
                { label: 'Supplier bill no.', value: p.billNumber ?? '—' },
                { label: 'Bill date', value: formatDate(p.billDate) },
                { label: 'Notes', value: p.notes ?? '—' },
              ]}
            />
          </SectionCard>
        </div>
      </div>
      <SupplierPaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        suppliers={[{ id: p.supplier.id, name: p.supplier.name, supplierCode: p.supplier.supplierCode, balance: supplier.data?.balance ?? due }]}
        supplierId={p.supplier.id}
        onSupplierChange={() => undefined}
        lockSupplier
        bills={[p]}
        defaultPurchaseId={p.id}
        submitting={payActions.record.isPending}
        onSubmit={(body) => payActions.record.mutateAsync(body)}
      />
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={`Cancel purchase ${p.purchaseNumber}?`}
        description={PURCHASE.CANCEL_NOTE}
        confirmLabel="Cancel purchase"
        destructive
        requireReason
        loading={actions.cancel.isPending}
        onConfirm={(reason) => actions.cancel.mutate({ id: p.id, reason }, { onSuccess: () => setCancelOpen(false) })}
      />
      <ConfirmDialog
        open={!!paymentToCancel}
        onOpenChange={(o) => !o && setPaymentToCancel(null)}
        title={`Cancel payment ${paymentToCancel?.paymentNumber}?`}
        description={PURCHASE.PAYMENT_CANCEL_NOTE}
        confirmLabel="Cancel payment"
        destructive
        requireReason
        loading={payActions.cancel.isPending}
        onConfirm={(reason) => paymentToCancel && payActions.cancel.mutate({ id: paymentToCancel.id, reason }, { onSuccess: () => setPaymentToCancel(null) })}
      />
    </>
  );
}
