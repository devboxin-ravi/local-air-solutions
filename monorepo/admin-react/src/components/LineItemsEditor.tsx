/**
 * Line items of a bill (quotation or purchase): pick a service / stock item or type a custom line,
 * then quantity, unit type, rate, optional discount and GST. UI only — lines in, changes out.
 */

import { Plus, Trash2 } from 'lucide-react';
import { SearchSelect } from '@/components/Pickers';
import { Field } from '@/components/common';
import { Button, Input, NativeSelect } from '@/components/ui/primitives';
import { PLACEHOLDERS, RUNNING_FT_QTY_MAX, STOCK, UNIT_TYPES } from '@/constants/ui';
import { cn, formatMoney, toNumber } from '@/lib/utils';
import type { Service, StockItem, UnitType } from '@/types';

export interface EditorLine {
  key: number;
  serviceId: number | null;
  stockItemId: number | null;
  description: string;
  quantity: number;
  rate: number;
  gstRate: number;
  unitType: UnitType;
  discount: number;
}

let seq = 1;
export const blankLine = (gstRate: number = STOCK.DEFAULT_GST_RATE): EditorLine => ({
  key: seq++,
  serviceId: null,
  stockItemId: null,
  description: '',
  quantity: 1,
  rate: 0,
  gstRate,
  unitType: 'PCS',
  discount: 0,
});

/** Saved bill lines back into editor lines. */
export const toEditorLines = (
  items: Array<{
    serviceId?: number | null;
    stockItemId: number | null;
    description: string;
    quantity: number;
    rate: unknown;
    gstRate: unknown;
    unitType?: UnitType | null;
    discount?: unknown;
  }>,
): EditorLine[] =>
  items.map((i) => ({
    key: seq++,
    serviceId: i.serviceId ?? null,
    stockItemId: i.stockItemId,
    description: i.description,
    quantity: i.quantity,
    rate: toNumber(i.rate as number),
    gstRate: toNumber(i.gstRate as number),
    unitType: i.unitType ?? 'PCS',
    discount: toNumber((i.discount ?? 0) as number),
  }));

/**
 * `sale`: services and stock items at their selling price, whole rupees (quotations).
 * `purchase`: stock items only, at the last purchase rate, rates in paise allowed (supplier bills).
 */
export type LineMode = 'sale' | 'purchase';

const QTY_MAX: Record<LineMode, number> = { sale: 999, purchase: 100_000 };

/** Compute the per-line discount amount from the master item's discount settings. */
const computeDiscount = (qty: number, rate: number, discountType?: string, discountValue?: unknown): number => {
  const val = toNumber(discountValue as number);
  if (!discountType || discountType === 'NONE' || val <= 0) return 0;
  if (discountType === 'PERCENTAGE') return Math.round((qty * rate * val) / 100);
  if (discountType === 'FIXED') return Math.min(val, qty * rate);
  return 0;
};

export const LineItemsEditor = ({
  lines,
  onChange,
  mode,
  services = [],
  stockItems = [],
  errors = {},
  onClearError,
  disabled,
}: {
  lines: EditorLine[];
  onChange: (lines: EditorLine[]) => void;
  mode: LineMode;
  services?: Service[];
  stockItems?: StockItem[];
  errors?: Record<string, string | undefined>;
  onClearError?: (field: string) => void;
  disabled?: boolean;
}) => {
  const update = (key: number, patch: Partial<EditorLine>) => {
    const index = lines.findIndex((l) => l.key === key);
    Object.keys(patch).forEach((f) => onClearError?.(`lines.${index}.${f}`));
    onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };
  const lineError = (i: number, field: string) => errors[`lines.${i}.${field}`];

  // One list for both: stock items carry negative values so they never clash with service ids.
  const options = [
    ...(mode === 'sale' ? services.map((s) => ({ value: s.id, label: s.name, hint: `Service · ${s.code}`, meta: formatMoney(s.effectivePrice) })) : []),
    ...stockItems.map((p) => ({
      value: -p.id,
      label: p.name,
      hint: `Stock · ${p.code} · ${p.quantity} ${p.unit} ${mode === 'purchase' ? 'in stock' : 'left'}`,
      meta: formatMoney(mode === 'purchase' ? p.purchasePrice ?? 0 : p.salePrice),
    })),
  ];

  const pick = (key: number, value: number | null) => {
    const line = lines.find((l) => l.key === key);
    const qty = line?.quantity ?? 1;

    const item = stockItems.find((x) => -x.id === value);
    if (item) {
      const rate = toNumber(mode === 'purchase' ? item.purchasePrice ?? 0 : item.salePrice);
      const discount = mode === 'sale' ? computeDiscount(qty, rate, item.discountType, item.discountValue) : 0;
      // Carry stock unit onto the line when it matches a bill unit type.
      const unitType: UnitType =
        item.unit === 'RUNNING_FT' || item.unit === 'RUNNING'
          ? 'RUNNING_FT'
          : item.unit === 'SQFT'
            ? 'SQFT'
            : 'PCS';
      update(key, {
        serviceId: null,
        stockItemId: item.id,
        description: item.name,
        rate,
        gstRate: toNumber(item.gstRate),
        unitType,
        discount,
      });
      return;
    }
    const s = services.find((x) => x.id === value);
    if (s) {
      const rate = s.effectivePrice;
      const discount = computeDiscount(qty, rate, s.discountType, s.discountValue);
      update(key, {
        serviceId: s.id,
        stockItemId: null,
        description: s.name,
        rate,
        gstRate: s.gstApplicable ? s.gstRate : 0,
        unitType: 'PCS',
        discount,
      });
      return;
    }
    update(key, { serviceId: null, stockItemId: null });
  };

  /** True when the line's picked catalog item has a non-NONE discount type, or a manual discount was entered. */
  const showDiscount = (l: EditorLine): boolean => {
    if (l.discount > 0) return true;
    const service = l.serviceId ? services.find((s) => s.id === l.serviceId) : null;
    if (service && service.discountType && service.discountType !== 'NONE') return true;
    const stock = l.stockItemId ? stockItems.find((s) => s.id === l.stockItemId) : null;
    if (stock && stock.discountType && stock.discountType !== 'NONE') return true;
    return false;
  };

  return (
    <div className="space-y-3">
      {errors.lines && (
        <p role="alert" className="text-[12px] font-medium text-red-600">
          {errors.lines}
        </p>
      )}
      {lines.map((l, i) => {
        const disc = mode === 'sale' && showDiscount(l);
        return (
          <div
            key={l.key}
            className={cn(
              // Header-matching labels; one horizontal row (scroll on narrow widths instead of wrapping delete).
              'flex flex-nowrap items-end gap-2 overflow-x-auto rounded-xl border bg-slate-50/40 p-3',
              '[&_label]:font-display [&_label]:text-[12px] [&_label]:font-semibold [&_label]:tracking-tight [&_label]:text-brand-navy',
            )}
          >
            <Field label={mode === 'purchase' ? 'Stock item' : 'Service / stock'} className="min-w-[160px] flex-[1.2] basis-[160px]">
              <SearchSelect id={`line-${l.key}-item`} noneLabel="Custom item" disabled={disabled} value={l.stockItemId ? -l.stockItemId : l.serviceId} options={options} onChange={(v) => pick(l.key, v)} />
            </Field>
            <Field label="Description" required error={lineError(i, 'description')} className="min-w-[180px] flex-[1.6] basis-[180px]">
              <Input value={l.description} maxLength={500} placeholder={mode === 'purchase' ? 'Item or charge (e.g. freight)' : 'What will be supplied or done'} onChange={(e) => update(l.key, { description: e.target.value })} />
            </Field>
            <Field label="Qty" required error={lineError(i, 'quantity')} className="w-16 shrink-0">
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={l.unitType === 'RUNNING_FT' || l.unitType === 'SQFT' ? RUNNING_FT_QTY_MAX : QTY_MAX[mode]}
                value={l.quantity}
                placeholder={PLACEHOLDERS.QUANTITY}
                onChange={(e) => {
                  const qty = Math.max(1, Math.floor(Number(e.target.value)) || 1);
                  const catalog = l.serviceId
                    ? services.find((s) => s.id === l.serviceId)
                    : l.stockItemId
                      ? stockItems.find((s) => s.id === l.stockItemId)
                      : undefined;
                  const discount =
                    mode === 'sale' && catalog
                      ? computeDiscount(qty, l.rate, catalog.discountType, catalog.discountValue)
                      : l.discount;
                  update(l.key, { quantity: qty, ...(mode === 'sale' ? { discount } : {}) });
                }}
              />
            </Field>
            {mode === 'sale' && (
              <Field label="Unit" className="w-[5.75rem] shrink-0">
                <NativeSelect value={l.unitType} onChange={(e) => update(l.key, { unitType: e.target.value as UnitType })}>
                  {UNIT_TYPES.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
            <Field label="Rate (₹)" required error={lineError(i, 'rate')} className="w-[5.5rem] shrink-0">
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step={mode === 'purchase' ? '0.01' : '1'}
                value={l.rate}
                placeholder={PLACEHOLDERS.AMOUNT}
                onChange={(e) => {
                  const rate = Math.max(0, Number(e.target.value) || 0);
                  const catalog = l.serviceId
                    ? services.find((s) => s.id === l.serviceId)
                    : l.stockItemId
                      ? stockItems.find((s) => s.id === l.stockItemId)
                      : undefined;
                  const discount =
                    mode === 'sale' && catalog
                      ? computeDiscount(l.quantity, rate, catalog.discountType, catalog.discountValue)
                      : l.discount;
                  update(l.key, { rate, ...(mode === 'sale' ? { discount } : {}) });
                }}
              />
            </Field>
            {disc && (
              <Field label="Disc. (₹)" error={lineError(i, 'discount')} className="w-[4.75rem] shrink-0">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step="1"
                  value={l.discount}
                  placeholder={PLACEHOLDERS.AMOUNT}
                  onChange={(e) => update(l.key, { discount: Math.max(0, Number(e.target.value) || 0) })}
                />
              </Field>
            )}
            <Field label="GST %" className="w-[4.5rem] shrink-0">
              <NativeSelect value={l.gstRate} onChange={(e) => update(l.key, { gstRate: Number(e.target.value) })}>
                {STOCK.GST_RATES.map((r) => (
                  <option key={r} value={r}>
                    {r}%
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Button
              variant="ghost"
              size="icon"
              className="mb-0.5 h-9 w-9 shrink-0"
              aria-label="Remove line"
              disabled={disabled || lines.length === 1}
              onClick={() => onChange(lines.filter((x) => x.key !== l.key))}
            >
              <Trash2 className="text-red-500" />
            </Button>
          </div>
        );
      })}
      <Button size="sm" variant="soft" disabled={disabled} onClick={() => onChange([...lines, blankLine()])}>
        <Plus /> Add line
      </Button>
    </div>
  );
};

/** Lines worth sending to the server (filled in enough to price). */
export const filledLines = (lines: EditorLine[]) => lines.filter((l) => l.description.trim().length >= 2 && l.quantity >= 1 && l.rate >= 0);
