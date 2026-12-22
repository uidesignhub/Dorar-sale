import {
  CollectionItem,
  Entry,
  EntryType,
  ExpenseItem,
  PaymentStatus,
  Product,
  ReturnUnit,
  SalesmanExpenseCategory,
  SalesmanExpenseItem,
  SheetId,
  UserRole,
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
  if (entry.t === 'ret' && (entry.retUnit === 'tray' || entry.retUnit === 'carton')) {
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
  canViewStock?: boolean
) {
  const base: {
    email: string;
    role: UserRole;
    name: string;
    repName?: string;
    assignedSheet?: SheetId;
    canViewStock?: boolean;
  } = {
    email: normalizeEmail(email),
    role,
    name: name.trim().slice(0, MAX_NAME_LENGTH),
  };
  if (role === 'salesman') {
    const cleanRep = (repName || '').trim().slice(0, MAX_REP_LENGTH);
    if (cleanRep) base.repName = cleanRep;
    base.assignedSheet = assignedSheet === 'shop' ? 'shop' : 'warehouse';
    base.canViewStock = canViewStock !== false;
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
  return {
    d,
    rep: ((item.rep || '').trim() || 'Salesman').slice(0, MAX_REP_LENGTH),
    email: normalizeEmail(item.email),
    sheet: (item.sheet === 'shop' ? 'shop' : 'warehouse') as SheetId,
    category,
    note: (item.note || '').trim().slice(0, 160),
    amt,
  };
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

