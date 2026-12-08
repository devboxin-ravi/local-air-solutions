/**
 * Purchase UI: supplier add/edit dialog, "pay supplier" dialog and supplier ledger adjustment dialog.
 * UI only — values in, callbacks out (the page saves).
 */

import * as React from 'react';
import { useFormErrors } from '@/hooks/useFormErrors';
import { fieldErrors } from '@/hooks/useApi';
import { LIMITS, PLACEHOLDERS, PURCHASE } from '@/constants/ui';
import { emptyToNull, ledgerAdjustmentSchema, supplierPaymentSchema, supplierSchema } from '@/lib/validation';
import { formatMoney, toNumber, toYmd } from '@/lib/utils';
import type { Purchase, Supplier } from '@/types';
import { Field, ReadOnlyFields } from './common';
import { Button, Input, Label, NativeSelect, Switch, Textarea } from './ui/primitives';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from './ui/overlays';

/** Shows a failed save under its fields, or as one message when the server named no field. */
const useDialogErrors = () => {
  const form = useFormErrors();
  const [formError, setFormError] = React.useState<string | null>(null);
  const fail = (e: unknown) => {
    const message = form.fromServer(e);
    setFormError(Object.keys(fieldErrors(e)).length ? null : message);
  };
  const reset = () => {
    form.reset();
    setFormError(null);
  };
  return { ...form, formError, setFormError, fail, reset };
};

const FormError = ({ message }: { message: string | null }) => (message ? <p className="rounded-lg bg-red-50 p-2.5 text-[13px] text-red-700 sm:col-span-2">{message}</p> : null);

// ─── Supplier add / edit / view ───

type SupplierFormState = Record<string, string | boolean>;
const emptySupplier = (): SupplierFormState => ({ name: '', contactPerson: '', mobile: '', email: '', gstin: '', address: '', notes: '', openingBalance: '', isActive: true });
const toSupplierForm = (s: Supplier): SupplierFormState => ({
  name: s.name,
  contactPerson: s.contactPerson ?? '',
  mobile: s.mobile ?? '',
  email: s.email ?? '',
  gstin: s.gstin ?? '',
  address: s.address ?? '',
  notes: s.notes ?? '',
  openingBalance: '',
  isActive: s.isActive,
});

export const SupplierFormDialog = ({
  open,
  onOpenChange,
  supplier,
  readOnly,
  onEdit,
  submitting,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** null = add a new supplier. */
  supplier: Supplier | null;
  readOnly?: boolean;
  /** Offered in read-only mode to switch to editing. */
  onEdit?: () => void;
  submitting?: boolean;
  /** Saves; a rejection is shown in the dialog. */
  onSubmit: (body: Record<string, unknown>) => Promise<unknown>;
}) => {
  const [form, setForm] = React.useState<SupplierFormState>(emptySupplier());
  const { errors, validate, clear, fail, reset, formError } = useDialogErrors();
  React.useEffect(() => {
    if (!open) return;
    reset();
    setForm(supplier ? toSupplierForm(supplier) : emptySupplier());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, supplier]);
  const set = (k: string, v: string | boolean) => {
    setForm((f) => ({ ...f, [k]: v }));
    clear(k);
  };
  const save = async () => {
    const parsed = validate(supplierSchema, form);
    if (!parsed) return;
    const { openingBalance, ...rest } = emptyToNull(parsed) as Record<string, unknown>;
    try {
      await onSubmit(supplier ? rest : { ...rest, openingBalance: toNumber(openingBalance) });
      onOpenChange(false);
    } catch (e) {
      fail(e);
    }
  };
  const input = (k: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, required = false) => (
    <Field label={label} required={required} error={errors[k]} htmlFor={`supplier-${k}`}>
      <Input id={`supplier-${k}`} value={String(form[k] ?? '')} onChange={(e) => set(k, k === 'gstin' ? e.target.value.toUpperCase() : e.target.value)} {...props} />
    </Field>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader title={supplier ? `${readOnly ? 'Supplier' : 'Edit supplier'} · ${supplier.supplierCode}` : 'Add supplier'} description={supplier ? undefined : 'A vendor you buy spare parts or material from.'} />
        <DialogBody>
          <ReadOnlyFields readOnly={readOnly} className="grid gap-4 sm:grid-cols-2">
            {input('name', 'Supplier / firm name', { maxLength: PURCHASE.SUPPLIER_NAME_MAX, placeholder: 'e.g. Raipur Cooling Spares' }, true)}
            {input('contactPerson', 'Contact person', { maxLength: LIMITS.NAME_MAX, placeholder: PLACEHOLDERS.FULL_NAME })}
            {input('mobile', 'Mobile', { inputMode: 'numeric', maxLength: 10, placeholder: PLACEHOLDERS.MOBILE })}
            {input('email', 'Email', { type: 'email', maxLength: LIMITS.EMAIL_MAX, placeholder: PLACEHOLDERS.EMAIL })}
            {input('gstin', 'GSTIN', { maxLength: 15, placeholder: '22AAAAA0000A1Z5' })}
            {!supplier && input('openingBalance', 'Opening balance owed (₹)', { type: 'number', min: 0, step: '0.01', placeholder: '0' })}
            <Field label="Address" error={errors.address} htmlFor="supplier-address" className="sm:col-span-2">
              <Textarea id="supplier-address" rows={2} maxLength={LIMITS.ADDRESS_MAX} value={String(form.address)} placeholder={PLACEHOLDERS.ADDRESS} onChange={(e) => set('address', e.target.value)} />
            </Field>
            <Field label="Notes" error={errors.notes} htmlFor="supplier-notes" className="sm:col-span-2">
              <Input id="supplier-notes" maxLength={LIMITS.NOTES_MAX} value={String(form.notes)} placeholder={PLACEHOLDERS.NOTE} onChange={(e) => set('notes', e.target.value)} />
            </Field>
            {supplier && (
              <div className="flex items-center justify-between rounded-lg border px-3.5 py-3 sm:col-span-2">
                <Label>Active</Label>
                <Switch checked={!!form.isActive} onCheckedChange={(v) => set('isActive', v)} />
              </div>
            )}
            <FormError message={formError} />
          </ReadOnlyFields>
        </DialogBody>
        <DialogFooter>
          {readOnly ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
              {onEdit && <Button onClick={onEdit}>Edit</Button>}
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button loading={submitting} onClick={() => void save()}>Save</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ─── Pay supplier ───

export const SupplierPaymentDialog = ({
  open,
  onOpenChange,
  suppliers,
  supplierId,
  onSupplierChange,
  lockSupplier,
  bills,
  defaultPurchaseId,
  submitting,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  suppliers: Array<{ id: number; name: string; supplierCode: string; balance: number }>;
  supplierId?: number;
  onSupplierChange: (id: number | undefined) => void;
  lockSupplier?: boolean;
  /** Open bills of the chosen supplier. */
  bills: Purchase[];
  defaultPurchaseId?: number;
  submitting?: boolean;
  onSubmit: (body: Record<string, unknown>) => Promise<unknown>;
}) => {
  const [form, setForm] = React.useState({ purchaseId: '', method: 'CASH', amount: '', referenceNumber: '', paidAt: toYmd(new Date()), notes: '' });
  const { errors, validate, clear, fail, reset, formError } = useDialogErrors();
  const bill = bills.find((b) => String(b.id) === form.purchaseId);
  const supplier = suppliers.find((s) => s.id === supplierId);

  React.useEffect(() => {
    if (!open) return;
    reset();
    setForm({ purchaseId: defaultPurchaseId ? String(defaultPurchaseId) : '', method: 'CASH', amount: '', referenceNumber: '', paidAt: toYmd(new Date()), notes: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultPurchaseId]);
  // Paying a bill suggests its balance.
  React.useEffect(() => {
    if (bill) setForm((f) => ({ ...f, amount: String(Math.ceil(toNumber(bill.balanceDue))) }));
  }, [bill]);

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    clear(k);
  };
  const save = async () => {
    const parsed = validate(supplierPaymentSchema(bill ? Math.ceil(toNumber(bill.balanceDue)) : undefined), { ...form, supplierId });
    if (!parsed) return;
    try {
      await onSubmit({ ...parsed, referenceNumber: parsed.referenceNumber || null, notes: parsed.notes || null });
      onOpenChange(false);
    } catch (e) {
      fail(e);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title="Pay supplier" description={supplier ? `${supplier.name} · you owe ${formatMoney(supplier.balance)}` : 'Record money paid to a supplier.'} />
        <DialogBody className="space-y-4">
          <Field label="Supplier" required error={errors.supplierId} htmlFor="pay-supplier">
            <NativeSelect
              searchable
              id="pay-supplier"
              value={supplierId ?? ''}
              disabled={lockSupplier}
              onChange={(e) => {
                onSupplierChange(e.target.value ? Number(e.target.value) : undefined);
                set('purchaseId', '');
                clear('supplierId');
              }}
            >
              <option value="">Select supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.supplierCode} · owe {formatMoney(s.balance)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Against bill" error={errors.purchaseId} htmlFor="pay-bill" hint={bill ? `${formatMoney(bill.balanceDue)} due on this bill` : undefined}>
            <NativeSelect id="pay-bill" value={form.purchaseId} disabled={!supplierId} onChange={(e) => set('purchaseId', e.target.value)}>
              <option value="">{PURCHASE.ON_ACCOUNT}</option>
              {bills.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.purchaseNumber}
                  {b.billNumber ? ` (bill ${b.billNumber})` : ''} · due {formatMoney(b.balanceDue)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount (₹)" required error={errors.amount} htmlFor="pay-amount">
              <Input id="pay-amount" type="number" min={1} step="1" value={form.amount} placeholder={PLACEHOLDERS.AMOUNT} onChange={(e) => set('amount', e.target.value)} />
            </Field>
            <Field label="Paid on" required error={errors.paidAt} htmlFor="pay-date">
              <Input id="pay-date" type="date" max={toYmd(new Date())} value={form.paidAt} onChange={(e) => set('paidAt', e.target.value)} />
            </Field>
            <Field label="Method" required error={errors.method} htmlFor="pay-method">
              <NativeSelect id="pay-method" value={form.method} onChange={(e) => set('method', e.target.value)}>
                {PURCHASE.PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Reference / cheque no." error={errors.referenceNumber} htmlFor="pay-ref">
              <Input id="pay-ref" maxLength={100} value={form.referenceNumber} placeholder="UTR / cheque no." onChange={(e) => set('referenceNumber', e.target.value)} />
            </Field>
          </div>
          <Field label="Note" error={errors.notes} htmlFor="pay-note">
            <Input id="pay-note" maxLength={LIMITS.NOTES_MAX} value={form.notes} placeholder={PLACEHOLDERS.NOTE} onChange={(e) => set('notes', e.target.value)} />
          </Field>
          <FormError message={formError} />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button loading={submitting} onClick={() => void save()}>Record payment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ─── Supplier ledger adjustment ───

export const SupplierAdjustmentDialog = ({
  open,
  onOpenChange,
  supplierName,
  submitting,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  supplierName: string;
  submitting?: boolean;
  onSubmit: (body: { direction: 'DEBIT' | 'CREDIT'; amount: number; description: string }) => Promise<unknown>;
}) => {
  const [form, setForm] = React.useState({ direction: 'CREDIT' as 'DEBIT' | 'CREDIT', amount: '', description: '' });
  const { errors, validate, clear, fail, reset, formError } = useDialogErrors();
  React.useEffect(() => {
    if (!open) return;
    reset();
    setForm({ direction: 'CREDIT', amount: '', description: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const save = async () => {
    const parsed = validate(ledgerAdjustmentSchema, form);
    if (!parsed) return;
    try {
      await onSubmit({ direction: form.direction, amount: parsed.amount, description: parsed.description });
      onOpenChange(false);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title="Ledger adjustment" description={`${supplierName}: correct the balance (rate difference, discount received, old dues…).`} />
        <DialogBody className="space-y-4">
          <Field label="Type" htmlFor="adj-direction">
            <NativeSelect id="adj-direction" value={form.direction} onChange={(e) => setForm((f) => ({ ...f, direction: e.target.value as 'DEBIT' | 'CREDIT' }))}>
              <option value="CREDIT">We owe more (credit)</option>
              <option value="DEBIT">We owe less (debit)</option>
            </NativeSelect>
          </Field>
          <Field label="Amount (₹)" required error={errors.amount} htmlFor="adj-amount">
            <Input id="adj-amount" type="number" min={0} step="0.01" value={form.amount} placeholder={PLACEHOLDERS.AMOUNT} onChange={(e) => { setForm((f) => ({ ...f, amount: e.target.value })); clear('amount'); }} />
          </Field>
          <Field label="Reason" required error={errors.description} htmlFor="adj-desc">
            <Input id="adj-desc" maxLength={500} value={form.description} placeholder="e.g. Discount received on old bill" onChange={(e) => { setForm((f) => ({ ...f, description: e.target.value })); clear('description'); }} />
          </Field>
          <FormError message={formError} />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button loading={submitting} onClick={() => void save()}>Post entry</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
