import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Landmark,
  Layers,
  Pencil,
  Plus,
  Search,
  Share2,
  Square,
  Store,
  Trash2,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import {
  ENTRY_LABEL,
  calcEntryTotal,
  computeStock,
  fmt,
  fmtSAR,
  formatShortDate,
  getSheet,
  productName,
  shiftDateISO,
  sumQty,
  todayISO,
} from '../data/seed';
import { shareTextSummary } from '../lib/shareSummary';
import {
  BillingInvoice,
  DeliveryAssignment,
  Entry,
  EntryType,
  PaymentStatus,
  SalesmanExpenseItem,
  SalesmanReceipt,
  SheetId,
  UserRole,
  ViewScope,
  WarehouseState,
} from '../types/warehouse';
import { DetailedExpenseItem } from '../types/ledgers';
import { getPendingCashDeliveries } from '../lib/dispatchStore';
import { ConfirmSheet } from './ConfirmSheet';
import { DatePickerBar } from './DatePickerBar';
import { StockMovementChart } from './StockMovementChart';
import { useI18n } from '../lib/i18n';

interface DayViewProps {
  state: WarehouseState;
  userRole: UserRole;
  userEmail?: string;
  scope: ViewScope;
  onScopeChange: (s: ViewScope) => void;
  date: string;
  onDateChange: (d: string) => void;
  onAddNew: (targetSheet: SheetId) => void;
  onEditEntry: (sheet: SheetId, index: number) => void;
  onDeleteEntry: (sheet: SheetId, index: number) => void;
  onUpdatePayment: (
    sheet: SheetId,
    index: number,
    patch: { payStatus: PaymentStatus; paidAmt: number; payNote?: string }
  ) => void;
  onGoStockScope: (targetScope: ViewScope) => void;
  deliveryAssignments?: DeliveryAssignment[];
  billingInvoices?: BillingInvoice[];
  salesmanReceipts?: SalesmanReceipt[];
  salesmanExpenses?: SalesmanExpenseItem[];
  detailedExpenses?: DetailedExpenseItem[];
  onOpenCollections?: () => void;
  onOpenExpenses?: () => void;
  onOpenCashPendingDeliveries?: () => void;
  onOpenDailySalesPage?: () => void;
  onToast: (msg: string) => void;
}

interface ScopedEntry {
  sheet: SheetId;
  index: number;
  entry: Entry;
}

function friendlyDateHeading(iso: string): string {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function greetingName(email: string | undefined, role: UserRole): string {
  if (email) {
    const raw = email.split('@')[0].replace(/[._-]+/g, ' ').trim();
    if (raw) {
      return raw.charAt(0).toUpperCase() + raw.slice(1).split(' ')[0];
    }
  }
  if (role === 'shop_staff') return 'Shop Team';
  if (role === 'warehouse_staff') return 'Warehouse';
  return 'Dorar';
}

const SHORT_TYPE: Record<EntryType, string> = {
  sale: 'OUT',
  in: 'IN',
  ret: 'RET',
  loose: 'LSE',
  broken: 'DMG',
  xfer: 'XFR',
};

export const DayView: React.FC<DayViewProps> = ({
  state,
  userRole,
  userEmail,
  scope: rawScope,
  onScopeChange,
  date,
  onDateChange,
  onAddNew,
  onEditEntry,
  onDeleteEntry,
  onUpdatePayment,
  onGoStockScope,
  deliveryAssignments = [],
  billingInvoices = [],
  salesmanReceipts = [],
  salesmanExpenses = [],
  detailedExpenses = [],
  onOpenCollections,
  onOpenExpenses,
  onOpenCashPendingDeliveries,
  onOpenDailySalesPage,
  onToast,
}) => {
  const { t } = useI18n();
  const isShopOnly = userRole === 'shop_staff';
  const isWarehouseOnly = userRole === 'warehouse_staff';
  const isRestrictedStaff = isShopOnly || isWarehouseOnly;
  const scope: ViewScope = isShopOnly ? 'shop' : isWarehouseOnly ? 'warehouse' : rawScope;

  const [typeFilter, setTypeFilter] = useState<'all' | EntryType>('all');
  const [payFilter, setPayFilter] = useState<'all' | 'cash_pending' | 'paid'>('all');
  const [repFilter, setRepFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [showLowStock, setShowLowStock] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScopedEntry | null>(null);
  const [activeSaleSheet, setActiveSaleSheet] = useState<{
    sheet: SheetId;
    index: number;
    entry: Entry;
    totalAmt: number;
    pendingAmt: number;
    qty: number;
  } | null>(null);

  const whStock = useMemo(() => computeStock(state), [state]);
  const shopStock = useMemo(() => computeStock(state.shop), [state.shop]);

  const whTotalUnits = useMemo(() => whStock.reduce((a, x) => a + x.c, 0), [whStock]);
  const shopTotalUnits = useMemo(() => shopStock.reduce((a, x) => a + x.c, 0), [shopStock]);
  const combinedTotalUnits = whTotalUnits + shopTotalUnits;

  const activeTotalUnits =
    scope === 'warehouse'
      ? whTotalUnits
      : scope === 'shop'
      ? shopTotalUnits
      : combinedTotalUnits;

  const dayEntries: ScopedEntry[] = useMemo(() => {
    const list: ScopedEntry[] = [];
    if (scope === 'warehouse' || scope === 'combined') {
      state.E.forEach((entry, index) => {
        if (entry.d === date) list.push({ sheet: 'warehouse', index, entry });
      });
    }
    if (scope === 'shop' || scope === 'combined') {
      state.shop.E.forEach((entry, index) => {
        if (entry.d === date) list.push({ sheet: 'shop', index, entry });
      });
    }
    return list;
  }, [state.E, state.shop.E, date, scope]);

  const daySales = useMemo(
    () => dayEntries.filter(({ entry }) => entry.t === 'sale'),
    [dayEntries]
  );
  const totalSoldQty = useMemo(
    () => daySales.reduce((acc, { entry }) => acc + sumQty(entry.q), 0),
    [daySales]
  );
  const dayInQty = useMemo(
    () =>
      dayEntries
        .filter(({ entry }) => entry.t === 'in' || entry.t === 'ret')
        .reduce((acc, { entry }) => acc + sumQty(entry.q), 0),
    [dayEntries]
  );
  const uniqueClients = useMemo(
    () => new Set(daySales.map(({ entry }) => entry.cl.trim()).filter(Boolean)).size,
    [daySales]
  );

  const repBreakdown = useMemo(() => {
    const map = new Map<string, { qty: number; count: number }>();
    for (const { sheet, entry } of daySales) {
      const baseRep = entry.rep.trim() || 'Unassigned';
      const label =
        scope === 'combined' ? `${baseRep} (${sheet === 'shop' ? 'Shop' : 'WH'})` : baseRep;
      const cur = map.get(label) || { qty: 0, count: 0 };
      cur.qty += sumQty(entry.q);
      cur.count += 1;
      map.set(label, cur);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].qty - a[1].qty);
  }, [daySales, scope]);

  const maxRepQty = repBreakdown.length > 0 ? repBreakdown[0][1].qty : 1;

  const paymentSummary = useMemo(() => {
    let salesAmt = 0;
    let cashReceived = 0;
    let transferReceived = 0;
    let pendingAmt = 0;
    let cashCount = 0;
    let transferCount = 0;
    let pendingCount = 0;
    for (const { sheet, entry } of daySales) {
      const sheetP = getSheet(state, sheet).P;
      const amt = Number(entry.amt) > 0 ? Number(entry.amt) : calcEntryTotal(sheetP, entry.q);
      const status: PaymentStatus =
        entry.payStatus === 'cash' || entry.payStatus === 'transfer' ? entry.payStatus : 'pending';
      const received =
        status === 'pending'
          ? 0
          : Number(entry.paidAmt) > 0
          ? Number(entry.paidAmt)
          : amt;
      salesAmt += amt;
      if (status === 'cash') {
        cashReceived += received;
        cashCount += 1;
        if (amt > received) pendingAmt += amt - received;
      } else if (status === 'transfer') {
        transferReceived += received;
        transferCount += 1;
        if (amt > received) pendingAmt += amt - received;
      } else {
        pendingAmt += amt;
        pendingCount += 1;
      }
    }
    return { salesAmt, cashReceived, transferReceived, pendingAmt, cashCount, transferCount, pendingCount };
  }, [daySales, state]);

  // All-logins daily executive totals for the Hero Card (Admin only):
  // Total Sale (WH + Shop + Salesmen), Total Collection (all logins, no double counting),
  // and Total Expense (WH + Shop + Salesman Field + Office Detailed Expenses)
  const allLoginsDailyTotals = useMemo(() => {
    const toLocalISODate = (ms: number): string => {
      const dt = new Date(ms);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    let totalSales = 0;
    let totalSaleCount = 0;
    let whSaleQty = 0;
    let shopSaleQty = 0;
    let saleCashOrTransfer = 0;
    const paidEntryIds = new Set<string>();

    const scanSheetSales = (sh: SheetId, entries: Entry[]) => {
      const sheetP = getSheet(state, sh).P;
      for (const entry of entries) {
        if (entry.d !== date || entry.t !== 'sale') continue;
        const amt = Number(entry.amt) > 0 ? Number(entry.amt) : calcEntryTotal(sheetP, entry.q);
        const qty = sumQty(entry.q);
        totalSales += amt;
        totalSaleCount += 1;
        if (sh === 'warehouse') whSaleQty += qty;
        else shopSaleQty += qty;
        const status: PaymentStatus =
          entry.payStatus === 'cash' || entry.payStatus === 'transfer'
            ? entry.payStatus
            : 'pending';
        if (status === 'cash' || status === 'transfer') {
          const received = Number(entry.paidAmt) > 0 ? Number(entry.paidAmt) : amt;
          saleCashOrTransfer += received;
          if (entry.id) paidEntryIds.add(entry.id);
        }
      }
    };
    scanSheetSales('warehouse', state.E);
    scanSheetSales('shop', state.shop.E);

    let deliveryCollected = 0;
    if (deliveryAssignments.length > 0) {
      const invoiceToEntry = new Map<string, string>();
      for (const inv of billingInvoices) {
        if (inv.id && inv.entryId) invoiceToEntry.set(inv.id, inv.entryId);
      }
      for (const a of deliveryAssignments) {
        if (a.status !== 'completed') continue;
        const settledDate = a.completedAtMs ? toLocalISODate(a.completedAtMs) : a.d;
        if (settledDate !== date) continue;
        const linkedEntryId = invoiceToEntry.get(a.invoiceId) || a.invoiceId;
        if (paidEntryIds.has(linkedEntryId)) continue;
        deliveryCollected += (Number(a.paidAmt) || 0) + (Number(a.transferAmt) || 0);
      }
    }

    let whCollection = 0;
    for (const c of state.C) {
      if (c.d !== date) continue;
      whCollection += (Number(c.cash) || 0) + (Number(c.tr) || 0) + (Number(c.coin) || 0);
    }
    let shopCollection = 0;
    for (const c of state.shop.C) {
      if (c.d !== date) continue;
      shopCollection += (Number(c.cash) || 0) + (Number(c.tr) || 0) + (Number(c.coin) || 0);
    }
    let salesmanReceiptTotal = 0;
    for (const r of salesmanReceipts) {
      if (r.d !== date) continue;
      salesmanReceiptTotal += Number(r.amt) || 0;
    }

    const totalCollection =
      saleCashOrTransfer + deliveryCollected + whCollection + shopCollection + salesmanReceiptTotal;

    let whExpense = 0;
    for (const x of state.X) {
      if (x.d !== date) continue;
      whExpense += Number(x.amt) || 0;
    }
    let shopExpense = 0;
    for (const x of state.shop.X) {
      if (x.d !== date) continue;
      shopExpense += Number(x.amt) || 0;
    }
    let salesmanExpTotal = 0;
    for (const x of salesmanExpenses) {
      if (x.d !== date) continue;
      salesmanExpTotal += Number(x.amt) || 0;
    }
    let officeExpTotal = 0;
    for (const x of detailedExpenses) {
      if (x.d !== date) continue;
      officeExpTotal += Number(x.amount) || 0;
    }
    const totalExpense = whExpense + shopExpense + salesmanExpTotal + officeExpTotal;

    return {
      totalSales: Math.round(totalSales * 100) / 100,
      totalSaleCount,
      totalSaleQty: whSaleQty + shopSaleQty,
      whSaleQty,
      shopSaleQty,
      totalCollection: Math.round(totalCollection * 100) / 100,
      saleCashOrTransfer: Math.round((saleCashOrTransfer + deliveryCollected) * 100) / 100,
      sheetCollections: Math.round((whCollection + shopCollection) * 100) / 100,
      salesmanReceiptTotal: Math.round(salesmanReceiptTotal * 100) / 100,
      totalExpense: Math.round(totalExpense * 100) / 100,
      sheetExpenses: Math.round((whExpense + shopExpense) * 100) / 100,
      salesmanExpTotal: Math.round(salesmanExpTotal * 100) / 100,
      officeExpTotal: Math.round(officeExpTotal * 100) / 100,
      netCashFlow: Math.round((totalCollection - totalExpense) * 100) / 100,
    };
  }, [
    state,
    date,
    deliveryAssignments,
    billingInvoices,
    salesmanReceipts,
    salesmanExpenses,
    detailedExpenses,
  ]);

  const lowStockItems = useMemo(() => {
    const sourceProducts = scope === 'shop' ? state.shop.P : state.P;
    return sourceProducts
      .map((p, idx) => {
        const closing =
          scope === 'warehouse'
            ? whStock[idx]?.c ?? 0
            : scope === 'shop'
            ? shopStock[idx]?.c ?? 0
            : (whStock[idx]?.c ?? 0) + (shopStock[idx]?.c ?? 0);
        return { idx, name: `${p.g} ${p.s}`, closing, hidden: Boolean(p.hidden) };
      })
      .filter((item) => !item.hidden && item.closing <= 20)
      .sort((a, b) => a.closing - b.closing);
  }, [state.P, state.shop.P, whStock, shopStock, scope]);

  const totalProductsCount = useMemo(
    () => (scope === 'shop' ? state.shop.P : state.P).filter((p) => !p.hidden).length,
    [scope, state.shop.P, state.P]
  );
  const healthyPct =
    totalProductsCount > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((totalProductsCount - lowStockItems.length) / totalProductsCount) * 100)
          )
        )
      : 100;

  const ringRadius = 24;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (healthyPct / 100) * ringCircumference;

  const isSaleCashPending = (sheet: SheetId, entry: Entry): boolean => {
    if (entry.t !== 'sale') return false;
    const ps = entry.payStatus || 'pending';
    if (ps === 'pending') return true;
    const total =
      Number(entry.amt) > 0
        ? Number(entry.amt)
        : calcEntryTotal(getSheet(state, sheet).P, entry.q);
    const paid = Math.max(0, Number(entry.paidAmt) || 0);
    return total > 0.01 && paid < total - 0.01;
  };

  const getSalePendingAmt = (sheet: SheetId, entry: Entry): number => {
    if (entry.t !== 'sale') return 0;
    const total =
      Number(entry.amt) > 0
        ? Number(entry.amt)
        : calcEntryTotal(getSheet(state, sheet).P, entry.q);
    const ps = entry.payStatus || 'pending';
    if (ps === 'pending') return Math.round(Math.max(0, total) * 100) / 100;
    const paid = Math.max(0, Number(entry.paidAmt) || 0);
    return Math.max(0, Math.round((total - paid) * 100) / 100);
  };

  // All Cash Pending sales entries across ALL dates in active scope (oldest first)
  const allPendingSales = useMemo(() => {
    const list: {
      sheet: SheetId;
      index: number;
      entry: Entry;
      totalAmt: number;
      pendingAmt: number;
      qty: number;
    }[] = [];
    const scan = (sh: SheetId, entries: Entry[]) => {
      const sheetP = getSheet(state, sh).P;
      entries.forEach((entry, index) => {
        if (entry.t !== 'sale') return;
        if (!isSaleCashPending(sh, entry)) return;
        const totalAmt =
          Number(entry.amt) > 0 ? Number(entry.amt) : calcEntryTotal(sheetP, entry.q);
        const pendingAmt = getSalePendingAmt(sh, entry);
        list.push({
          sheet: sh,
          index,
          entry,
          totalAmt,
          pendingAmt,
          qty: sumQty(entry.q),
        });
      });
    };
    if (scope === 'warehouse' || scope === 'combined') scan('warehouse', state.E);
    if (scope === 'shop' || scope === 'combined') scan('shop', state.shop.E);
    list.sort((a, b) => a.entry.d.localeCompare(b.entry.d));
    return list;
  }, [state, scope]);

  const pendingDeliveryCash = useMemo(
    () => (userRole === 'admin' ? getPendingCashDeliveries(deliveryAssignments) : []),
    [userRole, deliveryAssignments]
  );

  const totalPendingCashListCount = allPendingSales.length + pendingDeliveryCash.length;
  const totalPendingCashListAmt = useMemo(() => {
    const entrySum = allPendingSales.reduce((s, x) => s + x.pendingAmt, 0);
    const delivSum = pendingDeliveryCash.reduce((s, x) => s + x.pendingAmt, 0);
    return Math.round((entrySum + delivSum) * 100) / 100;
  }, [allPendingSales, pendingDeliveryCash]);

  const salePayCounts = useMemo(() => {
    let cashPending = 0;
    let paid = 0;
    for (const { sheet, entry } of dayEntries) {
      if (entry.t !== 'sale') continue;
      if (isSaleCashPending(sheet, entry)) cashPending++;
      else paid++;
    }
    return { cashPending, paid };
  }, [dayEntries, state]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dayEntries.filter(({ sheet, entry }) => {
      if (typeFilter !== 'all' && entry.t !== typeFilter) return false;
      if (payFilter !== 'all') {
        if (entry.t !== 'sale') return false;
        const pend = isSaleCashPending(sheet, entry);
        if (payFilter === 'cash_pending' && !pend) return false;
        if (payFilter === 'paid' && pend) return false;
      }
      if (repFilter) {
        const baseRep = entry.rep.trim() || 'Unassigned';
        const label =
          scope === 'combined' ? `${baseRep} (${sheet === 'shop' ? 'Shop' : 'WH'})` : baseRep;
        if (label !== repFilter) return false;
      }
      if (q) {
        const repMatch = entry.rep.toLowerCase().includes(q);
        const clMatch = entry.cl.toLowerCase().includes(q);
        const sheetMatch = sheet.includes(q);
        const itemMatch = Object.keys(entry.q).some((k) =>
          productName(getSheet(state, sheet).P, k).toLowerCase().includes(q)
        );
        if (!repMatch && !clMatch && !sheetMatch && !itemMatch) return false;
      }
      return true;
    });
  }, [dayEntries, typeFilter, payFilter, repFilter, search, scope, state]);

  const copySummary = async () => {
    if (daySales.length === 0) {
      onToast('No sales on this date to copy');
      return;
    }
    const title =
      scope === 'warehouse'
        ? `Dorar Warehouse sales ${date}`
        : scope === 'shop'
        ? `Dorar Shop sales ${date}`
        : `Dorar Warehouse + Shop sales ${date}`;
    const text =
      `${title}\n` +
      daySales
        .map(({ sheet, entry }) => {
          const prefix = scope === 'combined' ? `[${sheet === 'shop' ? 'Shop' : 'WH'}] ` : '';
          return `${prefix}${entry.rep || '-'} | ${entry.cl || '-'} | ${Object.entries(entry.q)
            .map(([k, v]) => `${productName(getSheet(state, sheet).P, k)} ${v}`)
            .join(', ')}`;
        })
        .join('\n') +
      `\nTotal ${totalSoldQty}`;
    try {
      await navigator.clipboard.writeText(text);
      onToast('Day summary copied');
    } catch {
      onToast('Clipboard access blocked');
    }
  };

  const targetSheetForAdd: SheetId = scope === 'shop' ? 'shop' : 'warehouse';
  const today = todayISO();
  const yesterday = shiftDateISO(today, -1);
  const { day: badgeDay, month: badgeMonth } = formatShortDate(date);

  const scopeLabel =
    scope === 'warehouse' ? t('warehouse') : scope === 'shop' ? t('shop') : t('total_stock');

  const quickTabs: ('all' | EntryType)[] = isRestrictedStaff
    ? ['all', 'sale', 'ret', 'loose', 'broken']
    : scope === 'shop'
    ? ['all', 'sale', 'in', 'ret', 'loose', 'broken']
    : ['all', 'sale', 'in', 'ret', 'loose', 'broken', 'xfer'];

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {friendlyDateHeading(date)}
            {date === today ? ` · ${t('today')}` : date === yesterday ? ' · Yesterday' : ''}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#141A17] dark:text-white">
            {greetingName(userEmail, userRole)} · {scopeLabel}
          </h1>
        </div>

        <DatePickerBar
          date={date}
          onChange={onDateChange}
          ariaLabel="Select date"
          compact
          className="w-full sm:w-auto sm:min-w-[300px]"
        />
      </div>

      {/* 1. FIRST — Executive Summary Hero Card (Total Sale + All-Logins Collection & Expense) */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white rounded-3xl p-5 sm:p-6 space-y-5 shadow-lg shadow-black/25">
        <div
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-48 rounded-full bg-[#2de2c4]/20 blur-3xl"
          aria-hidden="true"
        />

        {/* Top Row: Headline KPI + Stock Health Ring */}
        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-300 flex items-center gap-2 flex-wrap">
              <span className="text-[#c8ff4d] font-semibold">
                {date === today ? 'Today' : `${badgeDay} ${badgeMonth}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#2de2c4]">
                {isRestrictedStaff ? scopeLabel : 'All Logins Summary'}
              </span>
            </div>
            <div className="mt-1.5 text-3xl sm:text-4xl font-bold font-num tracking-tight text-white">
              {isRestrictedStaff
                ? fmt(activeTotalUnits)
                : fmtSAR(allLoginsDailyTotals.totalSales)}
            </div>
            <div className="mt-1 text-xs text-slate-300/80 font-num">
              {isRestrictedStaff
                ? `closing units across ${totalProductsCount} items`
                : `Total Sale · ${allLoginsDailyTotals.totalSaleCount} ${
                    allLoginsDailyTotals.totalSaleCount === 1 ? 'bill' : 'bills'
                  } · Net cash ${fmtSAR(allLoginsDailyTotals.netCashFlow)}`}
            </div>
          </div>

          {/* Circular Stock Health Progress Ring */}
          <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 60 60" className="w-16 h-16 -rotate-90" aria-hidden="true">
              <defs>
                <linearGradient
                  id="day-ring-grad"
                  x1="0"
                  y1="0"
                  x2="60"
                  y2="60"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#c8ff4d" />
                  <stop offset="100%" stopColor="#2de2c4" />
                </linearGradient>
              </defs>
              <circle
                cx="30"
                cy="30"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="5"
              />
              <circle
                cx="30"
                cy="30"
                r={ringRadius}
                fill="none"
                stroke="url(#day-ring-grad)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-300"
              />
            </svg>
            <span className="absolute text-xs font-num font-bold text-white">{healthyPct}%</span>
          </div>
        </div>

        {/* All-Logins 3-Card Financial Strip (Admin only) */}
        {!isRestrictedStaff && (
          <div className="relative grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenDailySalesPage?.()}
              className="group text-left rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 p-4 transition-colors flex flex-col justify-between min-h-[92px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">Total Qty</span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all rtl:rotate-180" />
              </div>
              <div className="mt-1.5 text-xl sm:text-2xl font-bold font-num text-white truncate">
                {fmt(allLoginsDailyTotals.totalSaleQty)}
              </div>
              <div className="mt-1 text-[11px] text-slate-400 font-num truncate">
                All logins · WH {fmt(allLoginsDailyTotals.whSaleQty)} · Shop{' '}
                {fmt(allLoginsDailyTotals.shopSaleQty)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenCollections?.()}
              className="group text-left rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-[#c8ff4d]/25 p-4 transition-colors flex flex-col justify-between min-h-[92px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#c8ff4d]">
                  Total Collection
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[#c8ff4d]/70 group-hover:text-[#c8ff4d] group-hover:translate-x-0.5 transition-all rtl:rotate-180" />
              </div>
              <div className="mt-1.5 text-xl sm:text-2xl font-bold font-num text-[#c8ff4d] truncate">
                {fmtSAR(allLoginsDailyTotals.totalCollection)}
              </div>
              <div className="mt-1 text-[11px] text-slate-300/80 font-num truncate">
                All logins · Bills {fmtSAR(allLoginsDailyTotals.saleCashOrTransfer)} · Field{' '}
                {fmtSAR(allLoginsDailyTotals.salesmanReceiptTotal)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenExpenses?.()}
              className="group text-left rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-amber-400/25 p-4 transition-colors flex flex-col justify-between min-h-[92px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-amber-300">
                  Total Expense
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-amber-300/70 group-hover:text-amber-300 group-hover:translate-x-0.5 transition-all rtl:rotate-180" />
              </div>
              <div className="mt-1.5 text-xl sm:text-2xl font-bold font-num text-amber-300 truncate">
                {fmtSAR(allLoginsDailyTotals.totalExpense)}
              </div>
              <div className="mt-1 text-[11px] text-slate-300/80 font-num truncate">
                All logins · WH/Shop {fmtSAR(allLoginsDailyTotals.sheetExpenses)} · Field{' '}
                {fmtSAR(allLoginsDailyTotals.salesmanExpTotal)} · Office{' '}
                {fmtSAR(allLoginsDailyTotals.officeExpTotal)}
              </div>
            </button>
          </div>
        )}

        {/* Scope Selector + Stock Snapshot & Primary Action */}
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1 border-t border-white/10">
          <div className="flex-1 min-w-0 space-y-2.5">
            {!isRestrictedStaff ? (
              <div
                className="grid grid-cols-3 gap-2 max-w-md"
                role="tablist"
                aria-label="Sheet view"
              >
                {(
                  [
                    { id: 'combined', label: t('total') },
                    { id: 'warehouse', label: t('warehouse') },
                    { id: 'shop', label: t('shop') },
                  ] as const
                ).map((item) => {
                  const active = scope === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setRepFilter('');
                        onScopeChange(item.id);
                      }}
                      className="text-left group space-y-1.5"
                    >
                      <div
                        className={`h-1 rounded-full transition-colors ${
                          active ? 'bg-[#c8ff4d]' : 'bg-white/15 group-hover:bg-white/30'
                        }`}
                      />
                      <span
                        className={`block text-xs font-semibold transition-colors ${
                          active ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1.5 max-w-xs">
                <div className="h-1 rounded-full bg-[#c8ff4d]" />
                <span className="block text-xs font-semibold text-white">
                  {isShopOnly ? 'Shop Counter Only' : 'Warehouse Only'}
                </span>
              </div>
            )}

            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-slate-300 font-num">
              <span>
                Closing Stock: <strong className="text-white">{fmt(activeTotalUnits)}</strong> units
              </span>
              <span aria-hidden="true">·</span>
              <span>In {fmt(dayInQty)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {uniqueClients} active {uniqueClients === 1 ? 'client' : 'clients'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap sm:flex-nowrap">
            <button
              type="button"
              onClick={() => setShowLowStock((v) => !v)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 shrink-0 ${
                  lowStockItems.length > 0 ? 'text-amber-400' : 'text-[#c8ff4d]'
                }`}
              />
              <span>
                {lowStockItems.length > 0
                  ? `${lowStockItems.length} Low Stock`
                  : 'Stock Healthy'}
              </span>
              {lowStockItems.length > 0 &&
                (showLowStock ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ))}
            </button>

            <button
              type="button"
              onClick={() => onAddNew(targetSheetForAdd)}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-[0.98] text-[#0a0c0a] text-sm font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Add Entry</span>
            </button>
          </div>
        </div>
      </section>

      {/* Expandable Low Stock Panel */}
      {showLowStock && lowStockItems.length > 0 && (
        <section className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e2ece7] dark:border-[#24302a]">
            <span className="text-sm font-bold text-amber-700 dark:text-amber-400">
              Restock Alert ({lowStockItems.length})
            </span>
            <button
              type="button"
              onClick={() => {
                const lines = [
                  `Dorar Low Stock Alert — ${scopeLabel} (${date})`,
                  '---',
                  ...lowStockItems.map(
                    (item) =>
                      `${item.closing < 0 ? 'SHORT' : 'LOW'} · ${item.name}: ${fmt(item.closing)} left`
                  ),
                ];
                void shareTextSummary('Low Stock Alert', lines.join('\n'), onToast);
              }}
              aria-label="Share alert"
              title="Share alert"
              className="min-h-[34px] min-w-[34px] rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5]/70 dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] inline-flex items-center justify-center hover:bg-[#d2f5eb] dark:hover:bg-[#1d3a2c] transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 divide-y sm:divide-y-0 divide-[#e2ece7] dark:divide-[#24302a]">
            {lowStockItems.map((item) => (
              <div
                key={item.idx}
                className="py-2 flex items-center justify-between text-sm border-b border-[#e2ece7]/70 dark:border-[#24302a]/70"
              >
                <span className="font-medium text-[#141A17] dark:text-white truncate pr-2">
                  {item.name}
                </span>
                <span
                  className={`font-num font-bold text-xs shrink-0 ${
                    item.closing < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {item.closing < 0 ? `Short ${fmt(item.closing)}` : `Left ${fmt(item.closing)}`}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. SECOND — Priority Actions: Cash Pending & Daily Sales */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Cash Pending List */}
        {(() => {
          type UnifiedPendingRow =
            | { kind: 'delivery'; item: (typeof pendingDeliveryCash)[number] }
            | { kind: 'sale'; item: (typeof allPendingSales)[number] };
          const allPendingRows: UnifiedPendingRow[] = [
            ...pendingDeliveryCash.map((item) => ({ kind: 'delivery' as const, item })),
            ...allPendingSales.map((item) => ({ kind: 'sale' as const, item })),
          ];
          const visiblePendingRows = allPendingRows.slice(0, 5);
          const remainingPendingCount = Math.max(0, allPendingRows.length - 5);

          const handleViewMoreCashPending = () => {
            if (onOpenCashPendingDeliveries) {
              onOpenCashPendingDeliveries();
              return;
            }
            setTypeFilter('sale');
            setPayFilter('cash_pending');
            requestAnimationFrame(() => {
              document
                .getElementById('entries-section')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
          };

          return (
            <div className="space-y-3">
              {/* Clean Editorial Section Header */}
              <div className="flex items-end justify-between gap-3 px-0.5">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-base font-bold tracking-tight text-[#141A17] dark:text-white truncate">
                      Cash Pending
                    </h2>
                    <span className="text-xs font-num font-semibold text-rose-600 dark:text-rose-400">
                      {totalPendingCashListCount}
                    </span>
                  </div>
                  <p className="text-xs font-num font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRestrictedStaff
                      ? `${allPendingSales.length} pending bills`
                      : `${fmtSAR(totalPendingCashListAmt)} awaiting collection`}
                  </p>
                </div>
                {(remainingPendingCount > 0 || onOpenCashPendingDeliveries) &&
                  allPendingRows.length > 0 && (
                    <button
                      type="button"
                      onClick={handleViewMoreCashPending}
                      className="inline-flex items-center gap-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 py-1"
                    >
                      <span>View all</span>
                      <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>
                  )}
              </div>

              {allPendingRows.length === 0 ? (
                <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-6 min-h-[84px] text-center text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>All cash payments received</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visiblePendingRows.map((row) =>
                    row.kind === 'delivery' ? (
                      <button
                        key={`pd-${row.item.assignment.invoiceId}`}
                        type="button"
                        onClick={() => onOpenCashPendingDeliveries?.()}
                        className="group w-full text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-rose-300 dark:hover:border-rose-800/80 rounded-2xl px-4 py-3 active:scale-[0.99] transition-all flex items-center gap-3 min-h-[68px]"
                      >
                        <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/45 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                          <Truck className="w-[18px] h-[18px]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug">
                            {row.item.assignment.customer || row.item.assignment.invoiceNo}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                            <span>Delivery</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-num">{row.item.assignment.invoiceNo}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {row.item.daysPending > 0
                                ? `${row.item.daysPending}d overdue`
                                : 'Today'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-sm font-num font-bold text-rose-600 dark:text-rose-400 leading-snug">
                              {fmtSAR(row.item.pendingAmt)}
                            </div>
                            <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500 mt-0.5">
                              {row.item.assignment.rep || 'Pending'}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-rose-500 group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
                        </div>
                      </button>
                    ) : (
                      <button
                        key={`ps-${row.item.sheet}-${row.item.index}`}
                        type="button"
                        onClick={() =>
                          setActiveSaleSheet({
                            sheet: row.item.sheet,
                            index: row.item.index,
                            entry: row.item.entry,
                            totalAmt: row.item.totalAmt,
                            pendingAmt: row.item.pendingAmt,
                            qty: row.item.qty,
                          })
                        }
                        className="group w-full text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-rose-300 dark:hover:border-rose-800/80 rounded-2xl px-4 py-3 active:scale-[0.99] transition-all flex items-center gap-3 min-h-[68px]"
                      >
                        <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 text-xs font-bold">
                          {(row.item.entry.cl || row.item.entry.rep || 'S')
                            .trim()
                            .slice(0, 2)
                            .toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug">
                            {row.item.entry.cl || row.item.entry.rep || 'Walk-in Sale'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                            <span>{row.item.sheet === 'shop' ? 'Shop' : 'WH'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-num">{row.item.entry.d}</span>
                            {row.item.entry.rep && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{row.item.entry.rep}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-sm font-num font-bold text-rose-600 dark:text-rose-400 leading-snug">
                              {isRestrictedStaff
                                ? `${fmt(row.item.qty)} qty`
                                : fmtSAR(row.item.pendingAmt)}
                            </div>
                            <div className="text-[10px] font-medium text-rose-500/80 dark:text-rose-400/80 mt-0.5">
                              Tap to settle
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-rose-500 group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
                        </div>
                      </button>
                    )
                  )}

                  {remainingPendingCount > 0 && (
                    <button
                      type="button"
                      onClick={handleViewMoreCashPending}
                      className="w-full py-2 text-center text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center justify-center gap-1 transition-colors"
                    >
                      <span>+{remainingPendingCount} more pending</span>
                      <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Daily Sales List (Selected Date) */}
        {(() => {
          const visibleDaySales = daySales.slice(0, 5);
          const remainingSalesCount = Math.max(0, daySales.length - 5);

          const handleViewMoreSales = () => {
            if (onOpenDailySalesPage) {
              onOpenDailySalesPage();
              return;
            }
            setTypeFilter('sale');
            setPayFilter('all');
            requestAnimationFrame(() => {
              document
                .getElementById('entries-section')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
          };

          return (
            <div className="space-y-3">
              {/* Clean Editorial Section Header */}
              <div className="flex items-end justify-between gap-3 px-0.5">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-base font-bold tracking-tight text-[#141A17] dark:text-white truncate">
                      Daily Sales
                    </h2>
                    <span className="text-xs font-num font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                      {daySales.length}
                    </span>
                  </div>
                  <p className="text-xs font-num font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                    {badgeDay} {badgeMonth} ·{' '}
                    {isRestrictedStaff ? `${fmt(totalSoldQty)} qty` : fmtSAR(paymentSummary.salesAmt)}
                  </p>
                </div>
                {(remainingSalesCount > 0 || onOpenDailySalesPage) && daySales.length > 0 && (
                  <button
                    type="button"
                    onClick={handleViewMoreSales}
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:underline whitespace-nowrap shrink-0 py-1"
                  >
                    <span>View all</span>
                    <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                )}
              </div>

              {daySales.length === 0 ? (
                <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-6 min-h-[84px] text-center text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center justify-center">
                  No sales recorded on {badgeDay} {badgeMonth}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleDaySales.map(({ sheet, index, entry }) => {
                    const sheetP = getSheet(state, sheet).P;
                    const amt =
                      Number(entry.amt) > 0
                        ? Number(entry.amt)
                        : calcEntryTotal(sheetP, entry.q);
                    const qty = sumQty(entry.q);
                    const isPend = isSaleCashPending(sheet, entry);
                    const paidVal = Number(entry.paidAmt) > 0 ? Number(entry.paidAmt) : 0;
                    const pendingVal = isPend ? Math.max(0, Math.round((amt - paidVal) * 100) / 100) : 0;
                    const ps: PaymentStatus =
                      entry.payStatus === 'cash' || entry.payStatus === 'transfer'
                        ? entry.payStatus
                        : 'pending';
                    return (
                      <button
                        key={`ds-${sheet}-${index}`}
                        type="button"
                        onClick={() =>
                          setActiveSaleSheet({
                            sheet,
                            index,
                            entry,
                            totalAmt: amt,
                            pendingAmt: pendingVal,
                            qty,
                          })
                        }
                        className="group w-full text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 rounded-2xl px-4 py-3 active:scale-[0.99] transition-all flex items-center gap-3 min-h-[68px]"
                      >
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                            isPend
                              ? 'bg-rose-50 dark:bg-rose-950/45 text-rose-600 dark:text-rose-400'
                              : ps === 'transfer'
                              ? 'bg-sky-50 dark:bg-sky-950/45 text-sky-700 dark:text-sky-300'
                              : 'bg-[#e8f8f2] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d]'
                          }`}
                        >
                          {(entry.cl || entry.rep || 'S').trim().slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug">
                            {entry.cl || entry.rep || 'Walk-in Sale'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                            <span>{sheet === 'shop' ? 'Shop' : 'WH'}</span>
                            {entry.rep && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{entry.rep}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="font-num">{fmt(qty)} qty</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            {!isRestrictedStaff && (
                              <div className="text-sm font-num font-bold text-[#141A17] dark:text-white leading-snug">
                                {fmtSAR(amt)}
                              </div>
                            )}
                            <div
                              className={`text-[10px] font-semibold mt-0.5 ${
                                isPend
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : ps === 'transfer'
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {isPend ? 'Cash Pending' : ps === 'transfer' ? 'Transfer' : 'Paid'}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-[#0e7562] dark:group-hover:text-[#c8ff4d] group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
                        </div>
                      </button>
                    );
                  })}

                  {remainingSalesCount > 0 && (
                    <button
                      type="button"
                      onClick={handleViewMoreSales}
                      className="w-full py-2 text-center text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:underline inline-flex items-center justify-center gap-1 transition-colors"
                    >
                      <span>+{remainingSalesCount} more sales</span>
                      <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </section>

      {/* 3. THIRD — Stock Locations, Sales by Rep & Stock Movement Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-5">
          {/* Stock Locations — Uniform rows */}
          <div className="space-y-3">
            <div className="flex items-end justify-between gap-3 px-0.5">
              <h2 className="text-base font-bold tracking-tight text-[#141A17] dark:text-white">
                {isRestrictedStaff ? 'Your Stock Sheet' : 'Stock Locations'}
              </h2>
            </div>
            <div className="space-y-2.5">
              {!isShopOnly && (
                <button
                  type="button"
                  onClick={() => onGoStockScope('warehouse')}
                  className="group w-full min-h-[68px] px-4 py-3 rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-[#c8ff4d] flex items-center justify-center shrink-0">
                      <Warehouse className="w-[18px] h-[18px]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141A17] dark:text-white leading-snug">
                        Warehouse
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-num mt-0.5">
                        {state.E.length} entries recorded
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-num text-[#141A17] dark:text-white">
                      {fmt(whTotalUnits)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-[#0e7562] dark:group-hover:text-[#c8ff4d] group-hover:translate-x-0.5 transition-all rtl:rotate-180" />
                  </div>
                </button>
              )}

              {!isWarehouseOnly && (
                <button
                  type="button"
                  onClick={() => onGoStockScope('shop')}
                  className="group w-full min-h-[68px] px-4 py-3 rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center shrink-0">
                      <Store className="w-[18px] h-[18px]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141A17] dark:text-white leading-snug">
                        Shop
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-num mt-0.5">
                        {state.shop.E.length} entries recorded
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-num text-[#141A17] dark:text-white">
                      {fmt(shopTotalUnits)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-[#0e7562] dark:group-hover:text-[#c8ff4d] group-hover:translate-x-0.5 transition-all rtl:rotate-180" />
                  </div>
                </button>
              )}

              {!isRestrictedStaff && (
                <button
                  type="button"
                  onClick={() => onGoStockScope('combined')}
                  className="group w-full min-h-[68px] px-4 py-3 rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d] flex items-center justify-center shrink-0">
                      <Layers className="w-[18px] h-[18px]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141A17] dark:text-white leading-snug">
                        Total Inventory
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Combined Warehouse + Shop
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-num text-[#0e7562] dark:text-[#c8ff4d]">
                      {fmt(combinedTotalUnits)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-[#0e7562] dark:group-hover:text-[#c8ff4d] group-hover:translate-x-0.5 transition-all rtl:rotate-180" />
                  </div>
                </button>
              )}
            </div>
          </div>

          {repBreakdown.length > 0 && (
            <section className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-base font-bold tracking-tight text-[#141A17] dark:text-white">
                  Sales by Rep
                </h3>
                {repFilter && (
                  <button
                    type="button"
                    onClick={() => setRepFilter('')}
                    className="text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:underline"
                  >
                    Clear filter
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {repBreakdown.map(([rep, info]) => {
                  const pct = Math.max(6, Math.round((info.qty / maxRepQty) * 100));
                  const isFiltered = repFilter === rep;
                  return (
                    <button
                      key={rep}
                      type="button"
                      onClick={() => setRepFilter(isFiltered ? '' : rep)}
                      className={`w-full text-left p-2.5 rounded-xl transition-colors ${
                        isFiltered
                          ? 'bg-[#e6fbf5] dark:bg-[#162c22]'
                          : 'hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-[#141A17] dark:text-white truncate">
                          {rep}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-num ml-2 shrink-0">
                          {info.count} {info.count === 1 ? 'sale' : 'sales'} ·{' '}
                          <strong className="text-[#141A17] dark:text-white font-bold">
                            {fmt(info.qty)}
                          </strong>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full bg-[#cfddd6] dark:bg-[#26322c] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#c8ff4d] rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        <div className="lg:col-span-6">
          <StockMovementChart
            state={state}
            scope={scope}
            selectedDate={date}
            onSelectDate={onDateChange}
          />
        </div>
      </section>

      {/* 4. FOURTH — Full Activity Log (Entries Feed) */}
      <section className="space-y-4">
          {/* Uniform Section Header */}
          <div id="entries-section" className="scroll-mt-4 flex items-end justify-between gap-3 px-0.5">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <h2 className="text-base font-bold tracking-tight text-[#141A17] dark:text-white">
                  Entries
                </h2>
                <span className="text-xs font-num font-semibold text-slate-500 dark:text-slate-400">
                  {dayEntries.length}
                </span>
              </div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                {badgeDay} {badgeMonth} activity log
              </p>
            </div>
            <button
              type="button"
              onClick={copySummary}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] whitespace-nowrap shrink-0 transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
          </div>

          {/* Uniform 4-column Daily Payment Summary */}
          {daySales.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] p-3.5 flex flex-col justify-between min-h-[72px]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {isRestrictedStaff ? 'Sales Bills' : 'Sales Total'}
                </div>
                <div className="mt-1 text-sm sm:text-base font-bold font-num text-[#141A17] dark:text-white truncate">
                  {isRestrictedStaff ? `${daySales.length}` : fmtSAR(paymentSummary.salesAmt)}
                </div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] p-3.5 flex flex-col justify-between min-h-[72px]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {isRestrictedStaff ? 'Cash Paid' : 'Cash Received'}
                </div>
                <div className="mt-1 text-sm sm:text-base font-bold font-num text-[#0e7562] dark:text-[#c8ff4d] truncate">
                  {isRestrictedStaff
                    ? `${paymentSummary.cashCount}`
                    : fmtSAR(paymentSummary.cashReceived)}
                </div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] p-3.5 flex flex-col justify-between min-h-[72px]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  Transfer
                </div>
                <div className="mt-1 text-sm sm:text-base font-bold font-num text-sky-700 dark:text-sky-300 truncate">
                  {isRestrictedStaff
                    ? `${paymentSummary.transferCount}`
                    : fmtSAR(paymentSummary.transferReceived)}
                </div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] p-3.5 flex flex-col justify-between min-h-[72px]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {isRestrictedStaff ? 'Pending' : `Pending (${paymentSummary.pendingCount})`}
                </div>
                <div className="mt-1 text-sm sm:text-base font-bold font-num text-amber-700 dark:text-amber-400 truncate">
                  {isRestrictedStaff
                    ? `${paymentSummary.pendingCount}`
                    : fmtSAR(paymentSummary.pendingAmt)}
                </div>
              </div>
            </div>
          )}

          {/* Uniform Search + Filter Strip */}
          <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-3 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client, rep, or item..."
                className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#a8e328]/30"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {quickTabs.map((t) => {
                const active = typeFilter === t && payFilter === 'all';
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTypeFilter(t);
                      setPayFilter('all');
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                        : 'bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 hover:text-[#141A17] dark:hover:text-white'
                    }`}
                  >
                    {t === 'all' ? `All · ${dayEntries.length}` : ENTRY_LABEL[t]}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('sale');
                  setPayFilter('cash_pending');
                }}
                className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                  payFilter === 'cash_pending'
                    ? 'bg-rose-600 text-white border-transparent'
                    : salePayCounts.cashPending > 0
                    ? 'bg-rose-50 dark:bg-rose-950/35 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70'
                    : 'bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 border-transparent'
                }`}
              >
                Cash Pending · {salePayCounts.cashPending}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('sale');
                  setPayFilter('paid');
                }}
                className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                  payFilter === 'paid'
                    ? 'bg-emerald-600 text-white border-transparent'
                    : 'bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 border-transparent hover:text-[#141A17] dark:hover:text-white'
                }`}
              >
                Paid · {salePayCounts.paid}
              </button>
            </div>
          </div>

          {/* Entry Rows — Uniform cards & type-consistent icon tiles */}
          {filteredEntries.length === 0 ? (
            <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-[#141A17] dark:text-white">
                No entries logged for {badgeDay} {badgeMonth}.
              </p>
              <button
                type="button"
                onClick={() => onAddNew(targetSheetForAdd)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Add Entry</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredEntries.map(({ sheet, index, entry }) => {
                const total = sumQty(entry.q);
                const sheetProducts = getSheet(state, sheet).P;
                const itemLines = Object.entries(entry.q).map(
                  ([k, v]) => `${productName(sheetProducts, k)} × ${fmt(Number(v))}`
                );
                const isInbound = entry.t === 'in' || entry.t === 'ret';
                const isLoss = entry.t === 'loose' || entry.t === 'broken' || entry.t === 'xfer';
                const entryAmt =
                  entry.t === 'sale'
                    ? Number(entry.amt) > 0
                      ? Number(entry.amt)
                      : calcEntryTotal(sheetProducts, entry.q)
                    : 0;
                const payStatus: PaymentStatus =
                  entry.payStatus === 'cash' || entry.payStatus === 'transfer'
                    ? entry.payStatus
                    : 'pending';
                const paidAmt =
                  payStatus === 'pending'
                    ? 0
                    : Number(entry.paidAmt) > 0
                    ? Number(entry.paidAmt)
                    : entryAmt;

                return (
                  <div
                    key={`${sheet}-${index}`}
                    className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-4 flex items-start gap-3"
                  >
                    {/* Uniform Type Badge Tile */}
                    <div
                      className={`w-10 h-10 rounded-xl flex flex-col items-center justify-center shrink-0 font-num ${
                        isInbound
                          ? 'bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d]'
                          : isLoss
                          ? 'bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-300'
                          : payStatus === 'pending'
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                          : 'bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-slate-100'
                      }`}
                    >
                      <span className="text-[8px] font-bold uppercase tracking-wider leading-none opacity-70">
                        {badgeMonth}
                      </span>
                      <span className="text-[11px] font-bold leading-tight mt-0.5">
                        {SHORT_TYPE[entry.t]}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug">
                          {entry.cl || (entry.rep ? `${entry.rep} entry` : ENTRY_LABEL[entry.t])}
                        </span>
                        {entry.t === 'sale' && (
                          <span
                            className={`text-[11px] font-semibold whitespace-nowrap ${
                              payStatus === 'cash'
                                ? 'text-[#0e7562] dark:text-[#c8ff4d]'
                                : payStatus === 'transfer'
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {payStatus === 'cash'
                              ? `Cash Paid${paidAmt > 0 ? ` · ${fmtSAR(paidAmt)}` : ''}`
                              : payStatus === 'transfer'
                              ? `Transfer${paidAmt > 0 ? ` · ${fmtSAR(paidAmt)}` : ''}`
                              : 'Pending'}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                        <span>
                          {ENTRY_LABEL[entry.t]}
                          {(entry.t === 'ret' || entry.t === 'loose') && entry.retUnit
                            ? ` · ${entry.retUnit === 'tray' ? 'Tray' : 'Carton'}`
                            : ''}
                        </span>
                        {scope === 'combined' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{sheet === 'shop' ? 'Shop' : 'WH'}</span>
                          </>
                        )}
                        {entry.rep && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {entry.rep}
                            </span>
                          </>
                        )}
                        {entry.payNote && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#0e7562] dark:text-[#c8ff4d] font-medium">
                              {entry.payNote}
                            </span>
                          </>
                        )}
                        {entry.createdAtMs ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-num text-slate-400 dark:text-slate-500">
                              {new Date(entry.createdAtMs).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </span>
                          </>
                        ) : null}
                      </div>
                      <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {itemLines.join('  ·  ')}
                      </div>

                      {entry.t === 'sale' && (
                        <div
                          className="mt-2.5 flex items-center gap-1.5 flex-wrap"
                          role="group"
                          aria-label="Update payment status"
                        >
                          {(
                            [
                              { id: 'cash', label: 'Cash Paid' },
                              { id: 'transfer', label: 'Transfer' },
                              { id: 'pending', label: 'Pending' },
                            ] as const
                          ).map((opt) => {
                            const active = payStatus === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                role="checkbox"
                                aria-checked={active}
                                onClick={() =>
                                  onUpdatePayment(sheet, index, {
                                    payStatus: opt.id,
                                    paidAmt: opt.id === 'pending' ? 0 : entryAmt,
                                  })
                                }
                                className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors flex items-center gap-1 whitespace-nowrap ${
                                  active
                                    ? opt.id === 'pending'
                                      ? 'bg-amber-400 border-amber-500 text-[#0a0c0a]'
                                      : 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                                    : 'bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 border-[#cfddd6] dark:border-[#314139] hover:border-[#c8ff4d]'
                                }`}
                              >
                                {active ? (
                                  <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 shrink-0 opacity-60" />
                                )}
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <div
                        className={`text-base sm:text-lg font-bold font-num ${
                          isInbound
                            ? 'text-[#0e7562] dark:text-[#c8ff4d]'
                            : isLoss
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-[#141A17] dark:text-white'
                        }`}
                      >
                        {isInbound ? `+${fmt(total)}` : fmt(total)}
                        {(entry.t === 'ret' || entry.t === 'loose') && entry.retUnit ? (
                          <span className="ml-1 text-[10px] font-semibold uppercase tracking-wide opacity-80">
                            {entry.retUnit === 'tray' ? 'Tray' : 'Ctn'}
                          </span>
                        ) : null}
                      </div>
                      {entry.t === 'sale' && entryAmt > 0 && (
                        <div className="text-xs font-bold font-num text-[#0e7562] dark:text-[#c8ff4d]">
                          {fmtSAR(entryAmt)}
                        </div>
                      )}

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            const timeLabel = entry.createdAtMs
                              ? ` · ${new Date(entry.createdAtMs).toLocaleTimeString('en-US', {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}`
                              : '';
                            const billLines = [
                              `Dorar ${sheet === 'shop' ? 'Shop' : 'Warehouse'} — ${ENTRY_LABEL[entry.t]}`,
                              `Date: ${entry.d}${timeLabel}`,
                              ...(entry.cl ? [`Client: ${entry.cl}`] : []),
                              ...(entry.rep ? [`Rep: ${entry.rep}`] : []),
                              '---',
                              ...Object.entries(entry.q).map(([k, v]) => {
                                const qtyNum = Number(v);
                                const unitP = Number(sheetProducts[Number(k)]?.p) || 0;
                                const lineAmt =
                                  entry.t === 'sale' && unitP > 0
                                    ? ` — ${fmtSAR(qtyNum * unitP)}`
                                    : '';
                                return `${productName(sheetProducts, k)} × ${fmt(qtyNum)}${lineAmt}`;
                              }),
                              '---',
                              `Total Qty: ${fmt(total)}`,
                              ...(entry.t === 'sale' && entryAmt > 0
                                ? [
                                    `Total Amount: ${fmtSAR(entryAmt)}`,
                                    `Status: ${
                                      payStatus === 'cash'
                                        ? `Cash Paid (${fmtSAR(paidAmt)})`
                                        : payStatus === 'transfer'
                                        ? `Transfer (${fmtSAR(paidAmt)})`
                                        : 'Pending'
                                    }`,
                                  ]
                                : []),
                              ...(entry.payNote ? [`Note: ${entry.payNote}`] : []),
                            ];
                            void shareTextSummary(
                              `${ENTRY_LABEL[entry.t]} Bill`,
                              billLines.join('\n'),
                              onToast
                            );
                          }}
                          aria-label={`Share bill for ${entry.cl || entry.rep}`}
                          title="Share bill for WhatsApp"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-[#e6fbf5] dark:hover:bg-[#162c22] hover:text-[#0e7562] dark:hover:text-[#2de2c4] transition-colors"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        {!isRestrictedStaff && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditEntry(sheet, index)}
                              aria-label={`Edit entry for ${entry.cl || entry.rep}`}
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] hover:text-[#141A17] dark:hover:text-white transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ sheet, index, entry })}
                              aria-label={`Delete entry for ${entry.cl || entry.rep}`}
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

      </section>

      {/* Modern Sale Quick-Action Bottom Sheet */}
      {activeSaleSheet && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4"
          onClick={() => setActiveSaleSheet(null)}
        >
          <div
            className="w-full sm:max-w-md max-h-[calc(100dvh-108px)] sm:max-h-[88vh] overflow-y-auto bg-white dark:bg-[#141A17] rounded-3xl border border-[#dce6e0] dark:border-[#24302a] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-[#141A17] dark:text-white truncate">
                  {activeSaleSheet.entry.cl || activeSaleSheet.entry.rep || 'Walk-in Sale'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span>{activeSaleSheet.sheet === 'shop' ? 'Shop' : 'Warehouse'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-num">{activeSaleSheet.entry.d}</span>
                  {activeSaleSheet.entry.rep && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeSaleSheet.entry.rep}</span>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSaleSheet(null)}
                aria-label="Close"
                className="min-h-[38px] min-w-[38px] rounded-full bg-[#eef4f1] dark:bg-[#1c2420] text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between py-3 px-4 rounded-2xl bg-[#f4f8f6] dark:bg-[#1a221e]">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {activeSaleSheet.pendingAmt > 0.01 ? 'Pending balance' : 'Total amount'}
                </div>
                <div className="text-xl font-num font-bold text-[#141A17] dark:text-white mt-0.5">
                  {isRestrictedStaff
                    ? `${fmt(activeSaleSheet.qty)} qty`
                    : fmtSAR(
                        activeSaleSheet.pendingAmt > 0.01
                          ? activeSaleSheet.pendingAmt
                          : activeSaleSheet.totalAmt
                      )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Quantity
                </div>
                <div className="text-sm font-num font-bold text-[#0e7562] dark:text-[#c8ff4d] mt-0.5">
                  {fmt(activeSaleSheet.qty)} qty
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onUpdatePayment(activeSaleSheet.sheet, activeSaleSheet.index, {
                    payStatus: 'cash',
                    paidAmt: activeSaleSheet.totalAmt,
                  });
                  setActiveSaleSheet(null);
                }}
                className="min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Banknote className="w-4 h-4" />
                <span>Cash Paid</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdatePayment(activeSaleSheet.sheet, activeSaleSheet.index, {
                    payStatus: 'transfer',
                    paidAmt: activeSaleSheet.totalAmt,
                  });
                  setActiveSaleSheet(null);
                }}
                className="min-h-[46px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Landmark className="w-4 h-4" />
                <span>Transfer</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {!isRestrictedStaff && (
                <button
                  type="button"
                  onClick={() => {
                    const target = activeSaleSheet;
                    setActiveSaleSheet(null);
                    onEditEntry(target.sheet, target.index);
                  }}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-[#141A17] dark:text-white hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Pencil className="w-4 h-4" />
                  <span>Edit Bill</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onUpdatePayment(activeSaleSheet.sheet, activeSaleSheet.index, {
                    payStatus: 'pending',
                    paidAmt: 0,
                  });
                  setActiveSaleSheet(null);
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-rose-200 dark:border-rose-900/60 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                Mark Pending
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title="Delete entry?"
        description={
          deleteTarget
            ? `Remove ${ENTRY_LABEL[deleteTarget.entry.t]} from ${
                deleteTarget.sheet === 'shop' ? 'Shop' : 'Warehouse'
              } for ${
                deleteTarget.entry.cl || deleteTarget.entry.rep || 'this entry'
              } (${fmt(sumQty(deleteTarget.entry.q))} units)?`
            : ''
        }
        confirmLabel="Delete entry"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteEntry(deleteTarget.sheet, deleteTarget.index);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
