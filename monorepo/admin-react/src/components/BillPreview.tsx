/**
 * On-screen preview of a bill (quotation): brand header, From / To from the stored snapshot,
 * the item table and totals. Matches the PDF layout. UI only.
 */

import { BrandLogo } from '@/components/common';
import { TotalsSummary } from '@/components/FinanceWidgets';
import { UpiQrCode } from '@/components/UpiQrCode';
import { Card } from '@/components/ui/primitives';
import { SERIAL_COLUMN, UNIT_TYPES } from '@/constants/ui';
import { cn, formatMoneyExact, serialNumber, toNumber } from '@/lib/utils';
import type { BankDetails, BillTotals, InvoiceItem } from '@/types';

export interface BillSnapshot {
  company?: { name?: string; legalName?: string; address?: string; phone?: string; email?: string; website?: string; gstin?: string; stateCode?: string };
  branch?: { name?: string; address?: string; phone?: string; gstin?: string } | null;
  customer?: { name?: string; code?: string; mobile?: string; email?: string; address?: string };
  bank?: BankDetails | null;
}

export const BillPreview = ({
  heading,
  subheading,
  badges,
  partyLabel,
  snapshot,
  items,
  totals,
  showBankDetails,
  children,
}: {
  heading: string;
  subheading: string;
  badges?: React.ReactNode;
  partyLabel: string;
  snapshot: BillSnapshot;
  items: InvoiceItem[];
  totals: BillTotals;
  showBankDetails?: boolean;
  /** Shown under the totals (notes, terms…). */
  children?: React.ReactNode;
}) => {
  const snap = snapshot;
  const hasDiscount = items.some((it) => toNumber(it.discount) > 0);
  const unitLabel = (unitType?: string) => UNIT_TYPES.find((u) => u.value === unitType)?.label ?? unitType ?? '—';

  return (
    <Card className="overflow-hidden">
      <div className="h-1.5 bg-gradient-to-r from-brand-blue via-brand-blue-400 to-brand-green-500" />
      <div className="p-6 sm:p-10">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <BrandLogo className="h-24 w-auto sm:h-28" />
          <div className="text-left sm:text-right">
            <p className="font-display text-3xl font-extrabold tracking-tight text-brand-blue">{heading}</p>
            <p className="num mt-1.5 text-[13px] font-medium text-brand-blue">{subheading}</p>
            {badges && <div className="mt-2 flex flex-wrap gap-1.5 sm:justify-end">{badges}</div>}
          </div>
        </div>
        <div className="mt-8 grid gap-6 border-t border-brand-green-200 pt-6 sm:grid-cols-2">
          <div className="text-[13px]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-blue">From</p>
            <p className="mt-1 font-semibold text-brand-blue">{snap.company?.legalName || snap.company?.name}</p>
            {(snap.company?.address || snap.branch?.address) && <p className="whitespace-pre-line text-brand-blue/80">{snap.company?.address || snap.branch?.address}</p>}
            {snap.branch?.name && <p className="text-brand-blue/80">Branch: {snap.branch.name}</p>}
            {(snap.company?.phone || snap.branch?.phone || snap.company?.email) && <p className="text-brand-blue/80">{[snap.company?.phone || snap.branch?.phone, snap.company?.email].filter(Boolean).join(' · ')}</p>}
            {(snap.branch?.gstin || snap.company?.gstin) && (
              <p className="text-brand-blue/80">
                GSTIN: {snap.branch?.gstin || snap.company?.gstin}
                {!snap.branch?.gstin && snap.company?.stateCode ? ` · State code: ${snap.company.stateCode}` : ''}
              </p>
            )}
          </div>
          <div className="text-[13px]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-blue">{partyLabel}</p>
            <p className="mt-1 font-semibold text-brand-blue">{snap.customer?.name}</p>
            <p className="text-brand-blue/80">
              {snap.customer?.code} · {snap.customer?.mobile}
            </p>
            <p className="text-brand-blue/80">{snap.customer?.address}</p>
          </div>
        </div>
        <div className="scrollbar-thin mt-8 overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead>
              <tr className="bg-brand-blue text-left text-[11.5px] font-semibold uppercase tracking-wide text-white">
                <th className={cn('rounded-l-lg px-3 py-2.5', SERIAL_COLUMN.CLASS)}>{SERIAL_COLUMN.HEADER}</th>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5 text-right">Qty</th>
                <th className="px-3 py-2.5 text-right">Unit</th>
                <th className="px-3 py-2.5 text-right">Rate</th>
                {hasDiscount && <th className="px-3 py-2.5 text-right">Disc.</th>}
                {totals.applyGst && <th className="px-3 py-2.5 text-right">GST%</th>}
                <th className="rounded-r-lg px-3 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((it, index) => (
                <tr key={it.id}>
                  <td className={cn('px-3 py-3', SERIAL_COLUMN.CLASS, SERIAL_COLUMN.CELL_TEXT)}>{serialNumber(index)}</td>
                  <td className="px-3 py-3 font-medium text-brand-blue">{it.description}</td>
                  <td className="num px-3 py-3 text-right">{it.quantity}</td>
                  <td className="num px-3 py-3 text-right text-slate-500">{unitLabel(it.unitType)}</td>
                  <td className="num px-3 py-3 text-right">{formatMoneyExact(it.rate)}</td>
                  {hasDiscount && <td className="num px-3 py-3 text-right">{toNumber(it.discount) ? formatMoneyExact(it.discount) : '—'}</td>}
                  {totals.applyGst && <td className="num px-3 py-3 text-right">{toNumber(it.gstRate)}%</td>}
                  <td className="num px-3 py-3 text-right font-semibold">{formatMoneyExact(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-6 flex justify-end">
          <TotalsSummary
            className="w-full max-w-xs"
            totals={{
              subtotal: toNumber(totals.subtotal),
              discount: toNumber(totals.discount),
              taxableAmount: toNumber(totals.taxableAmount),
              cgst: toNumber(totals.cgst),
              sgst: toNumber(totals.sgst),
              igst: toNumber(totals.igst),
              gstTotal: toNumber(totals.gstTotal),
              roundOff: toNumber(totals.roundOff),
              grandTotal: toNumber(totals.grandTotal),
            }}
            applyGst={totals.applyGst}
            isInterState={totals.isInterState}
          />
        </div>
        {children}
        {showBankDetails && snap.bank && (snap.bank.accountNumber || snap.bank.bankAccountNumber || snap.bank.upiId || snap.bank.ifsc || snap.bank.bankIfsc) && (
          <div className="mt-6 flex flex-col gap-4 rounded-xl border border-brand-green-200 bg-brand-green-50/40 p-4 text-[13px] sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-brand-blue">Bank / Payment Details</p>
              {(snap.bank.accountName || snap.bank.bankAccountName) && (
                <p className="text-brand-blue/80">
                  <span className="font-medium text-brand-blue">Account name:</span> {snap.bank.accountName || snap.bank.bankAccountName}
                </p>
              )}
              {snap.bank.bankName && (
                <p className="text-brand-blue/80">
                  <span className="font-medium text-brand-blue">Bank:</span> {snap.bank.bankName}
                  {(snap.bank.branch || snap.bank.bankBranch) ? ` · ${snap.bank.branch || snap.bank.bankBranch}` : ''}
                </p>
              )}
              {(snap.bank.accountNumber || snap.bank.bankAccountNumber) && (
                <p className="text-brand-blue/80">
                  <span className="font-medium text-brand-blue">Account no.:</span> {snap.bank.accountNumber || snap.bank.bankAccountNumber}
                </p>
              )}
              {(snap.bank.ifsc || snap.bank.bankIfsc) && (
                <p className="text-brand-blue/80">
                  <span className="font-medium text-brand-blue">IFSC:</span> {snap.bank.ifsc || snap.bank.bankIfsc}
                </p>
              )}
              {snap.bank.upiId && (
                <p className="text-brand-blue/80">
                  <span className="font-medium text-brand-blue">UPI:</span> {snap.bank.upiId}
                  {snap.bank.upiPayeeName ? ` (${snap.bank.upiPayeeName})` : ''}
                </p>
              )}
            </div>
            {snap.bank.upiId && <UpiQrCode upiId={snap.bank.upiId} payeeName={snap.bank.upiPayeeName} size={128} className="shrink-0 self-center sm:self-start" />}
          </div>
        )}
      </div>
    </Card>
  );
};
