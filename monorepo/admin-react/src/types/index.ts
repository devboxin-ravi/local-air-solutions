/**
 * API response and domain types (mirrors backend-node responses).
 */

export type Money = string | number;

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  unread?: number;
  /** Sum of balances across every page (debtor / creditor lists). */
  totalBalance?: number;
}

export interface Page<T> {
  items: T[];
  meta: PageMeta;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: Record<string, string>;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string | null;
  mobile: string;
  userType: 'ADMIN' | 'STAFF' | 'CUSTOMER';
  roles: string[];
  permissions: string[];
  branchId: number | null;
  isSuperAdmin: boolean;
  isCompanyWide: boolean;
  username?: string | null;
  avatarUrl?: string | null;
  lastLoginAt?: string | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string;
}

export type LoginResult = { otpRequired: true; userId: number } | { otpRequired: false; tokens: TokenPair; user: AuthUser };

export interface Ref {
  id: number;
  name: string;
}

export interface State {
  id: number;
  name: string;
  code: string;
  isActive: boolean;
  _count?: { cities: number };
}
export interface City {
  id: number;
  stateId: number;
  name: string;
  isActive: boolean;
  state?: Ref;
  _count?: { branches: number };
}
export interface Branch {
  id: number;
  cityId: number;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  latitude: Money | null;
  longitude: Money | null;
  isActive: boolean;
  city?: { id: number; name: string; state: Ref };
  _count?: { serviceAreas: number; staff: number; customers: number };
}
export interface ServiceArea {
  id: number;
  branchId: number;
  name: string;
  pincodes: string | null;
  latitude: Money | null;
  longitude: Money | null;
  radiusKm: Money | null;
  isActive: boolean;
  branch?: Ref;
  _count?: { staff: number };
}
export interface Skill {
  id: number;
  name: string;
  isActive: boolean;
}
export interface Product {
  id: number;
  name: string;
  category: string | null;
  sortOrder: number;
  isActive: boolean;
}

export type DiscountType = 'NONE' | 'PERCENTAGE' | 'FIXED';
export type UnitType = 'PCS' | 'SQFT' | 'RUNNING_FT';

export interface StockItem {
  id: number;
  branchId: number;
  code: string;
  name: string;
  unit: string;
  hsnCode: string | null;
  salePrice: Money;
  gstRate: Money;
  quantity: number;
  lowStockLevel: number;
  /** Rate of the latest purchase bill. */
  purchasePrice?: Money;
  discountType?: DiscountType;
  discountValue?: Money;
  isActive: boolean;
  branch: { id: number; name: string };
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  _count?: { services: number };
}

export type PricingType = 'FIXED' | 'STARTING' | 'QUOTATION' | 'FREE';

export interface Service {
  id: number;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  category: { id: number; name: string; slug: string };
  categoryId: number;
  durationMinutes: number;
  pricingType: PricingType;
  basePrice: number;
  effectivePrice: number;
  gstApplicable: boolean;
  gstRate: number;
  reminderEligible: boolean;
  reminderIntervalMonths: number | null;
  isPopular: boolean;
  isActive: boolean;
  sortOrder: number;
  skills: Ref[];
  branches: Ref[];
  branchPrices: Array<{ branchId: number; price: number }>;
  discountType?: DiscountType;
  discountValue?: Money;
}

export interface Address {
  id: number;
  customerId: number;
  label: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  stateId: number;
  cityId: number;
  pincode: string;
  latitude: Money | null;
  longitude: Money | null;
  isDefault: boolean;
  state?: Ref;
  city?: Ref;
  serviceArea?: { id: number; name: string; branchId: number } | null;
  customer?: { id: number; fullName: string; customerCode: string; mobile: string };
}

export interface Customer {
  id: number;
  source?: 'ADMIN' | 'APP';
  customerCode: string;
  fullName: string;
  countryCode: string;
  mobile: string;
  email: string | null;
  alternateMobile: string | null;
  branchId: number | null;
  customerType: 'INDIVIDUAL' | 'BUSINESS';
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  notes: string | null;
  reminderIntervalMonths: number | null;
  createdAt: string;
  branch?: Ref | null;
  addresses: Address[];
  user?: { id: number; status: string; lastLoginAt: string | null } | null;
  _count?: { bookings: number; amcContracts: number };
}

export interface Staff {
  id: number;
  companyMobile?: string | null;
  userId: number;
  staffCode: string;
  designation: string | null;
  branchId: number;
  experienceYears: number;
  workStartTime: string;
  workEndTime: string;
  isAvailable: boolean;
  isTechnician: boolean;
  activeJobs?: number;
  user: { id: number; name: string; email: string | null; username: string | null; mobile: string; countryCode: string; status: string; statusReason?: string | null; lastLoginAt: string | null; roles: Array<{ role: { id: number; code: string; name: string } }> };
  branch: Ref;
  skills: Array<{ skill: Ref }>;
  serviceAreas: Array<{ serviceArea: Ref }>;
}

export interface Role {
  id: number;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: Array<{ permission: Permission }>;
  _count?: { users: number };
}
export interface Permission {
  id: number;
  code: string;
  module: string;
  action: string;
}

export interface Slot {
  id: number;
  branchId: number;
  slotDate: string;
  startTime: string;
  endTime: string;
  capacity: number;
  bookedCount: number;
  available: number;
  isActive: boolean;
  branch?: Ref;
}

export interface BookingItem {
  id: number;
  serviceId: number;
  serviceName: string;
  serviceCode?: string;
  pricingType?: PricingType;
  quantity: number;
  unitPrice: Money;
  gstRate?: Money;
  lineTotal: Money;
  isPerformed?: boolean;
  isExtra?: boolean;
}

export interface AssignmentLite {
  id: number;
  status: string;
  isCurrent?: boolean;
  assignedAt?: string;
  respondedAt?: string | null;
  rejectReason?: string | null;
  staff: { id: number; staffCode: string; userId?: number; user: { name: string; mobile: string; countryCode?: string } };
}

export interface Booking {
  id: number;
  bookingNumber: string;
  bookingType: 'SERVICE' | 'REPAIR';
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  scheduledDate: string;
  scheduledTime: string | null;
  estimatedTotal: Money;
  problemCategory: string | null;
  problemDescription: string | null;
  instructions: string | null;
  source: string;
  createdAt: string;
  completedAt: string | null;
  cancelReason: string | null;
  branchId: number;
  customerId: number;
  addressSnapshot: { label?: string; line1?: string; line2?: string | null; landmark?: string | null; city?: string; state?: string; pincode?: string; latitude?: number | null; longitude?: number | null };
  customer: { id: number; fullName: string; mobile: string; countryCode: string; customerCode: string; email?: string | null; userId?: number | null };
  branch: Ref;
  product?: Ref | null;
  slot?: { id: number; startTime: string; endTime: string } | null;
  items: BookingItem[];
  assignments: AssignmentLite[];
  statusHistory?: Array<{ id: number; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string; actor?: Ref | null }>;
  notes?: Array<{ id: number; kind?: string; note: string; createdAt: string; author: Ref }>;
  attachments?: Array<{ id: number; kind: string; filePath: string; mimeType: string; createdAt: string }>;
  invoices?: Array<{ id: number; invoiceNumber: string; grandTotal: Money; status: string; balanceDue: Money }>;
  payments?: Array<{ id: number; paymentNumber: string; amount: Money; method: string; status: string; referenceNumber: string | null; createdAt: string }>;
  amcVisit?: { id: number; visitNumber: number; amcContract: { id: number; amcNumber: string } } | null;
}

/** Payload of the assign form: technician plus the manually chosen visit date and time. */
export interface AssignInput {
  staffId: number;
  notes?: string;
  scheduledDate: string;
  scheduledTime: string;
}

export interface Suggestion {
  staffId: number;
  name: string;
  mobile: string;
  staffCode: string;
  score: number;
  reasons: string[];
  activeJobs: number;
  jobsOnDate: number;
  matchedSkills: string[];
  coversArea: boolean;
  isAvailable: boolean;
}

export interface Assignment {
  id: number;
  status: string;
  isCurrent: boolean;
  notes: string | null;
  rejectReason: string | null;
  assignedAt: string;
  respondedAt: string | null;
  completedAt: string | null;
  staff: { id: number; staffCode: string; user: { name: string; mobile: string } };
  booking: Booking;
}

/** A job in the field: `at` is null for steps not reached (or not recorded). */
export interface TrackedJob extends Booking {
  steps: Array<{ status: string; at: string | null }>;
}

export interface TechAvailability {
  staffId: number;
  name: string;
  staffCode: string;
  mobile: string;
  branch: Ref;
  isAvailable: boolean;
  workStartTime: string;
  workEndTime: string;
  skills: string[];
  serviceAreas: string[];
  jobsOnDate: number;
  activeJobs: number;
  jobs: Array<{ id: number; bookingNumber: string; status: string; scheduledTime: string | null; customer: string }>;
}

export interface InvoiceItem {
  id: number;
  serviceId: number | null;
  stockItemId: number | null;
  description: string;
  hsnSac: string | null;
  quantity: number;
  rate: Money;
  discount: Money;
  gstRate: Money;
  amount: Money;
  unitType?: UnitType;
}

export interface Invoice {
  roundOff?: Money;
  notes?: string | null;
  customer: { id: number; fullName: string; mobile: string; customerCode: string; email?: string | null };
  amcUsage?: AmcUsage | null;
  id: number;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: number;
  branchId: number;
  bookingId: number | null;
  amcContractId: number | null;
  subtotal: Money;
  discount: Money;
  taxableAmount: Money;
  applyGst: boolean;
  isInterState: boolean;
  cgst: Money;
  sgst: Money;
  igst: Money;
  gstTotal: Money;
  grandTotal: Money;
  amountPaid: Money;
  balanceDue: Money;
  status: string;
  isFreeService: boolean;
  showBankDetails?: boolean;
  branch: Ref;
  booking?: { id: number; bookingNumber: string; assignments?: Array<{ staff: { user: { name: string } } }> } | null;
  amcContract?: { id: number; amcNumber: string } | null;
  items?: InvoiceItem[];
  payments?: Payment[];
}

/** A company UPI account money can be received into. */
export interface UpiAccount {
  key: number;
  label: string;
  upiId: string;
  payeeName: string;
}
export interface ReceivingAccounts {
  accounts: UpiAccount[];
  defaultAccount: number | null;
}
export interface AmcUsage {
  amcNumber: string;
  startDate: string;
  endDate: string;
  totalVisits: number;
  usedVisits: number;
  remainingVisits: number;
  visitNumber: number | null;
  asOn: string;
}

export interface Payment {
  receivedBy?: string | null;
  collectedBy?: string | null;
  collectionSource?: 'CUSTOMER_APP' | 'TECHNICIAN_APP' | 'ADMIN_PANEL' | 'GATEWAY' | null;
  receivingAccount?: string | null;
  chargeAmount?: Money;
  id: number;
  paymentNumber: string;
  customerId: number;
  method: string;
  amount: Money;
  status: string;
  referenceNumber: string | null;
  proofPath?: string | null;
  verificationNote?: string | null;
  receivedAt: string;
  createdAt?: string;
  verifiedAt?: string | null;
  customer?: { id: number; fullName: string; mobile: string; customerCode: string };
  invoice?: { id: number; invoiceNumber: string; grandTotal: Money; balanceDue: Money } | null;
  booking?: { id: number; bookingNumber: string } | null;
  amcContract?: { id: number; amcNumber: string } | null;
}

export interface LedgerEntry {
  id: number;
  entryType: string;
  referenceType: string | null;
  referenceId: number | null;
  referenceNumber: string | null;
  description: string;
  debit: Money;
  credit: Money;
  balanceAfter: Money;
  entryDate: string;
}

export interface LedgerStatement {
  customer: { id: number; fullName: string; customerCode: string; mobile: string };
  summary: { totalDebit: number; totalCredit: number; balance: number };
  items: LedgerEntry[];
  meta: PageMeta;
}

export interface AmcVisit {
  id: number;
  amcContractId: number;
  visitNumber: number;
  scheduledDate: string;
  status: string;
  completedAt: string | null;
  booking?: { id: number; bookingNumber: string; status: string } | null;
  amcContract?: { id: number; amcNumber: string; branchId: number; customer: { id: number; fullName: string; mobile: string } };
}

export interface AmcContract {
  id: number;
  amcNumber: string;
  customerId: number;
  addressId: number;
  branchId: number;
  productDetails: string;
  startDate: string;
  endDate: string;
  totalVisits: number;
  visitFrequencyMonths: number;
  contractAmount: Money;
  applyGst: boolean;
  terms: string | null;
  status: string;
  createdAt: string;
  completedVisits?: number;
  customer: { id: number; fullName: string; mobile: string; customerCode: string; email?: string | null };
  branch: Ref;
  address?: Address & { city: { name: string }; state: { name: string } };
  services?: Array<{ service: { id: number; name: string; code: string } }>;
  visits?: AmcVisit[];
  invoices?: Array<{ id: number; invoiceNumber: string; grandTotal: Money; balanceDue: Money; status: string }>;
  payments?: Array<{ id: number; paymentNumber: string; amount: Money; status: string; method: string }>;
  _count?: { visits: number };
}

export interface Reminder {
  id: number;
  customerId: number;
  type: 'SERVICE' | 'AMC';
  dueDate: string;
  status: string;
  notifyCount: number;
  lastNotifiedAt: string | null;
  note: string | null;
  customer: { id: number; fullName: string; mobile: string; countryCode: string; customerCode: string };
  service?: Ref | null;
  booking?: { id: number; bookingNumber: string } | null;
  amcContract?: { id: number; amcNumber: string } | null;
}

export interface AppNotification {
  id: number;
  eventType: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ipAddress: string | null;
  createdAt: string;
  actor: Ref | null;
}

export interface Template {
  id: number;
  eventType: string;
  channel: string;
  subject: string | null;
  body: string;
  isActive: boolean;
}

export interface DashboardData {
  kpis: {
    totalBookings: number;
    todaysBookings: number;
    pendingJobs: number;
    activeJobs: number;
    completedJobs: number;
    activeTechnicians: number;
    totalCustomers: number;
    monthlyRevenue: number;
    monthlyRevenueTrend: number | null;
    outstandingPayments: number;
    bookingsThisMonth: number;
    bookingsTrend: number | null;
  };
  charts: {
    revenue: Array<{ month: string; revenue: number; collected: number }>;
    bookingTrend: Array<{ period: string; total: number; completed: number; cancelled: number }>;
    categoryDistribution: Array<{ category: string; bookings: number; revenue: number }>;
    statusDistribution: Array<{ status: string; count: number }>;
    branchPerformance: Array<{ branchId: number; branch: string; bookings: number; completed: number; revenue: number; collected: number }>;
    technicianPerformance: Array<{ staffId: number; name: string; assigned: number; completed: number; rejected: number }>;
  };
  lists: {
    recentBookings: Array<{ id: number; bookingNumber: string; status: string; scheduledDate: string; estimatedTotal: Money; customer: { fullName: string }; items: Array<{ serviceName: string }> }>;
    recentPayments: Array<{ id: number; paymentNumber: string; amount: Money; method: string; status: string; createdAt: string; customer: { fullName: string } }>;
    recentAssignments: Array<{ id: number; status: string; assignedAt: string; booking: { id: number; bookingNumber: string }; staff: { user: { name: string } } }>;
    upcoming: Array<{ id: number; bookingNumber: string; status: string; scheduledDate: string; scheduledTime: string | null; customer: { fullName: string }; items: Array<{ serviceName: string }>; assignments: Array<{ staff: { user: { name: string } } }> }>;
  };
  pendingActions: { paymentVerifications: number; unassignedBookings: number; expiringAmc: number };
}

export interface ReportResult {
  title: string;
  columns: Array<{ key: string; header: string; money?: boolean }>;
  rows: Array<Record<string, string | number>>;
}

export interface FinanceSummary {
  totalRevenue: number;
  paymentsReceived: number;
  pendingPayments: number;
  outstandingBalance: number;
  periodRevenue: number;
  periodInvoices: number;
  gstSummary: { taxable: number; cgst: number; sgst: number; igst: number; total: number };
  gstMonthly: Array<{ month: string; taxable: number; gst: number }>;
}

export interface SearchResults {
  bookings: Array<{ id: number; bookingNumber: string; status: string; customer: { fullName: string } }>;
  customers: Array<{ id: number; fullName: string; mobile: string; customerCode: string }>;
  invoices: Array<{ id: number; invoiceNumber: string; grandTotal: Money; status: string }>;
  services: Array<{ id: number; name: string; code: string }>;
  staff: Array<{ id: number; staffCode: string; user: { name: string } }>;
  amc: Array<{ id: number; amcNumber: string; status: string; customer: { fullName: string } }>;
}

export interface ShareLink {
  channel: 'WHATSAPP';
  url: string;
  message: string;
}

export interface InvoiceTotals {
  subtotal: number;
  discount: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  gstTotal: number;
  roundOff?: number;
  grandTotal: number;
}

export type QueryParams = Record<string, string | number | boolean | undefined | null>;

/** Razorpay keys as the admin panel sees them — secrets are write-only and never returned. */
export interface RazorpayKeyStatus {
  configured: boolean;
  source: 'database' | 'env' | null;
  keyId: string | null;
  mode: 'test' | 'live' | null;
  hasWebhookSecret: boolean;
  /** False when the server has no SECRETS_ENCRYPTION_KEY (keys cannot be saved from the panel). */
  canStoreSecrets: boolean;
}
export interface RazorpayKeyInput {
  keyId: string;
  keySecret?: string;
  webhookSecret?: string;
}

/** SMTP / FCM / WhatsApp Cloud credentials as the panel sees them — secrets only as "set / not set". */
export type IntegrationName = 'smtp' | 'fcm' | 'whatsappCloud';
export interface IntegrationStatus {
  configured: boolean;
  source: 'database' | 'env' | null;
  values: Record<string, string | number | boolean>;
  secretsSet: Record<string, boolean>;
  canStoreSecrets: boolean;
}

/** One row of the Customer Ledger list: a customer and their current ledger position. */
export interface LedgerCustomerRow {
  customerId: number;
  customerCode: string;
  fullName: string;
  mobile: string;
  branchName: string | null;
  /** Latest running balance; positive = customer owes. 0 when there are no entries. */
  balance: number;
  totalDebit: number;
  totalCredit: number;
  lastEntry: string | null;
}

// ─── Purchases & suppliers ───

/** Totals (and the company's position) shared by bills: invoices, quotations, purchases. */
export interface BillTotals {
  subtotal: Money;
  discount: Money;
  taxableAmount: Money;
  applyGst: boolean;
  isInterState: boolean;
  cgst: Money;
  sgst: Money;
  igst: Money;
  gstTotal: Money;
  roundOff: Money;
  grandTotal: Money;
}

/** A supplier in a list, with its ledger position (balance > 0: the company owes it). */
export interface SupplierRow {
  id: number;
  supplierCode: string;
  name: string;
  mobile: string | null;
  gstin: string | null;
  isActive: boolean;
  balance: number;
  totalDebit: number;
  totalCredit: number;
  lastEntry: string | null;
}

export interface Supplier {
  id: number;
  supplierCode: string;
  name: string;
  contactPerson: string | null;
  mobile: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  balance: number;
  createdAt: string;
}

export interface SupplierStatement {
  supplier: { id: number; name: string; supplierCode: string; mobile: string | null };
  summary: { totalDebit: number; totalCredit: number; balance: number };
  items: LedgerEntry[];
  meta: PageMeta;
}

export interface PurchaseItem {
  id: number;
  stockItemId: number | null;
  description: string;
  hsnCode: string | null;
  quantity: number;
  rate: Money;
  discount: Money;
  gstRate: Money;
  amount: Money;
  stockItem?: { id: number; code: string; unit: string } | null;
}

export interface SupplierPayment {
  id: number;
  paymentNumber: string;
  supplierId: number;
  purchaseId: number | null;
  method: string;
  amount: Money;
  referenceNumber: string | null;
  paidAt: string;
  notes: string | null;
  status: 'PAID' | 'CANCELLED';
  createdAt: string;
  supplier?: { id: number; supplierCode: string; name: string };
  purchase?: { id: number; purchaseNumber: string; billNumber: string | null } | null;
}

export interface Purchase extends BillTotals {
  id: number;
  purchaseNumber: string;
  supplierId: number;
  branchId: number;
  billNumber: string | null;
  billDate: string;
  amountPaid: Money;
  balanceDue: Money;
  status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED';
  notes: string | null;
  createdAt: string;
  supplier: { id: number; supplierCode: string; name: string; mobile: string | null; gstin?: string | null };
  branch: Ref;
  items?: PurchaseItem[];
  payments?: SupplierPayment[];
}

// ─── Quotations ───

export interface Quotation extends BillTotals {
  id: number;
  quotationNumber: string;
  quotationDate: string;
  validUntil: string;
  customerId: number;
  branchId: number;
  subject: string | null;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'CONVERTED';
  notes: string | null;
  terms: string | null;
  invoiceId: number | null;
  showBankDetails?: boolean;
  createdAt: string;
  customer: { id: number; fullName: string; mobile: string; customerCode: string; email?: string | null };
  branch: Ref;
  invoice?: { id: number; invoiceNumber: string; status?: string } | null;
  items?: InvoiceItem[];
  snapshot?: unknown;
}

/** Bank / UPI details snapshotted onto quotations and invoices. */
export interface BankDetails {
  bankName?: string | null;
  /** Snapshot field names (from API). */
  accountName?: string | null;
  accountNumber?: string | null;
  ifsc?: string | null;
  branch?: string | null;
  upiId?: string | null;
  upiPayeeName?: string | null;
  /** Legacy aliases still used by some settings forms. */
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  bankIfsc?: string | null;
  bankBranch?: string | null;
}

/** Document numbering settings. */
export interface DocumentSettings {
  quotationPrefix?: string | null;
  quotationSeparator?: '/' | '-' | '_';
  quotationPadLength?: number;
  invoicePrefix?: string | null;
  invoiceSeparator?: '/' | '-' | '_';
  invoicePadLength?: number;
  showBankOnQuotationDefault?: boolean;
  showBankOnInvoiceDefault?: boolean;
}
