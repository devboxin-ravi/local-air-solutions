/**
 * Line items of a bill (quotation or purchase): pick a service / stock item or type a custom line,
 * then quantity, rate and GST. UI only — lines in, changes out.
 */

import { Plus, Trash2 } from 'lucide-react';
import { SearchSelect } from '@/components/Pickers';
import { Field } from '@/components/common';
import { Button, Input, NativeSelect } from '@/components/ui/primitives';
import { PLACEHOLDERS, STOCK } from '@/constants/ui';
import { formatMoney, toNumber } from '@/lib/utils';
import type { Service, StockItem } from '@/types';

export interface EditorLine {
  key: number;
  serviceId: number | null;
  stockItemId: number | null;
  description: string;
  quantity: number;
  rate: number;
  gstRate: number;
}

let seq = 1;
export const blankLine = (gstRate: number = STOCK.DEFAULT_GST_RATE): EditorLine => ({ key: seq++, serviceId: null, stockItemId: null, description: '', quantity: 1, rate: 0, gstRate });
/** Saved bill lines back into editor lines. */
export const toEditorLines = (items: Array<{ serviceId?: number | null; stockItemId: number | null; description: string; quantity: number; rate: unknown; gstRate: unknown }>): EditorLine[] =>
  items.map((i) => ({ key: seq++, serviceId: i.serviceId ?? null, stockItemId: i.stockItemId, description: i.description, quantity: i.quantity, rate: toNumber(i.rate as number), gstRate: toNumber(i.gstRate as number) }));

/**
 * `sale`: services and stock items at their selling price, whole rupees (quotations).
 * `purchase`: stock items only, at the last purchase rate, rates in paise allowed (supplier bills).
 */
export type LineMode = 'sale' | 'purchase';

const QTY_MAX: Record<LineMode, number> = { sale: 999, purchase: 100_000 };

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
    const item = stockItems.find((x) => -x.id === value);
    if (item) {
      update(key, {
        serviceId: null,
        stockItemId: item.id,
        description: item.name,
        rate: toNumber(mode === 'purchase' ? item.purchasePrice ?? 0 : item.salePrice),
        gstRate: toNumber(item.gstRate),
      });
      return;
    }
    const s = services.find((x) => x.id === value);
    update(key, s ? { serviceId: s.id, stockItemId: null, description: s.name, rate: s.effectivePrice, gstRate: s.gstApplicable ? s.gstRate : 0 } : { serviceId: null, stockItemId: null });
  };

  return (
    <div className="space-y-3">
      {errors.lines && (
        <p role="alert" className="text-[12px] font-medium text-red-600">
          {errors.lines}
        </p>
      )}
      {lines.map((l, i) => (
        <div key={l.key} className="grid gap-3 rounded-xl border bg-slate-50/40 p-3.5 md:grid-cols-[1.4fr_2fr_90px_120px_90px_40px] md:items-start">
          <Field label={mode === 'purchase' ? 'Stock item (optional)' : 'Service / stock (optional)'}>
            <SearchSelect id={`line-${l.key}-item`} noneLabel="Custom item" disabled={disabled} value={l.stockItemId ? -l.stockItemId : l.serviceId} options={options} onChange={(v) => pick(l.key, v)} />
          </Field>
          <Field label="Description" required error={lineError(i, 'description')}>
            <Input value={l.description} maxLength={500} placeholder={mode === 'purchase' ? 'Item or charge (e.g. freight)' : 'What will be supplied or done'} onChange={(e) => update(l.key, { description: e.target.value })} />
          </Field>
          <Field label="Qty" required error={lineError(i, 'quantity')}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={QTY_MAX[mode]}
              value={l.quantity}
              placeholder={PLACEHOLDERS.QUANTITY}
              onChange={(e) => update(l.key, { quantity: Math.max(1, Math.floor(Number(e.target.value)) || 1) })}
            />
          </Field>
          <Field label="Rate (₹)" required error={lineError(i, 'rate')}>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step={mode === 'purchase' ? '0.01' : '1'}
              value={l.rate}
              placeholder={PLACEHOLDERS.AMOUNT}
              onChange={(e) => update(l.key, { rate: Math.max(0, Number(e.target.value) || 0) })}
            />
          </Field>
          <Field label="GST %">
            <NativeSelect value={l.gstRate} onChange={(e) => update(l.key, { gstRate: Number(e.target.value) })}>
              {STOCK.GST_RATES.map((r) => (
                <option key={r} value={r}>
                  {r}%
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Button variant="ghost" size="icon" className="md:mt-[26px]" aria-label="Remove line" disabled={disabled || lines.length === 1} onClick={() => onChange(lines.filter((x) => x.key !== l.key))}>
            <Trash2 className="text-red-500" />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="soft" disabled={disabled} onClick={() => onChange([...lines, blankLine()])}>
        <Plus /> Add line
      </Button>
    </div>
  );
};

/** Lines worth sending to the server (filled in enough to price). */
export const filledLines = (lines: EditorLine[]) => lines.filter((l) => l.description.trim().length >= 2 && l.quantity >= 1 && l.rate >= 0);
