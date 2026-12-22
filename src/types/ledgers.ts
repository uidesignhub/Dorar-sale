export type ClientBalanceStatus = 'Pending' | 'Done';

export interface ClientBalanceItem {
  id?: string;
  /** ISO date YYYY-MM-DD */
  d: string;
  month: string;
  client: string;
  location: string;
  due: number;
  comment: string;
  status: ClientBalanceStatus;
}

export type EmpAdvanceStatus = 'Pending' | 'Done';

export interface EmpAdvanceItem {
  id?: string;
  d: string;
  month: string;
  employee: string;
  due: number;
  paid: number;
  /** ISO date YYYY-MM-DD or empty string */
  paidDate: string;
  comment: string;
  source: string;
  status: EmpAdvanceStatus;
}

export type DetailedExpenseStatus = 'Pending' | 'Done';

export interface DetailedExpenseItem {
  id?: string;
  d: string;
  month: string;
  person: string;
  purpose: string;
  puncher: number;
  vehicle: number;
  loading: number;
  diesel: number;
  other: number;
  packing: number;
  amount: number;
  paidBy: string;
  status: DetailedExpenseStatus;
}

export type GhadheerStatus = 'Done' | 'Open';
export type GhadheerScope = 'Warehouse' | 'Shop';

export interface GhadheerEntry {
  id?: string;
  d: string;
  month: string;
  scope: GhadheerScope;
  invoiceNo: string;
  driver: string;
  returnQty: number;
  returnSize: string;
  qty: number;
  invoiceAmount: number;
  paidBy: string;
  paidAmount: number;
  status: GhadheerStatus;
}

export type PackerKey = 'musthaq' | 'sherKhan' | 'sufiyan' | 'naseem' | 'extra';

export interface PackerCell {
  c: number;
  sp: number;
  cash: number;
  status: '' | 'Paid' | 'Pending';
}

export interface PackingDayRecord {
  id?: string;
  d: string;
  month: string;
  day: string;
  musthaq: PackerCell;
  sherKhan: PackerCell;
  sufiyan: PackerCell;
  naseem: PackerCell;
  extra: PackerCell;
  totalQty: number;
  totalCash: number;
}

export type MunnaScope = 'WH' | 'SH' | 'WH-SH';
export type MunnaStatus = 'Paid' | 'Pending';

export interface MunnaLoadItem {
  id?: string;
  d: string;
  month: string;
  scope: MunnaScope;
  brand: string;
  qty: number;
  cash: number;
  status: MunnaStatus;
  batch: string;
}

export const PACKER_META: { key: PackerKey; label: string; short: string }[] = [
  { key: 'musthaq', label: 'Musthaq', short: 'MS' },
  { key: 'sherKhan', label: 'Sher Khan', short: 'SK' },
  { key: 'sufiyan', label: 'Sufiyan', short: 'SF' },
  { key: 'naseem', label: 'Naseem', short: 'NS' },
  { key: 'extra', label: 'Extra / Past', short: 'EX' },
];

export const MONTHS_ORDER = [
  'December',
  'November',
  'October',
  'September',
  'August',
  'July',
  'June',
  'May',
  'April',
  'March',
  'February',
  'January',
];

export function monthNameFromISO(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const names = [
    '',
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return names[m] || 'December';
}

export function fmtSAR(n: number): string {
  const v = Number(n) || 0;
  return v.toLocaleString('en-US', {
    minimumFractionDigits: Math.abs(v % 1) > 0.001 ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

export function downloadLedgerCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
