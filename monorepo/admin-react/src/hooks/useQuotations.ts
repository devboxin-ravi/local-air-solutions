/**
 * Quotations / estimates: queries and actions for pages (PDF, print, WhatsApp, convert to invoice).
 */

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { quotationService } from '@/services/quotationService';
import { INVOICE_SHARE } from '@/constants/ui';
import { downloadBlob, printPdfBlob, sharePdfOnWhatsApp, toYmd } from '@/lib/utils';
import type { QueryParams } from '@/types';
import { errorMessage, useAction } from './useApi';

/** Converting issues an invoice, posts the ledger and deducts stock. */
const QUOTATION_KEYS = [['quotations'], ['quotation'], ['invoices'], ['invoice'], ['ledger'], ['outstanding'], ['stock-items'], ['dashboard'], ['finance']];

export const useQuotationList = (params: QueryParams) =>
  useQuery({ queryKey: ['quotations', params], queryFn: () => quotationService.list(params), placeholderData: keepPreviousData });
export const useQuotation = (id?: number) => useQuery({ queryKey: ['quotation', id], queryFn: () => quotationService.get(id as number), enabled: !!id });
export const useQuotationPreview = (body: unknown, enabled: boolean) =>
  useQuery({ queryKey: ['quotation-preview', body], queryFn: () => quotationService.preview(body), enabled, placeholderData: keepPreviousData });

/** Quotation is past its validity date and still waiting for an answer. */
export const isQuotationExpired = (q: { status: string; validUntil: string }, today = toYmd(new Date())) =>
  (q.status === 'DRAFT' || q.status === 'SENT') && q.validUntil.slice(0, 10) < today;

export function useQuotationActions() {
  return {
    create: useAction((body: unknown) => quotationService.create(body), { success: (q) => `Quotation ${q.quotationNumber} created`, invalidate: QUOTATION_KEYS }),
    update: useAction((v: { id: number; body: unknown }) => quotationService.update(v.id, v.body), { success: 'Quotation saved', invalidate: QUOTATION_KEYS }),
    setStatus: useAction((v: { id: number; status: string }) => quotationService.setStatus(v.id, v.status), { success: 'Status updated', invalidate: QUOTATION_KEYS }),
    convert: useAction((id: number) => quotationService.convert(id), { success: (q) => `Invoice ${q.invoice?.invoiceNumber ?? ''} issued`, invalidate: QUOTATION_KEYS }),
    remove: useAction((id: number) => quotationService.remove(id), { success: 'Quotation deleted', invalidate: QUOTATION_KEYS }),
    downloadPdf: async (id: number, quotationNumber: string, print = false) => {
      try {
        const blob = await quotationService.pdf(id);
        if (print) printPdfBlob(blob, INVOICE_SHARE.PRINT_CLEANUP_MS);
        else downloadBlob(blob, `${quotationNumber}.pdf`);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    },
    /** WhatsApp with the PDF attached (or downloaded + chat opened); a draft becomes "sent". */
    whatsapp: useAction(
      async (v: { id: number; quotationNumber: string }) => {
        // Fetch both at once so the share sheet still opens inside the click's user-activation window.
        const [link, blob] = await Promise.all([quotationService.share(v.id), quotationService.pdf(v.id)]);
        const fileName = `${v.quotationNumber}.pdf`;
        if ((await sharePdfOnWhatsApp(blob, fileName, INVOICE_SHARE.PDF_MIME, link)) === 'downloaded') toast.info(INVOICE_SHARE.ATTACH_HINT(fileName));
      },
      { invalidate: QUOTATION_KEYS },
    ),
  };
}
