/**
 * Finance UI: record-payment dialog, invoice-generation dialog (GST toggle + live totals),
 * totals summary block. UI only.
 */

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { Trash2 } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ceilRupee, cn, formatMoney, formatMoneyExact, toYmd } from '@/lib/utils';
import { PAYMENT_METHODS, PLACEHOLDERS, RECEIVE_PAYMENT, MESSAGES } from '@/constants/ui';
import { paymentSchema, type PaymentForm } from '@/lib/validation';
import type { InvoiceTotals, ReceivingAccounts, StockItem } from '@/types';
import { Field } from './common';
import { Button, Checkbox, Input, Label, NativeSelect, Textarea } from './ui/primitives';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from './ui/overlays';
import { SearchSelect } from './Pickers';

export const RecordPaymentDialog = ({
  open,
  onOpenChange,
  maxAmount,
  defaultAmount,
  context,
  submitting,
  onSubmit,
  children,
  accounts,
  team = [],
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  maxAmount?: number;
  defaultAmount?: number;
  context: string;
  submitting?: boolean;
  onSubmit: (v: PaymentForm) => void;
  /** Extra fields rendered above the payment fields (e.g. customer / invoice pickers). */
  children?: React.ReactNode;
  /** Company accounts for UPI/bank money. */
  accounts?: ReceivingAccounts;
  /** Technicians on the job; the first is the default "received by". */
  team?: string[];
}) => {
  // Older bills may end in paise; payments are whole rupees, rounded up.
  const suggested = ceilRupee(defaultAmount);
  const limit = maxAmount === undefined ? undefined : ceilRupee(maxAmount);
  const form = useForm<PaymentForm>({ resolver: zodResolver(paymentSchema), defaultValues: { method: 'UPI_MANUAL', amount: suggested, referenceNumber: '', receivedAt: toYmd(new Date()), receivedBy: team[0] ?? '', note: '' } });
  // Reset the whole form only when the dialog opens (defaultAmount deliberately not a dependency)…
  React.useEffect(() => {
    if (open) form.reset({ method: 'UPI_MANUAL', amount: suggested, referenceNumber: '', receivedAt: toYmd(new Date()), receivedBy: team[0] ?? '', note: '' });
  }, [open, form]);
  // …and only the amount when the suggested amount changes (e.g. another invoice picked), keeping typed fields.
  React.useEffect(() => {
    if (open) form.setValue('amount', suggested);
  }, [open, suggested, form]);
  const method = form.watch('method');
  const defaultReceiver = team[0] ?? RECEIVE_PAYMENT.OTHERS;
  const [receiver, setReceiver] = React.useState<string>(defaultReceiver);
  React.useEffect(() => {
    if (open) setReceiver(defaultReceiver);
  }, [open, defaultReceiver]);
  const showAccount = method !== 'CASH' && !!accounts?.accounts.length;
  React.useEffect(() => {
    if (open && accounts?.defaultAccount) form.setValue('account', accounts.defaultAccount);
  }, [open, accounts?.defaultAccount, form]);
  const e = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title={RECEIVE_PAYMENT.TITLE} description={`${context}. ${RECEIVE_PAYMENT.VERIFY_NOTE}`} />
        <form
          onSubmit={form.handleSubmit((v) => {
            if (limit !== undefined && v.amount > limit) {
              form.setError('amount', { message: `Cannot exceed balance ${formatMoney(limit)}` });
              return;
            }
            onSubmit(v);
          })}
          noValidate
        >
          <DialogBody className="grid gap-4 sm:grid-cols-2">
            {children && <div className="grid gap-4 sm:col-span-2">{children}</div>}
            <Field label="Method" required>
              <NativeSelect {...form.register('method')}>
                {PAYMENT_METHODS.filter((m) => m.value !== 'RAZORPAY').map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Amount (₹)" required error={e.amount?.message} hint={limit !== undefined ? `Balance: ${formatMoney(limit)}` : undefined}>
              <Input type="number" step="1" min="0" inputMode="numeric" {...form.register('amount')} placeholder={PLACEHOLDERS.AMOUNT} aria-invalid={!!e.amount} />
            </Field>
            <Field label={method === 'CASH' ? 'Receipt no. (optional)' : 'Transaction / UTR reference'} required={method !== 'CASH'} error={e.referenceNumber?.message}>
              <Input {...form.register('referenceNumber')} placeholder={method === 'CASH' ? PLACEHOLDERS.RECEIPT_NO : PLACEHOLDERS.PAYMENT_REFERENCE} maxLength={100} aria-invalid={!!e.referenceNumber} />
            </Field>
            {showAccount && (
              <Field label="Received in account" required className="sm:col-span-2">
                <NativeSelect {...form.register('account')}>
                  {accounts?.accounts.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label} · {a.upiId}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
            <Field label={RECEIVE_PAYMENT.RECEIVED_BY} required error={receiver === RECEIVE_PAYMENT.OTHERS ? undefined : e.receivedBy?.message}>
              <NativeSelect
                value={receiver}
                onChange={(ev) => {
                  setReceiver(ev.target.value);
                  form.setValue('receivedBy', ev.target.value === RECEIVE_PAYMENT.OTHERS ? '' : ev.target.value, { shouldValidate: form.formState.isSubmitted });
                }}
              >
                {team.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
                <option value={RECEIVE_PAYMENT.OTHERS}>{RECEIVE_PAYMENT.OTHERS}</option>
              </NativeSelect>
            </Field>
            {receiver === RECEIVE_PAYMENT.OTHERS && (
              <Field label={RECEIVE_PAYMENT.OTHER_NAME} required error={e.receivedBy?.message}>
                <Input {...form.register('receivedBy')} maxLength={100} aria-invalid={!!e.receivedBy} />
              </Field>
            )}
            <Field label="Received on" error={e.receivedAt?.message}>
              <Input type="date" max={toYmd(new Date())} {...form.register('receivedAt')} />
            </Field>
            <Field label="Note" className="sm:col-span-2" error={e.note?.message}>
              <Textarea {...form.register('note')} placeholder={PLACEHOLDERS.NOTE} maxLength={1000} className="min-h-[64px]" />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              {RECEIVE_PAYMENT.TITLE}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export const TotalsSummary = ({ totals, applyGst, isInterState, className }: { totals?: InvoiceTotals; applyGst: boolean; isInterState: boolean; className?: string }) => (
  <dl className={cn('space-y-2 text-[13.5px]', className)}>
    <Row label="Subtotal" value={formatMoneyExact(totals?.subtotal)} />
    {!!totals?.discount && <Row label="Discount" value={`− ${formatMoneyExact(totals.discount)}`} />}
    <Row label="Taxable amount" value={formatMoneyExact(totals?.taxableAmount)} />
    {applyGst &&
      (isInterState ? (
        <Row label="IGST" value={formatMoneyExact(totals?.igst)} />
      ) : (
        <>
          <Row label="CGST" value={formatMoneyExact(totals?.cgst)} />
          <Row label="SGST" value={formatMoneyExact(totals?.sgst)} />
        </>
      ))}
    {!!totals?.roundOff && <Row label="Round off" value={`${totals.roundOff > 0 ? '+' : '−'} ${formatMoneyExact(Math.abs(totals.roundOff))}`} />}
    <div className="flex items-center justify-between border-t pt-2.5">
      <dt className="font-display font-bold text-brand-navy">Grand total</dt>
      <dd className="num font-display text-lg font-extrabold text-brand-blue">{formatMoney(totals?.grandTotal)}</dd>
    </div>
  </dl>
);

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-center justify-between">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="num font-semibold text-slate-700">{value}</dd>
  </div>
);

export interface InvoiceOptionsValue {
  applyGst: boolean;
  isInterState: boolean;
  discount: number;
  isFreeService: boolean;
  notes: string;
  showBankDetails?: boolean;
}

export const InvoiceOptions = ({ value, onChange, errors = {} }: { value: InvoiceOptionsValue; onChange: (v: InvoiceOptionsValue) => void; errors?: Record<string, string | undefined> }) => (
  <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3">
      {([
        ['applyGst', 'Apply GST', 'Add configured GST'],
        ['isInterState', 'Inter-state', 'Use IGST instead of CGST+SGST'],
        ['isFreeService', 'Free service', '100% discount, value retained'],
        ['showBankDetails', 'Show bank details', 'Print bank account on the invoice'],
      ] as const).map(([k, label, hint]) => (
        <label key={k} className={cn('flex cursor-pointer items-start gap-2.5 rounded-lg border p-3', value[k] && 'border-brand-blue bg-brand-blue-50/50', k === 'isInterState' && !value.applyGst && 'pointer-events-none opacity-50')}>
          <Checkbox checked={value[k]} onCheckedChange={(c) => onChange({ ...value, [k]: !!c })} className="mt-0.5" />
          <span>
            <Label className="cursor-pointer font-semibold text-brand-navy">{label}</Label>
            <span className="block text-[11.5px] text-muted-foreground">{hint}</span>
          </span>
        </label>
      ))}
    </div>
    <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
      <Field label="Discount (₹)" error={errors.discount}>
        <Input type="number" min="0" step="1" value={value.discount} placeholder={PLACEHOLDERS.AMOUNT} disabled={value.isFreeService} onChange={(e) => onChange({ ...value, discount: Math.max(0, Number(e.target.value) || 0) })} />
      </Field>
      <Field label="Invoice notes" error={errors.notes} counter={{ value: value.notes.length, max: 1000 }}>
        <Input value={value.notes} placeholder={PLACEHOLDERS.INVOICE_NOTES} maxLength={1000} onChange={(e) => onChange({ ...value, notes: e.target.value })} />
      </Field>
    </div>
  </div>
);

const discountTooBig = (o: InvoiceOptionsValue, totals?: InvoiceTotals): boolean => !o.isFreeService && !!totals && o.discount > totals.subtotal + 0.001;

export const GenerateInvoiceDialog = ({
  open,
  onOpenChange,
  options,
  onOptionsChange,
  totals,
  lines,
  parts,
  submitting,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  options: InvoiceOptionsValue;
  onOptionsChange: (v: InvoiceOptionsValue) => void;
  totals?: InvoiceTotals;
  lines: Array<{ description: string; quantity: number; rate: number }>;
  /** Stock items that can be added to the booking's services. */
  parts: {
    items: StockItem[];
    lines: Array<{ stockItemId: number; description: string; quantity: number }>;
    add: (id: number) => void;
    setQuantity: (id: number, quantity: number) => void;
    remove: (id: number) => void;
  };
  submitting?: boolean;
  onSubmit: () => void;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent size="lg">
      <DialogHeader title="Send to For Invoice" description="Services use the booking’s locked prices. Add any stock items used on the job. The bill is approved from Assignments → For Invoice." />
      <DialogBody className="space-y-5">
        <ul className="divide-y rounded-xl border text-[13px]">
          {lines.map((l, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="truncate font-medium text-brand-navy">{l.description}</span>
              <span className="num shrink-0 text-slate-600">
                {l.quantity} × {formatMoney(l.rate)}
              </span>
            </li>
          ))}
        </ul>
        <div className="space-y-2">
          <Field label="Add stock item (optional)">
            <SearchSelect
              id="invoice-add-part"
              resetOnSelect
              placeholder="Search stock by name or code"
              options={parts.items.map((p) => ({ value: p.id, label: p.name, hint: `${p.code} · ${p.quantity} ${p.unit} left`, meta: formatMoney(p.salePrice) }))}
              onChange={(id) => id && parts.add(id)}
            />
          </Field>
          {parts.lines.map((l) => (
            <div key={l.stockItemId} className="flex items-center gap-3 text-[13px]">
              <span className="min-w-0 flex-1 truncate font-medium text-brand-navy">{l.description}</span>
              <Input type="number" min={1} className="w-20" aria-label={`Quantity of ${l.description}`} value={l.quantity} onChange={(e) => parts.setQuantity(l.stockItemId, Number(e.target.value))} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${l.description}`} onClick={() => parts.remove(l.stockItemId)}>
                <Trash2 className="text-red-500" />
              </Button>
            </div>
          ))}
        </div>
        <InvoiceOptions value={options} onChange={onOptionsChange} errors={{ discount: discountTooBig(options, totals) ? MESSAGES.DISCOUNT_TOO_BIG : undefined }} />
        <div className="rounded-xl bg-slate-50 p-4">
          <TotalsSummary totals={totals} applyGst={options.applyGst} isInterState={options.isInterState} />
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button loading={submitting} disabled={discountTooBig(options, totals)} onClick={onSubmit}>
          Send to For Invoice
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
