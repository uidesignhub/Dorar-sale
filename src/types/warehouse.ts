export type EntryType = 'sale' | 'in' | 'ret' | 'loose' | 'broken' | 'xfer';

export type TabId =
  | 'day'
  | 'billing'
  | 'add'
  | 'stock'
  | 'collect'
  | 'hub'
  | 'clients'
  | 'advances'
  | 'expenses'
  | 'ghadheer'
  | 'packing'
  | 'reports'
  | 'salesmen'
  | 'live_locations'
  | 'field_review'
  | 'deliveries'
  | 'my_expenses'
  | 'sm_customers'
  | 'sm_collections'
  | 'sm_reports'
  | 'sm_utilities'
  | 'shop_expenses'
  | 'more';

export type SheetId = 'warehouse' | 'shop';

export type ViewScope = 'warehouse' | 'shop' | 'combined';

export type ThemeMode = 'system' | 'light' | 'dark';

export type UserRole = 'admin' | 'shop_staff' | 'warehouse_staff' | 'salesman';

export type SalesmanPageKey =
  | 'canViewSales'
  | 'canViewDeliveries'
  | 'canAddSale'
  | 'canViewStock'
  | 'canViewExpenses'
  | 'canViewCustomers'
  | 'canViewCollections'
  | 'canViewReports'
  | 'canViewUtilities';

export interface StaffMember {
  email: string;
  role: UserRole;
  name: string;
  /** Linked entry.rep name for salesman accounts */
  repName?: string;
  /** Assigned sheet ('warehouse' | 'shop') for salesman accounts */
  assignedSheet?: SheetId;
  /** Optional E.164 phone number linked for Phone OTP sign-in */
  phone?: string;
  /** Admin-controlled flags: which pages a salesman can access (all default to true) */
  canViewSales?: boolean;
  canViewDeliveries?: boolean;
  canAddSale?: boolean;
  canViewStock?: boolean;
  canViewExpenses?: boolean;
  canViewCustomers?: boolean;
  canViewCollections?: boolean;
  canViewReports?: boolean;
  canViewUtilities?: boolean;
}

export interface StaffProfile {
  role: UserRole;
  name: string;
  repName: string;
  assignedSheet: SheetId;
  phone?: string;
  canViewSales?: boolean;
  canViewDeliveries?: boolean;
  canAddSale?: boolean;
  canViewStock?: boolean;
  canViewExpenses?: boolean;
  canViewCustomers?: boolean;
  canViewCollections?: boolean;
  canViewReports?: boolean;
  canViewUtilities?: boolean;
}

export type ReturnUnit = 'tray' | 'carton';

export type SalesmanExpenseCategory =
  | 'Vehicle Work'
  | 'Food'
  | 'Unloading'
  | 'Diesel'
  | 'Puncher'
  | 'Vehicle'
  | 'Loading'
  | 'Parking'
  | 'Other';

export interface SalesmanExpenseItem {
  id?: string;
  /** ISO date YYYY-MM-DD */
  d: string;
  /** Linked salesman rep name */
  rep: string;
  /** Lowercase Google email of salesman */
  email: string;
  /** Warehouse or Shop */
  sheet: SheetId;
  category: SalesmanExpenseCategory;
  note: string;
  amt: number;
  receiptData?: string;
  createdAtMs?: number;
}

export type PaymentStatus = 'pending' | 'cash' | 'transfer';

export interface Product {
  /** Brand / product group (e.g. QARYAH, WAHA) */
  g: string;
  /** Size / pack label (e.g. XXL, 1.5 Ltr) */
  s: string;
  /** Opening stock count */
  o: number;
  /** Updated unit selling price (SAR) per size */
  p?: number;
  /** Optional archive flag to hide discontinued items without breaking entry indices */
  hidden?: boolean;
  /** Optional active scheme / offer label (e.g. "Buy 10 Get 1") */
  scheme?: string;
}

export interface Entry {
  /** Firestore document ID when synced */
  id?: string;
  /** Entry type */
  t: EntryType;
  /** ISO date YYYY-MM-DD */
  d: string;
  /** Sales rep name */
  rep: string;
  /** Client name or note */
  cl: string;
  /** Map of product index -> quantity */
  q: Record<string, number>;
  /** Optional unit for Return ('ret') entries: tray or carton */
  retUnit?: ReturnUnit;
  /** Total amount (SAR) calculated from qty * size price (or manual override) */
  amt?: number;
  /** Payment status: pending, cash (Cash Paid), or transfer */
  payStatus?: PaymentStatus;
  /** Actual cash/transfer amount received (SAR) */
  paidAmt?: number;
  /** Optional payment note (e.g. received by / transfer ref) */
  payNote?: string;
  /** Optional creation timestamp (ms) populated from Firestore createdAt */
  createdAtMs?: number;
  /** Optional creator UID populated from Firestore createdBy */
  createdBy?: string;
}

export interface CollectionItem {
  id?: string;
  d: string;
  rep: string;
  cl: string;
  item: string;
  qty: number;
  price: number;
  cash: number;
  tr: number;
  coin: number;
  rem: string;
}

export interface ExpenseItem {
  id?: string;
  d: string;
  n: string;
  amt: number;
  createdBy?: string;
}

export interface SheetData {
  P: Product[];
  E: Entry[];
  R: string[];
  C: CollectionItem[];
  X: ExpenseItem[];
  /** Starting cash balance */
  sb: number;
}

export interface WarehouseState extends SheetData {
  shop: SheetData;
}

export interface StockMetric {
  i: number;
  o: number;
  r: number;
  c: number;
}

export interface EntryDraft {
  sheet: SheetId;
  t: EntryType;
  rep: string;
  cl: string;
  q: Record<string, number>;
  /** Return unit when t === 'ret' */
  retUnit: ReturnUnit;
  /** Optional manual override for total amount (SAR) */
  amtOverride: string;
  /** Payment status for this entry */
  payStatus: PaymentStatus;
  /** Optional override for received amount when paid/transfer */
  paidAmt: string;
  /** Optional payment reference/receiver note */
  payNote: string;
  /** When editing an existing entry, stores its index in that sheet's E */
  editIndex: number | null;
}

export interface BillingLineItem {
  productIdx: number;
  name: string;
  barcode?: string;
  unit?: string;
  unitFactor?: number;
  qty: number;
  rate: number;
  amount: number;
}

export interface BillingCustomer {
  id?: string;
  name: string;
  phone: string;
  vatNo: string;
  address: string;
  area?: string;
  beatDay?: string;
  beatOrder?: number;
  creditLimit?: number;
  lat?: number;
  lng?: number;
  assignedRep?: string;
  createdAtMs?: number;
}

export interface BillingInvoice {
  id?: string;
  invoiceNo: string;
  d: string;
  company: string;
  sheet: SheetId;
  customer: string;
  customerPhone?: string;
  customerVatNo?: string;
  rep: string;
  reference?: string;
  bankDetails?: string;
  ourRefNo?: string;
  poRefNo?: string;
  poDate?: string;
  deliveryNoteNo?: string;
  deliveryNoteDate?: string;
  items: BillingLineItem[];
  totalAmount: number;
  offer: number;
  discountIncVat: number;
  vatPercent: number;
  vatAmount: number;
  netAmount: number;
  roundOff: number;
  payable: number;
  cashAmt: number;
  bankAmt: number;
  creditAmt: number;
  tenderedCash: number;
  changeAmt: number;
  notes?: string;
  entryId: string;
  createdAtMs?: number;
}

export type DeliveryStatus = 'assigned' | 'en_route' | 'completed';

export interface DeliveryAssignment {
  id?: string;
  invoiceId: string;
  invoiceNo: string;
  d: string;
  sheet: SheetId;
  customer: string;
  customerPhone?: string;
  rep: string;
  assignedEmail: string;
  totalQty: number;
  payable: number;
  itemsSummary: string;
  status: DeliveryStatus;
  gpsEnabled?: boolean;
  assignedAtMs?: number;
  startedAtMs?: number;
  completedAtMs?: number;
  completionNote?: string;
  completedLat?: number;
  completedLng?: number;
  paidAmt?: number;
  transferAmt?: number;
  pendingAmt?: number;
  invoiceProofData?: string;
  /** Server timestamp (ms) when settlement/completion was first saved (starts 10-min edit lock) */
  settlementSavedAtMs?: number;
  /** True only after Admin explicitly approves the completed salesman bill (or settles it as Paid) */
  adminApproved?: boolean;
  /** Server timestamp (ms) when Admin approved the bill */
  adminApprovedAtMs?: number;
  /** Normalized email of the Admin who approved the bill */
  adminApprovedBy?: string;
}

export type NotificationType =
  | 'invoice_assigned'
  | 'invoice_reassigned'
  | 'delivery_started'
  | 'delivery_completed'
  | 'location_updated';

export interface AppNotification {
  id?: string;
  targetRole: 'admin' | 'salesman';
  targetEmail: string;
  title: string;
  message: string;
  type: NotificationType;
  refId: string;
  read: boolean;
  createdAtMs?: number;
}

export interface SalesmanLocation {
  id?: string;
  email: string;
  rep: string;
  name: string;
  lat: number;
  lng: number;
  accuracy: number;
  note: string;
  status: 'active' | 'en_route' | 'delivery_complete';
  updatedAtMs?: number;
}

export type ReceiptPaymentMode = 'cash' | 'upi' | 'cheque' | 'transfer';

export interface SalesmanReceipt {
  id?: string;
  receiptNo: string;
  d: string;
  rep: string;
  email: string;
  sheet: SheetId;
  customer: string;
  mode: ReceiptPaymentMode;
  amt: number;
  refNo: string;
  chequeDate?: string;
  note: string;
  createdAtMs?: number;
}

export type VisitOutcome =
  | 'order_taken'
  | 'payment_only'
  | 'shop_closed'
  | 'sufficient_stock'
  | 'owner_unavailable'
  | 'price_issue'
  | 'other';

export interface SalesmanVisit {
  id?: string;
  d: string;
  rep: string;
  email: string;
  customer: string;
  outcome: VisitOutcome;
  note: string;
  lat?: number;
  lng?: number;
  createdAtMs?: number;
}

export interface SalesmanAttendance {
  id?: string;
  d: string;
  rep: string;
  email: string;
  checkInAtMs: number;
  checkInLat?: number;
  checkInLng?: number;
  checkInSelfie?: string;
  checkOutAtMs?: number;
  checkOutLat?: number;
  checkOutLng?: number;
  note: string;
  createdAtMs?: number;
}

export interface SalesmanTarget {
  id?: string;
  email: string;
  rep: string;
  month: string; // YYYY-MM
  targetAmt: number;
  incentivePct: number;
  updatedAtMs?: number;
}

export interface SalesmanDayClose {
  id?: string;
  d: string;
  rep: string;
  email: string;
  totalBilled: number;
  totalReturns: number;
  cashCollected: number;
  digitalCollected: number;
  chequeCollected: number;
  totalExpenses: number;
  expectedCash: number;
  physicalCash: number;
  physicalCheque: number;
  variance: number;
  note: string;
  closedAtMs: number;
}
