import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Landmark,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  PackageX,
  Pencil,
  Phone,
  Plus,
  Receipt,
  Search,
  Share2,
  Store,
  Trash2,
  Truck,
  User,
  Wallet,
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
  SalesmanAttendance,
  SalesmanDayClose,
  SalesmanExpenseItem,
  SalesmanLocation,
  SalesmanReceipt,
  SalesmanVisit,
  SheetId,
  UserRole,
  ViewScope,
  WarehouseState,
} from '../types/warehouse';
import { DetailedExpenseItem } from '../types/ledgers';
import {
  getPendingCashAmount,
  getPendingCashDeliveries,
  isDeliveryFullyPaid,
} from '../lib/dispatchStore';
import { ConfirmSheet } from './ConfirmSheet';
import {
  CardOriginRect,
  ExpandableCardView,
  captureOriginRect,
} from './ExpandableCardView';
import { usePlaceLabel } from '../lib/reverseGeocode';
import { CalendarModal, formatPickerParts } from './DatePickerBar';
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
  loadingDate?: boolean;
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
  salesmanAttendance?: SalesmanAttendance[];
  salesmanVisits?: SalesmanVisit[];
  salesmanDayCloses?: SalesmanDayClose[];
  salesmanLocations?: SalesmanLocation[];
  onOpenFieldReview?: () => void;
  onOpenLiveLocations?: () => void;
  onOpenCollections?: () => void;
  onOpenExpenses?: () => void;
  onOpenShopExpenses?: () => void;
  onOpenCashPendingDeliveries?: () => void;
  onOpenDailySalesPage?: () => void;
  onOpenPendingInvoices?: (filter: 'to_approve' | 'to_deliver' | 'cash_pending') => void;
  onOpenSalesmanProfile?: (repName: string) => void;
  onToast: (msg: string) => void;
}

const DeliveryLocationChip: React.FC<{
  lat: number;
  lng: number;
}> = ({ lat, lng }) => {
  const place = usePlaceLabel(lat, lng);
  const text = place || `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
  return (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline type-meta font-medium transition-colors"
    >
      <MapPin className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate max-w-[175px]">Location: {text}</span>
    </a>
  );
};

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
  loadingDate = false,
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
  salesmanAttendance = [],
  salesmanVisits = [],
  salesmanDayCloses = [],
  salesmanLocations = [],
  onOpenFieldReview,
  onOpenLiveLocations,
  onOpenCollections,
  onOpenExpenses,
  onOpenShopExpenses,
  onOpenCashPendingDeliveries,
  onOpenDailySalesPage,
  onOpenPendingInvoices,
  onOpenSalesmanProfile,
  onToast,
}) => {
  const { t, lang } = useI18n();
  const isShopOnly = userRole === 'shop_staff';
  const isWarehouseOnly = userRole === 'warehouse_staff';
  const isRestrictedStaff = isShopOnly || isWarehouseOnly;
  const scope: ViewScope = isShopOnly ? 'shop' : isWarehouseOnly ? 'warehouse' : rawScope;

  const [typeFilter, setTypeFilter] = useState<'all' | EntryType>('all');
  const [payFilter, setPayFilter] = useState<'all' | 'cash_pending' | 'paid'>('all');
  const [repFilter, setRepFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [showAllPendingInvoices, setShowAllPendingInvoices] = useState(false);
  const [showLowStock, setShowLowStock] = useState(false);
  const [activityTab, setActivityTab] = useState<'receipts' | 'expenses'>('receipts');
  const [deleteTarget, setDeleteTarget] = useState<ScopedEntry | null>(null);
  const [activeSaleSheet, setActiveSaleSheet] = useState<{
    sheet: SheetId;
    index: number;
    entry: Entry;
    totalAmt: number;
    pendingAmt: number;
    qty: number;
    originRect?: CardOriginRect | null;
  } | null>(null);
  const [draftPayStatus, setDraftPayStatus] = useState<PaymentStatus>('pending');
  const [draftPaidAmt, setDraftPaidAmt] = useState('');
  const [paySavedFlash, setPaySavedFlash] = useState(false);

  useEffect(() => {
    if (!activeSaleSheet) {
      setPaySavedFlash(false);
      return;
    }
    const liveEntry =
      getSheet(state, activeSaleSheet.sheet).E[activeSaleSheet.index] ||
      activeSaleSheet.entry;
    const ps: PaymentStatus =
      liveEntry.payStatus === 'cash' || liveEntry.payStatus === 'transfer'
        ? liveEntry.payStatus
        : 'pending';
    const paid =
      ps === 'pending'
        ? 0
        : Number(liveEntry.paidAmt) > 0
        ? Number(liveEntry.paidAmt)
        : activeSaleSheet.totalAmt;
    setDraftPayStatus(ps);
    setDraftPaidAmt(paid > 0 ? String(Number(paid.toFixed(2))) : '');
    setPaySavedFlash(false);
    // Only reset draft when switching which card is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSaleSheet?.sheet, activeSaleSheet?.index]);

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

  const activeDateAndMonthSets = useMemo(() => {
    const dates = new Set<string>();
    const months = new Set<string>();
    const addFrom = (entries: Entry[]) => {
      for (const e of entries) {
        if (e.d && /^\d{4}-\d{2}-\d{2}$/.test(e.d)) {
          dates.add(e.d);
          months.add(e.d.slice(0, 7));
        }
      }
    };
    if (scope === 'warehouse' || scope === 'combined') addFrom(state.E);
    if (scope === 'shop' || scope === 'combined') addFrom(state.shop.E);
    return { dates, months };
  }, [state.E, state.shop.E, scope]);

  const handleSelectDate = (nextDate: string) => {
    setRepFilter('');
    setTypeFilter('all');
    setPayFilter('all');
    onDateChange(nextDate);
  };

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

  const dayLossSummary = useMemo(() => {
    let brokenQty = 0;
    let looseQty = 0;
    let retQty = 0;
    for (const { entry } of dayEntries) {
      const q = sumQty(entry.q);
      if (entry.t === 'broken') brokenQty += q;
      else if (entry.t === 'loose') looseQty += q;
      else if (entry.t === 'ret') retQty += q;
    }
    return {
      brokenQty,
      looseQty,
      retQty,
      hasAny: brokenQty > 0 || looseQty > 0 || retQty > 0,
    };
  }, [dayEntries]);

  const dayAttendance = useMemo(
    () =>
      salesmanAttendance
        .filter((a) => a.d === date)
        .sort((a, b) => (b.checkInAtMs || 0) - (a.checkInAtMs || 0)),
    [salesmanAttendance, date]
  );
  const attendanceOnDutyCount = useMemo(
    () => dayAttendance.filter((a) => a.checkInAtMs > 0 && !a.checkOutAtMs).length,
    [dayAttendance]
  );
  const attendanceCheckedOutCount = useMemo(
    () => dayAttendance.filter((a) => Boolean(a.checkOutAtMs)).length,
    [dayAttendance]
  );

  const dayVisits = useMemo(
    () => salesmanVisits.filter((v) => v.d === date),
    [salesmanVisits, date]
  );
  const dayVisitsOrderCount = useMemo(
    () => dayVisits.filter((v) => v.outcome === 'order_taken').length,
    [dayVisits]
  );

  const dayDayCloses = useMemo(
    () => salesmanDayCloses.filter((c) => c.d === date),
    [salesmanDayCloses, date]
  );
  const dayCloseVariance = useMemo(
    () =>
      Math.round(
        dayDayCloses.reduce((sum, c) => sum + (Number(c.variance) || 0), 0) * 100
      ) / 100,
    [dayDayCloses]
  );

  const liveGpsActiveCount = useMemo(
    () => salesmanLocations.filter((l) => l.status !== 'delivery_complete').length,
    [salesmanLocations]
  );

  const dayReceipts = useMemo(
    () =>
      salesmanReceipts
        .filter((r) => r.d === date && (scope === 'combined' || r.sheet === scope))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
    [salesmanReceipts, date, scope]
  );
  const dayReceiptsTotal = useMemo(
    () => Math.round(dayReceipts.reduce((s, r) => s + (Number(r.amt) || 0), 0) * 100) / 100,
    [dayReceipts]
  );

  const daySalesmanExpenses = useMemo(
    () =>
      salesmanExpenses
        .filter((x) => x.d === date && (scope === 'combined' || x.sheet === scope))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
    [salesmanExpenses, date, scope]
  );
  const daySalesmanExpensesTotal = useMemo(
    () =>
      Math.round(daySalesmanExpenses.reduce((s, x) => s + (Number(x.amt) || 0), 0) * 100) / 100,
    [daySalesmanExpenses]
  );

  const jumpToEntryFilter = (nextType: EntryType) => {
    setTypeFilter(nextType);
    setPayFilter('all');
    requestAnimationFrame(() => {
      document
        .getElementById('entries-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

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
    const linkedPendingEntryIds = new Set<string>();
    if (userRole === 'admin') {
      const pendingInvIds = new Set(
        getPendingCashDeliveries(deliveryAssignments).map((x) => x.assignment.invoiceId)
      );
      for (const inv of billingInvoices) {
        if (inv.id && pendingInvIds.has(inv.id) && inv.entryId) {
          linkedPendingEntryIds.add(inv.entryId);
        }
      }
    }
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
        if (entry.id && linkedPendingEntryIds.has(entry.id)) return;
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
  }, [state, scope, userRole, deliveryAssignments, billingInvoices]);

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

  const pendingInvoices = useMemo(() => {
    if (userRole !== 'admin') return [];
    const byInvId = new Map<string, DeliveryAssignment>();
    for (const a of deliveryAssignments) {
      if (a.invoiceId) byInvId.set(a.invoiceId, a);
    }
    const items: {
      inv: BillingInvoice;
      bucket: 'to_approve' | 'to_deliver' | 'cash_pending';
      statusLabel: string;
      pendingAmt: number;
    }[] = [];

    for (const inv of billingInvoices) {
      if (scope === 'shop' && inv.sheet !== 'shop') continue;
      if (scope === 'warehouse' && inv.sheet !== 'warehouse') continue;
      const a = inv.id ? byInvId.get(inv.id) : undefined;
      const payable = Math.max(0, Number(inv.payable) || 0);

      if (a) {
        const rem = getPendingCashAmount(a);
        const collected =
          Math.max(0, Number(a.paidAmt) || 0) + Math.max(0, Number(a.transferAmt) || 0);
        const fallbackRem = Math.max(0, Math.round((payable - collected) * 100) / 100);
        const openAmt = rem > 0.01 ? rem : fallbackRem > 0.01 ? fallbackRem : payable;
        if (a.status !== 'completed') {
          items.push({
            inv,
            bucket: 'to_deliver',
            statusLabel: 'To Deliver',
            pendingAmt: openAmt,
          });
        } else if (!a.adminApproved) {
          items.push({
            inv,
            bucket: 'to_approve',
            statusLabel: 'To Approve',
            pendingAmt: openAmt,
          });
        } else if (!isDeliveryFullyPaid(a)) {
          items.push({
            inv,
            bucket: 'cash_pending',
            statusLabel: 'Pending',
            pendingAmt: openAmt,
          });
        }
        continue;
      }

      const received = Math.max(0, Number(inv.cashAmt) || 0) + Math.max(0, Number(inv.bankAmt) || 0);
      const remaining = Math.max(0, Math.round((payable - received) * 100) / 100);
      if (inv.creditAmt > 0.01 || (payable > 0.01 && received < payable - 0.01)) {
        items.push({
          inv,
          bucket: 'cash_pending',
          statusLabel: 'Pending',
          pendingAmt:
            remaining > 0.01 ? remaining : Math.max(0, Number(inv.creditAmt) || payable),
        });
      }
    }

    const order: Record<'to_approve' | 'cash_pending' | 'to_deliver', number> = {
      to_approve: 0,
      cash_pending: 1,
      to_deliver: 2,
    };
    items.sort((x, y) => {
      const diff = order[x.bucket] - order[y.bucket];
      if (diff !== 0) return diff;
      return (y.inv.d || '').localeCompare(x.inv.d || '');
    });
    return items;
  }, [userRole, billingInvoices, deliveryAssignments, scope]);

  const totalPendingInvoiceAmt = useMemo(
    () =>
      Math.round(pendingInvoices.reduce((sum, x) => sum + x.pendingAmt, 0) * 100) / 100,
    [pendingInvoices]
  );

  const toApproveCount = useMemo(
    () => pendingInvoices.filter((x) => x.bucket === 'to_approve').length,
    [pendingInvoices]
  );
  const toDeliverCount = useMemo(
    () => pendingInvoices.filter((x) => x.bucket === 'to_deliver').length,
    [pendingInvoices]
  );

  // Map entry.id -> linked BillingInvoice & DeliveryAssignment so Admin cards show Approved / Paid / Delivery state clearly
  const saleLinkByEntryId = useMemo(() => {
    const map = new Map<
      string,
      { invoiceNo: string; assignment?: DeliveryAssignment }
    >();
    const assignByInvId = new Map<string, DeliveryAssignment>();
    for (const a of deliveryAssignments) {
      if (a.invoiceId) assignByInvId.set(a.invoiceId, a);
    }
    for (const inv of billingInvoices) {
      if (!inv.entryId) continue;
      map.set(inv.entryId, {
        invoiceNo: inv.invoiceNo,
        assignment: inv.id ? assignByInvId.get(inv.id) : undefined,
      });
    }
    return map;
  }, [billingInvoices, deliveryAssignments]);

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

  const nonSaleDayCount = useMemo(
    () => dayEntries.filter(({ entry }) => entry.t !== 'sale').length,
    [dayEntries]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dayEntries.filter(({ sheet, entry }) => {
      if (typeFilter === 'all' && payFilter === 'all' && entry.t === 'sale') return false;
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

  const handleShareEntry = (sheet: SheetId, entry: Entry) => {
    const sheetProducts = getSheet(state, sheet).P;
    const total = sumQty(entry.q);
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
    const repName = (entry.rep || '').trim();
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
      ...(repName ? [`Rep: ${repName}`] : []),
      '---',
      ...Object.entries(entry.q).map(([k, v]) => {
        const qtyNum = Number(v);
        const unitP = Number(sheetProducts[Number(k)]?.p) || 0;
        const lineAmt =
          entry.t === 'sale' && unitP > 0 ? ` — ${fmtSAR(qtyNum * unitP)}` : '';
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
    void shareTextSummary(`${ENTRY_LABEL[entry.t]} Bill`, billLines.join('\n'), onToast);
  };

  const searchQuery = search.trim().toLowerCase();

  const searchMatchesCurrentDate = useMemo(() => {
    if (!searchQuery) return [];
    return dayEntries.filter(({ sheet, entry }) => {
      const repMatch = entry.rep.toLowerCase().includes(searchQuery);
      const clMatch = entry.cl.toLowerCase().includes(searchQuery);
      const sheetMatch = sheet.includes(searchQuery);
      const itemMatch = Object.keys(entry.q).some((k) =>
        productName(getSheet(state, sheet).P, k).toLowerCase().includes(searchQuery)
      );
      return repMatch || clMatch || sheetMatch || itemMatch;
    });
  }, [dayEntries, searchQuery, state]);

  const searchOtherDateMatches = useMemo(() => {
    if (!searchQuery) return [] as { d: string; count: number }[];
    const counts = new Map<string, number>();
    const scan = (sheet: SheetId, entries: Entry[]) => {
      const products = getSheet(state, sheet).P;
      for (const entry of entries) {
        if (!entry.d || entry.d === date) continue;
        const repMatch = entry.rep.toLowerCase().includes(searchQuery);
        const clMatch = entry.cl.toLowerCase().includes(searchQuery);
        const sheetMatch = sheet.includes(searchQuery);
        const itemMatch = Object.keys(entry.q).some((k) =>
          productName(products, k).toLowerCase().includes(searchQuery)
        );
        if (repMatch || clMatch || sheetMatch || itemMatch) {
          counts.set(entry.d, (counts.get(entry.d) || 0) + 1);
        }
      }
    };
    if (scope === 'warehouse' || scope === 'combined') scan('warehouse', state.E);
    if (scope === 'shop' || scope === 'combined') scan('shop', state.shop.E);
    return Array.from(counts.entries())
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, 8)
      .map(([d, count]) => ({ d, count }));
  }, [searchQuery, date, scope, state]);

  const hasActiveFilters =
    typeFilter !== 'all' || payFilter !== 'all' || Boolean(repFilter) || Boolean(searchQuery);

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
    <div className="space-y-4">
      {/* Header: Quiet Desktop Subtitle + Single-Row Search Bar & Date Picker */}
      <div className="space-y-2.5 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-6">
        <p className="hidden lg:block text-sm font-medium text-slate-500 dark:text-slate-400 truncate">
          {greetingName(userEmail, userRole)} · {scopeLabel} · {friendlyDateHeading(date)}
        </p>

        {/* Single Full-Width Unified Search Bar with Embedded Calendar Picker */}
        <div className="w-full lg:max-w-xl min-h-[48px] rounded-xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] focus-within:border-[#0e7562]/60 dark:focus-within:border-[#c8ff4d]/60 focus-within:ring-2 focus-within:ring-[#a8e328]/20 shadow-[0_8px_24px_-16px_rgba(10,12,10,0.22)] flex items-center pl-4 pr-1.5 gap-2 transition-all">
          <Search className="w-4 h-4 text-slate-400 shrink-0 pointer-events-none" />

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, rep, or item..."
            aria-label="Search client, rep, or item"
            className="flex-1 min-w-0 bg-transparent py-2.5 text-sm text-[#141A17] dark:text-white placeholder:text-slate-400 focus:outline-none"
          />

          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-[#141A17] dark:hover:text-white hover:bg-[#eef4f1] dark:hover:bg-white/10 shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <span
            className="w-px h-5 bg-[#dce6e0] dark:bg-[#2a3831] shrink-0"
            aria-hidden="true"
          />

          {(() => {
            const parts = formatPickerParts(date, lang, t('today'));
            return (
              <button
                type="button"
                onClick={() => setCalendarOpen(true)}
                aria-label="Select date"
                className="min-h-[36px] pl-1.5 pr-2.5 sm:pl-2 sm:pr-3 rounded-full bg-transparent hover:bg-[#eef4f1] dark:hover:bg-white/5 active:scale-[0.98] flex items-center gap-1.5 sm:gap-2 shrink-0 transition-all cursor-pointer"
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                    parts.isToday
                      ? 'bg-[#2de2c4] text-[#0a0c0a]'
                      : 'bg-[#c8ff4d] text-[#0a0c0a]'
                  }`}
                >
                  <span className="font-num text-[11px] font-extrabold leading-none tabular-nums">
                    {parts.dayNum}
                  </span>
                </span>

                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="hidden sm:inline text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#141A17]/75 dark:text-[#2de2c4]">
                    {parts.shortDay}
                  </span>
                  <span
                    className="hidden sm:inline-block w-px h-3 bg-[#cfddd6] dark:bg-[#2c3b34]"
                    aria-hidden="true"
                  />
                  <span className="font-num tabular-nums text-[11px] sm:text-xs font-bold uppercase tracking-tight text-[#141A17] dark:text-white leading-none">
                    {parts.monthShort}{' '}
                    <span className="hidden sm:inline">{parts.yearNum}</span>
                  </span>
                </span>

                <Calendar className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#2de2c4] shrink-0" />
              </button>
            );
          })()}
        </div>

        <CalendarModal
          open={calendarOpen}
          value={date}
          onSelect={handleSelectDate}
          onClose={() => setCalendarOpen(false)}
          activeDates={activeDateAndMonthSets.dates}
          activeMonths={activeDateAndMonthSets.months}
        />

        {/* Today Shortcut + Live Loading Hint */}
        {(loadingDate || date !== today) && (
          <div className="flex items-center justify-between gap-2 px-1">
            {loadingDate ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0e7562] dark:text-[#2de2c4]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Loading {badgeDay} {badgeMonth}…
              </span>
            ) : (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Showing {friendlyDateHeading(date)}
              </span>
            )}
            {date !== today && (
              <button
                type="button"
                onClick={() => handleSelectDate(today)}
                className="min-h-[26px] px-2.5 rounded-full bg-[#c8ff4d] hover:bg-[#b8f037] text-[#0a0c0a] text-[10px] font-extrabold uppercase tracking-[0.06em] transition-colors cursor-pointer shrink-0"
              >
                {t('today')}
              </button>
            )}
          </div>
        )}

        {/* Instant Search Results directly beneath the single-row Search + Date bar */}
        {searchQuery && (
          <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-3 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#141A17] dark:text-white truncate">
                {searchMatchesCurrentDate.length}{' '}
                {searchMatchesCurrentDate.length === 1 ? 'match' : 'matches'} on {badgeDay}{' '}
                {badgeMonth}
              </span>
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-[11px] font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline cursor-pointer shrink-0"
              >
                Clear
              </button>
            </div>

            {searchMatchesCurrentDate.length > 0 && (
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {searchMatchesCurrentDate.map(({ sheet, index, entry }) => {
                  const products = getSheet(state, sheet).P;
                  const amt =
                    entry.t === 'sale'
                      ? Number(entry.amt) > 0
                        ? Number(entry.amt)
                        : calcEntryTotal(products, entry.q)
                      : 0;
                  const qty = sumQty(entry.q);
                  return (
                    <button
                      key={`sr-${sheet}-${index}`}
                      type="button"
                      onClick={() => onEditEntry(sheet, index)}
                      className="w-full text-left flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-[#f4f8f6] dark:bg-[#1c2420] hover:bg-[#e7f1ec] dark:hover:bg-[#24302a] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-white dark:bg-[#141A17] text-[#0e7562] dark:text-[#2de2c4] shrink-0">
                            {SHORT_TYPE[entry.t]}
                          </span>
                          <span className="text-xs font-semibold text-[#141A17] dark:text-white truncate">
                            {entry.cl || entry.rep || ENTRY_LABEL[entry.t]}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {[entry.rep, scope === 'combined' ? (sheet === 'shop' ? 'Shop' : 'WH') : '']
                            .filter(Boolean)
                            .join(' · ') || ENTRY_LABEL[entry.t]}
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-num tabular-nums">
                        {entry.t === 'sale' && amt > 0 ? (
                          <div className="text-xs font-bold text-[#141A17] dark:text-[#c8ff4d]">
                            {fmtSAR(amt)}
                          </div>
                        ) : null}
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {fmt(qty)} pcs
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {searchOtherDateMatches.length > 0 && (
              <div className="pt-1 border-t border-[#eef4f1] dark:border-[#24302a] space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Other matching dates
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {searchOtherDateMatches.map(({ d, count }) => {
                    const sd = formatShortDate(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleSelectDate(d)}
                        className="min-h-[30px] px-2.5 rounded-full bg-[#eef4f1] dark:bg-[#1c2420] hover:bg-[#c8ff4d] hover:text-[#0a0c0a] text-[11px] font-semibold text-[#141A17] dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                      >
                        {sd.day} {sd.month} · {count}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {searchMatchesCurrentDate.length === 0 && searchOtherDateMatches.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No matching entries found in loaded dates for &ldquo;{search.trim()}&rdquo;.
              </p>
            )}
          </div>
        )}
      </div>

      {/* 1. FIRST — Clean Executive Hero Card (borderless; Staff sees Current Stock, Return, Broken, Daily Collection) */}
      <section className="relative overflow-hidden bg-gradient-to-b lg:bg-gradient-to-r from-[#133126] via-[#1c2420] to-[#0a0c0a] text-white rounded-2xl p-4 sm:p-5 lg:px-6 lg:py-5 space-y-4 shadow-lg shadow-black/25">
        <div
          className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-72 h-40 rounded-full bg-[#2de2c4]/18 blur-3xl"
          aria-hidden="true"
        />

        {isRestrictedStaff ? (
          <div className="relative space-y-4">
            {/* Top Row: Primary Qty Anchor (left) | Low Alert trigger (right) — matches Admin Hero rhythm */}
            <div className="flex items-start justify-between gap-4">
              <button
                type="button"
                onClick={() => jumpToEntryFilter('sale')}
                className="text-left min-w-0 group cursor-pointer"
              >
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <span className="text-[#c8ff4d]">
                    {date === today ? 'Today' : `${badgeDay} ${badgeMonth}`}
                  </span>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <span className="text-slate-300/90">Qty</span>
                </div>
                <div className="mt-1 type-hero text-white group-hover:opacity-90 transition-opacity">
                  {fmt(totalSoldQty)}
                </div>
              </button>

              {lowStockItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowLowStock((v) => !v)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{lowStockItems.length} Low</span>
                  {showLowStock ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </button>
              )}
            </div>

            {/* Common Bottom KPI Row: Collection & Expense (calm, understated) */}
            {isShopOnly ? (
              <div className="grid grid-cols-2 gap-2.5 lg:gap-3.5 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('sale');
                    setPayFilter('paid');
                    requestAnimationFrame(() => {
                      document
                        .getElementById('entries-section')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    });
                  }}
                  className="group text-left rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] px-3.5 py-2.5 transition-colors flex flex-col justify-between min-w-0 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-slate-300 truncate">
                      Collection
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
                  </div>
                  <div className="mt-1 text-lg sm:text-xl font-bold font-num text-white truncate">
                    {fmtSAR(paymentSummary.cashReceived + paymentSummary.transferReceived)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenShopExpenses?.()}
                  className="group text-left rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] px-3.5 py-2.5 transition-colors flex flex-col justify-between min-w-0 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-slate-300 truncate">
                      Expense
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
                  </div>
                  <div className="mt-1 text-lg sm:text-xl font-bold font-num text-white truncate">
                    {fmtSAR(
                      state.shop.X.filter((x) => x.d === date).reduce(
                        (sum, x) => sum + (Number(x.amt) || 0),
                        0
                      )
                    )}
                  </div>
                </button>
              </div>
            ) : null}

            {/* Quiet Hairline Strip: Stock, Return, Broken (plus Collection for WH staff) */}
            <div
              className={`grid ${
                isShopOnly ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
              } gap-4 pt-3 border-t border-white/10`}
            >
              <button
                type="button"
                onClick={() => onGoStockScope(isShopOnly ? 'shop' : 'warehouse')}
                className="text-left min-w-0 hover:opacity-85 transition-opacity cursor-pointer"
              >
                <div className="text-[11px] font-medium text-slate-400 truncate">
                  Stock
                </div>
                <div className="mt-0.5 text-sm sm:text-base font-bold font-num text-white truncate">
                  {fmt(activeTotalUnits)}
                </div>
              </button>

              {!isShopOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('sale');
                    setPayFilter('paid');
                    requestAnimationFrame(() => {
                      document
                        .getElementById('entries-section')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    });
                  }}
                  className="text-left min-w-0 hover:opacity-85 transition-opacity cursor-pointer"
                >
                  <div className="text-[11px] font-medium text-slate-400 truncate">
                    Collection
                  </div>
                  <div className="mt-0.5 text-sm sm:text-base font-bold font-num text-white truncate">
                    {fmtSAR(paymentSummary.cashReceived + paymentSummary.transferReceived)}
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => jumpToEntryFilter('ret')}
                className="text-left min-w-0 hover:opacity-85 transition-opacity cursor-pointer"
              >
                <div className="text-[11px] font-medium text-slate-400 truncate">
                  Return
                </div>
                <div className="mt-0.5 text-sm sm:text-base font-bold font-num text-white truncate">
                  {fmt(dayLossSummary.retQty)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => jumpToEntryFilter('broken')}
                className="text-left min-w-0 hover:opacity-85 transition-opacity cursor-pointer"
              >
                <div className="text-[11px] font-medium text-slate-400 truncate">
                  Broken
                </div>
                <div className="mt-0.5 text-sm sm:text-base font-bold font-num text-white truncate">
                  {fmt(dayLossSummary.brokenQty)}
                </div>
              </button>
            </div>
          </div>
        ) : (
        <>
        {/* Desktop Top Row: Primary KPI + Health Ring (left) | Scope Switcher + Stock + Alert Action (right) */}
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center justify-between gap-4 min-w-0 lg:justify-start">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="text-[#c8ff4d]">
                {date === today ? 'Today' : `${badgeDay} ${badgeMonth}`}
              </span>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="text-slate-300/90">
                {isRestrictedStaff ? scopeLabel : 'Total Sale'}
              </span>
            </div>

            <div className="mt-1 type-hero text-white">
              {isRestrictedStaff
                ? fmt(activeTotalUnits)
                : fmtSAR(allLoginsDailyTotals.totalSales)}
            </div>

            <div className="mt-1.5 text-xs text-slate-300/75 font-num flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {isRestrictedStaff ? (
                <span>{totalProductsCount} items</span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenDailySalesPage?.()}
                    className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
                  >
                    <span>
                      {allLoginsDailyTotals.totalSaleCount}{' '}
                      {allLoginsDailyTotals.totalSaleCount === 1 ? 'bill' : 'bills'}
                    </span>
                    <span className="text-white/25" aria-hidden="true">·</span>
                    <span className="text-white font-semibold">
                      {fmt(allLoginsDailyTotals.totalSaleQty)} qty
                    </span>
                  </button>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => onOpenCollections?.()}
                    className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="text-[#c8ff4d]">
                      Cash {fmtSAR(paymentSummary.cashReceived)}
                    </span>
                    <span className="text-white/25" aria-hidden="true">·</span>
                    <span className="text-sky-300">
                      Transfer {fmtSAR(paymentSummary.transferReceived)}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Stock Health Ring */}
          <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 60 60" className="w-14 h-14 -rotate-90" aria-hidden="true">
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
            <span className="absolute text-[11px] font-num font-bold text-white">
              {healthyPct}%
            </span>
          </div>
          </div>

          {/* Desktop Scope Controls & Stock Alert (placed right of KPI on lg+) */}
          <div className="hidden lg:flex lg:flex-col lg:items-end gap-2.5 shrink-0">
            <div className="flex items-center gap-5">
              {!isRestrictedStaff ? (
                <div
                  className="flex items-center gap-4"
                  role="tablist"
                  aria-label="Sheet view desktop"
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
                        className={`relative pb-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {item.label}
                        {active && (
                          <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c8ff4d]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="text-xs font-semibold text-[#c8ff4d]">{scopeLabel}</span>
              )}

              <div className="text-xs font-num text-slate-300 shrink-0">
                Stock <strong className="text-white">{fmt(activeTotalUnits)}</strong>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {scope === 'shop' && onOpenShopExpenses && (
                <button
                  type="button"
                  onClick={onOpenShopExpenses}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5 text-[#c8ff4d] shrink-0" />
                  <span>Shop Expenses</span>
                  <span className="font-num font-bold text-[#c8ff4d]">
                    {fmtSAR(
                      state.shop.X.filter((x) => x.d === date).reduce(
                        (sum, x) => sum + (Number(x.amt) || 0),
                        0
                      )
                    )}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowLowStock((v) => !v)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 ${
                    lowStockItems.length > 0 ? 'text-amber-400' : 'text-[#c8ff4d]'
                  }`}
                />
                <span>
                  {lowStockItems.length > 0
                    ? `${lowStockItems.length} Low`
                    : 'Healthy'}
                </span>
                {lowStockItems.length > 0 &&
                  (showLowStock ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ))}
              </button>
            </div>
          </div>
        </div>

        {/* Full-Width Balanced KPI Strip: Total Cash & Expense (Admin only) */}
        {!isRestrictedStaff && (
          <div className="relative grid grid-cols-2 gap-2.5 lg:gap-3.5 lg:pt-3 lg:border-t lg:border-white/10">
            <button
              type="button"
              onClick={() => onOpenCollections?.()}
              className="group text-left rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-[#c8ff4d]/25 px-3.5 py-3 transition-colors flex flex-col justify-between min-w-0 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#c8ff4d]">
                  Total Cash
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[#c8ff4d]/70 group-hover:text-[#c8ff4d] group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-bold font-num text-[#c8ff4d] truncate">
                {fmtSAR(allLoginsDailyTotals.totalCollection)}
              </div>
              <div className="mt-0.5 text-[11px] font-num text-slate-300/70 truncate">
                Net {fmtSAR(allLoginsDailyTotals.netCashFlow)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenExpenses?.()}
              className="group text-left rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-amber-400/20 px-3.5 py-3 transition-colors flex flex-col justify-between min-w-0 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-amber-300">
                  Expense
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-amber-300/70 group-hover:text-amber-300 group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-bold font-num text-amber-300 truncate">
                {fmtSAR(allLoginsDailyTotals.totalExpense)}
              </div>
              <div className="mt-0.5 text-[11px] font-num text-slate-300/70 truncate">
                All logins
              </div>
            </button>
          </div>
        )}

        {/* Mobile/Tablet Scope Switcher + Stock Count + Actions (hidden on desktop where shown cleanly above) */}
        <div className="lg:hidden relative pt-3 border-t border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-3">
            {!isRestrictedStaff ? (
              <div
                className="flex items-center gap-4 min-w-0"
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
                      className={`relative pb-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                      {active && (
                        <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c8ff4d]" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="text-xs font-semibold text-[#c8ff4d]">
                {scopeLabel}
              </span>
            )}

            <div className="text-xs font-num text-slate-300 shrink-0">
              Stock <strong className="text-white">{fmt(activeTotalUnits)}</strong>
            </div>
          </div>

          {/* Balanced Single-Row Actions */}
          <div className="grid grid-cols-2 md:grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => setShowLowStock((v) => !v)}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 shrink-0 ${
                  lowStockItems.length > 0 ? 'text-amber-400' : 'text-[#c8ff4d]'
                }`}
              />
              <span>
                {lowStockItems.length > 0
                  ? `${lowStockItems.length} Low`
                  : 'Healthy'}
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
              className="md:hidden min-h-[42px] px-4 py-2 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-[0.98] text-[#0a0c0a] text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Add Entry</span>
            </button>
          </div>

          {scope === 'shop' && onOpenShopExpenses && (
            <button
              type="button"
              onClick={onOpenShopExpenses}
              className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Receipt className="w-4 h-4 text-[#c8ff4d] shrink-0" />
                <span className="truncate">Shop Expenses</span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="text-xs font-num font-bold text-[#c8ff4d]">
                  {fmtSAR(
                    state.shop.X.filter((x) => x.d === date).reduce(
                      (sum, x) => sum + (Number(x.amt) || 0),
                      0
                    )
                  )}
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
              </span>
            </button>
          )}
        </div>
        </>
        )}
      </section>

      {/* Expandable Low Stock Panel */}
      {showLowStock && lowStockItems.length > 0 && (
        <section
          id="low-stock-panel"
          className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e2ece7] dark:border-[#24302a]">
            <span className="text-sm font-bold text-amber-700 dark:text-amber-400">
              Restock Alert ({lowStockItems.length})
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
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
                className="min-h-[34px] min-w-[34px] rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5]/70 dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] inline-flex items-center justify-center hover:bg-[#d2f5eb] dark:hover:bg-[#1d3a2c] transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowLowStock(false)}
                aria-label="Close restock alert"
                title="Close"
                className="min-h-[34px] min-w-[34px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 hover:bg-[#dfe9e4] dark:hover:bg-[#2a3630] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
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

      {/* 1. QUICK OVERVIEW — Admin Priority Cards (or Staff Summary + Filters) */}
      {!isRestrictedStaff ? (
        <>
          {/* Compact Alerts Strip — Broken / Loose / Return */}
          {dayLossSummary.hasAny && (
            <section
              aria-label="Stock Alerts"
              className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
            >

              {dayLossSummary.brokenQty > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToEntryFilter('broken')}
                  className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/35 text-rose-700 dark:text-rose-300 hover:border-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <PackageX className="w-3.5 h-3.5 shrink-0" />
                  <span>Broken</span>
                  <span className="font-num font-bold">{fmt(dayLossSummary.brokenQty)}</span>
                </button>
              )}

              {dayLossSummary.looseQty > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToEntryFilter('loose')}
                  className="min-h-[40px] px-3.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300 hover:border-amber-400 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <span>Loose</span>
                  <span className="font-num font-bold">{fmt(dayLossSummary.looseQty)}</span>
                </button>
              )}

              {dayLossSummary.retQty > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToEntryFilter('ret')}
                  className="min-h-[40px] px-3.5 rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/35 text-sky-700 dark:text-sky-300 hover:border-sky-400 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <span>Return</span>
                  <span className="font-num font-bold">{fmt(dayLossSummary.retQty)}</span>
                </button>
              )}
            </section>
          )}

          {/* Operations — Approvals, Deliveries, Attendance, Visits, Day Close & Live GPS */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="type-section text-[#141A17] dark:text-white truncate">
                Operations
              </h2>
              {onOpenFieldReview && (
                <button
                  type="button"
                  onClick={onOpenFieldReview}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline whitespace-nowrap shrink-0 py-1 cursor-pointer"
                >
                  <span>Review</span>
                  <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <button
                type="button"
                onClick={() => onOpenPendingInvoices?.('to_approve')}
                className={`group text-left rounded-2xl border p-3.5 flex flex-col justify-between min-h-[76px] transition-colors cursor-pointer ${
                  toApproveCount > 0
                    ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 hover:border-amber-400'
                    : 'bg-white dark:bg-[#141A17] border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`type-label truncate inline-flex items-center gap-1 ${
                      toApproveCount > 0
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>To Approve</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 rtl:rotate-180" />
                </div>
                <div
                  className={`mt-1.5 type-kpi truncate ${
                    toApproveCount > 0
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-[#141A17] dark:text-white'
                  }`}
                >
                  {toApproveCount}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenPendingInvoices?.('to_deliver')}
                className={`group text-left rounded-2xl border p-3.5 flex flex-col justify-between min-h-[76px] transition-colors cursor-pointer ${
                  toDeliverCount > 0
                    ? 'bg-sky-50 dark:bg-sky-950/35 border-sky-200 dark:border-sky-800/70 hover:border-sky-400'
                    : 'bg-white dark:bg-[#141A17] border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`type-label truncate inline-flex items-center gap-1 ${
                      toDeliverCount > 0
                        ? 'text-sky-700 dark:text-sky-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                    <span>To Deliver</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 rtl:rotate-180" />
                </div>
                <div
                  className={`mt-1.5 type-kpi truncate ${
                    toDeliverCount > 0
                      ? 'text-sky-700 dark:text-sky-300'
                      : 'text-[#141A17] dark:text-white'
                  }`}
                >
                  {toDeliverCount}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onOpenFieldReview?.()}
                className="group text-left rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 p-3.5 flex flex-col justify-between min-h-[76px] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="type-label text-slate-500 dark:text-slate-400 truncate inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>Attendance</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 rtl:rotate-180" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 min-w-0">
                  <span className="type-kpi text-[#141A17] dark:text-white">
                    {dayAttendance.length}
                  </span>
                  <span className="type-meta text-slate-500 dark:text-slate-400 truncate">
                    {attendanceOnDutyCount > 0
                      ? `${attendanceOnDutyCount} active`
                      : attendanceCheckedOutCount > 0
                      ? `${attendanceCheckedOutCount} done`
                      : 'none'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenFieldReview?.()}
                className="group text-left rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 p-3.5 flex flex-col justify-between min-h-[76px] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="type-label text-slate-500 dark:text-slate-400 truncate inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>Visits</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 rtl:rotate-180" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 min-w-0">
                  <span className="type-kpi text-[#141A17] dark:text-white">
                    {dayVisits.length}
                  </span>
                  {dayVisitsOrderCount > 0 && (
                    <span className="type-meta text-[#0e7562] dark:text-[#2de2c4] truncate">
                      {dayVisitsOrderCount} ordered
                    </span>
                  )}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenFieldReview?.()}
                className={`group text-left rounded-2xl border p-3.5 flex flex-col justify-between min-h-[76px] transition-colors cursor-pointer ${
                  dayDayCloses.length > 0 && Math.abs(dayCloseVariance) > 0.01
                    ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 hover:border-amber-400'
                    : 'bg-white dark:bg-[#141A17] border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="type-label text-slate-500 dark:text-slate-400 truncate inline-flex items-center gap-1">
                    <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Day Close</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 rtl:rotate-180" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 min-w-0">
                  <span className="type-kpi text-[#141A17] dark:text-white">
                    {dayDayCloses.length}
                  </span>
                  {dayDayCloses.length > 0 && (
                    <span
                      className={`type-meta font-num font-semibold truncate ${
                        Math.abs(dayCloseVariance) > 0.01
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {Math.abs(dayCloseVariance) > 0.01
                        ? `${dayCloseVariance > 0 ? '+' : ''}${fmtSAR(dayCloseVariance)}`
                        : 'matched'}
                    </span>
                  )}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenLiveLocations?.()}
                className={`group text-left rounded-2xl border p-3.5 flex flex-col justify-between min-h-[76px] transition-colors cursor-pointer ${
                  liveGpsActiveCount > 0
                    ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 hover:border-emerald-400'
                    : 'bg-white dark:bg-[#141A17] border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`type-label truncate inline-flex items-center gap-1 ${
                      liveGpsActiveCount > 0
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Navigation className="w-3.5 h-3.5 shrink-0" />
                    <span>Live GPS</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 rtl:rotate-180" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 min-w-0">
                  <span
                    className={`type-kpi ${
                      liveGpsActiveCount > 0
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-[#141A17] dark:text-white'
                    }`}
                  >
                    {liveGpsActiveCount}
                  </span>
                  <span className="type-meta text-slate-500 dark:text-slate-400 truncate">
                    {liveGpsActiveCount > 0 ? 'sharing' : 'open map'}
                  </span>
                </div>
              </button>
            </div>

            {dayAttendance.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {dayAttendance.slice(0, 8).map((att) => {
                  const isActive = att.checkInAtMs > 0 && !att.checkOutAtMs;
                  const timeMs = isActive ? att.checkInAtMs : att.checkOutAtMs || att.checkInAtMs;
                  const timeText = timeMs
                    ? new Date(timeMs).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })
                    : '';
                  return (
                    <button
                      key={att.id || `${att.email}-${att.d}`}
                      type="button"
                      onClick={() => onOpenFieldReview?.()}
                      className={`min-h-[34px] px-3 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
                          : 'bg-white dark:bg-[#141A17] border-[#dce6e0] dark:border-[#24302a] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          isActive ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                      <span>{att.rep || att.email.split('@')[0]}</span>
                      <span className="font-num font-normal opacity-80">
                        {isActive ? 'In' : 'Out'} {timeText}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : (
        <section>
          <div
            role="tablist"
            aria-label="Filter entries"
            className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
          >
            {quickTabs.map((t) => {
              const active = typeFilter === t && payFilter === 'all';
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTypeFilter(t);
                    setPayFilter('all');
                  }}
                  className={`pb-2.5 pt-1 text-[13px] whitespace-nowrap shrink-0 border-b-2 bg-transparent transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                  }`}
                >
                  {t === 'all' ? (
                    <>
                      All <span className={`font-num text-[12px] ${active ? 'text-[#0e7562] dark:text-[#c8ff4d]' : 'opacity-70'}`}>{dayEntries.length}</span>
                    </>
                  ) : (
                    ENTRY_LABEL[t]
                  )}
                </button>
              );
            })}
            <button
              type="button"
              role="tab"
              aria-selected={payFilter === 'cash_pending'}
              onClick={() => {
                setTypeFilter('sale');
                setPayFilter('cash_pending');
              }}
              className={`pb-2.5 pt-1 text-[13px] whitespace-nowrap shrink-0 border-b-2 bg-transparent transition-colors cursor-pointer ${
                payFilter === 'cash_pending'
                  ? 'border-rose-600 dark:border-rose-400 text-rose-600 dark:text-rose-400 font-bold'
                  : salePayCounts.cashPending > 0
                  ? 'border-transparent text-rose-600/85 dark:text-rose-400/85 hover:text-rose-600 dark:hover:text-rose-300 font-medium'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
              }`}
            >
              Pending <span className="font-num text-[12px] opacity-80">{salePayCounts.cashPending}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={payFilter === 'paid'}
              onClick={() => {
                setTypeFilter('sale');
                setPayFilter('paid');
              }}
              className={`pb-2.5 pt-1 text-[13px] whitespace-nowrap shrink-0 border-b-2 bg-transparent transition-colors cursor-pointer ${
                payFilter === 'paid'
                  ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-300 font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
              }`}
            >
              Paid <span className="font-num text-[12px] opacity-80">{salePayCounts.paid}</span>
            </button>
          </div>
        </section>
      )}

      {/* 2. ALL SALES — Vertically Scrollable Sales Cards with Salesman Profile Links */}
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3 px-0.5">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <h2 className="type-section text-[#141A17] dark:text-white truncate">
                All Sales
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
          {onOpenDailySalesPage && (
            <button
              type="button"
              onClick={() => onOpenDailySalesPage()}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:underline whitespace-nowrap shrink-0 py-1 cursor-pointer"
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
          <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory touch-pan-x pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3.5 lg:overflow-visible lg:snap-none lg:pb-0">
            {daySales.map(({ sheet, index, entry }) => {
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
              const repName = (entry.rep || '').trim();
              const canOpenRep = Boolean(repName && onOpenSalesmanProfile && !isRestrictedStaff);
              const linked = entry.id ? saleLinkByEntryId.get(entry.id) : undefined;
              const linkedAssign = linked?.assignment;
              const isApproved = Boolean(linkedAssign?.adminApproved);
              const isDelivered = linkedAssign?.status === 'completed';
              const approvalText = linkedAssign
                ? isApproved
                  ? 'Approved'
                  : isDelivered
                  ? 'Waiting Approval'
                  : linkedAssign.status === 'en_route'
                  ? 'On the Way'
                  : 'Assigned'
                : '';
              const hasGeo =
                typeof linkedAssign?.completedLat === 'number' &&
                typeof linkedAssign?.completedLng === 'number';
              const hasProof = Boolean(linkedAssign?.invoiceProofData);
              const timeStr = entry.createdAtMs
                ? new Date(entry.createdAtMs).toLocaleTimeString('en-US', {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : '';
              const qEntries = Object.entries(entry.q || {}).filter(
                ([, v]) => Number(v) > 0
              );
              const itemPreview =
                qEntries.length > 0
                  ? qEntries.length === 1
                    ? `${productName(sheetP, qEntries[0][0])} × ${fmt(Number(qEntries[0][1]))}`
                    : `${productName(sheetP, qEntries[0][0])} × ${fmt(Number(qEntries[0][1]))} +${qEntries.length - 1}`
                  : linkedAssign?.itemsSummary || '';
              const ambientGlowClass = isPend
                ? 'bg-[radial-gradient(120px_circle_at_95%_8%,rgba(244,63,94,0.14),transparent_72%)] dark:bg-[radial-gradient(130px_circle_at_95%_8%,rgba(244,63,94,0.20),transparent_72%)]'
                : isDelivered && !isApproved
                ? 'bg-[radial-gradient(120px_circle_at_95%_8%,rgba(245,158,11,0.15),transparent_72%)] dark:bg-[radial-gradient(130px_circle_at_95%_8%,rgba(245,158,11,0.20),transparent_72%)]'
                : ps === 'transfer'
                ? 'bg-[radial-gradient(120px_circle_at_95%_8%,rgba(14,165,233,0.14),transparent_72%)] dark:bg-[radial-gradient(130px_circle_at_95%_8%,rgba(56,189,248,0.18),transparent_72%)]'
                : 'bg-[radial-gradient(120px_circle_at_95%_8%,rgba(14,117,98,0.11),transparent_72%)] dark:bg-[radial-gradient(130px_circle_at_95%_8%,rgba(200,255,77,0.14),transparent_72%)]';
              const avatarToneClass = isPend
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-900/60'
                : ps === 'transfer'
                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-900/60'
                : 'bg-[#e8f8f2] dark:bg-[#132c24] text-[#0e7562] dark:text-[#c8ff4d] border border-[#b9e6d5] dark:border-[#224f40]';
              const statusTextClass = isPend
                ? 'text-rose-600 dark:text-rose-400'
                : ps === 'transfer'
                ? 'text-sky-600 dark:text-sky-400'
                : 'text-[#0e7562] dark:text-[#c8ff4d]';
              const paymentLabel = isPend
                ? paidVal > 0
                  ? 'Partial'
                  : 'Pending'
                : ps === 'transfer'
                ? 'Transfer Paid'
                : 'Cash Paid';
              const approvalTextClass = isApproved
                ? 'text-emerald-700 dark:text-emerald-300'
                : isDelivered
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-sky-600 dark:text-sky-400';
              const approvalChipText = linkedAssign
                ? isDelivered
                  ? isApproved
                    ? 'Delivery Completed'
                    : 'Delivered · Approval'
                  : isApproved
                  ? 'Approved'
                  : linkedAssign.status === 'en_route'
                  ? 'On the Way'
                  : 'Assigned'
                : '';

              const openSale = (el: HTMLElement | null) =>
                setActiveSaleSheet({
                  sheet,
                  index,
                  entry,
                  totalAmt: amt,
                  pendingAmt: pendingVal,
                  qty,
                  originRect: captureOriginRect(el),
                });

              return (
                <div
                  key={`ds-${sheet}-${index}`}
                  role="button"
                  tabIndex={0}
                  onClick={(e) => openSale(e.currentTarget)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openSale(e.currentTarget);
                    }
                  }}
                  className={`relative overflow-hidden shrink-0 lg:shrink snap-start flex flex-col text-left bg-white dark:bg-[#141A17] ${ambientGlowClass} border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/45 dark:hover:border-[#c8ff4d]/40 rounded-2xl px-3.5 py-3 shadow-[0_8px_28px_-14px_rgba(10,12,10,0.18)] active:scale-[0.98] transition-all cursor-pointer ${
                    daySales.length === 1 ? 'w-full' : 'w-[86%] sm:w-[340px] lg:w-auto'
                  }`}
                >
                  {/* Band 1: Avatar + Customer Name & Invoice Meta + Clean Status Text */}
                  <div className="flex items-start justify-between gap-2.5 pb-2.5 border-b border-[#eef4f1] dark:border-[#24302a]">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold tracking-tight ${avatarToneClass}`}
                      >
                        {(entry.cl || repName || 'S').trim().slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="type-card-title text-[#141A17] dark:text-white leading-snug truncate">
                          {entry.cl || repName || 'Walk-in Sale'}
                        </div>
                        <div className="mt-0.5 type-meta font-num text-slate-500 dark:text-slate-400 truncate">
                          {linked?.invoiceNo || (sheet === 'shop' ? 'Shop Sale' : 'WH Sale')}
                          {' · '}
                          {sheet === 'shop' ? 'Shop' : 'WH'}
                          {timeStr ? ` · ${timeStr}` : ''}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 type-label whitespace-nowrap shrink-0 pt-0.5 ${statusTextClass}`}
                    >
                      {isPend ? (
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{paymentLabel}</span>
                    </span>
                  </div>

                  {/* Band 2: Unified Amount + Right-Aligned Qty & Item Summary */}
                  <div className="py-2.5 border-b border-[#eef4f1] dark:border-[#24302a] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      {!isRestrictedStaff ? (
                        <div className="type-kpi-sm text-[#141A17] dark:text-white truncate">
                          {fmtSAR(amt)}
                        </div>
                      ) : (
                        <div className="type-kpi-sm text-[#141A17] dark:text-white">
                          {fmt(qty)} qty
                        </div>
                      )}
                      {paidVal > 0 && pendingVal > 0 && !isRestrictedStaff && (
                        <div className="mt-1 type-meta font-num text-rose-600 dark:text-rose-400 font-semibold truncate">
                          Paid {fmtSAR(paidVal)} · Bal {fmtSAR(pendingVal)}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-0.5 shrink-0 max-w-[52%]">
                      {!isRestrictedStaff && (
                        <span className="type-meta font-num font-semibold text-slate-600 dark:text-slate-300 leading-snug">
                          {fmt(qty)} qty
                        </span>
                      )}
                      {itemPreview && (
                        <span className="max-w-full truncate type-meta font-num text-slate-500 dark:text-slate-400">
                          {itemPreview}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Band 3: Pure Text Footer Strip (no outlines, no background colors) */}
                  <div className="pt-2.5 flex items-center gap-x-3 gap-y-1 flex-wrap">
                    {repName ? (
                      canOpenRep ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSalesmanProfile?.(repName);
                          }}
                          aria-label={`Open ${repName} profile`}
                          className="inline-flex items-center gap-1 text-[#0e7562] dark:text-[#2de2c4] hover:underline type-meta font-semibold cursor-pointer max-w-[140px]"
                        >
                          <User className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{repName}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#0e7562] dark:text-[#2de2c4] type-meta font-semibold max-w-[140px]">
                          <User className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{repName}</span>
                        </span>
                      )
                    ) : (
                      <span className="type-meta text-slate-500 dark:text-slate-400 font-medium">
                        Walk-in
                      </span>
                    )}

                    {approvalChipText ? (
                      <span
                        className={`inline-flex items-center gap-1 type-meta font-semibold ${approvalTextClass}`}
                      >
                        {isApproved || isDelivered ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{approvalChipText}</span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 type-meta font-semibold ${
                          isPend
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {isPend ? (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{isPend ? 'Pending Cash' : 'Direct Sale'}</span>
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 type-meta font-medium">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>{sheet === 'shop' ? 'Shop' : 'Warehouse (WH)'}</span>
                    </span>

                    {hasGeo ? (
                      <DeliveryLocationChip
                        lat={linkedAssign!.completedLat!}
                        lng={linkedAssign!.completedLng!}
                      />
                    ) : isDelivered ? (
                      <span className="inline-flex items-center gap-1 text-slate-400 dark:text-slate-400 type-meta font-medium">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>Location: Not shared</span>
                      </span>
                    ) : null}

                    {hasProof && (
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 type-meta font-medium">
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        <span>Photo</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. ENTRIES — Non-Sale Stock Activity (Sales Shown Above) */}
      <section className="space-y-3">
        <div id="entries-section" className="scroll-mt-4 flex items-center justify-between gap-3 px-0.5">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="type-section text-[#141A17] dark:text-white">
              {typeFilter === 'all' && payFilter === 'all' ? 'Stock Entries' : 'Entries'}
            </h2>
            <span className="text-xs font-num font-semibold text-slate-500 dark:text-slate-400">
              {typeFilter === 'all' && payFilter === 'all' ? nonSaleDayCount : filteredEntries.length}
            </span>
          </div>
          <button
            type="button"
            onClick={copySummary}
            className="min-h-[34px] px-3 py-1 rounded-xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy</span>
          </button>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl px-4 py-5 flex items-center justify-between gap-3 flex-wrap">
            {loadingDate ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#0e7562] dark:text-[#2de2c4]" />
                <span>Loading…</span>
              </div>
            ) : (
              <>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {hasActiveFilters && nonSaleDayCount > 0
                    ? 'No matching entries'
                    : 'No stock entries for this date'}
                </p>
                <div className="flex items-center gap-2">
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setTypeFilter('all');
                        setPayFilter('all');
                        setRepFilter('');
                        setSearch('');
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-white text-xs font-semibold cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAddNew(targetSheetForAdd)}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto overscroll-contain pr-1">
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
              const repName = (entry.rep || '').trim();
              const hasClient = Boolean((entry.cl || '').trim());
              const canOpenRep = Boolean(repName && onOpenSalesmanProfile && !isRestrictedStaff);
              const cardTitle = hasClient ? entry.cl : repName || ENTRY_LABEL[entry.t];
              const metaParts: React.ReactNode[] = [];
              if ((entry.t === 'ret' || entry.t === 'loose') && entry.retUnit) {
                metaParts.push(
                  <span key="unit">{entry.retUnit === 'tray' ? 'Tray' : 'Ctn'}</span>
                );
              }
              if (scope === 'combined') {
                metaParts.push(<span key="sheet">{sheet === 'shop' ? 'Shop' : 'WH'}</span>);
              }
              if (hasClient && repName) {
                metaParts.push(
                  canOpenRep ? (
                    <button
                      key="rep"
                      type="button"
                      onClick={() => onOpenSalesmanProfile?.(repName)}
                      className="font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline cursor-pointer"
                    >
                      {repName}
                    </button>
                  ) : (
                    <span key="rep" className="font-medium text-slate-700 dark:text-slate-300">
                      {repName}
                    </span>
                  )
                );
              }
              if (entry.createdAtMs) {
                metaParts.push(
                  <span key="time" className="font-num text-slate-400 dark:text-slate-500">
                    {new Date(entry.createdAtMs).toLocaleTimeString('en-US', {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                );
              }

              return (
                <div
                  key={`${sheet}-${index}`}
                  className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-3.5 space-y-2.5"
                >
                  {/* Card Content Row */}
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-num ${
                        isInbound
                          ? 'bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d]'
                          : isLoss
                          ? 'bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-300'
                          : payStatus === 'pending'
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                          : 'bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-slate-100'
                      }`}
                    >
                      <span className="text-[11px] font-bold leading-none">
                        {SHORT_TYPE[entry.t]}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {!hasClient && repName && canOpenRep ? (
                            <button
                              type="button"
                              onClick={() => onOpenSalesmanProfile?.(repName)}
                              className="text-sm font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline truncate leading-snug text-left cursor-pointer max-w-full block"
                            >
                              {repName}
                            </button>
                          ) : (
                            <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug">
                              {cardTitle}
                            </div>
                          )}
                          {metaParts.length > 0 && (
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                              {metaParts.map((part, idx) => (
                                <React.Fragment key={idx}>
                                  {idx > 0 && <span aria-hidden="true">·</span>}
                                  {part}
                                </React.Fragment>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="text-right shrink-0 font-num tabular-nums">
                          <div
                            className={`text-sm sm:text-base font-bold leading-snug ${
                              isInbound
                                ? 'text-[#0e7562] dark:text-[#c8ff4d]'
                                : isLoss
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-[#141A17] dark:text-white'
                            }`}
                          >
                            {isInbound ? `+${fmt(total)}` : fmt(total)}{' '}
                            <span className="text-[10px] font-semibold opacity-70">
                              {(entry.t === 'ret' || entry.t === 'loose') && entry.retUnit
                                ? entry.retUnit === 'tray'
                                  ? 'Tray'
                                  : 'Ctn'
                                : 'qty'}
                            </span>
                          </div>
                          {entry.t === 'sale' && entryAmt > 0 && (
                            <div className="text-xs font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                              {fmtSAR(entryAmt)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-snug line-clamp-1">
                        {itemLines.join(' · ')}
                      </div>
                      {entry.payNote && (
                        <div className="mt-0.5 text-[11px] text-[#0e7562] dark:text-[#c8ff4d] font-medium truncate">
                          {entry.payNote}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Clean Full-Width Bottom Action Bar */}
                  <div
                    className={`pt-2 border-t border-[#eef4f1] dark:border-[#24302a] flex items-center gap-2 ${
                      entry.t === 'sale' ? 'justify-between' : 'justify-end'
                    }`}
                  >
                    {entry.t === 'sale' && (
                      <div
                        className="flex items-center gap-1 min-w-0"
                        role="group"
                        aria-label="Update payment status"
                      >
                        {(
                          [
                            { id: 'cash', label: 'Cash' },
                            { id: 'transfer', label: 'Transfer' },
                            { id: 'pending', label: 'Pending' },
                          ] as const
                        ).map((opt) => {
                          const active = payStatus === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() =>
                                onUpdatePayment(sheet, index, {
                                  payStatus: opt.id,
                                  paidAmt: opt.id === 'pending' ? 0 : entryAmt,
                                })
                              }
                              className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                                active
                                  ? opt.id === 'pending'
                                    ? 'bg-amber-400 text-[#0a0c0a]'
                                    : opt.id === 'transfer'
                                    ? 'bg-sky-600 text-white'
                                    : 'bg-[#c8ff4d] text-[#0a0c0a]'
                                  : 'bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 hover:bg-[#dfe9e4] dark:hover:bg-[#26322c]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleShareEntry(sheet, entry)}
                        aria-label={`Share bill for ${entry.cl || repName}`}
                        title="Share"
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#0e7562] dark:text-[#2de2c4] hover:bg-[#dff6ee] dark:hover:bg-[#162c22] transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      {!isRestrictedStaff && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEditEntry(sheet, index)}
                            aria-label={`Edit entry for ${entry.cl || repName}`}
                            title="Edit"
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-slate-200 hover:bg-[#dfe9e4] dark:hover:bg-[#2a3630] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ sheet, index, entry })}
                            aria-label={`Delete entry for ${entry.cl || repName}`}
                            title="Delete"
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* RECEIPTS & SALESMAN EXPENSES — Admin Only */}
      {!isRestrictedStaff && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="type-section text-[#141A17] dark:text-white truncate">
                Receipts &amp; Expenses
              </h2>
            </div>
            {(activityTab === 'receipts' ? onOpenCollections : onOpenExpenses) && (
              <button
                type="button"
                onClick={() =>
                  activityTab === 'receipts' ? onOpenCollections?.() : onOpenExpenses?.()
                }
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline whitespace-nowrap shrink-0 py-1 cursor-pointer"
              >
                <span>View all</span>
                <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            )}
          </div>

          <div className="flex items-end justify-between gap-3 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]">
            <div role="tablist" aria-label="Activity view" className="flex items-center gap-5">
              <button
                type="button"
                role="tab"
                aria-selected={activityTab === 'receipts'}
                onClick={() => setActivityTab('receipts')}
                className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activityTab === 'receipts'
                    ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                }`}
              >
                <Receipt className="w-3.5 h-3.5 shrink-0" />
                <span>Receipts</span>
                <span className="font-num text-[12px] opacity-75">{dayReceipts.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activityTab === 'expenses'}
                onClick={() => setActivityTab('expenses')}
                className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activityTab === 'expenses'
                    ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>Expenses</span>
                <span className="font-num text-[12px] opacity-75">{daySalesmanExpenses.length}</span>
              </button>
            </div>
            <div className="pb-2.5 text-xs font-num font-bold text-[#141A17] dark:text-white shrink-0">
              {activityTab === 'receipts'
                ? fmtSAR(dayReceiptsTotal)
                : fmtSAR(daySalesmanExpensesTotal)}
            </div>
          </div>

          {activityTab === 'receipts' ? (
            dayReceipts.length === 0 ? (
              <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-5 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                No receipts on {formatShortDate(date).day} {formatShortDate(date).month}
              </div>
            ) : (
              <div className="max-h-[300px] overflow-y-auto space-y-2 pr-0.5">
                {dayReceipts.map((r) => (
                  <div
                    key={r.id || r.receiptNo}
                    className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="type-card-title text-[#141A17] dark:text-white truncate">
                          {r.customer || r.receiptNo}
                        </span>
                        <span className="type-meta text-slate-400 dark:text-slate-500 capitalize shrink-0">
                          {r.mode}
                        </span>
                      </div>
                      <div className="type-meta text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                        {r.rep && <span>{r.rep}</span>}
                        {r.rep && r.refNo && <span aria-hidden="true">·</span>}
                        {r.refNo && <span className="font-num">{r.refNo}</span>}
                        {!r.rep && !r.refNo && <span>{r.sheet === 'shop' ? 'Shop' : 'WH'}</span>}
                      </div>
                    </div>
                    <div className="type-kpi-sm text-[#0e7562] dark:text-[#c8ff4d] shrink-0">
                      {fmtSAR(r.amt)}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : daySalesmanExpenses.length === 0 ? (
            <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-5 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
              No salesman expenses on {formatShortDate(date).day} {formatShortDate(date).month}
            </div>
          ) : (
            <div className="max-h-[300px] overflow-y-auto space-y-2 pr-0.5">
              {daySalesmanExpenses.map((x, idx) => (
                <div
                  key={x.id || `${x.email}-${x.createdAtMs || idx}`}
                  className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="type-card-title text-[#141A17] dark:text-white truncate">
                        {x.category}
                      </span>
                      {x.receiptData && (
                        <span className="type-meta text-emerald-700 dark:text-emerald-300 shrink-0">
                          Proof
                        </span>
                      )}
                    </div>
                    <div className="type-meta text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                      <span>{x.rep || x.email.split('@')[0]}</span>
                      {x.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{x.note}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="type-kpi-sm text-rose-600 dark:text-rose-400 shrink-0">
                    {fmtSAR(x.amt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. CASH PENDING & INVOICE PENDING (side-by-side on desktop) */}
      <div className={`space-y-4 ${!isRestrictedStaff ? 'lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start lg:space-y-0' : ''}`}>
      {/* 4a. CASH PENDING — Pending Cash Sales & Deliveries */}
      {(() => {
        type UnifiedPendingRow =
          | { kind: 'delivery'; item: (typeof pendingDeliveryCash)[number] }
          | { kind: 'sale'; item: (typeof allPendingSales)[number] };
        const allPendingRows: UnifiedPendingRow[] = [
          ...pendingDeliveryCash.map((item) => ({ kind: 'delivery' as const, item })),
          ...allPendingSales.map((item) => ({ kind: 'sale' as const, item })),
        ];
        const visiblePendingRows = allPendingRows.slice(0, 6);
        const remainingPendingCount = Math.max(0, allPendingRows.length - 6);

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
          <section className="space-y-3">
            <div className="flex items-end justify-between gap-3 px-0.5">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <h2 className="type-section text-[#141A17] dark:text-white truncate">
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
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 py-1 cursor-pointer"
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
                      className="group w-full text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-rose-300 dark:hover:border-rose-800/80 rounded-2xl px-4 py-3 active:scale-[0.99] transition-all flex items-center gap-3 min-h-[68px] cursor-pointer"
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
                      onClick={(e) =>
                        setActiveSaleSheet({
                          sheet: row.item.sheet,
                          index: row.item.index,
                          entry: row.item.entry,
                          totalAmt: row.item.totalAmt,
                          pendingAmt: row.item.pendingAmt,
                          qty: row.item.qty,
                          originRect: captureOriginRect(e.currentTarget),
                        })
                      }
                      className="group w-full text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-rose-300 dark:hover:border-rose-800/80 rounded-2xl px-4 py-3 active:scale-[0.99] transition-all flex items-center gap-3 min-h-[68px] cursor-pointer"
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
                    className="w-full py-2 text-center text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>+{remainingPendingCount} more pending</span>
                    <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* 4. INVOICE PENDING — Admin Only */}
      {!isRestrictedStaff && (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3 px-0.5">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <h2 className="type-section text-[#141A17] dark:text-white truncate">
                  Invoice Pending
                </h2>
                <span className="text-xs font-num font-semibold text-amber-600 dark:text-amber-400">
                  {pendingInvoices.length}
                </span>
              </div>
              <p className="text-xs font-num font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                {pendingInvoices.length > 0
                  ? `${fmtSAR(totalPendingInvoiceAmt)} open across invoices`
                  : 'All invoices settled'}
              </p>
            </div>
            {onOpenPendingInvoices && pendingInvoices.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenPendingInvoices(pendingInvoices[0].bucket)}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0 py-1 cursor-pointer"
              >
                <span>View all</span>
                <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            )}
          </div>

          {pendingInvoices.length === 0 ? (
            <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-6 min-h-[84px] text-center text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>No pending invoices</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {(showAllPendingInvoices ? pendingInvoices : pendingInvoices.slice(0, 6)).map(
                ({ inv, bucket, statusLabel, pendingAmt }) => (
                  <button
                    key={inv.id || inv.invoiceNo}
                    type="button"
                    onClick={() => onOpenPendingInvoices?.(bucket)}
                    className="group w-full text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-amber-300 dark:hover:border-amber-700/70 rounded-2xl px-4 py-3 active:scale-[0.99] transition-all flex items-center gap-3 min-h-[68px] cursor-pointer"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        bucket === 'to_approve'
                          ? 'bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400'
                          : bucket === 'to_deliver'
                          ? 'bg-sky-50 dark:bg-sky-950/45 text-sky-600 dark:text-sky-400'
                          : 'bg-rose-50 dark:bg-rose-950/45 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      <FileText className="w-[18px] h-[18px]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug">
                        {inv.customer || inv.invoiceNo}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                        <span className="font-num font-medium">{inv.invoiceNo}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-num">{inv.d}</span>
                        {inv.rep && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{inv.rep}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-num font-bold text-[#141A17] dark:text-white leading-snug">
                          {fmtSAR(pendingAmt)}
                        </div>
                        <div
                          className={`text-[10px] font-semibold mt-0.5 ${
                            bucket === 'to_approve'
                              ? 'text-amber-600 dark:text-amber-400'
                              : bucket === 'to_deliver'
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {statusLabel}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
                    </div>
                  </button>
                )
              )}

              {pendingInvoices.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllPendingInvoices((v) => !v)}
                  className="w-full py-2 text-center text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <span>
                    {showAllPendingInvoices
                      ? 'Show fewer'
                      : `+${pendingInvoices.length - 6} more pending invoices`}
                  </span>
                </button>
              )}
            </div>
          )}
        </section>
      )}
      </div>

      {/* 5. STOCK MOVEMENT — Chart, Stock Locations & Sales by Rep */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
          <div className={isRestrictedStaff && repBreakdown.length === 0 ? 'lg:col-span-12' : 'lg:col-span-7'}>
            <StockMovementChart
              state={state}
              scope={scope}
              selectedDate={date}
              onSelectDate={onDateChange}
            />
          </div>

          {(!isRestrictedStaff || repBreakdown.length > 0) && (
          <div className="lg:col-span-5 space-y-4">
            {/* Stock Locations — Admin only (Staff already has Stock in Hero + nav) */}
            {!isRestrictedStaff && (
            <div className="space-y-3">
              <div className="flex items-end justify-between gap-3 px-0.5">
                <h2 className="type-section text-[#141A17] dark:text-white">
                  Stock Locations
                </h2>
              </div>
              <div className="space-y-2.5">
                {!isShopOnly && (
                  <button
                    type="button"
                    onClick={() => onGoStockScope('warehouse')}
                    className="group w-full min-h-[68px] px-4 py-3 rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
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
                    className="group w-full min-h-[68px] px-4 py-3 rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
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
                    className="group w-full min-h-[68px] px-4 py-3 rounded-2xl bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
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
            )}

            {repBreakdown.length > 0 && (
              <section className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="type-section text-[#141A17] dark:text-white">
                    Sales by Rep
                  </h3>
                  {repFilter && (
                    <button
                      type="button"
                      onClick={() => setRepFilter('')}
                      className="text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:underline cursor-pointer"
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
                        className={`w-full text-left p-2.5 rounded-xl transition-colors cursor-pointer ${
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
          )}
        </div>
      </section>

      {/* Admin Expandable Full-Screen Sale / Invoice View (Card-to-Detail Animation) */}
      {activeSaleSheet && (() => {
        const entry =
          getSheet(state, activeSaleSheet.sheet).E[activeSaleSheet.index] ||
          activeSaleSheet.entry;
        const sheetProducts = getSheet(state, activeSaleSheet.sheet).P;
        const sheetLinked = entry.id ? saleLinkByEntryId.get(entry.id) : undefined;
        const sheetAssign = sheetLinked?.assignment;
        const sheetApproved = Boolean(sheetAssign?.adminApproved);
        const sheetDelivered = sheetAssign?.status === 'completed';

        const entryTotalAmt =
          Number(entry.amt) > 0
            ? Number(entry.amt)
            : calcEntryTotal(sheetProducts, entry.q);
        const entryPayStatus: PaymentStatus =
          entry.payStatus === 'cash' || entry.payStatus === 'transfer'
            ? entry.payStatus
            : 'pending';
        const entryPaidAmt =
          entryPayStatus === 'pending'
            ? 0
            : Number(entry.paidAmt) > 0
            ? Number(entry.paidAmt)
            : entryTotalAmt;
        const entryPendingAmt = Math.max(0, entryTotalAmt - entryPaidAmt);

        const hasSyncedDelivery = Boolean(sheetAssign && sheetDelivered);
        const displayTotal = hasSyncedDelivery
          ? sheetAssign!.payable > 0
            ? sheetAssign!.payable
            : entryTotalAmt
          : entryTotalAmt;
        const cashVal = hasSyncedDelivery
          ? sheetAssign!.paidAmt || 0
          : entryPayStatus === 'cash'
          ? entryPaidAmt
          : 0;
        const transferVal = hasSyncedDelivery
          ? sheetAssign!.transferAmt || 0
          : entryPayStatus === 'transfer'
          ? entryPaidAmt
          : 0;
        const displayPending = hasSyncedDelivery
          ? getPendingCashAmount(sheetAssign!)
          : entryPendingAmt;
        const repLabel = (entry.rep || '').trim();
        const canOpenRepFromSheet = Boolean(
          repLabel && onOpenSalesmanProfile && !isRestrictedStaff
        );
        const parsedDraftPaid =
          draftPayStatus === 'pending'
            ? 0
            : Math.max(
                0,
                draftPaidAmt.trim() === ''
                  ? entryTotalAmt
                  : Number(draftPaidAmt) || 0
              );
        const hasStatusChange =
          draftPayStatus !== entryPayStatus ||
          (draftPayStatus !== 'pending' &&
            Math.abs(parsedDraftPaid - entryPaidAmt) > 0.01);

        const isFullySettled = hasSyncedDelivery
          ? sheetApproved && isDeliveryFullyPaid(sheetAssign!)
          : entryPayStatus !== 'pending' && displayPending <= 0.01;

        const statusLabel = sheetAssign
          ? sheetApproved
            ? isDeliveryFullyPaid(sheetAssign)
              ? 'Approved · Paid'
              : 'Approved · Balance Due'
            : sheetDelivered
            ? 'Waiting Approval'
            : sheetAssign.status === 'en_route'
            ? 'On the Way'
            : 'Assigned'
          : entryPayStatus === 'cash'
          ? displayPending > 0.01
            ? 'Cash · Partial'
            : 'Cash Paid'
          : entryPayStatus === 'transfer'
          ? displayPending > 0.01
            ? 'Transfer · Partial'
            : 'Transfer Paid'
          : 'Pending';

        const statusToneClass = isFullySettled
          ? 'text-emerald-700 dark:text-emerald-300'
          : displayPending > 0.01 || entryPayStatus === 'pending'
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-sky-600 dark:text-sky-400';

        const heroGradient = isFullySettled
          ? 'bg-gradient-to-br from-[#0e4434] via-[#132c24] to-[#0a0c0a]'
          : displayPending > 0.01 || entryPayStatus === 'pending'
          ? 'bg-gradient-to-br from-[#3b2024] via-[#22191c] to-[#0a0c0a]'
          : 'bg-gradient-to-br from-[#0f3443] via-[#16262e] to-[#0a0c0a]';

        const lineItems = Object.entries(entry.q || {}).filter(
          ([, v]) => Number(v) > 0
        );
        const hasGeo =
          typeof sheetAssign?.completedLat === 'number' &&
          typeof sheetAssign?.completedLng === 'number';
        const noteText =
          sheetAssign?.completionNote || entry.payNote || '';

        const openLinkedInvoice = () => {
          setActiveSaleSheet(null);
          if (sheetAssign) {
            if (sheetDelivered && !sheetApproved && onOpenPendingInvoices) {
              onOpenPendingInvoices('to_approve');
              return;
            }
            if (!sheetDelivered && onOpenPendingInvoices) {
              onOpenPendingInvoices('to_deliver');
              return;
            }
            if (!isDeliveryFullyPaid(sheetAssign) && onOpenPendingInvoices) {
              onOpenPendingInvoices('cash_pending');
              return;
            }
          }
          onOpenDailySalesPage?.();
        };

        return (
          <ExpandableCardView
            originRect={activeSaleSheet.originRect ?? null}
            onClose={() => setActiveSaleSheet(null)}
            onShare={() => handleShareEntry(activeSaleSheet.sheet, entry)}
            heroClassName={heroGradient}
            ariaLabel={sheetLinked ? `Invoice ${sheetLinked.invoiceNo}` : 'Sale details'}
            heroContent={
              <div className="space-y-3">
                <div className="inline-flex items-center gap-1.5 type-label text-[#c8ff4d]">
                  {isFullySettled ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{statusLabel}</span>
                </div>

                <div>
                  <div className="type-meta text-slate-300/80 truncate">
                    {sheetLinked
                      ? sheetLinked.invoiceNo
                      : activeSaleSheet.sheet === 'shop'
                      ? 'Shop Sale'
                      : 'Warehouse Sale'}
                  </div>
                  <div className="mt-1 type-hero text-white">
                    {isRestrictedStaff
                      ? `${fmt(activeSaleSheet.qty)} qty`
                      : fmtSAR(
                          displayPending > 0.01 ? displayPending : displayTotal
                        )}
                  </div>
                </div>

                <div className="flex items-center gap-4 type-meta text-slate-200/85 font-num">
                  <span>{fmt(activeSaleSheet.qty)} qty</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>{entry.d}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>{activeSaleSheet.sheet === 'shop' ? 'Shop' : 'WH'}</span>
                </div>
              </div>
            }
            heroFloatingAction={
              hasGeo ? (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${sheetAssign!.completedLat},${sheetAssign!.completedLng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open GPS location"
                  title="Open GPS location"
                  className="w-13 h-13 rounded-full bg-[#0a0c0a] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] shadow-xl ring-4 ring-white dark:ring-[#141A17] hover:scale-105 active:scale-95 transition-transform inline-flex items-center justify-center"
                >
                  <MapPin className="w-5 h-5" />
                </a>
              ) : !isRestrictedStaff && (sheetLinked || onOpenDailySalesPage) ? (
                <button
                  type="button"
                  onClick={openLinkedInvoice}
                  aria-label="Open invoice"
                  title="Open invoice"
                  className="w-13 h-13 rounded-full bg-[#0a0c0a] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] shadow-xl ring-4 ring-white dark:ring-[#141A17] hover:scale-105 active:scale-95 transition-transform inline-flex items-center justify-center cursor-pointer"
                >
                  <FileText className="w-5 h-5" />
                </button>
              ) : undefined
            }
          >
            {/* Title & Amount Row (matches reference layout) */}
            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-[22px] font-bold tracking-tight text-[#141A17] dark:text-white leading-snug min-w-0">
                    {entry.cl || repLabel || 'Walk-in Sale'}
                  </h2>
                  {!isRestrictedStaff && (
                    <div className="font-num text-[20px] font-bold text-[#141A17] dark:text-white shrink-0 leading-snug">
                      {fmtSAR(displayTotal)}
                    </div>
                  )}
                </div>

                {/* Subtitle & Live Status Row */}
                <div className="flex items-center justify-between gap-2 flex-wrap type-meta">
                  <span className="text-slate-500 dark:text-slate-400">
                    {activeSaleSheet.sheet === 'shop' ? 'Shop' : 'Warehouse'} · {entry.d}
                  </span>
                  <span className={`inline-flex items-center gap-1 font-semibold ${statusToneClass}`}>
                    {isFullySettled ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{statusLabel}</span>
                  </span>
                </div>
              </div>

              {/* Highlighted Salesman Badge */}
              {repLabel && (
                canOpenRepFromSheet ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSaleSheet(null);
                      onOpenSalesmanProfile?.(repLabel);
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-[#e8f8f2] dark:bg-[#132c24] border border-[#b9e6d5] dark:border-[#224f40] hover:border-[#0e7562] dark:hover:border-[#c8ff4d] transition-colors cursor-pointer text-left"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-[#0e7562] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] inline-flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#0e7562] dark:text-[#2de2c4]">
                          Salesman
                        </span>
                        <span className="block text-sm font-bold text-[#0a291f] dark:text-white truncate">
                          {repLabel}
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d] shrink-0 rtl:rotate-180" />
                  </button>
                ) : (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#e8f8f2] dark:bg-[#132c24] border border-[#b9e6d5] dark:border-[#224f40]">
                    <span className="w-8 h-8 rounded-full bg-[#0e7562] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] inline-flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#0e7562] dark:text-[#2de2c4]">
                        Salesman
                      </span>
                      <span className="block text-sm font-bold text-[#0a291f] dark:text-white truncate">
                        {repLabel}
                      </span>
                    </span>
                  </div>
                )
              )}
            </div>

            {/* Linked Contact, GPS & Invoice Quick Links */}
            {(sheetAssign?.customerPhone ||
              hasGeo ||
              (hasGeo && !isRestrictedStaff && (sheetLinked || onOpenDailySalesPage))) && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 type-meta">
                {sheetAssign?.customerPhone && (
                  <a
                    href={`tel:${sheetAssign.customerPhone}`}
                    className="inline-flex items-center gap-1.5 font-num font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>{sheetAssign.customerPhone}</span>
                  </a>
                )}
                {hasGeo && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${sheetAssign!.completedLat},${sheetAssign!.completedLng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>Location</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                )}
                {hasGeo && !isRestrictedStaff && (sheetLinked || onOpenDailySalesPage) && (
                  <button
                    type="button"
                    onClick={openLinkedInvoice}
                    className="inline-flex items-center gap-1 font-semibold text-[#141A17] dark:text-[#c8ff4d] hover:underline cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>{sheetLinked ? sheetLinked.invoiceNo : 'Invoice List'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Items Breakdown */}
            {(lineItems.length > 0 || sheetAssign?.itemsSummary) && (
              <div className="border-t border-b border-[#e2ece7] dark:border-[#24302a] py-3.5 space-y-2">
                <div className="type-label text-slate-500 dark:text-slate-400">
                  Items
                </div>
                {lineItems.length > 0 ? (
                  <div className="space-y-1.5">
                    {lineItems.map(([k, v]) => {
                      const qtyNum = Number(v);
                      const unitP = Number(sheetProducts[Number(k)]?.p) || 0;
                      const lineTotal = qtyNum * unitP;
                      return (
                        <div
                          key={k}
                          className="flex items-start justify-between gap-3 type-meta"
                        >
                          <div className="min-w-0 flex-1 text-[#141A17] dark:text-slate-200">
                            <span className="font-medium">
                              {productName(sheetProducts, k)}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 font-num">
                              {' '}
                              × {fmt(qtyNum)}
                            </span>
                          </div>
                          {!isRestrictedStaff && unitP > 0 && (
                            <div className="font-num font-semibold text-[#141A17] dark:text-slate-100 shrink-0">
                              {fmtSAR(lineTotal)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="type-meta text-[#141A17] dark:text-slate-200 leading-relaxed">
                    {sheetAssign!.itemsSummary}
                  </div>
                )}
              </div>
            )}

            {/* Payment Breakdown */}
            {!isRestrictedStaff && (
              <div className="space-y-1.5 type-meta font-num">
                <div className="flex justify-between text-slate-500 dark:text-slate-400">
                  <span>Total Payable</span>
                  <span>{fmtSAR(displayTotal)}</span>
                </div>
                <div className="flex justify-between text-[#0e7562] dark:text-[#c8ff4d] font-semibold">
                  <span>Cash Paid</span>
                  <span>{fmtSAR(cashVal)}</span>
                </div>
                <div className="flex justify-between text-sky-600 dark:text-sky-400 font-semibold">
                  <span>Transfer</span>
                  <span>{fmtSAR(transferVal)}</span>
                </div>
                {displayPending > 0.01 && (
                  <div className="flex justify-between text-rose-600 dark:text-rose-400 font-bold pt-1.5 border-t border-[#dce6e0] dark:border-[#24302a]">
                    <span>Balance Due</span>
                    <span>{fmtSAR(displayPending)}</span>
                  </div>
                )}
              </div>
            )}

            {/* Note */}
            {noteText && (
              <div className="rounded-2xl bg-[#eef4f1] dark:bg-[#1c2420] px-3.5 py-2.5 type-meta text-slate-600 dark:text-slate-300">
                {noteText}
              </div>
            )}

            {/* Invoice Proof Photo */}
            {sheetAssign?.invoiceProofData && (
              <div className="space-y-1.5">
                <div className="type-label text-slate-500 dark:text-slate-400">
                  Invoice Photo
                </div>
                <img
                  src={sheetAssign.invoiceProofData}
                  alt={`${sheetLinked?.invoiceNo || 'Invoice'} proof`}
                  className="w-full max-h-56 object-cover rounded-2xl border border-[#dce6e0] dark:border-[#24302a]"
                />
              </div>
            )}

            {/* In-Card Payment Status Editor + Save */}
            <div className="pt-2 space-y-3 border-t border-[#e2ece7] dark:border-[#24302a]">
              <div className="flex items-center justify-between gap-2">
                <span className="type-label text-slate-500 dark:text-slate-400">
                  Update Status
                </span>
                {paySavedFlash && (
                  <span className="inline-flex items-center gap-1 type-meta font-semibold text-emerald-700 dark:text-[#c8ff4d]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Saved</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraftPayStatus('cash');
                    setDraftPaidAmt(
                      entryTotalAmt > 0 ? String(Number(entryTotalAmt.toFixed(2))) : ''
                    );
                    setPaySavedFlash(false);
                  }}
                  aria-pressed={draftPayStatus === 'cash'}
                  className={`flex flex-col items-center gap-1.5 py-2 rounded-2xl transition-all cursor-pointer ${
                    draftPayStatus === 'cash'
                      ? 'text-emerald-700 dark:text-[#c8ff4d] bg-emerald-50/70 dark:bg-[#162c22]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]'
                  }`}
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center border-2 transition-all ${
                      draftPayStatus === 'cash'
                        ? 'border-emerald-600 bg-emerald-600 dark:border-[#c8ff4d] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] shadow-md'
                        : 'border-[#dce6e0] dark:border-[#2b3932] bg-white dark:bg-[#1c2420]'
                    }`}
                  >
                    <Banknote className="w-5 h-5" />
                  </span>
                  <span className="type-meta font-semibold">Cash Paid</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDraftPayStatus('transfer');
                    setDraftPaidAmt(
                      entryTotalAmt > 0 ? String(Number(entryTotalAmt.toFixed(2))) : ''
                    );
                    setPaySavedFlash(false);
                  }}
                  aria-pressed={draftPayStatus === 'transfer'}
                  className={`flex flex-col items-center gap-1.5 py-2 rounded-2xl transition-all cursor-pointer ${
                    draftPayStatus === 'transfer'
                      ? 'text-sky-600 dark:text-sky-400 bg-sky-50/70 dark:bg-sky-950/35'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]'
                  }`}
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center border-2 transition-all ${
                      draftPayStatus === 'transfer'
                        ? 'border-sky-600 bg-sky-600 text-white shadow-md'
                        : 'border-[#dce6e0] dark:border-[#2b3932] bg-white dark:bg-[#1c2420]'
                    }`}
                  >
                    <Landmark className="w-5 h-5" />
                  </span>
                  <span className="type-meta font-semibold">Transfer</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDraftPayStatus('pending');
                    setDraftPaidAmt('');
                    setPaySavedFlash(false);
                  }}
                  aria-pressed={draftPayStatus === 'pending'}
                  className={`flex flex-col items-center gap-1.5 py-2 rounded-2xl transition-all cursor-pointer ${
                    draftPayStatus === 'pending'
                      ? 'text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/35'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]'
                  }`}
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center border-2 transition-all ${
                      draftPayStatus === 'pending'
                        ? 'border-rose-500 bg-rose-500 text-white shadow-md'
                        : 'border-[#dce6e0] dark:border-[#2b3932] bg-white dark:bg-[#1c2420]'
                    }`}
                  >
                    <Clock className="w-5 h-5" />
                  </span>
                  <span className="type-meta font-semibold">Pending</span>
                </button>
              </div>

              {!isRestrictedStaff && draftPayStatus !== 'pending' && (
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f4f8f6] dark:bg-[#1c2420] border border-[#dce6e0] dark:border-[#2b3932] px-3.5 py-2.5">
                  <label
                    htmlFor="admin-sale-paid-amt"
                    className="type-meta font-semibold text-slate-600 dark:text-slate-300 shrink-0"
                  >
                    Paid Amount (SAR)
                  </label>
                  <input
                    id="admin-sale-paid-amt"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={draftPaidAmt}
                    onChange={(e) => {
                      setDraftPaidAmt(e.target.value);
                      setPaySavedFlash(false);
                    }}
                    placeholder={entryTotalAmt.toFixed(2)}
                    className="w-28 bg-transparent text-right font-num text-sm font-bold text-[#141A17] dark:text-white focus:outline-none"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={!hasStatusChange && paySavedFlash}
                onClick={() => {
                  onUpdatePayment(activeSaleSheet.sheet, activeSaleSheet.index, {
                    payStatus: draftPayStatus,
                    paidAmt: draftPayStatus === 'pending' ? 0 : parsedDraftPaid,
                  });
                  setPaySavedFlash(true);
                }}
                className={`w-full min-h-[46px] px-5 rounded-full text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  hasStatusChange
                    ? 'bg-[#0a0c0a] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] hover:opacity-90 active:scale-[0.99] shadow-sm'
                    : paySavedFlash
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-slate-200 hover:bg-[#dfe9e4] dark:hover:bg-[#26322c]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {paySavedFlash && !hasStatusChange ? 'Saved' : 'Save Status'}
                </span>
              </button>

              {/* Secondary Admin Controls */}
              {!isRestrictedStaff && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const target = activeSaleSheet;
                      setActiveSaleSheet(null);
                      onEditEntry(target.sheet, target.index);
                    }}
                    className="flex-1 min-h-[42px] rounded-xl border border-[#dce6e0] dark:border-[#2b3932] type-label text-[#141A17] dark:text-white hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Bill</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = activeSaleSheet;
                      setActiveSaleSheet(null);
                      setDeleteTarget({
                        sheet: target.sheet,
                        index: target.index,
                        entry,
                      });
                    }}
                    className="min-h-[42px] px-4 rounded-xl border border-rose-200 dark:border-rose-900/60 type-label text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
          </ExpandableCardView>
        );
      })()}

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
