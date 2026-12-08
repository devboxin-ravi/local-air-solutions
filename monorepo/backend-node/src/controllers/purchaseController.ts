/**
 * Supplier, purchase and supplier-payment controllers — HTTP only.
 */

import { services } from '../dependencies/dependencies';
import { actorOf, asyncHandler, idParam, metaOf, sendCreated, sendNoContent, sendOk, sendPage } from '../utils/http';

// ─── Suppliers ───
export const listSuppliers = asyncHandler(async (req, res) => {
  sendPage(res, await services().suppliers.list(req.query as never));
});
export const getSupplier = asyncHandler(async (req, res) => {
  sendOk(res, await services().suppliers.get(idParam(req)));
});
export const createSupplier = asyncHandler(async (req, res) => {
  sendCreated(res, await services().suppliers.create(actorOf(req), req.body, metaOf(req)));
});
export const updateSupplier = asyncHandler(async (req, res) => {
  sendOk(res, await services().suppliers.update(actorOf(req), idParam(req), req.body, metaOf(req)));
});
export const deleteSupplier = asyncHandler(async (req, res) => {
  await services().suppliers.remove(actorOf(req), idParam(req), metaOf(req));
  sendNoContent(res);
});
export const supplierLedger = asyncHandler(async (req, res) => {
  sendOk(res, await services().suppliers.statement(idParam(req), req.query as never));
});
export const adjustSupplierLedger = asyncHandler(async (req, res) => {
  sendCreated(res, await services().suppliers.adjust(actorOf(req), req.body, metaOf(req)));
});

// ─── Purchases ───
export const listPurchases = asyncHandler(async (req, res) => {
  sendPage(res, await services().purchases.list(actorOf(req), req.query as never));
});
export const previewPurchase = asyncHandler(async (req, res) => {
  const { lines, ...opts } = req.body;
  sendOk(res, services().purchases.preview(lines, opts));
});
export const getPurchase = asyncHandler(async (req, res) => {
  sendOk(res, await services().purchases.get(actorOf(req), idParam(req)));
});
export const createPurchase = asyncHandler(async (req, res) => {
  sendCreated(res, await services().purchases.create(actorOf(req), req.body, metaOf(req)));
});
export const cancelPurchase = asyncHandler(async (req, res) => {
  sendOk(res, await services().purchases.cancel(actorOf(req), idParam(req), req.body.reason, metaOf(req)));
});

// ─── Supplier payments ───
export const listSupplierPayments = asyncHandler(async (req, res) => {
  sendPage(res, await services().purchases.listPayments(actorOf(req), req.query as never));
});
export const recordSupplierPayment = asyncHandler(async (req, res) => {
  sendCreated(res, await services().purchases.recordPayment(actorOf(req), req.body, metaOf(req)));
});
export const cancelSupplierPayment = asyncHandler(async (req, res) => {
  sendOk(res, await services().purchases.cancelPayment(actorOf(req), idParam(req), req.body.reason, metaOf(req)));
});
