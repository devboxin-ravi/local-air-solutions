/**
 * Suppliers, purchases, supplier payments and quotations — route definitions only.
 */

import { Router } from 'express';
import * as pur from '../../controllers/purchaseController';
import * as quo from '../../controllers/quotationController';
import { authenticate, requireAnyPermission, requirePermission, requireUserType } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { perm, SharedLinks } from '../../constants';
import { idParams } from '../../validations/common';
import {
  purchaseCreateSchema,
  purchaseListQuery,
  purchasePreviewSchema,
  quotationCreateSchema,
  quotationListQuery,
  quotationPreviewSchema,
  quotationStatusSchema,
  quotationUpdateSchema,
  reasonSchema,
  supplierAdjustmentSchema,
  supplierLedgerQuery,
  supplierListQuery,
  supplierPaymentListQuery,
  supplierPaymentSchema,
  supplierSchema,
  supplierUpdateSchema,
} from '../../validations/purchase';

const r = Router();
const admin = requireUserType('ADMIN');

// ─── Suppliers (also listed by whoever enters purchases or pays suppliers) ───
r.get('/suppliers', authenticate, admin, requireAnyPermission(perm('suppliers', 'view'), perm('purchases', 'create'), perm('purchases', 'manage')), validate({ query: supplierListQuery }), pur.listSuppliers);
r.post('/suppliers', authenticate, admin, requirePermission(perm('suppliers', 'create')), validate({ body: supplierSchema }), pur.createSupplier);
r.post('/suppliers/ledger/adjustments', authenticate, admin, requirePermission(perm('suppliers', 'edit')), validate({ body: supplierAdjustmentSchema }), pur.adjustSupplierLedger);
r.get('/suppliers/:id', authenticate, admin, requirePermission(perm('suppliers', 'view')), validate({ params: idParams }), pur.getSupplier);
r.patch('/suppliers/:id', authenticate, admin, requirePermission(perm('suppliers', 'edit')), validate({ params: idParams, body: supplierUpdateSchema }), pur.updateSupplier);
r.delete('/suppliers/:id', authenticate, admin, requirePermission(perm('suppliers', 'delete')), validate({ params: idParams }), pur.deleteSupplier);
r.get('/suppliers/:id/ledger', authenticate, admin, requirePermission(perm('suppliers', 'view')), validate({ params: idParams, query: supplierLedgerQuery }), pur.supplierLedger);

// ─── Purchases (supplier bills: stock in, amount owed) ───
r.get('/purchases', authenticate, admin, requirePermission(perm('purchases', 'view')), validate({ query: purchaseListQuery }), pur.listPurchases);
r.post('/purchases/preview', authenticate, admin, requirePermission(perm('purchases', 'create')), validate({ body: purchasePreviewSchema }), pur.previewPurchase);
r.post('/purchases', authenticate, admin, requirePermission(perm('purchases', 'create')), validate({ body: purchaseCreateSchema }), pur.createPurchase);
r.get('/purchases/:id', authenticate, admin, requirePermission(perm('purchases', 'view')), validate({ params: idParams }), pur.getPurchase);
r.post('/purchases/:id/cancel', authenticate, admin, requirePermission(perm('purchases', 'delete')), validate({ params: idParams, body: reasonSchema }), pur.cancelPurchase);

// ─── Payments to suppliers ───
r.get('/supplier-payments', authenticate, admin, requireAnyPermission(perm('purchases', 'view'), perm('suppliers', 'view')), validate({ query: supplierPaymentListQuery }), pur.listSupplierPayments);
r.post('/supplier-payments', authenticate, admin, requirePermission(perm('purchases', 'manage')), validate({ body: supplierPaymentSchema }), pur.recordSupplierPayment);
r.post('/supplier-payments/:id/cancel', authenticate, admin, requirePermission(perm('purchases', 'manage')), validate({ params: idParams, body: reasonSchema }), pur.cancelSupplierPayment);

// ─── Quotations / estimates ───
r.get('/quotations', authenticate, admin, requirePermission(perm('quotations', 'view')), validate({ query: quotationListQuery }), quo.listQuotations);
r.post('/quotations/preview', authenticate, admin, requireAnyPermission(perm('quotations', 'create'), perm('quotations', 'edit')), validate({ body: quotationPreviewSchema }), quo.previewQuotation);
r.post('/quotations', authenticate, admin, requirePermission(perm('quotations', 'create')), validate({ body: quotationCreateSchema }), quo.createQuotation);
// Public: the signed token is the authorisation (see SharedLinks / ShareService.publicQuotationPdf).
r.get(SharedLinks.QUOTATION_PDF_ROUTE, quo.publicQuotationPdf);
r.get('/quotations/:id', authenticate, admin, requirePermission(perm('quotations', 'view')), validate({ params: idParams }), quo.getQuotation);
r.patch('/quotations/:id', authenticate, admin, requirePermission(perm('quotations', 'edit')), validate({ params: idParams, body: quotationUpdateSchema }), quo.updateQuotation);
r.delete('/quotations/:id', authenticate, admin, requirePermission(perm('quotations', 'delete')), validate({ params: idParams }), quo.deleteQuotation);
r.post('/quotations/:id/status', authenticate, admin, requirePermission(perm('quotations', 'edit')), validate({ params: idParams, body: quotationStatusSchema }), quo.setQuotationStatus);
r.post('/quotations/:id/convert', authenticate, admin, requirePermission(perm('quotations', 'edit')), requirePermission(perm('invoices', 'create')), validate({ params: idParams }), quo.convertQuotation);
r.get('/quotations/:id/pdf', authenticate, admin, requirePermission(perm('quotations', 'view')), validate({ params: idParams }), quo.quotationPdf);
r.post('/quotations/:id/share', authenticate, admin, requirePermission(perm('quotations', 'view')), validate({ params: idParams }), quo.shareQuotation);

export { r as purchaseRoutes };
