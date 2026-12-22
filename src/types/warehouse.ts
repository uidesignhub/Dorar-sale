export type EntryType = 'sale' | 'in' | 'ret' | 'loose' | 'broken' | 'xfer';

export type TabId =
  | 'day'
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
  | 'more';

export type SheetId = 'warehouse' | 'shop';

export type ViewScope = 'warehouse' | 'shop' | 'combined';

export type ThemeMode = 'system' | 'light' | 'dark';

export type UserRole = 'admin' | 'shop_staff' | 'warehouse_staff' | 'salesman';

export interface StaffMember {
  email: string;
  role: UserRole;
  name: string;
  /** Linked entry.rep name for salesman accounts */
  repName?: string;
  /** Assigned sheet ('warehouse' | 'shop') for salesman accounts */
  assignedSheet?: SheetId;
  /** Admin-controlled flag: whether salesman can view Stock page (defaults to true) */
  canViewStock?: boolean;
}

export interface StaffProfile {
  role: UserRole;
  name: string;
  repName: string;
  assignedSheet: SheetId;
  canViewStock?: boolean;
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
