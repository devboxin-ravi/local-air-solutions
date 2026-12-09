/**
 * Document generation: branded invoice and quotation PDFs, tabular PDF/Excel/CSV exports.
 */

import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import { config } from '../config';
import { InvoiceDetail } from '../repositories/financeRepository';
import { QuotationDetail } from '../repositories/quotationRepository';
import { formatDisplayDate, formatInr, formatInrExact, moneyNumber } from '../utils/helpers';
import { upiQrPng } from '../utils/upiQr';

/** Invoice item table sizing: rows shrink between these bounds so the invoice stays on one A4 page. */
const ITEM_TABLE = {
  /** Space kept free below the items for totals, notes and the footer (pt). */
  BOTTOM_RESERVE: 200,
  FONT_MAX: 9,
  FONT_MIN: 6.5,
  FONT_STEP: 0.5,
  PAD_MAX: 10,
  PAD_MIN: 4,
  /** Bills without "amount paid / balance due" rows (quotations) need this much less room. */
  NO_PAYMENT_SAVING: 36,
} as const;

/** Company / branch / customer details copied onto a bill when it was made. */
interface BillSnapshot {
  company?: { name?: string; legalName?: string; tagline?: string; address?: string; phone?: string; email?: string; gstin?: string; stateCode?: string; website?: string };
  branch?: { name?: string; address?: string; phone?: string; gstin?: string } | null;
  customer?: { name?: string; code?: string; mobile?: string; email?: string; address?: string };
  bank?: {
    bankName?: string;
    accountName?: string;
    accountNumber?: string;
    ifsc?: string;
    branch?: string;
    upiId?: string;
    upiPayeeName?: string;
  };
  bookingNumber?: string;
  amcNumber?: string;
  quotationNumber?: string;
  sacCode?: string;
  showBankDetails?: boolean;
  unitLabels?: Record<string, string>;
}

interface AmcUsage {
  amcNumber: string;
  startDate: Date;
  endDate: Date;
  totalVisits: number;
  usedVisits: number;
  remainingVisits: number;
  visitNumber: number | null;
  asOn: Date;
}

type Money = Prisma.Decimal | number;

/** What the shared bill layout prints. */
interface BillSpec {
  docTitle: string;
  heading: string;
  metaLines: string[];
  partyLabel: string;
  snap: BillSnapshot;
  bill: {
    items: Array<{ description: string; hsnSac: string | null; quantity: number; unitType?: string; rate: Money; discount: Money; gstRate: Money; amount: Money }>;
    subtotal: Money;
    discount: Money;
    taxableAmount: Money;
    applyGst: boolean;
    isInterState: boolean;
    cgst: Money;
    sgst: Money;
    igst: Money;
    roundOff: Money;
    grandTotal: Money;
    showBankDetails?: boolean;
  };
  discountLabel: string;
  payment?: { amountPaid: Money; balanceDue: Money };
  badge?: { label: string; good: boolean };
  extraSections?: Array<{ title: string; text: string }>;
  notes?: string | null;
  terms?: string | null;
  footerNote: string;
}

const BRAND = {
  blue: '#0048A8',
  green: '#7AB83A',
  navy: '#0F1F3D',
  slate: '#5B6B82',
  line: '#E3E8EF',
  soft: '#F4F8EC',
};

/** Filenames looked up under each brand/upload root. */
const LOGO_FILES = ['logo.png', 'logo.jpg'] as const;

/** Header logo box on A4 bills (pt). Sized to match the on-screen quotation preview. */
const BILL_LOGO = { x: 40, y: 22, maxW: 280, maxH: 92 } as const;

export interface ExportColumn {
  key: string;
  header: string;
  width?: number;
  money?: boolean;
}

export class DocumentService {
  /**
   * Resolves the brand logo for PDFs. Prefers the image-baked copy under dist/brand
   * (survives empty UPLOAD_DIR volume mounts), then the upload dir.
   */
  private logoPath(): string | null {
    const dirs = [
      path.resolve(__dirname, '..', 'brand'), // dist/brand when running compiled API
      path.resolve(process.cwd(), 'dist', 'brand'),
      path.resolve(config.upload.dir, 'brand'),
      path.resolve(process.cwd(), 'uploads', 'brand'),
      path.resolve(config.upload.dir),
    ];
    for (const dir of dirs) {
      for (const file of LOGO_FILES) {
        const p = path.join(dir, file);
        if (fs.existsSync(p)) return p;
      }
    }
    return null;
  }

  /** Renders a branded A4 invoice PDF from the invoice's stored snapshot. */
  invoicePdf(inv: InvoiceDetail): Promise<Buffer> {
    const snap = (inv.snapshot ?? {}) as BillSnapshot;
    const status = inv.status === 'DRAFT' ? 'DRAFT' : inv.status === 'PAID' ? 'PAID' : inv.status === 'CANCELLED' ? 'CANCELLED' : moneyNumber(inv.amountPaid) > 0 ? 'PARTIALLY PAID' : 'UNPAID';
    const amc = (inv as InvoiceDetail & { amcUsage?: AmcUsage | null }).amcUsage;
    return this.billPdf({
      docTitle: `Invoice ${inv.invoiceNumber}`,
      heading: inv.isFreeService ? 'FREE SERVICE INVOICE' : 'INVOICE',
      metaLines: [
        `Invoice No: ${inv.invoiceNumber}`,
        `Date: ${formatDisplayDate(inv.invoiceDate)}`,
        snap.bookingNumber ? `Booking: ${snap.bookingNumber}` : snap.amcNumber ? `AMC: ${snap.amcNumber}` : snap.quotationNumber ? `Quotation: ${snap.quotationNumber}` : '',
      ],
      partyLabel: 'BILL TO',
      snap,
      bill: inv,
      discountLabel: inv.isFreeService ? 'Free service discount' : 'Discount',
      payment: { amountPaid: inv.amountPaid, balanceDue: inv.balanceDue },
      badge: { label: status, good: status === 'PAID' },
      extraSections: amc
        ? [
            {
              title: 'AMC usage',
              text:
                `${amc.amcNumber} (${formatDisplayDate(amc.startDate)} to ${formatDisplayDate(amc.endDate)})${amc.visitNumber ? ` - this bill is for visit ${amc.visitNumber}` : ''}\n` +
                `Visits used: ${amc.usedVisits} of ${amc.totalVisits}, remaining ${amc.remainingVisits} (as on ${formatDisplayDate(amc.asOn)})`,
            },
          ]
        : [],
      notes: inv.notes,
      footerNote: 'This is a system-generated document and does not require a signature.',
    });
  }

  /** Renders a branded A4 quotation / estimate PDF (no payment details). */
  quotationPdf(q: QuotationDetail): Promise<Buffer> {
    const snap = (q.snapshot ?? {}) as BillSnapshot;
    return this.billPdf({
      docTitle: `Quotation ${q.quotationNumber}`,
      heading: 'QUOTATION',
      metaLines: [`Quotation No: ${q.quotationNumber}`, `Date: ${formatDisplayDate(q.quotationDate)}`, `Valid until: ${formatDisplayDate(q.validUntil)}`],
      partyLabel: 'QUOTATION FOR',
      snap,
      bill: q,
      discountLabel: 'Discount',
      extraSections: q.subject ? [{ title: 'Subject', text: q.subject }] : [],
      notes: q.notes,
      terms: q.terms,
      footerNote: 'This is a system-generated document. Prices are valid until the date shown above.',
    });
  }

  /** Shared layout of invoices and quotations: header, from / to, item table, totals, notes, footer. */
  private async billPdf(spec: BillSpec): Promise<Buffer> {
    const { snap, bill } = spec;
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: spec.docTitle } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
    const upiId = snap.bank?.upiId?.trim() || '';
    const upiQr = upiId ? await upiQrPng(upiId, snap.bank?.upiPayeeName, 140).catch(() => null) : null;

    const W = doc.page.width - 80;
    const logo = this.logoPath();
    if (logo) doc.image(logo, BILL_LOGO.x, BILL_LOGO.y, { fit: [BILL_LOGO.maxW, BILL_LOGO.maxH] });
    else doc.fillColor(BRAND.blue).font('Times-Bold').fontSize(22).text(snap.company?.name || 'Local Air Solutions', 40, 36);

    doc.fillColor(BRAND.blue).font('Times-Bold').fontSize(22).text(spec.heading, 40, 36, { width: W, align: 'right' });
    doc.font('Times-Roman').fontSize(9).fillColor(BRAND.blue).text(spec.metaLines[0] ?? '', 40, 66, { width: W, align: 'right' });
    for (const line of spec.metaLines.slice(1)) doc.text(line, { width: W, align: 'right' });

    const headerBottom = logo ? BILL_LOGO.y + BILL_LOGO.maxH + 10 : 108;
    doc.moveTo(40, headerBottom).lineTo(40 + W, headerBottom).lineWidth(2).strokeColor(BRAND.green).stroke();

    // From / Bill to
    const top = headerBottom + 12;
    // FROM = Settings → Company Profile; the branch only adds its name (and its own GSTIN when separately registered).
    const company = snap.company ?? {};
    const branch = snap.branch ?? null;
    doc.fillColor(BRAND.blue).fontSize(8).font('Times-Bold').text('FROM', 40, top);
    doc.fillColor(BRAND.blue).fontSize(10).font('Times-Bold').text(company.legalName || company.name || '', 40, top + 12, { width: W / 2 - 10 });
    const fromLines = [
      company.address || branch?.address,
      branch?.name ? `Branch: ${branch.name}` : '',
      [company.phone || branch?.phone, company.email].filter(Boolean).join(' · '),
      company.website,
    ].filter(Boolean);
    doc.font('Times-Roman').fontSize(9).fillColor(BRAND.blue).text(fromLines.join('\n'), { width: W / 2 - 10 });
    const gstin = branch?.gstin || company.gstin;
    const stateCode = branch?.gstin ? '' : company.stateCode;
    if (gstin) doc.text(`GSTIN: ${gstin}${stateCode ? ` · State code: ${stateCode}` : ''}`, { width: W / 2 - 10 });

    const cx = 40 + W / 2 + 10;
    doc.fillColor(BRAND.blue).fontSize(8).font('Times-Bold').text(spec.partyLabel, cx, top);
    doc.fillColor(BRAND.blue).fontSize(10).font('Times-Bold').text(snap.customer?.name ?? '', cx, top + 12, { width: W / 2 - 10 });
    doc.font('Times-Roman').fontSize(9).fillColor(BRAND.blue)
      .text(`${snap.customer?.code ?? ''}  ${snap.customer?.mobile ?? ''}`, { width: W / 2 - 10 })
      .text(snap.customer?.address ?? '', { width: W / 2 - 10 });
    if (snap.customer?.email) doc.text(snap.customer.email, { width: W / 2 - 10 });

    // Items table — SAC removed; Discount column only when any line has a discount.
    let y = Math.max(doc.y, top + 86) + 16;
    const showDisc = bill.items.some((it) => moneyNumber(it.discount) > 0);
    const showGstCol = bill.applyGst;
    const unitLabels = snap.unitLabels ?? { PCS: 'Pcs', SQFT: 'Sqft', RUNNING_FT: 'Running Ft' };
    const fixed = 22 + 48 + 55 + 70 + (showDisc ? 55 : 0) + (showGstCol ? 45 : 0) + 75;
    const cols = [
      { h: '#', w: 22, a: 'left' as const, key: '#' },
      { h: 'Item', w: Math.max(120, W - fixed), a: 'left' as const, key: 'item' },
      { h: 'Qty', w: 48, a: 'right' as const, key: 'qty' },
      { h: 'Unit', w: 55, a: 'left' as const, key: 'unit' },
      { h: 'Rate', w: 70, a: 'right' as const, key: 'rate' },
      ...(showDisc ? [{ h: 'Disc.', w: 55, a: 'right' as const, key: 'disc' }] : []),
      ...(showGstCol ? [{ h: 'GST %', w: 45, a: 'right' as const, key: 'gst' }] : []),
      { h: 'Amount', w: 75, a: 'right' as const, key: 'amount' },
    ];
    doc.rect(40, y, W, 22).fill(BRAND.blue);
    let x = 40;
    doc.fillColor('#FFFFFF').font('Times-Bold').fontSize(8.5);
    for (const c of cols) {
      doc.text(c.h, x + 4, y + 7, { width: c.w - 8, align: c.a });
      x += c.w;
    }
    y += 22;
    // One-page bill: shrink the item rows (font, padding, then one-line descriptions) until they fit
    // above the totals block. A second page is only a last resort for very long bills.
    const reserve = ITEM_TABLE.BOTTOM_RESERVE - (spec.payment ? 0 : ITEM_TABLE.NO_PAYMENT_SAVING);
    const itemsBottom = doc.page.height - reserve;
    const descWidth = cols[1].w - 8;
    const rowHeights = (fs: number, pad: number, oneLine: boolean) => {
      doc.font('Times-Roman').fontSize(fs);
      return bill.items.map((it) => (oneLine ? fs + pad : Math.max(fs + 11, doc.heightOfString(it.description, { width: descWidth }) + pad)));
    };
    const total = (hs: number[]) => hs.reduce((s, h) => s + h, 0);
    let fontSize: number = ITEM_TABLE.FONT_MAX;
    let pad: number = ITEM_TABLE.PAD_MAX;
    let oneLine = false;
    let heights = rowHeights(fontSize, pad, oneLine);
    while (y + total(heights) > itemsBottom && fontSize > ITEM_TABLE.FONT_MIN) {
      fontSize -= ITEM_TABLE.FONT_STEP;
      pad = Math.max(ITEM_TABLE.PAD_MIN, pad - 1);
      heights = rowHeights(fontSize, pad, oneLine);
    }
    if (y + total(heights) > itemsBottom) {
      oneLine = true;
      heights = rowHeights(fontSize, pad, oneLine);
    }
    doc.font('Times-Roman').fontSize(fontSize).fillColor(BRAND.navy);
    bill.items.forEach((it, i) => {
      const unit = unitLabels[it.unitType ?? 'PCS'] ?? it.unitType ?? 'Pcs';
      const vals = cols.map((c) => {
        switch (c.key) {
          case '#':
            return String(i + 1);
          case 'item':
            return it.description;
          case 'qty':
            return String(it.quantity);
          case 'unit':
            return unit;
          case 'rate':
            return formatInrExact(it.rate);
          case 'disc':
            return formatInrExact(it.discount);
          case 'gst':
            return `${moneyNumber(it.gstRate)}`;
          case 'amount':
            return formatInrExact(it.amount);
          default:
            return '';
        }
      });
      const h = heights[i];
      if (y + h > itemsBottom) {
        doc.addPage();
        y = 40;
      }
      if (i % 2 === 1) doc.rect(40, y, W, h).fill(BRAND.soft).fillColor(BRAND.navy);
      x = 40;
      vals.forEach((v, ci) => {
        const clamp = oneLine && cols[ci].key === 'item' ? { height: fontSize + 2, ellipsis: true } : {};
        doc.fillColor(BRAND.navy).text(v, x + 4, y + pad / 2, { width: cols[ci].w - 8, align: cols[ci].a, ...clamp });
        x += cols[ci].w;
      });
      y += h;
    });
    doc.moveTo(40, y).lineTo(40 + W, y).lineWidth(0.75).strokeColor(BRAND.blue).stroke();

    const footerTop = doc.page.height - 70;
    const showBank = !!(bill.showBankDetails ?? snap.showBankDetails) && !!snap.bank;
    const bank = snap.bank;
    const bankGstin = (snap.branch?.gstin || snap.company?.gstin || '').trim();
    const totalsWidth = 220;
    const totalsX = 40 + W - totalsWidth;
    const bankWidth = showBank ? W - totalsWidth - 12 : 0;
    const blockTop = y + 10;

    // Totals (right)
    let totalsY = blockTop;
    const totalRow = (label: string, value: string, bold = false, color = BRAND.navy) => {
      doc.font(bold ? 'Times-Bold' : 'Times-Roman').fontSize(bold ? 11 : 9.5).fillColor(BRAND.slate).text(label, totalsX, totalsY, { width: 120 });
      doc.fillColor(color).text(value, totalsX + 120, totalsY, { width: 100, align: 'right' });
      totalsY += bold ? 18 : 15;
    };
    totalRow('Subtotal', `Rs. ${formatInrExact(bill.subtotal)}`);
    if (moneyNumber(bill.discount) > 0) totalRow(spec.discountLabel, `- Rs. ${formatInrExact(bill.discount)}`);
    totalRow('Taxable amount', `Rs. ${formatInrExact(bill.taxableAmount)}`);
    if (bill.applyGst) {
      if (bill.isInterState) totalRow('IGST', `Rs. ${formatInrExact(bill.igst)}`);
      else {
        totalRow('CGST', `Rs. ${formatInrExact(bill.cgst)}`);
        totalRow('SGST', `Rs. ${formatInrExact(bill.sgst)}`);
      }
    }
    doc.moveTo(totalsX, totalsY).lineTo(40 + W, totalsY).lineWidth(1).strokeColor(BRAND.green).stroke();
    totalsY += 6;
    if (moneyNumber(bill.roundOff) > 0) totalRow('Round off', `+ Rs. ${formatInrExact(bill.roundOff)}`);
    totalRow('Grand Total', `Rs. ${formatInr(bill.grandTotal)}`, true, BRAND.blue);
    if (spec.payment) {
      totalRow('Amount paid', `Rs. ${formatInr(spec.payment.amountPaid)}`);
      totalRow('Balance due', `Rs. ${formatInr(spec.payment.balanceDue)}`, true, moneyNumber(spec.payment.balanceDue) > 0 ? '#C2410C' : BRAND.green);
    }

    // Bank details (left of totals): QR + labeled fields
    let bankY = blockTop;
    if (showBank && bank && (bank.bankName || bank.accountNumber || bank.upiId || bank.ifsc)) {
      doc.font('Times-Bold').fontSize(9).fillColor(BRAND.blue).text('Bank Details', 40, bankY);
      bankY = doc.y + 4;
      const qrSize = upiQr ? 70 : 0;
      if (upiQr) doc.image(upiQr, 40, bankY, { width: qrSize, height: qrSize });
      const textX = 40 + (upiQr ? qrSize + 10 : 0);
      const textW = Math.max(80, bankWidth - (upiQr ? qrSize + 10 : 0));
      const bankRows = [
        ['Bank Name', bank.bankName],
        ['Account Name', bank.accountName],
        ['Account Number', bank.accountNumber],
        ['IFSC Code', bank.ifsc],
        ['Branch Name', bank.branch],
        ['UPI ID', bank.upiId ? `${bank.upiId}${bank.upiPayeeName ? ` (${bank.upiPayeeName})` : ''}` : ''],
        ['GSTIN', bankGstin],
      ].filter(([, v]) => !!v);
      let ty = bankY;
      for (const [label, value] of bankRows) {
        doc.font('Times-Roman').fontSize(8).fillColor(BRAND.blue).text(`${label}: ${value}`, textX, ty, { width: textW });
        ty = doc.y + 1;
      }
      bankY = Math.max(ty, upiQr ? bankY + qrSize : ty);
    }

    if (spec.badge) {
      const color = spec.badge.good ? BRAND.green : '#C2410C';
      const badgeY = Math.max(totalsY, bankY) + 4;
      if (badgeY + 26 < footerTop) {
        doc.roundedRect(totalsX, badgeY, 120, 22, 5).lineWidth(1.2).strokeColor(color).stroke();
        doc.font('Times-Bold').fontSize(10).fillColor(color).text(spec.badge.label, totalsX, badgeY + 6, { width: 120, align: 'center' });
        totalsY = badgeY + 26;
      }
    }

    y = Math.max(totalsY, bankY) + 10;
    doc.moveTo(40, y).lineTo(40 + W, y).lineWidth(0.5).strokeColor(BRAND.line).stroke();

    const section = (title: string, text: string) => {
      y += 8;
      doc.font('Times-Bold').fontSize(9).fillColor(BRAND.blue).text(title, 40, y);
      const textTop = doc.y + 2;
      const room = footerTop - 8 - textTop;
      if (room > 10) doc.font('Times-Roman').fillColor(BRAND.blue).text(text, 40, textTop, { width: W, height: room, ellipsis: true });
      y = doc.y;
    };
    for (const s of spec.extraSections ?? []) section(s.title, s.text);
    if (spec.notes) section('Notes', spec.notes);
    if (spec.terms) section('Terms & conditions', spec.terms);

    // Footer — system-generated notice
    doc.page.margins.bottom = 0;
    doc.moveTo(40, footerTop).lineTo(40 + W, footerTop).lineWidth(0.5).strokeColor(BRAND.line).stroke();
    doc.font('Helvetica-Oblique').fontSize(9).fillColor(BRAND.green).text(company.tagline || 'Cool Comfort Care', 40, footerTop + 8, { width: W, align: 'center' });
    doc.font('Times-Roman').fontSize(8).fillColor(BRAND.blue).text(spec.footerNote || 'This is a system-generated document and does not require a signature.', 40, footerTop + 22, { width: W, align: 'center' });

    doc.end();
    return done;
  }

  toCsv(rows: Record<string, unknown>[], columns: ExportColumn[]): Buffer {
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
      // Neutralize spreadsheet formula injection.
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const lines = [columns.map((c) => esc(c.header)).join(','), ...rows.map((r) => columns.map((c) => esc(r[c.key])).join(','))];
    return Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
  }

  async toXlsx(title: string, rows: Record<string, unknown>[], columns: ExportColumn[]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Local Air Solutions';
    const ws = wb.addWorksheet(title.slice(0, 31));
    ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? Math.max(12, c.header.length + 4) }));
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0048A8' } };
    rows.forEach((r) => ws.addRow(r));
    columns.forEach((c, i) => {
      if (c.money) ws.getColumn(i + 1).numFmt = '#,##0.00';
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  toPdfTable(title: string, subtitle: string, rows: Record<string, unknown>[], columns: ExportColumn[]): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', layout: columns.length > 6 ? 'landscape' : 'portrait', margin: 36 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
    const W = doc.page.width - 72;
    const logo = this.logoPath();
    if (logo) doc.image(logo, 36, 24, { fit: [200, 60] });
    doc.font('Times-Bold').fontSize(16).fillColor(BRAND.blue).text(title, 36, 32, { width: W, align: 'right' });
    doc.font('Times-Roman').fontSize(9).fillColor(BRAND.blue).text(subtitle, { width: W, align: 'right' });
    let y = 86;
    const cw = W / columns.length;
    const header = () => {
      doc.rect(36, y, W, 20).fill(BRAND.blue);
      columns.forEach((c, i) => doc.font('Times-Bold').fontSize(8).fillColor('#FFFFFF').text(c.header, 36 + i * cw + 4, y + 6, { width: cw - 8, align: c.money ? 'right' : 'left' }));
      y += 20;
    };
    header();
    rows.forEach((r, ri) => {
      if (y > doc.page.height - 50) {
        doc.addPage();
        y = 36;
        header();
      }
      if (ri % 2 === 1) doc.rect(36, y, W, 18).fill(BRAND.soft);
      columns.forEach((c, i) => {
        const v = r[c.key];
        const s = c.money ? formatInrExact(Number(v ?? 0)) : v === null || v === undefined ? '' : String(v);
        doc.font('Times-Roman').fontSize(8).fillColor(BRAND.navy).text(s, 36 + i * cw + 4, y + 5, { width: cw - 8, align: c.money ? 'right' : 'left', lineBreak: false, ellipsis: true });
      });
      y += 18;
    });
    if (!rows.length) doc.font('Times-Roman').fontSize(10).fillColor(BRAND.slate).text('No data for the selected filters.', 36, y + 10);
    doc.end();
    return done;
  }
}
