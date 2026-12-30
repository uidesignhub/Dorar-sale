import {
  BillingCustomer,
  BillingInvoice,
  BillingLineItem,
  CollectionItem,
  Entry,
  EntryType,
  ExpenseItem,
  PaymentStatus,
  Product,
  ReceiptPaymentMode,
  ReturnUnit,
  SalesmanAttendance,
  SalesmanDayClose,
  SalesmanExpenseCategory,
  SalesmanExpenseItem,
  SalesmanReceipt,
  SalesmanTarget,
  SalesmanVisit,
  SheetId,
  UserRole,
  VisitOutcome,
} from '../types/warehouse';
import {
  ClientBalanceItem,
  DetailedExpenseItem,
  EmpAdvanceItem,
  GhadheerEntry,
  MunnaLoadItem,
  PackerCell,
  PackingDayRecord,
  monthNameFromISO,
} from '../types/ledgers';

// Verbatim synchronized constraints from firebase-blueprint.json
export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const EMAIL_PATTERN = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
export const E164_PHONE_PATTERN = /^\+[1-9][0-9]{7,14}$/;
export const PHONE_KEY_PATTERN = /^[1-9][0-9]{7,14}$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const AVATAR_DATA_URL_PATTERN = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;
export const MIN_AVATAR_LENGTH = 30;
export const MAX_AVATAR_LENGTH = 45000;

export const MAX_ID_LENGTH = 128;
export const MAX_EMAIL_LENGTH = 128;
export const MAX_NAME_LENGTH = 80;
export const MAX_REP_LENGTH = 80;
export const MAX_CLIENT_LENGTH = 160;
export const MAX_ITEM_LENGTH = 120;
export const MAX_REM_LENGTH = 200;
export const MAX_GROUP_SIZE_LENGTH = 60;
export const MAX_PRODUCTS = 250;
export const MAX_REPS = 100;

export const SHOP_STAFF_ALLOWED_TYPES: EntryType[] = ['sale', 'ret', 'loose', 'broken'];
export const SHOP_ALL_TYPES: EntryType[] = ['sale', 'in', 'ret', 'loose', 'broken'];
export const WAREHOUSE_ALL_TYPES: EntryType[] = ['sale', 'in', 'ret', 'loose', 'broken', 'xfer'];

export function makeDocId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${safePrefix}_${Date.now()}_${rand}`.slice(0, MAX_ID_LENGTH);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, MAX_EMAIL_LENGTH);
}

export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  return email.length >= 5 && email.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(email);
}

/** Normalizes user-entered phone numbers to E.164 (defaults local 05.../5... Saudi numbers to +966). */
export function normalizePhoneE164(raw: string): string {
  const stripped = raw.trim().replace(/[\s\-().]/g, '');
  if (!stripped) return '';
  let candidate = stripped.startsWith('00') ? `+${stripped.slice(2)}` : stripped;
  if (!candidate.startsWith('+')) {
    const digits = candidate.replace(/\D/g, '');
    if (!digits) return '';
    if (/^05\d{8}$/.test(digits)) {
      candidate = `+966${digits.slice(1)}`;
    } else if (/^5\d{8}$/.test(digits)) {
      candidate = `+966${digits}`;
    } else {
      candidate = `+${digits}`;
    }
  } else {
    candidate = `+${candidate.slice(1).replace(/\D/g, '')}`;
  }
  return candidate.slice(0, 16);
}

export function isValidE164Phone(raw: string): boolean {
  const e164 = normalizePhoneE164(raw);
  return e164.length >= 9 && e164.length <= 16 && E164_PHONE_PATTERN.test(e164);
}

export function phoneToDocKey(e164: string): string {
  const clean = normalizePhoneE164(e164);
  const key = clean.startsWith('+') ? clean.slice(1) : clean;
  return PHONE_KEY_PATTERN.test(key) ? key : '';
}

export function sanitizeProducts(products: Product[]): Product[] {
  return products.slice(0, MAX_PRODUCTS).map((p) => {
    const price = Number(p.p);
    const base: Product = {
      g: (p.g || 'ITEM').trim().slice(0, MAX_GROUP_SIZE_LENGTH) || 'ITEM',
      s: (p.s || 'STD').trim().slice(0, MAX_GROUP_SIZE_LENGTH) || 'STD',
      o: Number.isFinite(Number(p.o)) ? Number(p.o) : 0,
      p: Number.isFinite(price) && price >= 0 ? Math.round(price * 100) / 100 : 0,
    };
    if (p.hidden === true) {
      base.hidden = true;
    }
    if (typeof p.scheme === 'string' && p.scheme.trim()) {
      base.scheme = p.scheme.trim().slice(0, 60);
    }
    return base;
  });
}

export function sanitizeReps(reps: string[]): string[] {
  return reps
    .map((r) => r.trim().slice(0, MAX_REP_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_REPS);
}

export function sanitizeEntryPayload(entry: Entry): {
  t: EntryType;
  d: string;
  rep: string;
  cl: string;
  q: Record<string, number>;
  retUnit?: ReturnUnit;
  amt: number;
  payStatus: PaymentStatus;
  paidAmt: number;
  payNote: string;
} {
  const cleanQ: Record<string, number> = {};
  let count = 0;
  for (const [k, rawVal] of Object.entries(entry.q || {})) {
    if (count >= MAX_PRODUCTS) break;
    const n = Number(rawVal);
    if (Number.isFinite(n) && n > 0) {
      cleanQ[String(k).slice(0, 16)] = n;
      count++;
    }
  }
  const d = DATE_PATTERN.test(entry.d) ? entry.d : new Date().toISOString().slice(0, 10);
  const rawAmt = Number(entry.amt);
  const amt = Number.isFinite(rawAmt) && rawAmt >= 0 ? Math.round(rawAmt * 100) / 100 : 0;
  const payStatus: PaymentStatus =
    entry.payStatus === 'cash' || entry.payStatus === 'transfer' ? entry.payStatus : 'pending';
  const rawPaid = Number(entry.paidAmt);
  const paidAmt =
    payStatus === 'pending'
      ? 0
      : Number.isFinite(rawPaid) && rawPaid >= 0
      ? Math.round(rawPaid * 100) / 100
      : amt;
  const base: {
    t: EntryType;
    d: string;
    rep: string;
    cl: string;
    q: Record<string, number>;
    retUnit?: ReturnUnit;
    amt: number;
    payStatus: PaymentStatus;
    paidAmt: number;
    payNote: string;
  } = {
    t: entry.t,
    d,
    rep: (entry.rep || '').trim().slice(0, MAX_REP_LENGTH),
    cl: (entry.cl || '').trim().slice(0, MAX_CLIENT_LENGTH),
    q: cleanQ,
    amt,
    payStatus,
    paidAmt,
    payNote: (entry.payNote || '').trim().slice(0, MAX_REM_LENGTH),
  };
  if ((entry.t === 'ret' || entry.t === 'loose') && (entry.retUnit === 'tray' || entry.retUnit === 'carton')) {
    base.retUnit = entry.retUnit;
  }
  return base;
}

export function sanitizeCollectionPayload(item: CollectionItem) {
  const d = DATE_PATTERN.test(item.d) ? item.d : new Date().toISOString().slice(0, 10);
  const cl = (item.cl || '').trim().slice(0, MAX_CLIENT_LENGTH);
  return {
    d,
    rep: (item.rep || '').trim().slice(0, MAX_REP_LENGTH),
    cl: cl || 'Client',
    item: (item.item || '').trim().slice(0, MAX_ITEM_LENGTH),
    qty: Math.max(0, Number(item.qty) || 0),
    price: Math.max(0, Number(item.price) || 0),
    cash: Math.max(0, Number(item.cash) || 0),
    tr: Math.max(0, Number(item.tr) || 0),
    coin: Math.max(0, Number(item.coin) || 0),
    rem: (item.rem || '').trim().slice(0, MAX_REM_LENGTH),
  };
}

export function sanitizeExpensePayload(exp: ExpenseItem) {
  const d = DATE_PATTERN.test(exp.d) ? exp.d : new Date().toISOString().slice(0, 10);
  return {
    d,
    n: ((exp.n || '').trim() || 'Expense').slice(0, MAX_ITEM_LENGTH),
    amt: Math.max(0.01, Number(exp.amt) || 0.01),
  };
}

export const SALESMAN_EXPENSE_CATEGORIES: SalesmanExpenseCategory[] = [
  'Vehicle Work',
  'Food',
  'Unloading',
  'Diesel',
  'Puncher',
  'Other',
];

export const SALESMAN_EXPENSE_CATEGORY_ALLOWLIST: SalesmanExpenseCategory[] = [
  'Vehicle Work',
  'Food',
  'Unloading',
  'Diesel',
  'Puncher',
  'Vehicle',
  'Loading',
  'Parking',
  'Other',
];

export function sanitizeStaffPayload(
  email: string,
  role: UserRole,
  name: string,
  repName?: string,
  assignedSheet?: SheetId,
  pageFlags?: {
    canViewSales?: boolean;
    canViewDeliveries?: boolean;
    canAddSale?: boolean;
    canViewStock?: boolean;
    canViewExpenses?: boolean;
    canViewCustomers?: boolean;
    canViewCollections?: boolean;
    canViewReports?: boolean;
    canViewUtilities?: boolean;
  },
  phoneRaw?: string
) {
  const base: {
    email: string;
    role: UserRole;
    name: string;
    repName?: string;
    assignedSheet?: SheetId;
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
  } = {
    email: normalizeEmail(email),
    role,
    name: name.trim().slice(0, MAX_NAME_LENGTH),
  };
  if (typeof phoneRaw === 'string' && phoneRaw.trim()) {
    const normalizedPhone = normalizePhoneE164(phoneRaw);
    if (E164_PHONE_PATTERN.test(normalizedPhone)) {
      base.phone = normalizedPhone;
    }
  }
  if (role === 'salesman') {
    const cleanRep = (repName || '').trim().slice(0, MAX_REP_LENGTH);
    if (cleanRep) base.repName = cleanRep;
    base.assignedSheet = assignedSheet === 'shop' ? 'shop' : 'warehouse';
    base.canViewSales = pageFlags?.canViewSales !== false;
    base.canViewDeliveries = pageFlags?.canViewDeliveries !== false;
    base.canAddSale = pageFlags?.canAddSale === true;
    base.canViewStock = pageFlags?.canViewStock !== false;
    base.canViewExpenses = pageFlags?.canViewExpenses !== false;
    base.canViewCustomers = pageFlags?.canViewCustomers !== false;
    base.canViewCollections = pageFlags?.canViewCollections !== false;
    base.canViewReports = pageFlags?.canViewReports !== false;
    base.canViewUtilities = pageFlags?.canViewUtilities !== false;
  } else if (role === 'shop_staff' || role === 'warehouse_staff') {
    base.canViewSales = pageFlags?.canViewSales !== false;
    base.canAddSale = pageFlags?.canAddSale !== false;
    base.canViewStock = pageFlags?.canViewStock !== false;
    if (role === 'shop_staff') {
      base.canViewExpenses = pageFlags?.canViewExpenses !== false;
    }
  }
  return base;
}

export function sanitizeSalesmanExpensePayload(
  item: Omit<SalesmanExpenseItem, 'id' | 'createdAtMs'>
) {
  const d = DATE_PATTERN.test(item.d) ? item.d : new Date().toISOString().slice(0, 10);
  const category: SalesmanExpenseCategory = SALESMAN_EXPENSE_CATEGORY_ALLOWLIST.includes(
    item.category
  )
    ? item.category
    : 'Other';
  const rawAmt = Number(item.amt);
  const amt = Number.isFinite(rawAmt) && rawAmt > 0 ? Math.round(rawAmt * 100) / 100 : 0.01;
  const out: {
    d: string;
    rep: string;
    email: string;
    sheet: SheetId;
    category: SalesmanExpenseCategory;
    note: string;
    amt: number;
    receiptData?: string;
  } = {
    d,
    rep: ((item.rep || '').trim() || 'Salesman').slice(0, MAX_REP_LENGTH),
    email: normalizeEmail(item.email),
    sheet: (item.sheet === 'shop' ? 'shop' : 'warehouse') as SheetId,
    category,
    note: (item.note || '').trim().slice(0, 160),
    amt,
  };
  if (
    typeof item.receiptData === 'string' &&
    item.receiptData.length >= MIN_AVATAR_LENGTH &&
    item.receiptData.length <= MAX_AVATAR_LENGTH &&
    AVATAR_DATA_URL_PATTERN.test(item.receiptData)
  ) {
    out.receiptData = item.receiptData;
  }
  return out;
}

function safeDate(raw: string): string {
  return DATE_PATTERN.test(raw) ? raw : new Date().toISOString().slice(0, 10);
}

function safeNonNeg(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0;
}

export function sanitizeClientBalancePayload(item: Omit<ClientBalanceItem, 'id'>) {
  const d = safeDate(item.d);
  return {
    d,
    month: ((item.month || monthNameFromISO(d)).trim() || 'December').slice(0, 20),
    client: ((item.client || '').trim() || 'Client').slice(0, 120),
    location: (item.location || '').trim().slice(0, 100),
    due: safeNonNeg(item.due),
    comment: (item.comment || '').trim().slice(0, 200),
    status: item.status === 'Done' ? 'Done' : 'Pending',
  };
}

export function sanitizeEmpAdvancePayload(item: Omit<EmpAdvanceItem, 'id'>) {
  const d = safeDate(item.d);
  const paidDate = item.paidDate && DATE_PATTERN.test(item.paidDate) ? item.paidDate : '';
  return {
    d,
    month: ((item.month || monthNameFromISO(d)).trim() || 'December').slice(0, 20),
    employee: ((item.employee || '').trim() || 'Employee').slice(0, 80),
    due: safeNonNeg(item.due),
    paid: safeNonNeg(item.paid),
    paidDate,
    comment: (item.comment || '').trim().slice(0, 160),
    source: (item.source || '').trim().slice(0, 60),
    status: item.status === 'Done' ? 'Done' : 'Pending',
  };
}

export function sanitizeDetailedExpensePayload(item: Omit<DetailedExpenseItem, 'id'>) {
  const d = safeDate(item.d);
  const puncher = safeNonNeg(item.puncher);
  const vehicle = safeNonNeg(item.vehicle);
  const loading = safeNonNeg(item.loading);
  const diesel = safeNonNeg(item.diesel);
  const other = safeNonNeg(item.other);
  const packing = safeNonNeg(item.packing);
  const catSum = Math.round((puncher + vehicle + loading + diesel + other + packing) * 100) / 100;
  return {
    d,
    month: ((item.month || monthNameFromISO(d)).trim() || 'December').slice(0, 20),
    person: ((item.person || '').trim() || 'Office').slice(0, 80),
    purpose: (item.purpose || '').trim().slice(0, 200),
    puncher,
    vehicle,
    loading,
    diesel,
    other,
    packing,
    amount: catSum > 0 ? catSum : safeNonNeg(item.amount),
    paidBy: (item.paidBy || '').trim().slice(0, 80),
    status: item.status === 'Pending' ? 'Pending' : 'Done',
  };
}

export function sanitizeGhadheerPayload(item: Omit<GhadheerEntry, 'id'>) {
  const d = safeDate(item.d);
  return {
    d,
    month: ((item.month || monthNameFromISO(d)).trim() || 'December').slice(0, 20),
    scope: item.scope === 'Shop' ? 'Shop' : 'Warehouse',
    invoiceNo: (item.invoiceNo || '').trim().slice(0, 60),
    driver: (item.driver || '').trim().slice(0, 80),
    returnQty: safeNonNeg(item.returnQty),
    returnSize: (item.returnSize || '').trim().slice(0, 40),
    qty: safeNonNeg(item.qty),
    invoiceAmount: safeNonNeg(item.invoiceAmount),
    paidBy: (item.paidBy || '').trim().slice(0, 80),
    paidAmount: safeNonNeg(item.paidAmount),
    status: item.status === 'Done' ? 'Done' : 'Open',
  };
}

function sanitizePackerCell(cell: PackerCell | undefined): PackerCell {
  const c = safeNonNeg(cell?.c);
  const sp = safeNonNeg(cell?.sp);
  const cash = safeNonNeg(cell?.cash);
  const status =
    cell?.status === 'Paid'
      ? 'Paid'
      : cell?.status === 'Pending'
      ? 'Pending'
      : c || sp || cash
      ? 'Pending'
      : '';
  return { c, sp, cash, status };
}

export function sanitizePackingDayPayload(item: Omit<PackingDayRecord, 'id'>) {
  const d = safeDate(item.d);
  const musthaq = sanitizePackerCell(item.musthaq);
  const sherKhan = sanitizePackerCell(item.sherKhan);
  const sufiyan = sanitizePackerCell(item.sufiyan);
  const naseem = sanitizePackerCell(item.naseem);
  const extra = sanitizePackerCell(item.extra);
  const totalQty =
    Math.round(
      (musthaq.c +
        musthaq.sp +
        sherKhan.c +
        sherKhan.sp +
        sufiyan.c +
        sufiyan.sp +
        naseem.c +
        naseem.sp +
        extra.c +
        extra.sp) *
        100
    ) / 100;
  const totalCash =
    Math.round((musthaq.cash + sherKhan.cash + sufiyan.cash + naseem.cash + extra.cash) * 100) /
    100;
  return {
    d,
    month: ((item.month || monthNameFromISO(d)).trim() || 'December').slice(0, 20),
    day: (item.day || '').trim().slice(0, 20),
    musthaq,
    sherKhan,
    sufiyan,
    naseem,
    extra,
    totalQty,
    totalCash,
  };
}

export function sanitizeMunnaLoadPayload(item: Omit<MunnaLoadItem, 'id'>) {
  const d = safeDate(item.d);
  const scope = item.scope === 'SH' ? 'SH' : item.scope === 'WH-SH' ? 'WH-SH' : 'WH';
  return {
    d,
    month: ((item.month || monthNameFromISO(d)).trim() || 'December').slice(0, 20),
    scope,
    brand: (item.brand || '').trim().slice(0, 180),
    qty: safeNonNeg(item.qty),
    cash: safeNonNeg(item.cash),
    status: item.status === 'Paid' ? 'Paid' : 'Pending',
    batch: (item.batch || '').trim().slice(0, 40),
  };
}

function safeMoney(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function safeOptionalDate(raw: unknown): string {
  const s = String(raw || '').trim();
  return DATE_PATTERN.test(s) ? s : '';
}

export function sanitizeBillingCustomerPayload(
  item: Omit<BillingCustomer, 'id' | 'createdAtMs'>
) {
  const out: {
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
  } = {
    name: ((item.name || '').trim() || 'Customer').slice(0, 160),
    phone: (item.phone || '').trim().slice(0, 40),
    vatNo: (item.vatNo || '').trim().slice(0, 40),
    address: (item.address || '').trim().slice(0, 200),
  };
  if (typeof item.area === 'string' && item.area.trim()) {
    out.area = item.area.trim().slice(0, 80);
  }
  if (typeof item.beatDay === 'string' && item.beatDay.trim()) {
    out.beatDay = item.beatDay.trim().slice(0, 20);
  }
  if (Number.isFinite(Number(item.beatOrder)) && Number(item.beatOrder) >= 0) {
    out.beatOrder = Math.floor(Number(item.beatOrder));
  }
  if (Number.isFinite(Number(item.creditLimit)) && Number(item.creditLimit) >= 0) {
    out.creditLimit = safeNonNeg(item.creditLimit);
  }
  if (
    typeof item.lat === 'number' &&
    typeof item.lng === 'number' &&
    Number.isFinite(item.lat) &&
    Number.isFinite(item.lng) &&
    item.lat >= -90 &&
    item.lat <= 90 &&
    item.lng >= -180 &&
    item.lng <= 180
  ) {
    out.lat = Number(item.lat.toFixed(6));
    out.lng = Number(item.lng.toFixed(6));
  }
  if (typeof item.assignedRep === 'string' && item.assignedRep.trim()) {
    out.assignedRep = item.assignedRep.trim().slice(0, MAX_REP_LENGTH);
  }
  return out;
}

export const RECEIPT_MODE_ALLOWLIST: ReceiptPaymentMode[] = ['cash', 'upi', 'cheque', 'transfer'];
export const VISIT_OUTCOME_ALLOWLIST: VisitOutcome[] = [
  'order_taken',
  'payment_only',
  'shop_closed',
  'sufficient_stock',
  'owner_unavailable',
  'price_issue',
  'other',
];

export function sanitizeSalesmanReceiptPayload(
  item: Omit<SalesmanReceipt, 'id' | 'createdAtMs'>
) {
  const mode: ReceiptPaymentMode = RECEIPT_MODE_ALLOWLIST.includes(item.mode) ? item.mode : 'cash';
  const rawAmt = Number(item.amt);
  const out: {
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
  } = {
    receiptNo: ((item.receiptNo || '').trim() || `RCP-${Date.now().toString().slice(-6)}`).slice(0, 40),
    d: safeDate(item.d),
    rep: ((item.rep || '').trim() || 'Salesman').slice(0, MAX_REP_LENGTH),
    email: normalizeEmail(item.email),
    sheet: (item.sheet === 'shop' ? 'shop' : 'warehouse') as SheetId,
    customer: ((item.customer || '').trim() || 'Customer').slice(0, 160),
    mode,
    amt: Number.isFinite(rawAmt) && rawAmt > 0 ? Math.round(rawAmt * 100) / 100 : 0.01,
    refNo: (item.refNo || '').trim().slice(0, 60),
    note: (item.note || '').trim().slice(0, 200),
  };
  if (mode === 'cheque' && item.chequeDate && DATE_PATTERN.test(item.chequeDate)) {
    out.chequeDate = item.chequeDate;
  }
  return out;
}

export function sanitizeSalesmanVisitPayload(
  item: Omit<SalesmanVisit, 'id' | 'createdAtMs'>
) {
  const outcome: VisitOutcome = VISIT_OUTCOME_ALLOWLIST.includes(item.outcome)
    ? item.outcome
    : 'other';
  const out: {
    d: string;
    rep: string;
    email: string;
    customer: string;
    outcome: VisitOutcome;
    note: string;
    lat?: number;
    lng?: number;
  } = {
    d: safeDate(item.d),
    rep: ((item.rep || '').trim() || 'Salesman').slice(0, MAX_REP_LENGTH),
    email: normalizeEmail(item.email),
    customer: ((item.customer || '').trim() || 'Outlet').slice(0, 160),
    outcome,
    note: (item.note || '').trim().slice(0, 200),
  };
  if (
    typeof item.lat === 'number' &&
    typeof item.lng === 'number' &&
    Number.isFinite(item.lat) &&
    Number.isFinite(item.lng) &&
    item.lat >= -90 &&
    item.lat <= 90 &&
    item.lng >= -180 &&
    item.lng <= 180
  ) {
    out.lat = Number(item.lat.toFixed(6));
    out.lng = Number(item.lng.toFixed(6));
  }
  return out;
}

export function sanitizeSalesmanAttendancePayload(
  item: Omit<SalesmanAttendance, 'id' | 'createdAtMs'>
) {
  const out: Record<string, unknown> = {
    d: safeDate(item.d),
    rep: ((item.rep || '').trim() || 'Salesman').slice(0, MAX_REP_LENGTH),
    email: normalizeEmail(item.email),
    checkInAtMs: Math.max(0, Math.floor(Number(item.checkInAtMs) || Date.now())),
    note: (item.note || '').trim().slice(0, 160),
  };
  if (
    typeof item.checkInLat === 'number' &&
    typeof item.checkInLng === 'number' &&
    Number.isFinite(item.checkInLat) &&
    Number.isFinite(item.checkInLng)
  ) {
    out.checkInLat = Math.max(-90, Math.min(90, Number(item.checkInLat.toFixed(6))));
    out.checkInLng = Math.max(-180, Math.min(180, Number(item.checkInLng.toFixed(6))));
  }
  if (
    typeof item.checkInSelfie === 'string' &&
    item.checkInSelfie.length >= MIN_AVATAR_LENGTH &&
    item.checkInSelfie.length <= MAX_AVATAR_LENGTH &&
    AVATAR_DATA_URL_PATTERN.test(item.checkInSelfie)
  ) {
    out.checkInSelfie = item.checkInSelfie;
  }
  if (typeof item.checkOutAtMs === 'number' && item.checkOutAtMs > 0) {
    out.checkOutAtMs = Math.floor(item.checkOutAtMs);
  }
  if (
    typeof item.checkOutLat === 'number' &&
    typeof item.checkOutLng === 'number' &&
    Number.isFinite(item.checkOutLat) &&
    Number.isFinite(item.checkOutLng)
  ) {
    out.checkOutLat = Math.max(-90, Math.min(90, Number(item.checkOutLat.toFixed(6))));
    out.checkOutLng = Math.max(-180, Math.min(180, Number(item.checkOutLng.toFixed(6))));
  }
  return out;
}

export function sanitizeSalesmanTargetPayload(
  item: Omit<SalesmanTarget, 'id' | 'updatedAtMs'>
) {
  const month = /^\d{4}-\d{2}$/.test(item.month)
    ? item.month
    : new Date().toISOString().slice(0, 7);
  return {
    email: normalizeEmail(item.email),
    rep: ((item.rep || '').trim() || 'Salesman').slice(0, MAX_REP_LENGTH),
    month,
    targetAmt: safeNonNeg(item.targetAmt),
    incentivePct: Math.max(0, Math.min(100, safeNonNeg(item.incentivePct))),
  };
}

export function sanitizeSalesmanDayClosePayload(
  item: Omit<SalesmanDayClose, 'id'>
) {
  return {
    d: safeDate(item.d),
    rep: ((item.rep || '').trim() || 'Salesman').slice(0, MAX_REP_LENGTH),
    email: normalizeEmail(item.email),
    totalBilled: safeNonNeg(item.totalBilled),
    totalReturns: safeNonNeg(item.totalReturns),
    cashCollected: safeNonNeg(item.cashCollected),
    digitalCollected: safeNonNeg(item.digitalCollected),
    chequeCollected: safeNonNeg(item.chequeCollected),
    totalExpenses: safeNonNeg(item.totalExpenses),
    expectedCash: safeMoney(item.expectedCash),
    physicalCash: safeNonNeg(item.physicalCash),
    physicalCheque: safeNonNeg(item.physicalCheque),
    variance: safeMoney(item.variance),
    note: (item.note || '').trim().slice(0, 200),
    closedAtMs: Math.max(0, Math.floor(Number(item.closedAtMs) || Date.now())),
  };
}

export function sanitizeBillingInvoicePayload(
  item: Omit<BillingInvoice, 'id' | 'createdAtMs'>
) {
  const items: BillingLineItem[] = (Array.isArray(item.items) ? item.items : [])
    .slice(0, 100)
    .map((line) => {
      const qty = Math.max(0.01, safeMoney(line.qty));
      const rate = Math.max(0, safeMoney(line.rate));
      const unitFactor =
        Number.isFinite(Number(line.unitFactor)) && Number(line.unitFactor) > 0
          ? Math.round(Number(line.unitFactor) * 100) / 100
          : 1;
      const cleanLine: BillingLineItem = {
        productIdx: Math.max(0, Math.floor(Number(line.productIdx) || 0)),
        name: ((line.name || '').trim() || 'Item').slice(0, 120),
        qty,
        rate,
        amount: Math.max(0, safeMoney(line.amount || qty * rate)),
        unit: ((line.unit || 'Carton').trim() || 'Carton').slice(0, 24),
        unitFactor,
      };
      if (line.barcode && line.barcode.trim()) {
        cleanLine.barcode = line.barcode.trim().slice(0, 60);
      }
      return cleanLine;
    });

  return {
    invoiceNo: ((item.invoiceNo || '').trim() || 'INV-0001').slice(0, 40),
    d: safeDate(item.d),
    company: ((item.company || '').trim() || 'DORAR DAMMAM TRADING EST').slice(0, 120),
    sheet: (item.sheet === 'shop' ? 'shop' : 'warehouse') as SheetId,
    customer: ((item.customer || '').trim() || 'Walk-in Customer').slice(0, 160),
    customerPhone: (item.customerPhone || '').trim().slice(0, 40),
    customerVatNo: (item.customerVatNo || '').trim().slice(0, 40),
    rep: (item.rep || '').trim().slice(0, MAX_REP_LENGTH),
    reference: (item.reference || '').trim().slice(0, 120),
    bankDetails: (item.bankDetails || '').trim().slice(0, 120),
    ourRefNo: (item.ourRefNo || '').trim().slice(0, 60),
    poRefNo: (item.poRefNo || '').trim().slice(0, 60),
    poDate: safeOptionalDate(item.poDate),
    deliveryNoteNo: (item.deliveryNoteNo || '').trim().slice(0, 60),
    deliveryNoteDate: safeOptionalDate(item.deliveryNoteDate),
    items,
    totalAmount: Math.max(0, safeMoney(item.totalAmount)),
    offer: Math.max(0, safeMoney(item.offer)),
    discountIncVat: Math.max(0, safeMoney(item.discountIncVat)),
    vatPercent: Math.max(0, Math.min(100, safeMoney(item.vatPercent))),
    vatAmount: Math.max(0, safeMoney(item.vatAmount)),
    netAmount: Math.max(0, safeMoney(item.netAmount)),
    roundOff: safeMoney(item.roundOff),
    payable: Math.max(0, safeMoney(item.payable)),
    cashAmt: Math.max(0, safeMoney(item.cashAmt)),
    bankAmt: Math.max(0, safeMoney(item.bankAmt)),
    creditAmt: Math.max(0, safeMoney(item.creditAmt)),
    tenderedCash: Math.max(0, safeMoney(item.tenderedCash)),
    changeAmt: Math.max(0, safeMoney(item.changeAmt)),
    notes: (item.notes || '').trim().slice(0, 300),
    entryId: ((item.entryId || '').trim() || makeDocId('inv')).slice(0, MAX_ID_LENGTH),
  };
}


