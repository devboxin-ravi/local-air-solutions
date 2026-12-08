/**
 * Quotation / estimate controllers — HTTP only.
 */

import type { Response } from 'express';
import { services } from '../dependencies/dependencies';
import { actorOf, asyncHandler, idParam, metaOf, sendCreated, sendNoContent, sendOk, sendPage } from '../utils/http';

const sendPdf = (res: Response, fileName: string, pdf: Buffer, disposition: 'inline' | 'attachment') => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}.pdf"`);
  res.send(pdf);
};

export const listQuotations = asyncHandler(async (req, res) => {
  sendPage(res, await services().quotations.list(actorOf(req), req.query as never));
});
export const previewQuotation = asyncHandler(async (req, res) => {
  const { lines, ...opts } = req.body;
  sendOk(res, services().quotations.preview(lines, opts));
});
export const getQuotation = asyncHandler(async (req, res) => {
  sendOk(res, await services().quotations.get(actorOf(req), idParam(req)));
});
export const createQuotation = asyncHandler(async (req, res) => {
  sendCreated(res, await services().quotations.create(actorOf(req), req.body, metaOf(req)));
});
export const updateQuotation = asyncHandler(async (req, res) => {
  sendOk(res, await services().quotations.update(actorOf(req), idParam(req), req.body, metaOf(req)));
});
export const setQuotationStatus = asyncHandler(async (req, res) => {
  sendOk(res, await services().quotations.setStatus(actorOf(req), idParam(req), req.body.status, metaOf(req)));
});
export const convertQuotation = asyncHandler(async (req, res) => {
  sendOk(res, await services().quotations.convert(actorOf(req), idParam(req), metaOf(req)));
});
export const deleteQuotation = asyncHandler(async (req, res) => {
  await services().quotations.remove(actorOf(req), idParam(req), metaOf(req));
  sendNoContent(res);
});
export const quotationPdf = asyncHandler(async (req, res) => {
  const q = await services().quotations.get(actorOf(req), idParam(req));
  sendPdf(res, q.quotationNumber, await services().documents.quotationPdf(q), req.query.download === 'true' ? 'attachment' : 'inline');
});
/** WhatsApp message + public PDF link; a draft becomes "sent". */
export const shareQuotation = asyncHandler(async (req, res) => {
  sendOk(res, await services().share.whatsappQuotation(actorOf(req), idParam(req)));
});
/** Public (no login) quotation PDF behind a signed, expiring token — the link sent on WhatsApp. */
export const publicQuotationPdf = asyncHandler(async (req, res) => {
  const { quotationNumber, pdf } = await services().share.publicQuotationPdf(String(req.params.token));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  sendPdf(res, quotationNumber, pdf, 'inline');
});
