/**
 * Payments: manual (UPI/cash/bank) recording, customer UPI submissions, admin verification,
 * Razorpay orders + signature/webhook verification (idempotent), and refunds.
 * Only VERIFIED payments affect invoices and the ledger.
 */

import Razorpay from 'razorpay';
import { PaymentMethod, Prisma } from '@prisma/client';
import { config } from '../config';
import { AuditActions, ErrorCodes, ErrorMessages, NotificationEvents, NumberPrefixes, ReferenceTypes } from '../constants';
import { Razorpay as RazorpayConst } from '../constants/integrations';
import { FinanceRepository } from '../repositories/financeRepository';
import { BookingRepository } from '../repositories/bookingRepository';
import { CustomerRepository } from '../repositories/customerRepository';
import { AmcRepository } from '../repositories/amcRepository';
import { Db, nextSequence, runInTransaction } from '../repositories/db';
import type { AuthUser, RequestMeta } from '../models';
import { AppError, BusinessRuleError, ConflictError, ForbiddenError, IntegrationDisabledError, NotFoundError, ValidationError } from '../utils/errors';
import { StatusCodes } from '../constants/api';
import { ceilRupee, formatDocNumber, formatInr, hmacSha256Hex, moneyNumber, parseDateOnly, safeEqual, toPageMeta, toPageParams } from '../utils/helpers';
import { logger } from '../utils/logger';
import { assertBranchAccess, customerBranchWhere, resolveBranchScope } from './accessControl';
import { BookingService } from './bookingService';
import { AmcService } from './amcService';
import { InvoiceService } from './invoiceService';
import { LedgerService } from './ledgerService';
import { NotificationService } from './notificationService';
import { SettingsService, upiAccounts } from './settingsService';
import { CASH_IN_HAND } from '../constants/settings';
import { calculateInvoice } from './invoiceService';

/** Booking states in which the technician may take payment. */
const COLLECTABLE_STATUSES = ['IN_PROGRESS', 'COMPLETED'];

/** A customer pays online while booking, up to the moment the work starts; later the technician collects. */
const PREPAYABLE_STATUSES = ['PENDING_PAYMENT', 'PAYMENT_VERIFICATION', 'CONFIRMED', 'RESCHEDULED', 'ASSIGNED', 'ACCEPTED', 'ON_THE_WAY', 'ARRIVED'];
const ONLINE_METHODS: Array<PaymentMethod | null> = ['UPI_MANUAL', 'RAZORPAY'];
const CLOSED_STATUSES = ['CANCELLED', 'REJECTED'];

/** Reference kept on a rejected payment once the same one is submitted again. */
const rejectedReference = (reference: string, paymentNumber: string) => `${reference} (rejected ${paymentNumber})`;

/** The parts of a booking its bill is worked out from. */
interface BillableBooking {
  id: number;
  items: Array<{ serviceId: number; serviceName: string; quantity: number; unitPrice: Prisma.Decimal; gstRate: Prisma.Decimal }>;
}

type PaymentSource = 'CUSTOMER_APP' | 'TECHNICIAN_APP' | 'ADMIN_PANEL' | 'GATEWAY';

/** Where a payment was entered, from who entered it. Null when that is not known. */
export function paymentSource(method: PaymentMethod, creator?: { userType: string; staffProfile: { isTechnician: boolean } | null }): PaymentSource | null {
  if (method === 'RAZORPAY') return 'GATEWAY';
  if (!creator) return null;
  if (creator.userType === 'CUSTOMER') return 'CUSTOMER_APP';
  return creator.userType === 'STAFF' && creator.staffProfile?.isTechnician ? 'TECHNICIAN_APP' : 'ADMIN_PANEL';
}

interface PaymentTarget {
  customerId: number;
  invoiceId?: number | null;
  bookingId?: number | null;
  amcContractId?: number | null;
}

export class PaymentService {
  /** SDK client, rebuilt when the keys in effect change. */
  private razorpay: { keyId: string; keySecret: string; client: Razorpay } | null = null;

  constructor(
    private readonly repo: FinanceRepository,
    private readonly bookingsRepo: BookingRepository,
    private readonly customers: CustomerRepository,
    private readonly amcRepo: AmcRepository,
    private readonly invoices: InvoiceService,
    private readonly ledger: LedgerService,
    private readonly bookingService: BookingService,
    private readonly amc: AmcService,
    private readonly notifications: NotificationService,
    private readonly settings: SettingsService,
  ) {}

  /** Keys in effect (admin panel, else server .env) or a clear "not configured" error. */
  private async razorpayKeys() {
    const creds = await this.settings.razorpayCredentials();
    if (!creds) throw new IntegrationDisabledError(ErrorMessages.RAZORPAY_DISABLED);
    return creds;
  }

  private async gateway(): Promise<Razorpay> {
    const { keyId, keySecret } = await this.razorpayKeys();
    if (!this.razorpay || this.razorpay.keyId !== keyId || this.razorpay.keySecret !== keySecret) {
      this.razorpay = { keyId, keySecret, client: new Razorpay({ key_id: keyId, key_secret: keySecret }) };
    }
    return this.razorpay.client;
  }

  async list(actor: AuthUser, q: { page?: number; pageSize?: number; search?: string; branchId?: number; status?: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED' | 'REFUNDED' | 'FAILED'; method?: PaymentMethod; customerId?: number; from?: string; to?: string }) {
    const isCustomer = actor.userType === 'CUSTOMER';
    const branchId = isCustomer ? undefined : resolveBranchScope(actor, q.branchId);
    const p = toPageParams(q.page, q.pageSize);
    const where: Prisma.PaymentWhereInput = {
      ...(isCustomer ? { customerId: actor.customerId ?? -1 } : q.customerId ? { customerId: q.customerId } : {}),
      ...(branchId ? { customer: customerBranchWhere(branchId) } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.method ? { method: q.method } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: parseDateOnly(q.from) } : {}), ...(q.to ? { lte: new Date(`${q.to}T23:59:59.999Z`) } : {}) } } : {}),
      ...(q.search ? { OR: [{ paymentNumber: { contains: q.search } }, { referenceNumber: { contains: q.search } }, { customer: { fullName: { contains: q.search } } }] } : {}),
    };
    const { items, total } = await this.repo.listPayments(where, p.skip, p.take);
    return { items: isCustomer ? items : await this.withCollection(items), meta: toPageMeta(p, total) };
  }

  /** Adds who collected each payment and where it was entered (customer app, technician app, admin panel, gateway). */
  private async withCollection<T extends { method: PaymentMethod; createdById: number | null; receivedBy: string | null; customer: { fullName: string } }>(payments: T[]) {
    const ids = [...new Set(payments.flatMap((p) => (p.createdById ? [p.createdById] : [])))];
    const creators = new Map((ids.length ? await this.repo.findPaymentCreators(ids) : []).map((u) => [u.id, u]));
    return payments.map((p) => {
      const creator = p.createdById ? creators.get(p.createdById) : undefined;
      const collectionSource = paymentSource(p.method, creator);
      // Paid by the customer directly unless they named who took the money.
      const self = collectionSource === 'CUSTOMER_APP' || collectionSource === 'GATEWAY' ? p.customer.fullName : null;
      return { ...p, collectionSource, collectedBy: p.receivedBy ?? self ?? creator?.name ?? null };
    });
  }

  async get(actor: AuthUser, id: number) {
    const pmt = await this.repo.findPayment(id);
    if (!pmt) throw new NotFoundError('Payment');
    if (actor.userType === 'CUSTOMER' && pmt.customerId !== actor.customerId) throw new NotFoundError('Payment');
    if (actor.userType !== 'CUSTOMER') {
      const c = await this.customers.findById(pmt.customerId);
      if (c?.branchId) assertBranchAccess(actor, c.branchId);
    }
    return pmt;
  }

  /** UPI accounts staff can pick from when recording where money arrived. */
  async receivingAccounts() {
    const { accounts, defaultAccount } = upiAccounts(await this.settings.payment());
    return { accounts, defaultAccount: defaultAccount?.key ?? null };
  }

  /**
   * Where the money went and what it cost the company. The charge never changes the amount the
   * customer pays; it is only recorded.
   */
  private async receipt(method: PaymentMethod, amount: number, account?: number) {
    const cfg = await this.settings.payment();
    const { accounts, defaultAccount } = upiAccounts(cfg);
    const chosen = account ? accounts.find((a) => a.key === account) : defaultAccount;
    if (account && !chosen) throw new ValidationError('That UPI account is not configured');
    const toBank = method === 'UPI_MANUAL' || method === 'BANK_TRANSFER';
    const percent = Number(method === 'UPI_MANUAL' ? cfg.upiChargePercent : method === 'RAZORPAY' ? cfg.razorpayChargePercent : 0) || 0;
    return {
      receivingAccount: method === 'RAZORPAY' ? 'Razorpay' : toBank && chosen ? `${chosen.label} · ${chosen.upiId}` : null,
      chargePercent: percent,
      chargeAmount: moneyNumber(Math.round(amount * percent) / 100),
    };
  }

  // ─── Technician: pay after service ───
  private async ownJob(actor: AuthUser, bookingId: number) {
    const b = await this.bookingsRepo.findById(bookingId);
    const current = b?.assignments.find((a) => a.isCurrent);
    if (!b || !current || !actor.staffId || current.staffId !== actor.staffId) throw new ForbiddenError(ErrorMessages.JOB_NOT_YOURS);
    return b;
  }

  /** Total of a booking's bill before it is issued: its draft (which may have been edited, e.g. GST removed), else its services with GST. */
  private async billTotal(booking: BillableBooking, db?: Db) {
    const draft = await this.repo.findDraftForBooking(booking.id, db);
    if (draft) return moneyNumber(draft.grandTotal);
    const gst = await this.settings.gst(db);
    return calculateInvoice(
      booking.items.map((i) => ({ serviceId: i.serviceId, description: i.serviceName, quantity: i.quantity, rate: moneyNumber(i.unitPrice), gstRate: moneyNumber(i.gstRate) })),
      { applyGst: gst.enabled, isInterState: false, discount: 0, isFreeService: false },
    ).grandTotal;
  }

  /**
   * What is still to be collected for a booking. Uses the invoice balance once it exists, otherwise the
   * bill the booking's services would produce (GST included). Unverified collections are subtracted.
   */
  private async outstandingForBooking(booking: BillableBooking, db?: Db) {
    const invoice = await this.repo.findActiveInvoiceForBooking(booking.id, db);
    let due: number;
    if (invoice) due = moneyNumber(invoice.balanceDue);
    else {
      due = (await this.billTotal(booking, db)) - (await this.repo.sumVerifiedForBooking(booking.id, db));
    }
    const pending = moneyNumber((await (invoice ? this.repo.sumPendingForInvoice(invoice, db) : this.repo.sumPendingForBooking(booking.id, db)))._sum.amount ?? 0);
    return { invoice, pending, due: Math.max(0, ceilRupee(due - pending)) };
  }

  /** Booking tracking for the customer, with what they can still pay (GST included). */
  async bookingTracking(actor: AuthUser, bookingId: number) {
    const tracking = await this.bookingService.tracking(actor, bookingId);
    const booking = CLOSED_STATUSES.includes(tracking.status) ? null : await this.bookingsRepo.findPlain(bookingId);
    return { ...tracking, amountDue: booking ? (await this.outstandingForBooking(booking)).due : 0 };
  }

  async jobPaymentInfo(actor: AuthUser, bookingId: number) {
    const booking = await this.ownJob(actor, bookingId);
    const cfg = await this.settings.payment();
    const { invoice, pending, due } = await this.outstandingForBooking(booking);
    const upi = upiAccounts(cfg);
    return {
      bookingNumber: booking.bookingNumber,
      invoiceNumber: invoice?.invoiceNumber ?? null,
      amountDue: due,
      pendingVerification: pending,
      payments: (await this.repo.listPaymentsForBooking(bookingId)).map((p) => ({
        id: p.id,
        paymentNumber: p.paymentNumber,
        method: p.method,
        amount: moneyNumber(p.amount),
        status: p.status,
        rejectionReason: p.status === 'REJECTED' ? p.verificationNote : null,
        // Paid in the customer app (while booking), not collected on the job.
        byCustomer: p.method === 'RAZORPAY' || (p.createdById !== null && p.createdById === booking.customer.userId),
      })),
      canCollect: COLLECTABLE_STATUSES.includes(booking.status) && due > 0,
      upiEnabled: cfg.upiEnabled && upi.accounts.length > 0,
      cashEnabled: cfg.cashEnabled,
      accounts: cfg.upiEnabled ? upi.accounts : [],
      defaultAccount: upi.defaultAccount?.key ?? null,
    };
  }

  /** The technician's entry stays pending until an admin verifies it. The amount is computed here. */
  async collectOnJob(actor: AuthUser, bookingId: number, input: { method: 'UPI_MANUAL' | 'CASH'; account?: number; amount?: number; referenceNumber?: string | null }, proofPath: string | null, idempotencyKey: string | undefined, meta: RequestMeta) {
    const booking = await this.ownJob(actor, bookingId);
    if (idempotencyKey) {
      const existing = await this.earlierSubmission(actor, idempotencyKey);
      if (existing) return existing;
    }
    if (!COLLECTABLE_STATUSES.includes(booking.status)) throw new BusinessRuleError('Payment can be collected once the work has started.');
    const cfg = await this.settings.payment();
    if (input.method === 'UPI_MANUAL' ? !cfg.upiEnabled : !cfg.cashEnabled) throw new BusinessRuleError('This payment method is currently disabled.');
    const reference = input.method === 'UPI_MANUAL' ? input.referenceNumber ?? null : null;
    if (reference && (await this.repo.findPaymentByReference(input.method, reference))) throw new ConflictError(ErrorMessages.DUPLICATE_PAYMENT_REFERENCE);

    const pmt = await runInTransaction(async (tx) => {
      await this.repo.lockBooking(booking.id, tx);
      const { invoice, due } = await this.outstandingForBooking(booking, tx);
      if (due <= 0) throw new BusinessRuleError('Nothing is due on this job.');
      // Extra work or another payment may have changed the bill after the technician saw it.
      if (input.amount !== undefined && input.amount !== due) throw new BusinessRuleError(ErrorMessages.PAYMENT_AMOUNT_CHANGED);
      await this.releaseReference(input.method, reference, tx);
      const created = await this.repo.createPayment(
        {
          paymentNumber: await this.newPaymentNumber(tx),
          customerId: booking.customerId,
          bookingId: booking.id,
          invoiceId: invoice?.id ?? null,
          method: input.method,
          amount: due,
          referenceNumber: reference,
          proofPath,
          idempotencyKey: idempotencyKey ?? null,
          createdById: actor.id,
          receivedBy: actor.name,
          verificationNote: `Collected by ${actor.name}`,
          ...(await this.receipt(input.method, due, input.method === 'UPI_MANUAL' ? input.account : undefined)),
        },
        tx,
      );
      await this.repo.setBookingPaymentStatus(booking.id, 'PENDING_VERIFICATION', tx);
      return created;
    });
    await this.settings.audit(actor, AuditActions.CREATE, 'payment', pmt.id, null, { ...input, collectedOnJob: booking.id }, meta);
    return this.repo.findPayment(pmt.id);
  }

  /** Ensures the referenced invoice/booking/AMC belongs to the customer. */
  private async validateTarget(t: PaymentTarget) {
    if (t.invoiceId) {
      const inv = await this.repo.findInvoice(t.invoiceId);
      if (!inv || inv.customerId !== t.customerId) throw new ValidationError('Invoice does not belong to this customer');
      if (inv.status === 'CANCELLED') throw new BusinessRuleError(ErrorMessages.INVOICE_CANCELLED);
      if (inv.status === 'DRAFT') throw new BusinessRuleError(ErrorMessages.DRAFT_NOT_ISSUED);
      // Ids sent along must be the invoice's own: verifying the payment updates that booking / AMC too.
      if ((t.bookingId && t.bookingId !== inv.bookingId) || (t.amcContractId && t.amcContractId !== inv.amcContractId)) throw new ValidationError(ErrorMessages.PAYMENT_TARGET_MISMATCH);
      return { invoice: inv };
    }
    if (t.bookingId) {
      const b = await this.bookingsRepo.findPlain(t.bookingId);
      if (!b || b.customerId !== t.customerId) throw new ValidationError('Booking does not belong to this customer');
    }
    if (t.amcContractId) {
      const a = await this.amcRepo.findById(t.amcContractId);
      if (!a || a.customerId !== t.customerId) throw new ValidationError('AMC does not belong to this customer');
    }
    return { invoice: null };
  }

  /** Customers only pay for a booking they chose to pay online; invoices and pay-after-service jobs are collected by staff. */
  private async assertCustomerMayPay(t: PaymentTarget) {
    if (!t.bookingId || t.invoiceId || t.amcContractId) throw new BusinessRuleError(ErrorMessages.PAYMENT_ONLY_AT_BOOKING);
    await this.validateTarget(t);
    const b = await this.bookingsRepo.findPlain(t.bookingId);
    if (!b || !PREPAYABLE_STATUSES.includes(b.status)) throw new BusinessRuleError(ErrorMessages.PAYMENT_BOOKING_CLOSED);
    if (b.status !== 'PENDING_PAYMENT' && !ONLINE_METHODS.includes(b.paymentMethod)) throw new BusinessRuleError(ErrorMessages.PAYMENT_AFTER_SERVICE);
    return b.id;
  }

  /** The payment a retried request already created; a key never reveals someone else's payment. */
  private async earlierSubmission(actor: AuthUser, key: string) {
    const existing = await this.repo.findPaymentByIdempotencyKey(key);
    if (existing && existing.createdById !== actor.id) throw new ConflictError(ErrorMessages.IDEMPOTENCY_KEY_REUSED);
    return existing;
  }

  /** Frees a reference held by a rejected payment, which keeps it marked with its own number. */
  private async releaseReference(method: PaymentMethod, reference: string | null | undefined, tx: Db) {
    if (!reference) return;
    for (const old of await this.repo.findRejectedByReference(method, reference, tx)) {
      await this.repo.updatePayment(old.id, { referenceNumber: rejectedReference(reference, old.paymentNumber) }, tx);
    }
  }

  private async newPaymentNumber(tx: Db) {
    const year = new Date().getFullYear();
    return formatDocNumber(NumberPrefixes.PAYMENT, year, await nextSequence(tx, `PAYMENT-${year}`));
  }

  /** Marks a payment VERIFIED and applies it to invoice / booking / AMC + ledger. Inside a transaction. */
  private async settle(tx: Db, paymentId: number, actorId: number | null, note?: string | null) {
    const pmt = await this.repo.lockPayment(paymentId, tx);
    if (!pmt) throw new NotFoundError('Payment');
    if (pmt.status === 'VERIFIED') return pmt;
    if (pmt.status !== 'PENDING_VERIFICATION') throw new BusinessRuleError(ErrorMessages.PAYMENT_ALREADY_PROCESSED);
    const amount = moneyNumber(pmt.amount);

    let invoiceId = pmt.invoiceId;
    if (!invoiceId && pmt.amcContractId) invoiceId = (await this.repo.findActiveInvoiceForAmc(pmt.amcContractId, tx))?.id ?? null;
    if (!invoiceId && pmt.bookingId) invoiceId = (await this.repo.findActiveInvoiceForBooking(pmt.bookingId, tx))?.id ?? null;
    // Gateway money is already taken from the customer: it must be recorded whatever happened to the bill meanwhile.
    const isGateway = pmt.method === 'RAZORPAY';
    if (invoiceId && isGateway && (await this.repo.lockInvoice(invoiceId, tx))?.status === 'CANCELLED') invoiceId = null;
    // Collected before the bill was final: never block verification on a changed total. Excess stays as customer credit.
    if (invoiceId) await this.invoices.applyPayment(tx, invoiceId, amount, isGateway || !pmt.invoiceId);

    await this.repo.updatePayment(paymentId, { status: 'VERIFIED', verifiedById: actorId, verifiedAt: new Date(), verificationNote: note ?? pmt.verificationNote, invoiceId }, tx);
    await this.ledger.post(tx, {
      customerId: pmt.customerId,
      entryType: 'PAYMENT',
      referenceType: ReferenceTypes.PAYMENT,
      referenceId: pmt.id,
      referenceNumber: pmt.paymentNumber,
      description: `Payment received (${pmt.method.replace('_', ' ')}${pmt.referenceNumber ? ` ref ${pmt.referenceNumber}` : ''})`,
      credit: amount,
      createdById: actorId,
    });

    // Prepaid booking flow: confirm the booking once paid.
    if (pmt.bookingId && !invoiceId) {
      const booking = await this.bookingsRepo.lockById(pmt.bookingId, tx);
      if (booking) {
        if (booking.status === 'PENDING_PAYMENT' || booking.status === 'PAYMENT_VERIFICATION') {
          await this.bookingService.applyTransition(tx, booking, 'CONFIRMED', actorId, 'Payment verified');
        }
      }
    }
    const bookingId = pmt.bookingId ?? (invoiceId ? (await this.repo.lockInvoice(invoiceId, tx))?.bookingId : null);
    if (bookingId) {
      const booking = await this.bookingsRepo.lockById(bookingId, tx);
      if (booking) await this.repo.setBookingPaymentStatus(bookingId, await this.currentBookingPaymentStatus(booking, tx), tx);
    }
    // AMC activation on payment.
    if (pmt.amcContractId) {
      const amc = await this.amcRepo.lockById(pmt.amcContractId, tx);
      if (amc && amc.status === 'PENDING_PAYMENT') await this.amcRepo.update(amc.id, { status: 'ACTIVE', activatedAt: new Date() }, tx);
    }
    return pmt;
  }

  /** Booking payment status from what is actually paid, e.g. after one of its payments is rejected. */
  private async currentBookingPaymentStatus(booking: BillableBooking, tx: Db) {
    const bookingId = booking.id;
    const invoice = await this.repo.findActiveInvoiceForBooking(bookingId, tx);
    const paid = moneyNumber(invoice ? invoice.amountPaid : await this.repo.sumVerifiedForBooking(bookingId, tx));
    const total = invoice ? 0 : await this.billTotal(booking, tx);
    const settled = invoice ? moneyNumber(invoice.balanceDue) <= 0 : total > 0 && paid >= total;
    if (settled) return 'PAID' as const;
    const pending = moneyNumber((await (invoice ? this.repo.sumPendingForInvoice(invoice, tx) : this.repo.sumPendingForBooking(bookingId, tx)))._sum.amount ?? 0);
    if (pending > 0) return 'PENDING_VERIFICATION' as const;
    return paid > 0 ? ('PARTIALLY_PAID' as const) : ('UNPAID' as const);
  }

  /** The bill a payment will land on, when there is one. */
  private async billFor(t: { invoiceId?: number | null; bookingId?: number | null; amcContractId?: number | null }, db?: Db) {
    if (t.invoiceId) return this.repo.findInvoice(t.invoiceId, db);
    const forAmc = t.amcContractId ? await this.repo.findActiveInvoiceForAmc(t.amcContractId, db) : null;
    if (forAmc) return forAmc;
    return t.bookingId ? this.repo.findActiveInvoiceForBooking(t.bookingId, db) : null;
  }

  /**
   * Nobody can pay or record again for money that is already verified or waiting for verification
   * (e.g. cash given to the technician). Locks the bill or booking.
   */
  private async assertNotAlreadyCovered(t: { invoiceId?: number | null; bookingId?: number | null; amcContractId?: number | null }, amount: number, tx: Db) {
    const bill = await this.billFor(t, tx);
    if (bill) {
      const invoice = await this.repo.lockInvoice(bill.id, tx);
      if (!invoice) throw new NotFoundError('Invoice');
      const balance = moneyNumber(invoice.balanceDue);
      // Older bills may end in paise: the last payment is rounded up to a whole rupee.
      if (amount > ceilRupee(balance)) throw new BusinessRuleError(ErrorMessages.PAYMENT_EXCEEDS_BALANCE);
      const pending = moneyNumber((await this.repo.sumPendingForInvoice(invoice, tx))._sum.amount ?? 0);
      if (amount > Math.max(0, ceilRupee(balance - pending))) throw new BusinessRuleError(ErrorMessages.PAYMENT_AWAITING_VERIFICATION);
    } else if (t.bookingId) {
      const booking = await this.bookingsRepo.lockById(t.bookingId, tx);
      if (!booking) throw new NotFoundError('Booking');
      if (moneyNumber(booking.estimatedTotal) <= 0) return;
      const { due, pending } = await this.outstandingForBooking(booking, tx);
      if (amount > due + 0.001) throw new BusinessRuleError(due > 0 ? ErrorMessages.PAYMENT_EXCEEDS_BALANCE : pending > 0 ? ErrorMessages.PAYMENT_AWAITING_VERIFICATION : ErrorMessages.PAYMENT_ALREADY_PAID);
    }
  }

  private async notifyReceived(paymentId: number) {
    const pmt = await this.repo.findPayment(paymentId);
    if (!pmt) return;
    if (pmt.amcContractId) await this.amc.ensureVisitsScheduled(pmt.amcContractId);
    const c = await this.customers.findById(pmt.customerId);
    await this.notifications.notify({
      userId: c?.user?.id,
      event: NotificationEvents.PAYMENT_RECEIVED,
      data: { amount: formatInr(pmt.amount), reference: pmt.referenceNumber ?? pmt.paymentNumber },
      dedupeKey: `payment:${pmt.id}:received`,
    });
  }

  /** Admin records a payment. Cash/bank entered by staff with approve permission are verified immediately. */
  async record(actor: AuthUser, input: PaymentTarget & { method: 'UPI_MANUAL' | 'CASH' | 'BANK_TRANSFER'; account?: number; receivedBy: string; amount: number; referenceNumber?: string | null; receivedAt?: string; note?: string | null }, idempotencyKey: string | undefined, meta: RequestMeta) {
    if (idempotencyKey) {
      const existing = await this.earlierSubmission(actor, idempotencyKey);
      if (existing) return existing;
    }
    const customer = await this.customers.findById(input.customerId);
    if (!customer) throw new NotFoundError('Customer');
    if (customer.branchId) assertBranchAccess(actor, customer.branchId);
    const { invoice } = await this.validateTarget(input);
    if (invoice && input.amount > ceilRupee(invoice.balanceDue)) throw new BusinessRuleError(ErrorMessages.PAYMENT_EXCEEDS_BALANCE);
    if (input.referenceNumber && (await this.repo.findPaymentByReference(input.method, input.referenceNumber))) throw new ConflictError(ErrorMessages.DUPLICATE_PAYMENT_REFERENCE);

    const pmt = await runInTransaction(async (tx) => {
      if (input.invoiceId || input.bookingId) await this.assertNotAlreadyCovered({ invoiceId: input.invoiceId, bookingId: input.bookingId }, input.amount, tx);
      await this.releaseReference(input.method, input.referenceNumber, tx);
      const created = await this.repo.createPayment(
        {
          paymentNumber: await this.newPaymentNumber(tx),
          customerId: input.customerId,
          invoiceId: input.invoiceId ?? null,
          bookingId: input.bookingId ?? invoice?.bookingId ?? null,
          amcContractId: input.amcContractId ?? invoice?.amcContractId ?? null,
          method: input.method,
          amount: input.amount,
          ...(await this.receipt(input.method, input.amount, input.account)),
          receivedBy: input.receivedBy,
          referenceNumber: input.referenceNumber ?? null,
          receivedAt: input.receivedAt ? parseDateOnly(input.receivedAt) : new Date(),
          idempotencyKey: idempotencyKey ?? null,
          createdById: actor.id,
          verificationNote: input.note ?? null,
        },
        tx,
      );
      return created;
    });
    await this.settings.audit(actor, AuditActions.CREATE, 'payment', pmt.id, null, input, meta);
    return this.repo.findPayment(pmt.id);
  }

  /** Customer submits a UPI reference (+ optional screenshot) for admin verification. */
  async submitUpi(actor: AuthUser, input: { bookingId?: number | null; invoiceId?: number | null; amcContractId?: number | null; amount: number; referenceNumber: string }, proofPath: string | null, idempotencyKey?: string) {
    if (!actor.customerId) throw new BusinessRuleError(ErrorMessages.NO_CUSTOMER_PROFILE);
    const paymentSettings = await this.settings.payment();
    if (!paymentSettings.upiEnabled) throw new BusinessRuleError('UPI payments are currently disabled.');
    if (idempotencyKey) {
      const existing = await this.earlierSubmission(actor, idempotencyKey);
      if (existing) return existing;
    }
    const target = { ...input, customerId: actor.customerId };
    const bookingId = await this.assertCustomerMayPay(target);
    if (await this.repo.findPaymentByReference('UPI_MANUAL', input.referenceNumber)) throw new ConflictError(ErrorMessages.DUPLICATE_PAYMENT_REFERENCE);
    const pmt = await runInTransaction(async (tx) => {
      const current = await this.bookingsRepo.lockById(bookingId, tx);
      if (!current || !PREPAYABLE_STATUSES.includes(current.status)) throw new BusinessRuleError(ErrorMessages.PAYMENT_BOOKING_CLOSED);
      await this.assertNotAlreadyCovered(input, input.amount, tx);
      await this.releaseReference('UPI_MANUAL', input.referenceNumber, tx);
      const created = await this.repo.createPayment(
        {
          paymentNumber: await this.newPaymentNumber(tx),
          customerId: actor.customerId as number,
          bookingId,
          method: 'UPI_MANUAL',
          amount: input.amount,
          ...(await this.receipt('UPI_MANUAL', input.amount)),
          referenceNumber: input.referenceNumber,
          proofPath,
          idempotencyKey: idempotencyKey ?? null,
          createdById: actor.id,
        },
        tx,
      );
      const b = await this.bookingsRepo.lockById(bookingId, tx);
      if (b?.status === 'PENDING_PAYMENT') await this.bookingService.applyTransition(tx, b, 'PAYMENT_VERIFICATION', actor.id, `UPI ref ${input.referenceNumber} submitted`);
      if (b) await this.bookingsRepo.update(b.id, { paymentStatus: 'PENDING_VERIFICATION', paymentMethod: 'UPI_MANUAL' }, tx);
      return created;
    });
    return this.repo.findPayment(pmt.id);
  }

  async verify(actor: AuthUser, id: number, approve: boolean, note: string | null | undefined, meta: RequestMeta, account?: number) {
    const pmt = await this.get(actor, id);
    if (pmt.status !== 'PENDING_VERIFICATION') throw new BusinessRuleError(ErrorMessages.PAYMENT_ALREADY_PROCESSED);
    await runInTransaction(async (tx) => {
      if (approve) {
        // Confirmed by the office: cash goes to cash in hand, UPI/bank money to the chosen account.
        if (pmt.method === 'CASH') await this.repo.updatePayment(id, { receivingAccount: CASH_IN_HAND }, tx);
        else if (account) {
          const { receivingAccount } = await this.receipt(pmt.method, moneyNumber(pmt.amount), account);
          if (receivingAccount) await this.repo.updatePayment(id, { receivingAccount }, tx);
        }
        await this.settle(tx, id, actor.id, note);
      } else {
        const locked = await this.repo.lockPayment(id, tx);
        if (locked?.status !== 'PENDING_VERIFICATION') throw new BusinessRuleError(ErrorMessages.PAYMENT_ALREADY_PROCESSED);
        await this.repo.updatePayment(id, { status: 'REJECTED', verifiedById: actor.id, verifiedAt: new Date(), verificationNote: note ?? null }, tx);
        if (locked.bookingId) {
          const b = await this.bookingsRepo.lockById(locked.bookingId, tx);
          if (b?.status === 'PAYMENT_VERIFICATION') await this.bookingService.applyTransition(tx, b, 'PENDING_PAYMENT', actor.id, `Payment rejected: ${note ?? ''}`);
          if (b) await this.bookingsRepo.update(b.id, { paymentStatus: await this.currentBookingPaymentStatus(b, tx) }, tx);
        }
      }
    });
    await this.settings.audit(actor, approve ? AuditActions.APPROVE : AuditActions.REJECT, 'payment', id, { status: pmt.status }, { approve, note }, meta);
    if (approve) await this.notifyReceived(id);
    else {
      const c = await this.customers.findById(pmt.customerId);
      await this.notifications.notify({ userId: c?.user?.id, event: NotificationEvents.PAYMENT_REJECTED, data: { reference: pmt.referenceNumber ?? pmt.paymentNumber, note: note ?? '' } });
    }
    return this.repo.findPayment(id);
  }

  /** Part refunds add up: together they can never exceed the payment. Returns what was left before this one. */
  private async assertRefundable(p: { id: number; amount: Prisma.Decimal }, amount: number, db?: Db) {
    const left = moneyNumber(moneyNumber(p.amount) - ((await this.repo.refundedByPayment([p.id], db)).get(p.id) ?? 0));
    if (amount > left) throw new BusinessRuleError(ErrorMessages.REFUND_EXCEEDS_PAYMENT(formatInr(left)));
    return left;
  }

  /** Refund: append-only — ledger REFUND (debit) and invoice re-opened by the refunded amount. */
  async refund(actor: AuthUser, id: number, amount: number, reason: string, meta: RequestMeta) {
    const pmt = await this.get(actor, id);
    if (pmt.status !== 'VERIFIED') throw new BusinessRuleError('Only verified payments can be refunded.');
    await this.assertRefundable(pmt, amount);
    if (pmt.method === 'RAZORPAY') {
      const gw = await this.repo.findGatewayTxnByPayment(id);
      if (gw?.gatewayPaymentId) await (await this.gateway()).payments.refund(gw.gatewayPaymentId, { amount: Math.round(amount * RazorpayConst.PAISE_PER_RUPEE) });
    }
    await runInTransaction(async (tx) => {
      const locked = await this.repo.lockPayment(id, tx);
      if (locked?.status !== 'VERIFIED') throw new BusinessRuleError(ErrorMessages.PAYMENT_ALREADY_PROCESSED);
      const left = await this.assertRefundable(locked, amount, tx);
      if (amount >= left) await this.repo.updatePayment(id, { status: 'REFUNDED', verificationNote: reason }, tx);
      if (locked.invoiceId) await this.invoices.unapplyPayment(tx, locked.invoiceId, amount);
      const bookingId = locked.bookingId ?? (locked.invoiceId ? (await this.repo.lockInvoice(locked.invoiceId, tx))?.bookingId : null);
      const booking = bookingId ? await this.bookingsRepo.lockById(bookingId, tx) : null;
      await this.ledger.post(tx, {
        customerId: locked.customerId,
        entryType: 'REFUND',
        referenceType: ReferenceTypes.PAYMENT,
        referenceId: locked.id,
        referenceNumber: locked.paymentNumber,
        description: `Refund: ${reason}`,
        debit: amount,
        createdById: actor.id,
      });
      if (booking) await this.repo.setBookingPaymentStatus(booking.id, await this.currentBookingPaymentStatus(booking, tx), tx);
    });
    await this.settings.audit(actor, AuditActions.UPDATE, 'payment', id, null, { refund: amount, reason }, meta);
    return this.repo.findPayment(id);
  }

  // ─── Razorpay ───
  /** Checks keys against Razorpay with a cheap authenticated call. Saved keys are used when none are given. */
  async testRazorpayKeys(input: { keyId?: string; keySecret?: string }) {
    const saved = await this.settings.razorpayCredentials();
    const keyId = input.keyId || saved?.keyId;
    const keySecret = input.keySecret || (input.keyId && input.keyId !== saved?.keyId ? undefined : saved?.keySecret);
    if (!keyId || !keySecret) throw new BusinessRuleError(ErrorMessages.RAZORPAY_SECRET_REQUIRED);
    try {
      await new Razorpay({ key_id: keyId, key_secret: keySecret }).orders.all({ count: 1 });
      return { ok: true, mode: keyId.startsWith(RazorpayConst.TEST_KEY_PREFIX) ? 'test' : 'live' };
    } catch {
      throw new BusinessRuleError(ErrorMessages.RAZORPAY_KEYS_REJECTED);
    }
  }

  private async amountDue(t: PaymentTarget): Promise<number> {
    if (t.invoiceId) {
      const inv = await this.repo.findInvoice(t.invoiceId);
      if (!inv || inv.customerId !== t.customerId) throw new NotFoundError('Invoice');
      if (inv.status === 'DRAFT') throw new BusinessRuleError(ErrorMessages.DRAFT_NOT_ISSUED);
      const pending = moneyNumber((await this.repo.sumPendingForInvoice(inv))._sum.amount ?? 0);
      if (pending > 0 && moneyNumber(inv.balanceDue) <= pending) throw new BusinessRuleError(ErrorMessages.PAYMENT_AWAITING_VERIFICATION);
      return ceilRupee(moneyNumber(inv.balanceDue) - pending);
    }
    if (t.bookingId) {
      const b = await this.bookingsRepo.findPlain(t.bookingId);
      if (!b || b.customerId !== t.customerId) throw new NotFoundError('Booking');
      const bill = await this.billFor({ bookingId: b.id });
      return bill ? this.amountDue({ ...t, bookingId: null, invoiceId: bill.id }) : (await this.outstandingForBooking(b)).due;
    }
    if (t.amcContractId) {
      const inv = await this.repo.findActiveInvoiceForAmc(t.amcContractId);
      if (!inv || inv.customerId !== t.customerId) throw new NotFoundError('AMC invoice');
      return this.amountDue({ ...t, amcContractId: null, invoiceId: inv.id });
    }
    throw new ValidationError('Specify invoice, booking or AMC to pay for');
  }

  /** Server-side order creation. The amount is computed on the server, never trusted from the client. */
  async createRazorpayOrder(actor: AuthUser, input: { invoiceId?: number | null; bookingId?: number | null; amcContractId?: number | null }) {
    const paymentSettings = await this.settings.payment();
    if (!paymentSettings.razorpayEnabled) throw new IntegrationDisabledError(ErrorMessages.RAZORPAY_DISABLED);
    if (!actor.customerId) throw new BusinessRuleError(ErrorMessages.NO_CUSTOMER_PROFILE);
    const target = { ...input, customerId: actor.customerId };
    await this.assertCustomerMayPay(target);
    const amount = await this.amountDue(target);
    if (amount <= 0) throw new BusinessRuleError('Nothing to pay.');
    const order = await (await this.gateway()).orders.create({
      amount: Math.round(amount * RazorpayConst.PAISE_PER_RUPEE),
      currency: RazorpayConst.CURRENCY,
      receipt: `c${actor.customerId}-${Date.now()}`,
      notes: { customerId: String(actor.customerId), invoiceId: String(input.invoiceId ?? ''), bookingId: String(input.bookingId ?? ''), amcContractId: String(input.amcContractId ?? '') },
    });
    await this.repo.createGatewayTxn({
      orderId: order.id,
      customerId: actor.customerId,
      bookingId: input.bookingId ?? null,
      invoiceId: input.invoiceId ?? null,
      amount,
      status: RazorpayConst.STATUS.CREATED,
      rawPayload: JSON.parse(JSON.stringify({ order, amcContractId: input.amcContractId ?? null })) as Prisma.InputJsonValue,
    });
    return { orderId: order.id, amount, currency: RazorpayConst.CURRENCY, keyId: (await this.razorpayKeys()).keyId };
  }

  /** Idempotently records a captured gateway payment and settles it. */
  private async captureGatewayPayment(orderId: string, gatewayPaymentId: string, payload: unknown) {
    return runInTransaction(async (tx) => {
      const txn = await this.repo.lockGatewayTxnByOrder(orderId, tx);
      if (!txn) throw new NotFoundError('Payment order');
      if (txn.status === RazorpayConst.STATUS.PAID && txn.paymentId) return txn.paymentId; // duplicate callback/webhook
      const raw = (txn.rawPayload as { amcContractId?: number | null } | null) ?? {};
      const pmt = await this.repo.createPayment(
        {
          paymentNumber: await this.newPaymentNumber(tx),
          customerId: txn.customerId,
          invoiceId: txn.invoiceId,
          bookingId: txn.bookingId,
          amcContractId: raw.amcContractId ?? null,
          method: 'RAZORPAY',
          amount: txn.amount,
          ...(await this.receipt('RAZORPAY', moneyNumber(txn.amount))),
          referenceNumber: gatewayPaymentId,
          idempotencyKey: `rzp:${gatewayPaymentId}`,
        },
        tx,
      );
      await this.repo.updateGatewayTxn(txn.id, { status: RazorpayConst.STATUS.PAID, gatewayPaymentId, paymentId: pmt.id, rawPayload: JSON.parse(JSON.stringify({ ...raw, capture: payload })) as Prisma.InputJsonValue }, tx);
      await this.settle(tx, pmt.id, null, 'Razorpay verified');
      return pmt.id;
    });
  }

  async verifyRazorpayCheckout(actor: AuthUser, input: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
    const { keySecret } = await this.razorpayKeys();
    const expected = hmacSha256Hex(keySecret, `${input.razorpay_order_id}|${input.razorpay_payment_id}`);
    if (!safeEqual(expected, input.razorpay_signature)) {
      throw new AppError(ErrorMessages.RAZORPAY_SIGNATURE_INVALID, StatusCodes.BAD_REQUEST, ErrorCodes.PAYMENT_VERIFICATION_FAILED);
    }
    const txn = await this.repo.findGatewayTxnByOrder(input.razorpay_order_id);
    if (!txn || txn.customerId !== actor.customerId) throw new NotFoundError('Payment order');
    const paymentId = await this.captureGatewayPayment(input.razorpay_order_id, input.razorpay_payment_id, { via: 'checkout' });
    await this.notifyReceived(paymentId);
    return this.repo.findPayment(paymentId);
  }

  /** Webhook: signature verified over the raw body; duplicate events are ignored. */
  async handleRazorpayWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    const webhookSecret = (await this.settings.razorpayCredentials())?.webhookSecret;
    if (!webhookSecret) throw new IntegrationDisabledError(ErrorMessages.RAZORPAY_DISABLED);
    if (!rawBody || !signature || !safeEqual(hmacSha256Hex(webhookSecret, rawBody), signature)) {
      throw new AppError(ErrorMessages.RAZORPAY_SIGNATURE_INVALID, StatusCodes.BAD_REQUEST, ErrorCodes.PAYMENT_VERIFICATION_FAILED);
    }
    const event = JSON.parse(rawBody.toString('utf8')) as { event: string; payload: { payment?: { entity: { id: string; order_id: string } } } };
    const entity = event.payload.payment?.entity;
    if (!entity?.order_id) return { ignored: true };
    if (event.event === RazorpayConst.EVENTS.PAYMENT_CAPTURED || event.event === RazorpayConst.EVENTS.ORDER_PAID) {
      const paymentId = await this.captureGatewayPayment(entity.order_id, entity.id, { via: 'webhook', event: event.event });
      await this.notifyReceived(paymentId);
      return { processed: true };
    }
    if (event.event === RazorpayConst.EVENTS.PAYMENT_FAILED) {
      const txn = await this.repo.findGatewayTxnByOrder(entity.order_id);
      if (txn && txn.status === RazorpayConst.STATUS.CREATED) await this.repo.updateGatewayTxn(txn.id, { status: RazorpayConst.STATUS.FAILED });
      return { processed: true };
    }
    logger.info('Unhandled Razorpay event', { event: event.event });
    return { ignored: true };
  }
}
