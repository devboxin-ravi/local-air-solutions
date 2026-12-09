/**
 * Small pure UI helpers (class merging, formatting). No API, no state.
 */

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { config } from '@/config';
import { COORDINATES, DATE_FORMATS, LOCALE, MESSAGES, PATTERNS } from '@/constants/ui';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const toNumber = (v: unknown): number => (v === null || v === undefined || v === '' ? 0 : Number(v));

/** Whole rupees, always up (away from zero for negatives): 824.82 → 825. */
export const ceilRupee = (v: unknown): number => {
  const n = toNumber(v);
  return Math.sign(n) * Math.ceil(Math.abs(n) - 1e-6) || 0;
};

/** Amounts people pay or read: whole rupees, rounded up. */
export const formatMoney = (v: unknown, withSymbol = true): string => `${withSymbol ? '₹' : ''}${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(ceilRupee(v))}`;

/** Tax lines and accounting figures, which must add up: paise shown only when there are any. */
export const formatMoneyExact = (v: unknown): string => {
  const n = Math.round(toNumber(v) * 100) / 100;
  return `₹${new Intl.NumberFormat(LOCALE, { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n)}`;
};

export const formatCompactMoney = (v: unknown): string =>
  `₹${new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 }).format(toNumber(v))}`;

export const formatNumber = (v: unknown): string => new Intl.NumberFormat(LOCALE).format(toNumber(v));

/** 1-based table serial number that continues across pages (page 2 at 10 per page starts at 11). */
export const serialNumber = (index: number, page = 1, pageSize = 0): number => (page - 1) * pageSize + index + 1;

const asDate = (d: string | Date): Date => (typeof d === 'string' ? parseISO(d) : d);

export const formatDate = (d?: string | Date | null): string => (d ? format(asDate(d), DATE_FORMATS.DISPLAY) : '—');
export const formatDateTime = (d?: string | Date | null): string => (d ? format(asDate(d), DATE_FORMATS.DISPLAY_TIME) : '—');
export const formatRelative = (d?: string | Date | null): string => (d ? formatDistanceToNow(asDate(d), { addSuffix: true }) : '—');
export const toYmd = (d: Date): string => format(d, DATE_FORMATS.ISO_DATE);
export const formatWith = (d: string | Date, pattern: string): string => format(asDate(d), pattern);

const MONTH_KEY = /^\d{4}-\d{2}$/;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Every month key (yyyy-MM) from the month of `from` to the month of `to`, inclusive. */
export const monthKeysBetween = (from: string, to: string): string[] => {
  const keys: string[] = [];
  let [y, m] = from.slice(0, 7).split('-').map(Number);
  const [ty, tm] = to.slice(0, 7).split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return keys;
};

/** Short chart label for a period key: "Nov '26" for yyyy-MM, "24 Nov" for yyyy-MM-dd. */
export const formatPeriod = (key: string): string => {
  if (MONTH_KEY.test(key)) return format(parseISO(`${key}-01`), DATE_FORMATS.MONTH_SHORT);
  if (DAY_KEY.test(key)) return format(parseISO(key), DATE_FORMATS.DAY_SHORT);
  return key;
};

export const humanize = (s?: string | null): string =>
  s ? s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '';

export const initials = (name?: string | null): string =>
  (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

/** Resolves an uploaded file path (/uploads/...) to an absolute URL. */
export const assetUrl = (path?: string | null): string | undefined =>
  !path ? undefined : /^https?:\/\//.test(path) ? path : `${config.assetBaseUrl}${path}`;

const within = (n: number, range: { MIN: number; MAX: number }): boolean => n >= range.MIN && n <= range.MAX;

/** Reads "latitude, longitude" (as copied from Google Maps); null when malformed or outside India. */
export const parseCoordinates = (text: string): { latitude: number; longitude: number } | null => {
  const match = PATTERNS.COORDINATES.exec(text);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  return within(latitude, COORDINATES.LATITUDE) && within(longitude, COORDINATES.LONGITUDE) ? { latitude, longitude } : null;
};

/** What is wrong with the text, or null when it is empty or a usable point. */
export const coordinatesError = (text: string): string | null =>
  !text.trim() || parseCoordinates(text) ? null : PATTERNS.COORDINATES.test(text) ? MESSAGES.COORDINATES_OUTSIDE : MESSAGES.COORDINATES;

const hasValue = (v: unknown): boolean => v !== null && v !== undefined && v !== '';

/** Saved values → the single-field text. A half-saved pair keeps its known half so it gets noticed. */
export const formatCoordinates = (latitude: unknown, longitude: unknown): string =>
  hasValue(latitude) || hasValue(longitude) ? [latitude, longitude].map((v) => (hasValue(v) ? String(Number(v)) : '')).join(', ') : '';

/** Drops a pin on the exact point. */
export const mapsPointUrl = (latitude: number, longitude: number): string => mapsSearchUrl(`${latitude},${longitude}`);

export const mapsSearchUrl = (query: string): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

export const mapsDirectionsUrl = (lat?: number | string | null, lng?: number | string | null, fallbackQuery?: string): string =>
  lat && lng
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    : mapsSearchUrl(fallbackQuery ?? '');

export const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Prints a PDF blob. Uses a full-size off-screen iframe — Chrome / Edge / Windows
 * (and many HP drivers) print blank pages from a 0×0 frame even when download works.
 */
export const printPdfBlob = (blob: Blob, cleanupMs: number) => {
  const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
  const url = URL.createObjectURL(pdf);
  const frame = document.createElement('iframe');
  frame.setAttribute('title', 'Print document');
  frame.setAttribute('aria-hidden', 'true');
  // Real dimensions required for the browser PDF viewer to paint before print().
  frame.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;border:0;margin:0;padding:0;opacity:0;pointer-events:none;z-index:-1;';
  document.body.appendChild(frame);

  let printed = false;
  const cleanup = () => {
    URL.revokeObjectURL(url);
    frame.remove();
  };
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      // Popup / plugin blocked — open the PDF so the user can print from there.
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    setTimeout(cleanup, cleanupMs);
  };

  frame.onload = () => {
    // PDF plugins often fire onload before the first paint; a short wait avoids blank previews.
    setTimeout(triggerPrint, 400);
  };
  // Some browsers never fire onload for blob PDFs in iframes.
  setTimeout(triggerPrint, 1200);
  frame.src = url;
};

/**
 * Sends a PDF with a WhatsApp message:
 * - browsers that can share files (phones, Chrome/Edge on Windows with WhatsApp installed): the share
 *   sheet opens with the PDF attached + the message ('shared', or 'cancelled' when the user closes it);
 * - otherwise: the PDF is downloaded and the chat link opens with the message ('downloaded').
 */
export const sharePdfOnWhatsApp = async (blob: Blob, fileName: string, mime: string, link: { url: string; message: string }): Promise<'shared' | 'cancelled' | 'downloaded'> => {
  const file = new File([blob], fileName, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: link.message });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // e.g. NotAllowedError — fall through to download + chat.
    }
  }
  downloadBlob(blob, fileName);
  window.open(link.url, '_blank', 'noopener,noreferrer');
  return 'downloaded';
};

/** Password rules shown live on the change-password form (mirror the backend policy). */
export const passwordChecks = (pw: string) => [
  { label: 'At least 8 characters', ok: pw.length >= 8 },
  { label: 'Contains a letter', ok: /[A-Za-z]/.test(pw) },
  { label: 'Contains a number', ok: /\d/.test(pw) },
];

/** 90 → "1 hr 30 min", 45 → "45 min". */
export const formatDuration = (minutes: number): string => {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return [h ? `${h} hr` : '', r || !h ? `${r} min` : ''].filter(Boolean).join(' ');
};

/** "AC General Servicing" → "AC-GEN-SER" — a suggested unique service code (letters/digits, max 30). */
export const codeFromName = (name: string, max = 30): string =>
  name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((w) => (w.length <= 3 ? w : w.slice(0, 3)))
    .join('-')
    .slice(0, max);

export const priceLabel = (s: { pricingType: string; basePrice: number | string }): string =>
  s.pricingType === 'QUOTATION' ? 'On quotation' : s.pricingType === 'FREE' ? 'Free' : `${s.pricingType === 'STARTING' ? 'From ' : ''}${formatMoney(s.basePrice)}`;

/** Master discount display for service/stock list cells. */
export const discountLabel = (d: { discountType?: string | null; discountValue?: unknown }): string => {
  const type = d.discountType ?? 'NONE';
  const value = toNumber(d.discountValue);
  if (type === 'NONE' || value <= 0) return '—';
  if (type === 'PERCENTAGE') return `${value}%`;
  if (type === 'FIXED') return formatMoney(value);
  return '—';
};
