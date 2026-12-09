/**
 * Quotation view: branded preview, PDF / print / WhatsApp, status (sent, accepted, rejected),
 * edit, delete and conversion into an invoice.
 */

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Download, FileCheck2, MessageCircle, Pencil, Printer, Trash2 } from 'lucide-react';
import { isQuotationExpired, useQuotation, useQuotationActions } from '@/hooks/useQuotations';
import { useAuth } from '@/hooks/useAuth';
import { useGoBack } from '@/hooks/useGoBack';
import { ROUTES } from '@/constants/routes';
import { QUOTATION } from '@/constants/ui';
import { formatDate, formatMoney } from '@/lib/utils';
import { Badge, ConfirmDialog, ErrorState, KeyValue, LoadingBlock, PageHeader, SectionCard, StatusBadge } from '@/components/common';
import { BillPreview, type BillSnapshot } from '@/components/BillPreview';
import { Button } from '@/components/ui/primitives';

export default function QuotationDetailPage() {
  const goBack = useGoBack(ROUTES.QUOTATIONS);
  const navigate = useNavigate();
  const id = Number(useParams().id);
  const { can } = useAuth();
  const { data: q, isLoading, error, refetch } = useQuotation(id);
  const actions = useQuotationActions();
  const [confirm, setConfirm] = useState<'convert' | 'delete' | null>(null);

  if (isLoading) return <LoadingBlock rows={8} />;
  if (error || !q) return <ErrorState message={(error as Error)?.message} onRetry={() => refetch()} />;

  const editable = QUOTATION.EDITABLE.includes(q.status);
  const canConvert = QUOTATION.CONVERTIBLE.includes(q.status) && can('quotations.edit') && can('invoices.create');
  const expired = isQuotationExpired(q);

  return (
    <>
      <PageHeader
        onBack={goBack}
        title={q.quotationNumber}
        description={`${q.customer.fullName} · ${formatDate(q.quotationDate)}${q.subject ? ` · ${q.subject}` : ''}`}
        breadcrumbs={[{ label: 'Accounts', to: ROUTES.INVOICES }, { label: QUOTATION.TITLE, to: ROUTES.QUOTATIONS }, { label: q.quotationNumber }]}
        actions={
          <>
            <Button variant="outline" onClick={() => actions.downloadPdf(q.id, q.quotationNumber)}>
              <Download /> PDF
            </Button>
            <Button variant="outline" onClick={() => actions.downloadPdf(q.id, q.quotationNumber, true)}>
              <Printer /> Print
            </Button>
            <Button variant="outline" loading={actions.whatsapp.isPending} onClick={() => actions.whatsapp.mutate({ id: q.id, quotationNumber: q.quotationNumber })}>
              <MessageCircle className="text-green-600" /> WhatsApp
            </Button>
            {editable && can('quotations.edit') && (
              <Button variant="outline" onClick={() => navigate(ROUTES.QUOTATION_EDIT(q.id))}>
                <Pencil /> Edit
              </Button>
            )}
            {canConvert && (
              <Button onClick={() => setConfirm('convert')}>
                <FileCheck2 /> {QUOTATION.CONVERT}
              </Button>
            )}
            {q.status !== 'CONVERTED' && can('quotations.delete') && (
              <Button variant="ghost" onClick={() => setConfirm('delete')}>
                <Trash2 className="text-red-500" /> Delete
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <BillPreview
          heading="QUOTATION"
          subheading={`${q.quotationNumber} · ${formatDate(q.quotationDate)} · valid until ${formatDate(q.validUntil)}`}
          badges={
            <>
              <StatusBadge status={q.status} />
              {expired && <Badge tone="amber">{QUOTATION.EXPIRED}</Badge>}
            </>
          }
          partyLabel="Quotation for"
          snapshot={(q.snapshot ?? {}) as BillSnapshot}
          items={q.items ?? []}
          totals={q}
          showBankDetails={q.showBankDetails}
        >
          {(q.subject || q.notes || q.terms) && (
            <div className="mt-0 space-y-3 border border-t-0 border-brand-blue/15 p-4 text-[13px] text-brand-blue/80">
              {q.subject && (
                <p>
                  <span className="font-semibold text-brand-blue">Subject: </span>
                  {q.subject}
                </p>
              )}
              {q.notes && (
                <p>
                  <span className="font-semibold text-brand-blue">Notes: </span>
                  {q.notes}
                </p>
              )}
              {q.terms && (
                <div>
                  <p className="font-semibold text-brand-blue">Terms & conditions</p>
                  <p className="whitespace-pre-line">{q.terms}</p>
                </div>
              )}
            </div>
          )}
        </BillPreview>
        <div className="space-y-6">
          <SectionCard title="Status">
            <div className="space-y-4">
              <KeyValue
                columns={1}
                items={[
                  { label: 'Status', value: <StatusBadge status={q.status} /> },
                  { label: 'Valid until', value: <span className={expired ? 'font-semibold text-amber-700' : undefined}>{formatDate(q.validUntil)}</span> },
                  { label: 'Amount', value: <span className="num font-bold text-brand-blue">{formatMoney(q.grandTotal)}</span> },
                  { label: 'Branch', value: q.branch.name },
                  ...(q.invoice ? [{ label: 'Invoice', value: <Link className="font-semibold text-brand-blue hover:underline" to={ROUTES.INVOICE_DETAIL(q.invoice.id)}>{q.invoice.invoiceNumber}</Link> }] : []),
                ]}
              />
              {can('quotations.edit') && (QUOTATION.NEXT_STATUSES[q.status] ?? []).length > 0 && (
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  {QUOTATION.NEXT_STATUSES[q.status].map((s) => (
                    <Button key={s} size="sm" variant={s === 'ACCEPTED' ? 'soft' : 'outline'} loading={actions.setStatus.isPending && actions.setStatus.variables?.status === s} onClick={() => actions.setStatus.mutate({ id: q.id, status: s })}>
                      {s === 'ACCEPTED' && <CheckCircle2 />} {QUOTATION.STATUS_ACTION[s]}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </SectionCard>
        </div>
      </div>
      <ConfirmDialog
        open={confirm === 'convert'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={QUOTATION.CONVERT_TITLE}
        description={`${formatMoney(q.grandTotal)} to ${q.customer.fullName}. ${QUOTATION.CONVERT_NOTE}`}
        confirmLabel={QUOTATION.CONVERT}
        loading={actions.convert.isPending}
        onConfirm={() =>
          actions.convert.mutate(q.id, {
            onSuccess: (r) => {
              setConfirm(null);
              if (r.invoiceId) navigate(ROUTES.INVOICE_DETAIL(r.invoiceId));
            },
          })
        }
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Delete quotation ${q.quotationNumber}?`}
        description={QUOTATION.DELETE_NOTE}
        confirmLabel="Delete"
        destructive
        loading={actions.remove.isPending}
        onConfirm={() => actions.remove.mutate(q.id, { onSuccess: () => navigate(ROUTES.QUOTATIONS, { replace: true }) })}
      />
    </>
  );
}
