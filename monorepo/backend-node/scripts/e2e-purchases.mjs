// End-to-end API test of suppliers, purchases (stock in), supplier payments, sundry debtors/creditors
// and quotations (create → share → accept → convert to invoice).
// Requires: running API on a seeded + demo database (npm run db:seed && npm run db:seed:demo).
// It creates records: run it on a test database.
// Usage: API_URL=http://localhost:8000/api/v1 ADMIN_PASSWORD=... node scripts/e2e-purchases.mjs
const BASE = process.env.API_URL ?? 'http://localhost:8000/api/v1';
let fails = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!cond) fails++;
};

async function call(method, path, token, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const buf = Buffer.from(await res.arrayBuffer());
  let json;
  try {
    json = JSON.parse(buf.toString('utf8'));
  } catch {
    json = null;
  }
  return { status: res.status, json, headers: res.headers, buf };
}
const err = (r) => r.json?.error?.message ?? '';
const istToday = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const stamp = String(Date.now()).slice(-6);

// ─── Auth ───
let r = await call('POST', '/auth/admin/login', null, { identifier: 'admin@localairsolutions.in', password: process.env.ADMIN_PASSWORD ?? 'ChangeMe@123' });
ok(r.status === 200, 'admin login');
const admin = r.json.data.tokens.accessToken;
r = await call('POST', '/auth/admin/login', null, { identifier: 'manager', password: 'Demo@1234' });
const manager = r.json.data.tokens.accessToken;
r = await call('POST', '/auth/login', null, { identifier: 'customer@demo.local', password: 'Demo@1234' });
const custTok = r.json.data.tokens.accessToken;
ok(!!manager && !!custTok, 'manager and customer logins');

r = await call('GET', '/auth/me', admin);
ok(['suppliers.view', 'purchases.manage', 'quotations.edit'].every((p) => r.json.data.permissions?.includes(p) || r.json.data.isSuperAdmin), 'admin has the new permissions');
r = await call('GET', '/auth/me', manager);
const mgrPerms = r.json.data.permissions ?? [];
ok(mgrPerms.includes('purchases.create') && mgrPerms.includes('quotations.create') && !mgrPerms.includes('suppliers.delete'), 'branch manager: purchases + quotations, no supplier delete (migration grants)');

r = await call('GET', '/branches', admin);
const branch = r.json.data.find((b) => b.code === 'IDR-01') ?? r.json.data[0];

// ─── Supplier ───
r = await call('POST', '/suppliers', admin, { name: `Cool Parts ${stamp}`, mobile: '9876543210', gstin: '23ABCDE1234F1Z5', openingBalance: 500 });
ok(r.status === 201 && /^SUP\d{5}$/.test(r.json.data?.supplierCode) && r.json.data.balance === 500, `supplier with opening balance ₹500 (${r.json.data?.supplierCode} ${err(r)})`);
const supplier = r.json.data;
r = await call('POST', '/suppliers', admin, { name: 'Bad GST', gstin: '12345' });
ok(r.status === 422, 'invalid GSTIN rejected');

// ─── Stock item (opening 0) ───
r = await call('POST', '/stock-items', admin, { branchId: branch.id, code: `GAS${stamp}`, name: `R32 Gas Can ${stamp}`, unit: 'PCS', hsnCode: '2903', salePrice: 900, gstRate: 18, quantity: 0, lowStockLevel: 2 });
ok(r.status === 201 && r.json.data.quantity === 0, `stock item with no stock ${err(r)}`);
const item = r.json.data;

// ─── Purchase ───
const purchaseBody = {
  supplierId: supplier.id,
  branchId: branch.id,
  billNumber: `B-${stamp}`,
  billDate: istToday,
  applyGst: true,
  isInterState: false,
  discount: 0,
  lines: [
    { stockItemId: item.id, description: item.name, quantity: 10, rate: 100, gstRate: 18 },
    { description: 'Freight', quantity: 1, rate: 50, gstRate: 0 },
  ],
};
r = await call('POST', '/purchases/preview', admin, purchaseBody);
ok(r.status === 200 && r.json.data.grandTotal === 1230, `purchase preview ₹${r.json.data?.grandTotal}`);
r = await call('POST', '/purchases', admin, purchaseBody);
ok(r.status === 201 && /^PUR-\d{4}-\d{6}$/.test(r.json.data?.purchaseNumber) && Number(r.json.data.grandTotal) === 1230 && r.json.data.status === 'UNPAID', `purchase saved ${r.json.data?.purchaseNumber ?? err(r)}`);
const purchase = r.json.data;
ok(purchase.items.find((i) => i.stockItemId === item.id)?.hsnCode === '2903', 'HSN taken from the stock item');
r = await call('GET', `/stock-items?branchId=${branch.id}&search=${item.code}`, admin);
let stockRow = r.json.data.find((s) => s.id === item.id);
ok(stockRow?.quantity === 10 && Number(stockRow.purchasePrice) === 100, `stock increased to ${stockRow?.quantity}, purchase price ${stockRow?.purchasePrice}`);
r = await call('GET', `/suppliers/${supplier.id}`, admin);
ok(r.json.data.balance === 1730, `supplier owes ₹${r.json.data.balance} (500 opening + 1230 bill)`);
r = await call('POST', '/purchases', admin, purchaseBody);
ok(r.status === 409, 'same supplier bill number blocked');
r = await call('POST', '/purchases', admin, { ...purchaseBody, billNumber: null, billDate: addDays(istToday, 3) });
ok(r.status === 422, 'future bill date rejected');
r = await call('POST', '/purchases', admin, { ...purchaseBody, billNumber: null, lines: [{ stockItemId: 999999, description: 'Ghost', quantity: 1, rate: 1 }] });
ok(r.status === 422, `unknown stock item rejected (${err(r)})`);

// ─── Supplier payments ───
r = await call('POST', '/supplier-payments', admin, { supplierId: supplier.id, purchaseId: purchase.id, method: 'CASH', amount: 2000, paidAt: istToday });
ok(r.status === 422, `overpaying a bill rejected (${err(r)})`);
r = await call('POST', '/supplier-payments', admin, { supplierId: supplier.id, purchaseId: purchase.id, method: 'BANK_TRANSFER', amount: 1000, referenceNumber: 'NEFT123', paidAt: istToday });
ok(r.status === 201 && /^SPY-\d{4}-\d{6}$/.test(r.json.data?.paymentNumber), `payment recorded ${r.json.data?.paymentNumber ?? err(r)}`);
const pay1 = r.json.data;
r = await call('GET', `/purchases/${purchase.id}`, admin);
ok(r.json.data.status === 'PARTIALLY_PAID' && Number(r.json.data.balanceDue) === 230, `bill partially paid, ₹${r.json.data.balanceDue} due`);
r = await call('POST', `/purchases/${purchase.id}/cancel`, admin, { reason: 'Wrong entry' });
ok(r.status === 422, 'bill with payments cannot be cancelled');
r = await call('POST', '/supplier-payments', admin, { supplierId: supplier.id, method: 'CASH', amount: 200, paidAt: istToday });
ok(r.status === 201 && r.json.data.purchaseId === null, 'on-account payment');
r = await call('POST', '/supplier-payments', admin, { supplierId: supplier.id, method: 'RAZORPAY', amount: 10, paidAt: istToday });
ok(r.status === 422, 'gateway method refused for suppliers');
r = await call('GET', `/suppliers/${supplier.id}`, admin);
ok(r.json.data.balance === 530, `supplier balance ₹${r.json.data.balance} after ₹1200 paid`);

// ─── Sundry creditors / ledger ───
r = await call('GET', '/suppliers?payableOnly=true&pageSize=100', admin);
const cred = r.json.data?.find((s) => s.id === supplier.id);
ok(r.status === 200 && cred?.balance === 530 && r.json.meta.totalBalance >= 530, `sundry creditors list (total payable ₹${r.json.meta?.totalBalance})`);
r = await call('GET', `/suppliers/${supplier.id}/ledger`, admin);
ok(r.status === 200 && r.json.data.items.length === 4 && r.json.data.summary.balance === 530 && r.json.data.summary.totalCredit === 1730, `supplier ledger: ${r.json.data?.items.length} entries`);
r = await call('GET', '/supplier-payments?supplierId=' + supplier.id, admin);
ok(r.status === 200 && r.json.data.length === 2, 'supplier payments list');

r = await call('POST', `/supplier-payments/${pay1.id}/cancel`, admin, { reason: 'Bounced cheque' });
ok(r.status === 200 && r.json.data.status === 'CANCELLED', 'payment cancelled');
r = await call('POST', `/supplier-payments/${pay1.id}/cancel`, admin, { reason: 'Again' });
ok(r.status === 422, 'payment cannot be cancelled twice');
r = await call('GET', `/purchases/${purchase.id}`, admin);
ok(r.json.data.status === 'UNPAID' && Number(r.json.data.balanceDue) === 1230, 'bill back to unpaid');
r = await call('GET', `/suppliers/${supplier.id}`, admin);
ok(r.json.data.balance === 1530, `supplier balance back to ₹${r.json.data.balance}`);

// ─── Selling part of the stock blocks cancelling the purchase ───
r = await call('GET', '/customers?search=9000000005', admin);
const demo = r.json.data[0];
ok(!!demo, 'demo customer found');
r = await call('POST', '/invoices', admin, { customerId: demo.id, branchId: branch.id, applyGst: true, isInterState: false, discount: 0, isFreeService: false, lines: [{ stockItemId: item.id, description: item.name, quantity: 4, rate: 900, gstRate: 18 }] });
ok(r.status === 201, `sold 4 from stock ${err(r)}`);
const soldInvoice = r.json.data;
r = await call('POST', `/purchases/${purchase.id}/cancel`, admin, { reason: 'Wrong entry' });
ok(r.status === 422 && /already used/.test(err(r)), `cancel blocked while stock is used (${err(r)})`);
r = await call('POST', `/invoices/${soldInvoice.id}/cancel`, admin, { reason: 'Test sale' });
ok(r.status === 200, 'sale invoice cancelled (stock back)');
r = await call('POST', `/purchases/${purchase.id}/cancel`, admin, { reason: 'Wrong entry' });
ok(r.status === 200 && r.json.data.status === 'CANCELLED', 'purchase cancelled');
r = await call('GET', `/stock-items?branchId=${branch.id}&search=${item.code}`, admin);
stockRow = r.json.data.find((s) => s.id === item.id);
ok(stockRow?.quantity === 0, `stock back to ${stockRow?.quantity}`);
r = await call('GET', `/suppliers/${supplier.id}`, admin);
ok(r.json.data.balance === 300, `supplier balance ₹${r.json.data.balance} after reversal`);
r = await call('POST', '/suppliers/ledger/adjustments', admin, { supplierId: supplier.id, entryType: 'ADJUSTMENT', direction: 'DEBIT', amount: 100, description: 'Rate difference settled' });
ok(r.status === 201 && Number(r.json.data.balanceAfter) === 200, 'supplier ledger adjustment');

// ─── Branch manager & permissions ───
r = await call('GET', '/purchases', manager);
ok(r.status === 200, 'manager lists purchases');
r = await call('DELETE', `/suppliers/${supplier.id}`, manager);
ok(r.status === 403, 'manager cannot delete a supplier');
r = await call('GET', '/quotations', custTok);
ok(r.status === 403, 'customer cannot list quotations');

// Stock for the quotation tests.
r = await call('POST', '/purchases', admin, { ...purchaseBody, billNumber: `B2-${stamp}`, lines: [{ stockItemId: item.id, description: item.name, quantity: 5, rate: 110, gstRate: 18 }] });
ok(r.status === 201, 'second purchase (5 in stock)');

// ─── Quotations ───
r = await call('GET', '/services?pageSize=50', null);
const svc = r.json.data.find((s) => s.code === 'AC-GEN-SVC') ?? r.json.data[0];
const qBody = {
  customerId: demo.id,
  branchId: branch.id,
  subject: 'AC gas refill and service',
  applyGst: true,
  isInterState: false,
  discount: 100,
  terms: '50% advance. Work within 3 days.',
  lines: [
    { serviceId: svc.id, description: svc.name, quantity: 2, rate: 500, gstRate: 18 },
    { stockItemId: item.id, description: item.name, quantity: 2, rate: 900, gstRate: 18 },
  ],
};
r = await call('POST', '/quotations/preview', admin, qBody);
const previewTotal = r.json.data?.grandTotal;
ok(r.status === 200 && previewTotal > 0, `quotation preview ₹${previewTotal}`);
r = await call('POST', '/quotations', admin, qBody);
ok(r.status === 201 && /^QTN-\d{4}-\d{6}$/.test(r.json.data?.quotationNumber) && r.json.data.status === 'DRAFT', `quotation created ${r.json.data?.quotationNumber ?? err(r)}`);
const quote = r.json.data;
ok(Number(quote.grandTotal) === previewTotal, 'saved total matches preview');
ok(quote.quotationDate.slice(0, 10) === istToday && quote.validUntil.slice(0, 10) === addDays(istToday, 15), `dated today, valid 15 days (${quote.validUntil.slice(0, 10)})`);
r = await call('GET', `/stock-items?branchId=${branch.id}&search=${item.code}`, admin);
ok(r.json.data.find((s) => s.id === item.id)?.quantity === 5, 'quotation does not touch stock');
r = await call('POST', '/quotations', admin, { ...qBody, quotationDate: istToday, validUntil: addDays(istToday, -1) });
ok(r.status === 422, 'valid-until before the date rejected');

r = await call('PATCH', `/quotations/${quote.id}`, admin, { ...qBody, lines: [{ ...qBody.lines[0], quantity: 3 }, qBody.lines[1]] });
ok(r.status === 200 && Number(r.json.data.grandTotal) > Number(quote.grandTotal) && r.json.data.items.length === 2, `quotation edited (₹${r.json.data?.grandTotal})`);
const edited = r.json.data;

r = await call('GET', `/quotations/${quote.id}/pdf`, admin);
ok(r.status === 200 && r.headers.get('content-type')?.includes('application/pdf') && r.buf.subarray(0, 4).toString() === '%PDF', `quotation PDF (${r.buf.length} bytes)`);

r = await call('POST', `/quotations/${quote.id}/share`, admin);
ok(r.status === 200 && r.json.data.url.startsWith('https://wa.me/') && r.json.data.pdfUrl, 'WhatsApp share link with PDF link');
const pdfUrl = new URL(r.json.data.pdfUrl);
const publicPath = pdfUrl.pathname.replace(/^\/api\/v1/, '');
r = await call('GET', publicPath, null);
ok(r.status === 200 && r.buf.subarray(0, 4).toString() === '%PDF', 'public quotation PDF opens without login');
r = await call('GET', publicPath.replace(/\/pdf$/, 'x/pdf'), null);
ok(r.status === 404, 'tampered PDF link refused');
r = await call('GET', `/quotations/${quote.id}`, admin);
ok(r.json.data.status === 'SENT', 'shared draft marked as sent');

r = await call('POST', `/quotations/${quote.id}/status`, admin, { status: 'ACCEPTED' });
ok(r.status === 200 && r.json.data.status === 'ACCEPTED', 'customer accepted');
r = await call('PATCH', `/quotations/${quote.id}`, admin, qBody);
ok(r.status === 422, 'accepted quotation cannot be edited');
r = await call('POST', `/quotations/${quote.id}/status`, admin, { status: 'CONVERTED' });
ok(r.status === 422, 'CONVERTED cannot be set by hand');

r = await call('GET', `/customers/${demo.id}/ledger`, admin);
const ledgerBefore = r.json.data.summary.balance;
r = await call('POST', `/quotations/${quote.id}/convert`, admin);
ok(r.status === 200 && r.json.data.status === 'CONVERTED' && r.json.data.invoice?.invoiceNumber, `converted to invoice ${r.json.data?.invoice?.invoiceNumber ?? err(r)}`);
const invoiceId = r.json.data.invoiceId;
r = await call('GET', `/invoices/${invoiceId}`, admin);
ok(r.status === 200 && Number(r.json.data.grandTotal) === Number(edited.grandTotal) && r.json.data.items.length === 2, `invoice total ₹${r.json.data.grandTotal} = quotation total`);
r = await call('GET', `/invoices/${invoiceId}/pdf`, admin);
ok(r.status === 200 && r.buf.subarray(0, 4).toString() === '%PDF', 'invoice PDF still renders');
r = await call('GET', `/stock-items?branchId=${branch.id}&search=${item.code}`, admin);
ok(r.json.data.find((s) => s.id === item.id)?.quantity === 3, 'converting deducted 2 from stock');
r = await call('GET', `/customers/${demo.id}/ledger`, admin);
ok(Math.abs(r.json.data.summary.balance - ledgerBefore - Number(edited.grandTotal)) < 0.01, 'invoice posted to the customer ledger');
r = await call('POST', `/quotations/${quote.id}/convert`, admin);
ok(r.status === 422, 'cannot convert twice');
r = await call('DELETE', `/quotations/${quote.id}`, admin);
ok(r.status === 422, 'converted quotation cannot be deleted');

// Short stock: converting fails cleanly and leaves the quotation as it was.
r = await call('POST', '/quotations', admin, { ...qBody, lines: [{ stockItemId: item.id, description: item.name, quantity: 50, rate: 900, gstRate: 18 }] });
const bigQuote = r.json.data;
r = await call('POST', `/quotations/${bigQuote.id}/convert`, admin);
ok(r.status === 422 && /Not enough stock/.test(err(r)), `short stock blocks conversion (${err(r)})`);
r = await call('GET', `/quotations/${bigQuote.id}`, admin);
ok(r.json.data.status === 'DRAFT' && !r.json.data.invoiceId, 'quotation unchanged after failed conversion');

r = await call('POST', `/quotations/${bigQuote.id}/status`, admin, { status: 'REJECTED' });
ok(r.status === 200, 'quotation rejected');
r = await call('POST', `/quotations/${bigQuote.id}/convert`, admin);
ok(r.status === 422, 'rejected quotation cannot be converted');
r = await call('DELETE', `/quotations/${bigQuote.id}`, admin);
ok(r.status === 204, 'rejected quotation deleted');
r = await call('GET', `/quotations?search=${quote.quotationNumber}`, manager);
ok(r.status === 200 && r.json.data.length === 1, 'manager finds the quotation by number');

// ─── Sundry debtors ───
r = await call('GET', '/ledger/outstanding?pageSize=5', admin);
ok(r.status === 200 && typeof r.json.meta.totalBalance === 'number' && r.json.meta.totalBalance > 0, `sundry debtors total ₹${r.json.meta?.totalBalance}`);

console.log(`\n${fails ? `${fails} FAILED` : 'ALL PASSED'}`);
process.exit(fails ? 1 : 0);
