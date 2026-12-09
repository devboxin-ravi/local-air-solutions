/**
 * New / edit quotation: customer and branch, dates and subject, line items (services, stock or custom),
 * GST and discount, notes and terms, with live totals.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save, UserPlus } from 'lucide-react';
import { useQuotation, useQuotationActions, useQuotationPreview } from '@/hooks/useQuotations';
import { useCustomerSearch } from '@/hooks/usePeople';
import { useBranches, useServiceLookup } from '@/hooks/useApi';
import { useStockLookup } from '@/hooks/useStock';
import { useBranchScope } from '@/hooks/useBranchScope';
import { useFormErrors } from '@/hooks/useFormErrors';
import { useGoBack } from '@/hooks/useGoBack';
import { ROUTES } from '@/constants/routes';
import { PLACEHOLDERS, QUOTATION } from '@/constants/ui';
import { quotationSchema } from '@/lib/validation';
import { cn, toNumber, toYmd } from '@/lib/utils';
import type { Customer } from '@/types';
import { ErrorState, Field, FormCard, FormSection, LoadingBlock, PageHeader } from '@/components/common';
import { CustomerPicker } from '@/components/Pickers';
import { TotalsSummary } from '@/components/FinanceWidgets';
import { blankLine, filledLines, LineItemsEditor, toEditorLines, type EditorLine } from '@/components/LineItemsEditor';
import { Button, Card, Checkbox, Input, Label, NativeSelect, Textarea } from '@/components/ui/primitives';

const addDaysYmd = (ymd: string, days: number) => toYmd(new Date(Date.parse(`${ymd}T00:00:00`) + days * 86_400_000));

export default function QuotationFormPage() {
  const editId = Number(useParams().id) || undefined;
  const isEdit = !!editId;
  const goBack = useGoBack(editId ? ROUTES.QUOTATION_DETAIL(editId) : ROUTES.QUOTATIONS);
  const navigate = useNavigate();
  const existing = useQuotation(editId);
  const actions = useQuotationActions();
  const { branchId: scopeBranchId } = useBranchScope();
  const { data: branches } = useBranches({ activeOnly: true });

  const [search, setSearch] = useState('');
  const results = useCustomerSearch(search);
  const [customer, setCustomer] = useState<Pick<Customer, 'id' | 'fullName' | 'mobile' | 'customerCode'> | null>(null);
  const [branchId, setBranchId] = useState<number | ''>(scopeBranchId ?? '');
  const { data: services } = useServiceLookup(branchId === '' ? undefined : branchId);
  const { data: stockItems } = useStockLookup(branchId === '' ? undefined : branchId);

  const today = toYmd(new Date());
  const [form, setForm] = useState({ quotationDate: today, validUntil: addDaysYmd(today, QUOTATION.DEFAULT_VALID_DAYS), subject: '', notes: '', terms: '' });
  const [opts, setOpts] = useState({ applyGst: true, isInterState: false, discount: 0, showBankDetails: false });
  const [lines, setLines] = useState<EditorLine[]>([blankLine()]);
  const { errors, validate, clear, fromServer } = useFormErrors();

  // With no branch chosen in the header, a user who has only one branch gets it preselected.
  const onlyBranchId = branches?.length === 1 ? branches[0].id : undefined;
  useEffect(() => {
    const fallback = scopeBranchId ?? onlyBranchId;
    if (!isEdit && fallback) setBranchId((b) => (b === '' ? fallback : b));
  }, [isEdit, scopeBranchId, onlyBranchId]);

  // Load the quotation being edited once.
  const loaded = useRef<number | null>(null);
  useEffect(() => {
    const q = existing.data;
    if (!q || loaded.current === q.id) return;
    loaded.current = q.id;
    setCustomer(q.customer);
    setBranchId(q.branchId);
    setForm({ quotationDate: q.quotationDate.slice(0, 10), validUntil: q.validUntil.slice(0, 10), subject: q.subject ?? '', notes: q.notes ?? '', terms: q.terms ?? '' });
    // Stored per-line discounts include the quotation discount; the editor shows it once, at the bottom.
    setOpts({ applyGst: q.applyGst, isInterState: q.isInterState, discount: toNumber(q.discount), showBankDetails: q.showBankDetails ?? false });
    if (q.items?.length) setLines(toEditorLines(q.items));
  }, [existing.data]);

  /** Stock belongs to a branch, so switching branch unlinks stock items already picked. */
  const changeBranch = (next: number | '') => {
    if (next === branchId) return;
    setBranchId(next);
    setLines((ls) => ls.map((l) => (l.stockItemId ? { ...blankLine(), key: l.key } : l)));
    clear('branchId');
  };
  const setField = (key: keyof typeof form, value: string) => {
    setForm((f) => {
      const next = { ...f, [key]: value };
      // Moving the quotation date keeps the same validity period.
      if (key === 'quotationDate' && value && f.quotationDate && f.validUntil) {
        const days = Math.round((Date.parse(f.validUntil) - Date.parse(f.quotationDate)) / 86_400_000);
        next.validUntil = addDaysYmd(value, Math.max(0, days));
      }
      return next;
    });
    clear(key);
  };

  const valid = filledLines(lines);
  const body = useMemo(() => ({
    ...opts,
    lines: valid.map(({ key: _k, unitType, discount, ...l }) => ({ ...l, unitType, discount })),
  }), [valid, opts]);
  const preview = useQuotationPreview(body, valid.length > 0);

  const save = () => {
    const parsed = validate(quotationSchema, { customerId: customer?.id, branchId: branchId === '' ? undefined : branchId, lines, discount: opts.discount, ...form });
    if (!parsed) return;
    const payload = { ...body, quotationDate: form.quotationDate, validUntil: form.validUntil, subject: form.subject || null, notes: form.notes || null, terms: form.terms || null, showBankDetails: opts.showBankDetails };
    if (editId) {
      actions.update.mutate({ id: editId, body: payload }, { onSuccess: () => navigate(ROUTES.QUOTATION_DETAIL(editId), { replace: true }), onError: (e) => fromServer(e) });
    } else {
      actions.create.mutate({ ...payload, customerId: parsed.customerId, branchId: parsed.branchId }, { onSuccess: (q) => navigate(ROUTES.QUOTATION_DETAIL(q.id), { replace: true }), onError: (e) => fromServer(e) });
    }
  };

  if (isEdit && existing.isLoading) return <LoadingBlock rows={8} />;
  if (isEdit && (existing.error || !existing.data)) return <ErrorState message={(existing.error as Error)?.message} onRetry={() => existing.refetch()} />;
  const locked = isEdit && !QUOTATION.EDITABLE.includes(existing.data?.status ?? '');

  return (
    <>
      <PageHeader
        onBack={goBack}
        title={isEdit ? `Edit ${existing.data?.quotationNumber}` : 'New Quotation'}
        description={isEdit ? `${existing.data?.customer.fullName}` : 'Price estimate for a customer. Nothing is billed until it is converted to an invoice.'}
        breadcrumbs={[{ label: 'Accounts', to: ROUTES.INVOICES }, { label: QUOTATION.TITLE, to: ROUTES.QUOTATIONS }, { label: isEdit ? existing.data?.quotationNumber ?? '' : 'New' }]}
      />
      {locked && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-[13px] text-amber-800">{QUOTATION.EDIT_LOCKED}</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <fieldset disabled={locked} className="min-w-0">
          <FormCard>
            <FormSection step={1} title="Quotation for" description="Customer, branch and validity.">
              <div className="grid gap-4 md:grid-cols-[1fr_240px]">
                <Field label="Customer" required error={errors.customerId}>
                  {isEdit ? (
                    <Input readOnly value={customer ? `${customer.fullName} · ${customer.customerCode} · ${customer.mobile}` : ''} />
                  ) : (
                    <div className="space-y-1.5">
                      <CustomerPicker
                        value={customer}
                        options={results.data ?? []}
                        loading={results.isFetching}
                        search={search}
                        onSearchChange={setSearch}
                        invalid={!!errors.customerId}
                        onSelect={(c) => {
                          setCustomer(c);
                          clear('customerId');
                          if (c.branchId) changeBranch(c.branchId);
                        }}
                      />
                      <Link to={ROUTES.CUSTOMER_NEW} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-[12px] font-medium text-brand-blue hover:underline">
                        <UserPlus className="h-3.5 w-3.5" /> New customer (opens in a new tab)
                      </Link>
                    </div>
                  )}
                </Field>
                <Field label="Branch" required error={errors.branchId} htmlFor="quotation-branch">
                  <NativeSelect searchable id="quotation-branch" value={branchId} disabled={isEdit} onChange={(e) => changeBranch(e.target.value ? Number(e.target.value) : '')}>
                    <option value="">Select branch</option>
                    {branches?.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-[180px_180px_1fr]">
                <Field label="Quotation date" required error={errors.quotationDate} htmlFor="quotation-date">
                  <Input id="quotation-date" type="date" value={form.quotationDate} onChange={(e) => setField('quotationDate', e.target.value)} />
                </Field>
                <Field label="Valid until" required error={errors.validUntil} htmlFor="quotation-valid">
                  <Input id="quotation-valid" type="date" min={form.quotationDate} value={form.validUntil} onChange={(e) => setField('validUntil', e.target.value)} />
                </Field>
                <Field label="Subject" error={errors.subject} htmlFor="quotation-subject" counter={{ value: form.subject.length, max: QUOTATION.SUBJECT_MAX }}>
                  <Input id="quotation-subject" maxLength={QUOTATION.SUBJECT_MAX} value={form.subject} placeholder={QUOTATION.SUBJECT_PLACEHOLDER} onChange={(e) => setField('subject', e.target.value)} />
                </Field>
              </div>
            </FormSection>
            <FormSection step={2} title="Line items" description="Services, stock items or custom work. Prices can be changed per quotation.">
              <LineItemsEditor mode="sale" lines={lines} onChange={setLines} services={services ?? []} stockItems={stockItems ?? []} errors={errors} onClearError={clear} disabled={locked} />
            </FormSection>
            <FormSection step={3} title="GST, discount & terms" description="Printed on the quotation PDF.">
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['applyGst', 'Apply GST', 'Add GST at each line’s rate'],
                      ['isInterState', 'Inter-state', 'Use IGST instead of CGST+SGST'],
                      ['showBankDetails', 'Show bank details', 'Print company bank account on the quotation'],
                    ] as const
                  ).map(([k, label, hint]) => (
                    <label key={k} className={cn('flex cursor-pointer items-start gap-2.5 rounded-lg border p-3', opts[k] && 'border-brand-blue bg-brand-blue-50/50', k === 'isInterState' && !opts.applyGst && 'pointer-events-none opacity-50')}>
                      <Checkbox checked={opts[k]} onCheckedChange={(c) => setOpts((o) => ({ ...o, [k]: !!c }))} className="mt-0.5" />
                      <span>
                        <Label className="cursor-pointer font-semibold text-brand-navy">{label}</Label>
                        <span className="block text-[11.5px] text-muted-foreground">{hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
                  <Field label="Discount (₹)" error={errors.discount}>
                    <Input type="number" min="0" step="1" value={opts.discount} placeholder={PLACEHOLDERS.AMOUNT} onChange={(e) => { setOpts((o) => ({ ...o, discount: Math.max(0, Number(e.target.value) || 0) })); clear('discount'); }} />
                  </Field>
                  <Field label="Notes" error={errors.notes} counter={{ value: form.notes.length, max: 1000 }}>
                    <Input value={form.notes} maxLength={1000} placeholder={QUOTATION.NOTES_PLACEHOLDER} onChange={(e) => setField('notes', e.target.value)} />
                  </Field>
                </div>
                <Field label="Terms & conditions" error={errors.terms} counter={{ value: form.terms.length, max: QUOTATION.TERMS_MAX }}>
                  <Textarea rows={3} maxLength={QUOTATION.TERMS_MAX} value={form.terms} placeholder={QUOTATION.TERMS_PLACEHOLDER} onChange={(e) => setField('terms', e.target.value)} />
                </Field>
              </div>
            </FormSection>
          </FormCard>
        </fieldset>
        <Card className="p-5 xl:sticky xl:top-[97px] xl:self-start">
          <p className="mb-4 font-display text-[15px] font-bold">Totals</p>
          <TotalsSummary totals={preview.data} applyGst={opts.applyGst} isInterState={opts.isInterState} />
          <Button className="mt-6 w-full" size="lg" disabled={locked} loading={actions.create.isPending || actions.update.isPending} onClick={save}>
            <Save /> {isEdit ? 'Save quotation' : 'Create quotation'}
          </Button>
          {Object.keys(errors).length > 0 && (
            <p role="alert" className="mt-2 text-center text-xs font-medium text-red-600">
              Fix the highlighted fields to continue.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
