/**
 * Quotation / estimate API calls.
 */

import { API } from '@/constants/api';
import type { InvoiceTotals, QueryParams, Quotation, ShareLink } from '@/types';
import { http } from './apiClient';

export const quotationService = {
  list: (params?: QueryParams) => http.page<Quotation>(API.QUOTATIONS, params),
  get: (id: number) => http.get<Quotation>(API.QUOTATION(id)),
  preview: (body: unknown) => http.post<InvoiceTotals>(API.QUOTATION_PREVIEW, body),
  create: (body: unknown) => http.post<Quotation>(API.QUOTATIONS, body),
  update: (id: number, body: unknown) => http.patch<Quotation>(API.QUOTATION(id), body),
  setStatus: (id: number, status: string) => http.post<Quotation>(API.QUOTATION_STATUS(id), { status }),
  convert: (id: number) => http.post<Quotation>(API.QUOTATION_CONVERT(id)),
  remove: (id: number) => http.del(API.QUOTATION(id)),
  pdf: (id: number) => http.blob(API.QUOTATION_PDF(id)),
  share: (id: number) => http.post<ShareLink & { pdfUrl?: string }>(API.QUOTATION_SHARE(id)),
};
