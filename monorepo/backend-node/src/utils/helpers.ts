/**
 * Pure helper functions: money, dates, crypto, pagination, templating, WhatsApp links.
 * No I/O, no DB access.
 */

import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { IST_OFFSET_MS, Pagination, NUMBER_PAD_LENGTH, Otp } from '../constants';

// ─── Money ───
export type MoneyInput = Prisma.Decimal | number | string;

export const toDecimal = (v: MoneyInput | null | undefined): Prisma.Decimal => new Prisma.Decimal(v ?? 0);

/** Round half-up to 2 decimal places. */
export const round2 = (v: MoneyInput): Prisma.Decimal => toDecimal(v).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export const moneyNumber = (v: MoneyInput | null | undefined): number => Number(round2(v ?? 0).toFixed(2));

/** Whole rupees, always up: 824.82 → 825. The tolerance keeps float noise (883.0000001) from adding a rupee. */
export const ceilRupee = (v: MoneyInput): number => Math.ceil(moneyNumber(v) - 1e-9) || 0;

/** Shortens generated text (a prefix plus what someone typed) to its database column. */
export const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Amounts people pay or read: whole rupees, rounded up. */
export const formatInr = (v: MoneyInput): string => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(ceilRupee(v));

/** Tax lines and accounting figures, which must add up: paise shown only when there are any. */
export const formatInrExact = (v: MoneyInput): string => {
  const n = moneyNumber(v);
  return new Intl.NumberFormat('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
};

// ─── Dates ───
export const startOfDay = (d: Date): Date => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));

/** Parses YYYY-MM-DD as a UTC date-only value (matches MySQL DATE). */
export const parseDateOnly = (s: string): Date => new Date(`${s}T00:00:00.000Z`);

export const toDateOnlyString = (d: Date): string => d.toISOString().slice(0, 10);

export const addDays = (d: Date, days: number): Date => {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + days);
  return r;
};

export const addMonths = (d: Date, months: number): Date => {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + months);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
};

export const todayDateOnly = (): Date => parseDateOnly(new Date().toISOString().slice(0, 10));
/** Today's date in India (IST), as a date-only value. */
export const todayIst = (): Date => parseDateOnly(new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10));

export const timeToMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const minutesToTime = (mins: number): string =>
  `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

export const formatDisplayDate = (d: Date): string =>
  d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

// ─── Crypto ───
export const sha256 = (value: string): string => crypto.createHash('sha256').update(value).digest('hex');

export const randomToken = (bytes = 48): string => crypto.randomBytes(bytes).toString('base64url');

export const generateOtp = (): string =>
  String(crypto.randomInt(0, 10 ** Otp.LENGTH)).padStart(Otp.LENGTH, '0');

export const safeEqual = (a: string, b: string): boolean => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

export const hmacSha256Hex = (secret: string, payload: string | Buffer): string =>
  crypto.createHmac('sha256', secret).update(payload).digest('hex');

// ─── Numbering ───
export const formatDocNumber = (prefix: string, year: number, seq: number): string =>
  `${prefix}-${year}-${String(seq).padStart(NUMBER_PAD_LENGTH, '0')}`;

/** Configurable document number, e.g. LAS/2026/009 or INV-2026-000001. */
export const formatConfigurableDocNumber = (
  prefix: string,
  year: number,
  seq: number,
  opts?: { separator?: string; padLength?: number },
): string => {
  const separator = opts?.separator ?? '-';
  const padLength = opts?.padLength ?? NUMBER_PAD_LENGTH;
  return `${prefix}${separator}${year}${separator}${String(seq).padStart(padLength, '0')}`;
};

/** Line discount from master catalogue (PERCENTAGE of qty×rate, or FIXED ₹). */
export const catalogLineDiscount = (
  quantity: number,
  rate: number,
  discountType: string | null | undefined,
  discountValue: number | null | undefined,
): number => {
  const value = Number(discountValue) || 0;
  if (!discountType || discountType === 'NONE' || value <= 0) return 0;
  const base = quantity * rate;
  if (discountType === 'PERCENTAGE') return Math.min(base, (base * value) / 100);
  if (discountType === 'FIXED') return Math.min(base, value);
  return 0;
};

export const formatCode = (prefix: string, seq: number): string => `${prefix}${String(seq).padStart(5, '0')}`;

// ─── Pagination ───
export interface PageParams {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const toPageParams = (page?: number, pageSize?: number): PageParams => {
  const p = Math.max(Pagination.DEFAULT_PAGE, page ?? Pagination.DEFAULT_PAGE);
  const s = Math.min(Pagination.MAX_PAGE_SIZE, Math.max(1, pageSize ?? Pagination.DEFAULT_PAGE_SIZE));
  return { page: p, pageSize: s, skip: (p - 1) * s, take: s };
};

export const toPageMeta = (params: PageParams, total: number): PageMeta => ({
  page: params.page,
  pageSize: params.pageSize,
  total,
  totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
});

// ─── Templating & sharing ───
export const renderTemplate = (text: string, data: Record<string, unknown>): string =>
  text.replace(/\{\{(\w+)\}\}/g, (_m, key: string) =>
    data[key] === undefined || data[key] === null ? '' : String(data[key]),
  );

/** Builds a correctly encoded wa.me link. Phone must include country code digits. */
export const buildWhatsAppLink = (countryCode: string, mobile: string, message: string): string => {
  const phone = `${countryCode}${mobile}`.replace(/\D/g, '');
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
};

export const slugify = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-');

/** Remove undefined keys (for Prisma partial updates). */
export const compact = <T extends Record<string, unknown>>(obj: T): Partial<T> =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;

/** "Senior Technician (Raipur)" → "SENIOR_TECHNICIAN_RAIPUR". Letters + underscores only, to match role-code rules. */
export const toRoleCode = (name: string, maxLength: number, fallback: string, minLength: number): string => {
  const code = name
    .toUpperCase()
    .replace(/[^A-Z]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLength)
    .replace(/_+$/g, '');
  return code.length >= minLength ? code : fallback;
};
