/**
 * New purchase bill: supplier and their bill no./date, branch whose stock receives the items,
 * line items (stock items or other charges) at purchase rates, GST and discount, with live totals.
 */

import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Save } from 'lucide-react';
import { usePurchaseActions, usePurchasePreview, useSupplierActions, useSupplierLookup } from '@/hooks/usePurchases';
import { useBranches } from '@/hooks/useApi';
import { useStockLookup } from '@/hooks/useStock';
import { useBranchScope } from '@/hooks/useBranchScope';
import { useFormErrors } from '@/hooks/useFormErrors';
import { useGoBack } from '@/hooks/useGoBack';
import { useAuth } from '@/hooks/useAuth';
import { ROUTES } from '@/constants/routes';
import { PLACEHOLDERS, PURCHASE } from '@/constants/ui';
import { purchaseSchema } from '@/lib/validation';
import { cn, formatMoney, toYmd } from '@/lib/utils';
import { Field, FormCard, FormSection, PageHeader } from '@/components/common';
import { TotalsSummary } from '@/components/FinanceWidgets';
import { blankLine, filledLines, LineItemsEditor, type EditorLine } from '@/components/LineItemsEditor';
import { SupplierFormDialog } from '@/components/PurchaseWidgets';
import { Button, Card, Checkbox, Input, Label, NativeSelect } from '@/components/ui/primitives';

export default function PurchaseFormPage() {
  const goBack = useGoBack(ROUTES.PURCHASES);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { can } = useAuth();
  const actions = usePurchaseActions();
  const supplierActions = useSupplierActions();
  const suppliers = useSupplierLookup();
  const { branchId: scopeBranchId } = useBranchScope();
  const { data: branches } = useBranches({ activeOnly: true });

  const [supplierId, setSupplierId] = useState<number | ''>(Number(params.get('supplierId')) || '');
  const [branchId, setBranchId] = useState<number | ''>(scopeBranchId ?? '');
  const { data: stockItems } = useStockLookup(branchId === '' ? undefined : branchId);
  const [form, setForm] = useState({ billNumber: '', billDate: toYmd(new Date()), notes: '' });
  const [opts, setOpts] = useState({ applyGst: true, isInterState: false, discount: 0 });
  const [lines, setLines] = useState<EditorLine[]>([blankLine()]);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const { errors, validate, clear, fromServer } = useFormErrors();
  const supplier = suppliers.data?.find((s) => s.id === supplierId);
  // With no branch chosen in the header, a user who has only one branch gets it preselected.
  const onlyBranchId = branches?.length === 1 ? branches[0].id : undefined;
  useEffect(() => {
    const fallback = scopeBranchId ?? onlyBranchId;
    if (fallback) setBranchId((b) => (b === '' ? fallback : b));
  }, [scopeBranchId, onlyBranchId]);

  /** Stock belongs to a branch, so switching branch unlinks stock items already picked. */
  const changeBranch = (next: number | '') => {
    if (next === branchId) return;
    setBranchId(next);
    setLines((ls) => ls.map((l) => (l.stockItemId ? { ...blankLine(), key: l.key } : l)));
    clear('branchId');
  };
  const setField = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    clear(key);
  };

  const valid = filledLines(lines);
  const body = useMemo(
    () => ({ ...opts, lines: valid.map((l) => ({ stockItemId: l.stockItemId, description: l.description, quantity: l.quantity, rate: l.rate, gstRate: l.gstRate, discount: 0 })) }),
    [valid, opts],
  );
  const preview = usePurchasePreview(body, valid.length > 0);

  const save = () => {
    const parsed = validate(purchaseSchema, { supplierId: supplierId === '' ? undefined : supplierId, branchId: branchId === '' ? undefined : branchId, lines, discount: opts.discount, ...form });
    if (!parsed) return;
    actions.create.mutate(
      { ...body, supplierId: parsed.supplierId, branchId: parsed.branchId, billNumber: form.billNumber.trim() || null, billDate: form.billDate, notes: form.notes.trim() || null },
      { onSuccess: (p) => navigate(ROUTES.PURCHASE_DETAIL(p.id), { replace: true }), onError: (e) => fromServer(e) },
    );
  };

  return (
    <>
      <PageHeader
        onBack={goBack}
        title="New Purchase"
        description="Enter a supplier bill. Its stock items are added to the branch stock and the amount to what you owe the supplier."
        breadcrumbs={[{ label: 'Purchase', to: ROUTES.PURCHASES }, { label: 'Purchase Bills', to: ROUTES.PURCHASES }, { label: 'New' }]}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <FormCard>
          <FormSection step={1} title="Supplier bill" description="Who you bought from, and their bill number and date.">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Supplier" required error={errors.supplierId} htmlFor="purchase-supplier" hint={suppliers.data && !suppliers.data.length ? PURCHASE.NO_SUPPLIERS : supplier ? `You currently owe ${formatMoney(supplier.balance)}` : undefined}>
                <div className="flex gap-2">
                  <NativeSelect
                    searchable
                    id="purchase-supplier"
                    className="flex-1"
                    value={supplierId}
                    onChange={(e) => {
                      setSupplierId(e.target.value ? Number(e.target.value) : '');
                      clear('supplierId');
                    }}
                  >
                    <option value="">Select supplier</option>
                    {suppliers.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {s.supplierCode}
                      </option>
                    ))}
                  </NativeSelect>
                  {can('suppliers.create') && (
                    <Button type="button" variant="outline" onClick={() => setAddingSupplier(true)} aria-label="Add supplier" title="Add supplier">
                      <Plus />
                    </Button>
                  )}
                </div>
              </Field>
              <Field label="Branch (stock goes to)" required error={errors.branchId} htmlFor="purchase-branch">
                <NativeSelect searchable id="purchase-branch" value={branchId} onChange={(e) => changeBranch(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Select branch</option>
                  {branches?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Supplier bill no." error={errors.billNumber} htmlFor="purchase-bill-no">
                <Input id="purchase-bill-no" maxLength={PURCHASE.BILL_NUMBER_MAX} value={form.billNumber} placeholder="As printed on their bill" onChange={(e) => setField('billNumber', e.target.value)} />
              </Field>
              <Field label="Bill date" required error={errors.billDate} htmlFor="purchase-bill-date">
                <Input id="purchase-bill-date" type="date" max={toYmd(new Date())} value={form.billDate} onChange={(e) => setField('billDate', e.target.value)} />
              </Field>
            </div>
          </FormSection>
          <FormSection step={2} title="Items purchased" description={PURCHASE.STOCK_HINT}>
            <LineItemsEditor mode="purchase" lines={lines} onChange={setLines} stockItems={stockItems ?? []} errors={errors} onClearError={clear} />
            <p className="mt-3 text-[12px] text-muted-foreground">
              Item not in the list? Add it on the{' '}
              <Link to={ROUTES.STOCK} target="_blank" rel="noopener" className="font-medium text-brand-blue hover:underline">
                Stock page
              </Link>{' '}
              (opens in a new tab), then pick it here.
            </p>
          </FormSection>
          <FormSection step={3} title="GST, discount & notes" description="Match the supplier bill.">
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ['applyGst', 'GST on bill', 'Supplier charged GST at each line’s rate'],
                    ['isInterState', 'Inter-state', 'IGST instead of CGST+SGST'],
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
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={opts.discount}
                    placeholder={PLACEHOLDERS.AMOUNT}
                    onChange={(e) => {
                      setOpts((o) => ({ ...o, discount: Math.max(0, Number(e.target.value) || 0) }));
                      clear('discount');
                    }}
                  />
                </Field>
                <Field label="Notes" error={errors.notes} counter={{ value: form.notes.length, max: 1000 }}>
                  <Input value={form.notes} maxLength={1000} placeholder={PLACEHOLDERS.NOTE} onChange={(e) => setField('notes', e.target.value)} />
                </Field>
              </div>
            </div>
          </FormSection>
        </FormCard>
        <Card className="p-5 xl:sticky xl:top-[97px] xl:self-start">
          <p className="mb-4 font-display text-[15px] font-bold">Totals</p>
          <TotalsSummary totals={preview.data} applyGst={opts.applyGst} isInterState={opts.isInterState} />
          <p className="mt-3 text-[11.5px] text-muted-foreground">{PURCHASE.ROUND_OFF_HINT}</p>
          <Button className="mt-5 w-full" size="lg" loading={actions.create.isPending} onClick={save}>
            <Save /> Save purchase
          </Button>
          {Object.keys(errors).length > 0 && (
            <p role="alert" className="mt-2 text-center text-xs font-medium text-red-600">
              Fix the highlighted fields to continue.
            </p>
          )}
        </Card>
      </div>
      <SupplierFormDialog
        open={addingSupplier}
        onOpenChange={setAddingSupplier}
        supplier={null}
        submitting={supplierActions.create.isPending}
        onSubmit={(b) =>
          supplierActions.create.mutateAsync(b).then((s) => {
            setSupplierId(s.id);
            clear('supplierId');
            return s;
          })
        }
      />
    </>
  );
}
