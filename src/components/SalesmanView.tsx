import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Landmark,
  Lock,
  MapPin,
  Package,
  Pencil,
  Phone,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Route,
  Search,
  Share2,
  Store,
  Target,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  ENTRY_LABEL,
  calcEntryTotal,
  fmt,
  fmtSAR,
  getAllClients,
  getProductGroups,
  productName,
  sumQty,
} from '../data/seed';
import { findDayDuplicateGroups } from '../lib/duplicateMerge';
import { useI18n } from '../lib/i18n';
import { shareTextSummary } from '../lib/shareSummary';
import {
  CardOriginRect,
  ExpandableCardView,
  captureOriginRect,
} from './ExpandableCardView';
import {
  formatEscPosReceipt,
  getConnectedPrinterName,
  loadPrinterSettings,
  openPrintableReceiptWindow,
  sendEscPosText,
} from '../lib/thermalPrinter';
import {
  DeliveryAssignment,
  Entry,
  Product,
  ReturnUnit,
  SalesmanAttendance,
  SalesmanExpenseItem,
  SalesmanTarget,
  SheetId,
  TabId,
  WarehouseState,
} from '../types/warehouse';
import {
  getPendingCashAmount,
  getPendingCashDeliveries,
  isDeliveryFullyPaid,
} from '../lib/dispatchStore';
import { DateInputField, DatePickerBar } from './DatePickerBar';
import { ProfileAvatar } from './ProfileAvatar';

interface SalesmanViewProps {
  state: WarehouseState;
  defaultSheet: SheetId;
  repName: string;
  userEmail: string;
  displayName?: string;
  avatarSrc?: string;
  date: string;
  onDateChange: (d: string) => void;
  expenses: SalesmanExpenseItem[];
  pendingDeliveriesCount?: number;
  todayCollectionsTotal?: number;
  monthlyTarget?: SalesmanTarget | null;
  todayAttendance?: SalesmanAttendance | null;
  allowedPages?: {
    deliveries: boolean;
    customers: boolean;
    collections: boolean;
    reports: boolean;
    utilities: boolean;
    expenses?: boolean;
  };
  onNavigate?: (
    tab: TabId,
    utilTab?: 'attendance' | 'sync',
    delivTab?: 'deliveries' | 'beat'
  ) => void;
  onAddNewEntry: (preferredSheet?: SheetId) => void;
  onSaveSale?: (sheet: SheetId, entry: Entry, editEntryId?: string) => Promise<void>;
  onSaveReturn: (sheet: SheetId, entry: Entry, editEntryId?: string) => Promise<void>;
  onEditEntry: (sheet: SheetId, index: number) => void;
  onOpenExpenses: () => void;
  deliveryAssignments?: DeliveryAssignment[];
  onOpenCashPendingDeliveries?: () => void;
  onOpenDailySalesDeliveries?: (filter: 'all' | 'pending' | 'cash_pending' | 'paid') => void;
  onToast: (msg: string) => void;
}

interface CombinedBill {
  sheet: SheetId;
  idx: number;
  entry: Entry;
  products: Product[];
  total: number;
  qty: number;
  isDuplicate: boolean;
}

function billItemsText(entry: Entry, products: Product[]): string {
  return Object.entries(entry.q)
    .filter(([, q]) => Number(q) > 0)
    .map(([k, q]) => `${productName(products, k)} ×${q}`)
    .join(', ');
}

function retUnitLabel(unit?: ReturnUnit): string {
  if (unit === 'tray') return 'Tray';
  if (unit === 'carton') return 'Carton';
  return 'Qty';
}

export const SalesmanView: React.FC<SalesmanViewProps> = ({
  state,
  defaultSheet,
  repName,
  userEmail,
  displayName,
  avatarSrc,
  date,
  onDateChange,
  expenses,
  pendingDeliveriesCount = 0,
  todayCollectionsTotal = 0,
  monthlyTarget = null,
  todayAttendance = null,
  allowedPages,
  onNavigate,
  onAddNewEntry,
  onSaveReturn,
  onEditEntry,
  onOpenExpenses,
  deliveryAssignments = [],
  onOpenCashPendingDeliveries,
  onOpenDailySalesDeliveries,
  onToast,
}) => {
  const { t } = useI18n();
  const sourceFilter: 'all' | SheetId = 'all';
  const [billFilter, setBillFilter] = useState<'all' | 'cash' | 'transfer' | 'pending'>('all');
  const [billSearch, setBillSearch] = useState('');
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [expandAllSales, setExpandAllSales] = useState(false);
  const [expandAllPending, setExpandAllPending] = useState(false);

  // Simple inline Return form state
  const [retSheet, setRetSheet] = useState<SheetId>(defaultSheet);
  const [retDate, setRetDate] = useState<string>(date);
  const [retClient, setRetClient] = useState('');
  const [retClientFocused, setRetClientFocused] = useState(false);
  const [retGroup, setRetGroup] = useState('');
  const [retProductIdx, setRetProductIdx] = useState('');
  const [retUnit, setRetUnit] = useState<ReturnUnit>('tray');
  const [retQty, setRetQty] = useState('');
  const [retPrice, setRetPrice] = useState('');
  const [retReason, setRetReason] = useState<'Damaged' | 'Expired' | 'Shortage' | 'Other' | ''>('');
  const [retResolution, setRetResolution] = useState<'Credit Note' | 'Replacement' | ''>('');
  const [retEditId, setRetEditId] = useState<string | null>(null);
  const [savingRet, setSavingRet] = useState(false);
  const [activeBill, setActiveBill] = useState<CombinedBill | null>(null);
  const [selectedInvoiceState, setSelectedInvoiceState] = useState<{
    id: string;
    originRect: CardOriginRect | null;
  } | null>(null);

  // Keep inline return form date in sync when top global date changes and user is not editing
  useEffect(() => {
    if (!retEditId) setRetDate(date);
  }, [date, retEditId]);

  const duplicateGroups = useMemo(
    () => findDayDuplicateGroups(state, date),
    [state, date]
  );

  const dupEntryKeys = useMemo(() => {
    const s = new Set<string>();
    for (const g of duplicateGroups) {
      for (const r of g.items) {
        s.add(`${r.sheet}__${r.entry.id || r.idx}`);
      }
    }
    return s;
  }, [duplicateGroups]);

  const allDayBills: CombinedBill[] = useMemo(() => {
    const list: CombinedBill[] = [];
    const collect = (sh: SheetId) => {
      const sheetData = sh === 'shop' ? state.shop : state;
      sheetData.E.forEach((entry, idx) => {
        if (entry.d !== date) return;
        const qty = sumQty(entry.q);
        const total =
          entry.t === 'sale'
            ? Number(entry.amt) > 0
              ? Number(entry.amt)
              : calcEntryTotal(sheetData.P, entry.q)
            : entry.t === 'ret' && Number(entry.amt) > 0
            ? Number(entry.amt)
            : 0;
        list.push({
          sheet: sh,
          idx,
          entry,
          products: sheetData.P,
          total,
          qty,
          isDuplicate: dupEntryKeys.has(`${sh}__${entry.id || idx}`),
        });
      });
    };
    collect('warehouse');
    collect('shop');
    return list.sort((a, b) => (b.entry.createdAtMs || 0) - (a.entry.createdAtMs || 0));
  }, [state, date, dupEntryKeys]);

  const visibleBills = useMemo(
    () =>
      sourceFilter === 'all'
        ? allDayBills
        : allDayBills.filter((b) => b.sheet === sourceFilter),
    [allDayBills, sourceFilter]
  );

  const nonReturnBills = useMemo(
    () => visibleBills.filter((b) => b.entry.t !== 'ret'),
    [visibleBills]
  );

  const filteredNonReturnBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return nonReturnBills.filter((b) => {
      if (q && !(b.entry.cl || '').toLowerCase().includes(q)) return false;
      if (billFilter === 'all') return true;
      if (b.entry.t !== 'sale') return false;
      const ps = b.entry.payStatus || 'pending';
      const paid = Math.max(0, Number(b.entry.paidAmt) || 0);
      const isFull = ps !== 'pending' && (b.total <= 0.01 || paid >= b.total - 0.01);
      if (billFilter === 'cash') return ps === 'cash' && isFull;
      if (billFilter === 'transfer') return ps === 'transfer' && isFull;
      if (billFilter === 'pending') return !isFull;
      return true;
    });
  }, [nonReturnBills, billFilter, billSearch]);

  const returnBills = useMemo(
    () => visibleBills.filter((b) => b.entry.t === 'ret'),
    [visibleBills]
  );

  const dayExpenses = useMemo(
    () =>
      expenses.filter(
        (x) => x.d === date && (sourceFilter === 'all' || x.sheet === sourceFilter)
      ),
    [expenses, date, sourceFilter]
  );

  const metrics = useMemo(() => {
    let saleCount = 0;
    let qtySold = 0;
    let whQty = 0;
    let shopQty = 0;
    let cashPaid = 0;
    let cashCount = 0;
    let transferPaid = 0;
    let transferCount = 0;
    let pendingAmt = 0;
    let pendingCount = 0;
    let retTray = 0;
    let retCarton = 0;
    let retOther = 0;

    for (const bill of visibleBills) {
      const { entry, qty, total, sheet } = bill;
      if (entry.t === 'ret') {
        if (entry.retUnit === 'tray') retTray += qty;
        else if (entry.retUnit === 'carton') retCarton += qty;
        else retOther += qty;
        continue;
      }
      if (entry.t !== 'sale') continue;
      saleCount++;
      qtySold += qty;
      if (sheet === 'shop') {
        shopQty += qty;
      } else {
        whQty += qty;
      }
      const status = entry.payStatus || 'pending';
      if (status === 'cash') {
        const paid = Math.max(0, Number(entry.paidAmt) || 0);
        cashPaid += paid;
        if (total > 0.01 && paid < total - 0.01) {
          pendingAmt += total - paid;
          pendingCount++;
        } else {
          cashCount++;
        }
      } else if (status === 'transfer') {
        const paid = Math.max(0, Number(entry.paidAmt) || 0);
        transferPaid += paid;
        if (total > 0.01 && paid < total - 0.01) {
          pendingAmt += total - paid;
          pendingCount++;
        } else {
          transferCount++;
        }
      } else {
        pendingAmt += total;
        pendingCount++;
      }
    }

    const expTotal = dayExpenses.reduce((acc, x) => acc + (Number(x.amt) || 0), 0);

    return {
      saleCount,
      qtySold,
      whQty,
      shopQty,
      cashPaid: Math.round(cashPaid * 100) / 100,
      cashCount,
      transferPaid: Math.round(transferPaid * 100) / 100,
      transferCount,
      pendingAmt: Math.round(pendingAmt * 100) / 100,
      pendingCount,
      retTray,
      retCarton,
      retOther,
      expTotal: Math.round(expTotal * 100) / 100,
    };
  }, [visibleBills, dayExpenses]);

  // All Cash Pending sales across ALL dates (so old unpaid bills always stay visible on dashboard)
  const allPendingSales = useMemo(() => {
    const list: {
      sheet: SheetId;
      idx: number;
      entry: Entry;
      qty: number;
      pendingAmt: number;
    }[] = [];
    const scan = (sh: SheetId, sheetData: { P: Product[]; E: Entry[] }) => {
      sheetData.E.forEach((entry, idx) => {
        if (entry.t !== 'sale') return;
        const total =
          Number(entry.amt) > 0 ? Number(entry.amt) : calcEntryTotal(sheetData.P, entry.q);
        const ps = entry.payStatus || 'pending';
        const paid = Math.max(0, Number(entry.paidAmt) || 0);
        const isFull = ps !== 'pending' && (total <= 0.01 || paid >= total - 0.01);
        if (isFull) return;
        const pend =
          ps === 'pending'
            ? Math.round(Math.max(0, total) * 100) / 100
            : Math.max(0, Math.round((total - paid) * 100) / 100);
        list.push({ sheet: sh, idx, entry, qty: sumQty(entry.q), pendingAmt: pend });
      });
    };
    scan('warehouse', state);
    scan('shop', state.shop);
    list.sort((a, b) => a.entry.d.localeCompare(b.entry.d));
    return list;
  }, [state]);

  const pendingDeliveryCash = useMemo(
    () => getPendingCashDeliveries(deliveryAssignments),
    [deliveryAssignments]
  );

  const allPendingCashCount = allPendingSales.length + pendingDeliveryCash.length;
  const allPendingCashTotal = useMemo(() => {
    const s1 = allPendingSales.reduce((acc, x) => acc + x.pendingAmt, 0);
    const s2 = pendingDeliveryCash.reduce((acc, x) => acc + x.pendingAmt, 0);
    return Math.round((s1 + s2) * 100) / 100;
  }, [allPendingSales, pendingDeliveryCash]);

  const monthKey = date.slice(0, 7);
  const targetQtyStats = useMemo(() => {
    let whQty = 0;
    let shopQty = 0;
    let dayWhQty = 0;
    let dayShopQty = 0;
    for (const e of state.E) {
      if (e.t !== 'sale') continue;
      const q = sumQty(e.q);
      if (e.d.slice(0, 7) === monthKey) whQty += q;
      if (e.d === date) dayWhQty += q;
    }
    for (const e of state.shop.E) {
      if (e.t !== 'sale') continue;
      const q = sumQty(e.q);
      if (e.d.slice(0, 7) === monthKey) shopQty += q;
      if (e.d === date) dayShopQty += q;
    }
    return {
      whQty,
      shopQty,
      totalQty: whQty + shopQty,
      dayWhQty,
      dayShopQty,
      dayQty: dayWhQty + dayShopQty,
    };
  }, [state, monthKey, date]);

  const targetQty = Number(monthlyTarget?.targetAmt) || 0;
  const targetPct =
    targetQty > 0 ? Math.min(100, Math.round((targetQtyStats.totalQty / targetQty) * 100)) : 0;

  const handleShareDayReport = () => {
    const scopeLabel =
      sourceFilter === 'all'
        ? 'Warehouse + Shop'
        : sourceFilter === 'shop'
        ? 'Shop'
        : 'Warehouse';
    const retParts = [
      metrics.retTray > 0 ? `${fmt(metrics.retTray)} Tray` : '',
      metrics.retCarton > 0 ? `${fmt(metrics.retCarton)} Carton` : '',
      metrics.retOther > 0 ? `${fmt(metrics.retOther)} Qty` : '',
    ].filter(Boolean);
    const lines = [
      `📋 Dorar Salesman Daily Report`,
      `Name: ${repName || displayName || userEmail}`,
      `Source: ${scopeLabel}`,
      `Date: ${date}`,
      `────────────────`,
      `Qty Sold: ${fmt(metrics.qtySold)}${
        sourceFilter === 'all' && (metrics.whQty > 0 || metrics.shopQty > 0)
          ? ` (WH: ${fmt(metrics.whQty)} · Shop: ${fmt(metrics.shopQty)})`
          : ''
      }`,
      `Cash Paid: ${fmtSAR(metrics.cashPaid)} (${metrics.cashCount})`,
      `Transfer: ${fmtSAR(metrics.transferPaid)} (${metrics.transferCount})`,
      `Pending: ${fmtSAR(metrics.pendingAmt)} (${metrics.pendingCount})`,
      `Returns: ${retParts.length > 0 ? retParts.join(' · ') : '0'}`,
      `Expenses: ${fmtSAR(metrics.expTotal)} (${dayExpenses.length})`,
    ].filter(Boolean);
    if (dayExpenses.length > 0) {
      lines.push('', 'Expenses:');
      dayExpenses.forEach((x) => {
        lines.push(
          `• ${x.category} (${x.sheet === 'shop' ? 'Shop' : 'WH'}): ${fmtSAR(x.amt)}${x.note ? ` (${x.note})` : ''}`
        );
      });
    }
    void shareTextSummary('Salesman Daily Report', lines.join('\n'), onToast);
  };

  const handleShareBill = (bill: CombinedBill) => {
    const { entry, products, sheet, total } = bill;
    const items = billItemsText(entry, products);
    const paidAmtForShare =
      entry.payStatus === 'cash' || entry.payStatus === 'transfer'
        ? Number(entry.paidAmt) > 0
          ? Number(entry.paidAmt)
          : total
        : 0;
    const balanceDue = Math.max(0, Math.round((total - paidAmtForShare) * 100) / 100);
    const statusLabel =
      entry.payStatus === 'cash'
        ? balanceDue > 0.01
          ? `Cash Paid ${fmtSAR(paidAmtForShare)} · Balance Pending ${fmtSAR(balanceDue)}`
          : `Cash Paid (${fmtSAR(paidAmtForShare)})`
        : entry.payStatus === 'transfer'
        ? balanceDue > 0.01
          ? `Transfer ${fmtSAR(paidAmtForShare)} · Balance Pending ${fmtSAR(balanceDue)}`
          : `Transfer (${fmtSAR(paidAmtForShare)})`
        : 'Pending';
    const text = [
      `🧾 Dorar ${sheet === 'shop' ? 'Shop' : 'Warehouse'} Bill`,
      `Date: ${entry.d}`,
      `Source: ${sheet === 'shop' ? 'Shop Stock' : 'Warehouse Stock'}`,
      `Salesman: ${entry.rep || repName}`,
      entry.cl ? `Client: ${entry.cl}` : '',
      `Type: ${ENTRY_LABEL[entry.t]}`,
      `Items: ${items}`,
      entry.t === 'ret'
        ? `Return Qty: ${fmt(sumQty(entry.q))} ${retUnitLabel(entry.retUnit)}`
        : `Qty: ${fmt(sumQty(entry.q))}`,
      entry.t === 'sale' ? `Total: ${fmtSAR(total)}` : '',
      entry.t === 'ret' && total > 0 ? `Price: ${fmtSAR(total)}` : '',
      entry.t === 'sale' ? `Payment: ${statusLabel}` : '',
      entry.payNote ? `Note: ${entry.payNote}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    void shareTextSummary('Bill Details', text, onToast);
  };

  const handlePrintBill = async (bill: CombinedBill) => {
    const { entry, products, sheet, total } = bill;
    const settings = loadPrinterSettings();
    const lines = Object.entries(entry.q)
      .filter(([, q]) => Number(q) > 0)
      .map(([k, q]) => ({ left: `${productName(products, k)}`, right: `x${q}` }));
    const receiptText = formatEscPosReceipt({
      title: settings.headerTitle,
      subtitle: `${sheet === 'shop' ? 'Shop' : 'Warehouse'} · ${entry.d}`,
      paperWidth: settings.paperWidth,
      lines: [
        { left: 'Client', right: entry.cl || 'Walk-in' },
        { left: 'Rep', right: entry.rep || repName },
        { left: 'Type', right: ENTRY_LABEL[entry.t] },
        ...lines,
        ...(entry.t === 'sale'
          ? [{ left: 'TOTAL', right: fmtSAR(total) }]
          : []),
      ],
      footer: entry.t === 'sale' ? `Payment: ${entry.payStatus || 'pending'}` : 'Thank you!',
    });
    const connected = getConnectedPrinterName();
    if (connected) {
      try {
        await sendEscPosText(receiptText);
        onToast(`Printed on ${connected}`);
        return;
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Bluetooth print failed');
      }
    }
    openPrintableReceiptWindow(`Bill ${entry.d}`, receiptText);
  };

  const activeRetSheet: SheetId =
    retEditId ? retSheet : sourceFilter === 'all' ? retSheet : sourceFilter;
  const retSheetData = activeRetSheet === 'shop' ? state.shop : state;
  const retGroups = useMemo(() => getProductGroups(retSheetData.P), [retSheetData.P]);
  const retSelectedGroup =
    retGroup && retGroups.includes(retGroup) ? retGroup : retGroups[0] || '';
  const retGroupItems = useMemo(
    () =>
      retSheetData.P.map((p, idx) => ({ p, idx })).filter(
        ({ p, idx }) =>
          p.g === retSelectedGroup && (!p.hidden || String(idx) === retProductIdx)
      ),
    [retSheetData.P, retSelectedGroup, retProductIdx]
  );
  const retClients = useMemo(() => getAllClients(retSheetData), [retSheetData]);
  const retClientSuggestions = useMemo(() => {
    const q = retClient.trim().toLowerCase();
    const list = q ? retClients.filter((c) => c.toLowerCase().includes(q)) : retClients;
    return list.filter((c) => c.toLowerCase() !== q).slice(0, 6);
  }, [retClients, retClient]);

  const retEffectiveProductIdx =
    retProductIdx !== '' && retSheetData.P[Number(retProductIdx)]
      ? retProductIdx
      : retGroupItems[0]
      ? String(retGroupItems[0].idx)
      : '';

  const resetReturnForm = () => {
    setRetDate(date);
    setRetClient('');
    setRetQty('');
    setRetPrice('');
    setRetReason('');
    setRetResolution('');
    setRetEditId(null);
    setShowReturnForm(false);
  };

  const handleQuickReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repName.trim()) {
      onToast('Ask Admin to assign your Rep Name first');
      return;
    }
    const qtyNum = Number(retQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      onToast('Enter return qty (more than 0)');
      return;
    }
    if (!retEffectiveProductIdx) {
      onToast('Select a brand & size');
      return;
    }
    const priceNum = retPrice.trim() !== '' ? Number(retPrice) : 0;
    if (retPrice.trim() !== '' && (!Number.isFinite(priceNum) || priceNum < 0)) {
      onToast('Enter a valid optional price');
      return;
    }
    setSavingRet(true);
    try {
      // Keep non-sale payNote strictly empty to match Firestore rules; append tag to cl safely
      const metaTag = [retReason, retResolution].filter(Boolean).join(' · ');
      const baseClient = retClient.trim();
      const combinedClient = metaTag
        ? `${baseClient ? `${baseClient} ` : ''}[${metaTag}]`.slice(0, 160)
        : baseClient;
      const nextEntry: Entry = {
        t: 'ret',
        d: retDate || date,
        rep: repName.trim(),
        cl: combinedClient,
        q: { [retEffectiveProductIdx]: qtyNum },
        retUnit,
        amt: Number.isFinite(priceNum) && priceNum > 0 ? Math.round(priceNum * 100) / 100 : 0,
        payStatus: 'pending',
        paidAmt: 0,
        payNote: '',
      };
      await onSaveReturn(activeRetSheet, nextEntry, retEditId || undefined);
      if (nextEntry.d !== date) {
        onDateChange(nextEntry.d);
      }
      resetReturnForm();
    } finally {
      setSavingRet(false);
    }
  };

  const bumpRetQty = (delta: number) => {
    const cur = Number(retQty) || 0;
    const next = Math.max(0, Math.round((cur + delta) * 100) / 100);
    setRetQty(next > 0 ? String(next) : '');
  };

  const scrollToSection = (id: string) => {
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const needsRepSetup = !repName.trim();
  const retTotalPrice = useMemo(
    () => Math.round(returnBills.reduce((s, b) => s + (b.total > 0 ? b.total : 0), 0) * 100) / 100,
    [returnBills]
  );

  const renderBillCard = (bill: CombinedBill) => {
    const { sheet, idx, entry, products, total, qty, isDuplicate } = bill;
    const status = entry.payStatus || 'pending';
    const billKey = `${sheet}__${entry.id || idx}`;
    const isReturn = entry.t === 'ret';
    const paidVal =
      status === 'cash' || status === 'transfer'
        ? Number(entry.paidAmt) > 0
          ? Number(entry.paidAmt)
          : total
        : 0;
    const balVal =
      status === 'cash' || status === 'transfer'
        ? Math.max(0, Math.round((total - paidVal) * 100) / 100)
        : 0;
    const isPartialOrPending = entry.t === 'sale' && (status === 'pending' || balVal > 0.01);
    const statusText = isReturn
      ? retUnitLabel(entry.retUnit)
      : entry.t !== 'sale'
      ? ENTRY_LABEL[entry.t]
      : status === 'cash'
      ? balVal > 0.01
        ? `Bal ${fmtSAR(balVal)}`
        : 'Cash Paid'
      : status === 'transfer'
      ? balVal > 0.01
        ? `Bal ${fmtSAR(balVal)}`
        : 'Transfer'
      : 'Pending';

    return (
      <button
        key={billKey}
        type="button"
        onClick={() => setActiveBill(bill)}
        className={`group w-full text-left bg-white dark:bg-[#141A17] border rounded-2xl px-3.5 py-3 shadow-[0_1px_2px_rgba(16,24,20,0.03)] active:scale-[0.99] transition-all flex items-center gap-3 min-h-[66px] ${
          isDuplicate
            ? 'border-amber-300 dark:border-amber-700/80'
            : 'border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40'
        }`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
            isReturn
              ? 'bg-violet-50 dark:bg-violet-950/45 text-violet-700 dark:text-violet-300'
              : isPartialOrPending
              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
              : status === 'transfer'
              ? 'bg-sky-50 dark:bg-sky-950/45 text-sky-700 dark:text-sky-300'
              : 'bg-[#e8f8f2] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d]'
          }`}
        >
          {(entry.cl || ENTRY_LABEL[entry.t]).trim().slice(0, 2).toUpperCase()}
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug">
            {entry.cl || ENTRY_LABEL[entry.t]}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
            <span>{sheet === 'shop' ? 'Shop' : 'WH'}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{billItemsText(entry, products)}</span>
            {isDuplicate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-600 dark:text-amber-400 font-semibold shrink-0">
                  Duplicate?
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <div className="text-sm font-num font-bold text-[#141A17] dark:text-white leading-snug">
              {entry.t === 'sale' || (isReturn && total > 0)
                ? fmtSAR(total)
                : `${fmt(qty)} ${isReturn ? retUnitLabel(entry.retUnit) : 'qty'}`}
            </div>
            <div
              className={`text-[10px] font-semibold mt-0.5 ${
                isReturn
                  ? 'text-violet-600 dark:text-violet-400'
                  : isPartialOrPending
                  ? 'text-amber-600 dark:text-amber-400'
                  : status === 'transfer'
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {statusText}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-[#0e7562] dark:group-hover:text-[#c8ff4d] group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header with Avatar + Actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <ProfileAvatar
            src={avatarSrc}
            name={displayName || repName}
            email={userEmail}
            role="salesman"
            sizeClass="w-10 h-10 sm:w-12 sm:h-12"
            textClass="text-sm sm:text-base font-bold"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate leading-tight">
              {repName || displayName || 'Salesman'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleShareDayReport}
            aria-label={t('share')}
            title={t('share')}
            className="min-h-[42px] min-w-[42px] rounded-full bg-transparent text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center hover:bg-[#e2ece7]/80 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {needsRepSetup && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
        >
          Your Salesman account is waiting for Main Admin to assign your <strong>Rep Name</strong> in <strong>Staff Permissions</strong>.
        </div>
      )}

      {duplicateGroups.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <strong>
              {duplicateGroups.length} possible duplicate{' '}
              {duplicateGroups.length === 1 ? 'entry' : 'entries'} found today.
            </strong>{' '}
            This can happen if both staff and you added the same bill. Ask Main Admin to auto-merge in{' '}
            <strong>Salesmen Daily</strong> so stock is not counted twice.
          </div>
        </div>
      )}

      {/* Redesigned Full-Width Date Picker */}
      <DatePickerBar
        date={date}
        onChange={onDateChange}
        ariaLabel="Report date"
      />

      {/* Hero Summary Card — Qty Sold Highlighted (stacked mobile, horizontal desktop) */}
      <section className="relative overflow-hidden bg-gradient-to-b lg:bg-gradient-to-r from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white rounded-2xl p-5 lg:px-6 lg:py-5 space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:items-center lg:gap-6 shadow-lg shadow-black/25">
        <div
          className="pointer-events-none absolute -top-20 left-1/3 w-64 h-40 rounded-full bg-[#2de2c4]/18 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-3 lg:col-span-5">
          <div>
            <p className="text-xs font-semibold text-[#2de2c4] flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              <span>{t('total_qty_sold_today')}</span>
            </p>
            <div className="mt-1 text-4xl sm:text-5xl font-num font-bold tracking-tight text-[#c8ff4d]">
              {fmt(metrics.qtySold)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-300 font-num flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              {sourceFilter === 'all' && (metrics.whQty > 0 || metrics.shopQty > 0) ? (
                <>
                  <span>
                    {t('wh')}: <strong className="text-[#2de2c4]">{fmt(metrics.whQty)} {t('qty')}</strong>
                  </span>
                  <span className="opacity-40">·</span>
                  <span>
                    {t('shop')}: <strong className="text-sky-300">{fmt(metrics.shopQty)} {t('qty')}</strong>
                  </span>
                </>
              ) : (
                <span>
                  {metrics.saleCount} {t('sales')}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => scrollToSection('returns-section')}
            className="text-right rounded-xl px-2.5 py-1.5 -mr-2.5 hover:bg-white/10 transition-colors"
          >
            <div className="text-[11px] text-violet-200 flex items-center justify-end gap-1">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('returns_brought_back')}</span>
            </div>
            <div className="mt-0.5 text-sm sm:text-base font-num font-bold text-violet-200">
              {fmt(metrics.retTray)} {t('tray')} · {fmt(metrics.retCarton)} {t('carton')}
            </div>
            {metrics.retOther > 0 && (
              <div className="text-[11px] font-num text-slate-400">
                + {fmt(metrics.retOther)} {t('qty')}
              </div>
            )}
          </button>
        </div>

        {/* Clickable Counts & Breakdown Cards (Sales Total is Admin Only) */}
        <div className="relative grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/10 lg:border-t-0 lg:border-s lg:border-white/10 lg:ps-6 lg:pt-0 lg:col-span-7">
          <button
            type="button"
            onClick={() => {
              setBillFilter((prev) => (prev === 'cash' ? 'all' : 'cash'));
              scrollToSection('sales-section');
            }}
            className={`text-left rounded-2xl p-3 border transition-all flex flex-col justify-between h-full ${
              billFilter === 'cash'
                ? 'bg-[#c8ff4d]/15 border-[#c8ff4d]'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <div className="text-[11px] text-slate-300 flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 text-[#c8ff4d]" />
              <span>{t('cash_paid')}</span>
            </div>
            <div className="mt-1.5 text-lg font-num font-bold text-[#c8ff4d] leading-tight">
              {metrics.cashCount}{' '}
              <span className="text-xs font-semibold text-slate-300">{t('paid')}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setBillFilter((prev) => (prev === 'transfer' ? 'all' : 'transfer'));
              scrollToSection('sales-section');
            }}
            className={`text-left rounded-2xl p-3 border transition-all flex flex-col justify-between h-full ${
              billFilter === 'transfer'
                ? 'bg-[#2de2c4]/15 border-[#2de2c4]'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <div className="text-[11px] text-slate-300 flex items-center gap-1">
              <Landmark className="w-3.5 h-3.5 text-[#2de2c4]" />
              <span>{t('transfer')}</span>
            </div>
            <div className="mt-1.5 text-lg font-num font-bold text-[#2de2c4] leading-tight">
              {metrics.transferCount}{' '}
              <span className="text-xs font-semibold text-slate-300">{t('paid')}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setBillFilter((prev) => (prev === 'pending' ? 'all' : 'pending'));
              scrollToSection('sales-section');
            }}
            className={`text-left rounded-2xl p-3 border transition-all flex flex-col justify-between h-full ${
              billFilter === 'pending'
                ? 'bg-amber-500/25 border-amber-300'
                : 'bg-amber-500/10 border-amber-400/25 hover:bg-amber-500/15'
            }`}
          >
            <div className="text-[11px] text-amber-200 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              <span>{t('pending')}</span>
            </div>
            <div>
              <div className="mt-1 text-base font-num font-bold text-amber-300 leading-tight">
                {metrics.pendingCount} {t('pending')}
              </div>
              <div className="text-[10px] text-amber-100/80 font-num mt-0.5">
                {fmtSAR(metrics.pendingAmt)}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenExpenses}
            className="text-left rounded-2xl p-3 border transition-all flex flex-col justify-between h-full bg-rose-500/10 border-rose-400/20 hover:bg-rose-500/15"
          >
            <div className="text-[11px] text-rose-200 flex items-center gap-1">
              <Receipt className="w-3.5 h-3.5 text-rose-300" />
              <span>{t('expenses')}</span>
            </div>
            <div>
              <div className="mt-1 text-base font-num font-bold text-rose-300 leading-tight">
                {fmtSAR(metrics.expTotal)}
              </div>
              <div className="text-[10px] text-rose-200/80 font-num mt-0.5">
                {dayExpenses.length} {dayExpenses.length === 1 ? t('item') : t('items')}
              </div>
            </div>
          </button>
        </div>

        {/* Monthly Target Progress + Shift & Pending Visits Strip */}
        {(targetQty > 0 || todayCollectionsTotal > 0 || pendingDeliveriesCount > 0 || todayAttendance) && (
          <div className="relative pt-3 border-t border-white/10 space-y-2.5 lg:col-span-12 lg:mt-4">
            {targetQty > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <Target className="w-3.5 h-3.5 text-[#c8ff4d]" />
                    <span>Monthly Qty Target ({monthKey})</span>
                  </span>
                  <span className="font-num font-bold text-[#c8ff4d]">
                    {fmt(targetQtyStats.totalQty)} / {fmt(targetQty)} Qty ({targetPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#2de2c4] to-[#c8ff4d] transition-all"
                    style={{ width: `${targetPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] font-num text-slate-300">
                  <span>
                    WH {fmt(targetQtyStats.whQty)} · Shop {fmt(targetQtyStats.shopQty)}
                  </span>
                  <span>
                    Today: <strong className="text-white">{fmt(targetQtyStats.dayQty)} Qty</strong> (WH {fmt(targetQtyStats.dayWhQty)} · Shop {fmt(targetQtyStats.dayShopQty)})
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {todayCollectionsTotal > 0 && (
                <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 font-num font-semibold">
                  Receipts Today: {fmtSAR(todayCollectionsTotal)}
                </span>
              )}
              {pendingDeliveriesCount > 0 && (
                <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 font-semibold">
                  {pendingDeliveriesCount} Pending {pendingDeliveriesCount === 1 ? 'Delivery' : 'Deliveries'}
                </span>
              )}
              <span
                className={`px-2.5 py-1 rounded-xl border font-semibold ${
                  todayAttendance && !todayAttendance.checkOutAtMs
                    ? 'bg-[#2de2c4]/15 border-[#2de2c4]/30 text-[#2de2c4]'
                    : todayAttendance?.checkOutAtMs
                    ? 'bg-white/10 border-white/15 text-slate-300'
                    : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                {todayAttendance && !todayAttendance.checkOutAtMs
                  ? 'Shift Active · Checked In'
                  : todayAttendance?.checkOutAtMs
                  ? 'Shift Completed'
                  : 'Not Checked In'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Quick Field Operations Hub (mobile only — desktop uses sidebar) */}
      {onNavigate && (
        <section className="md:hidden grid grid-cols-3 sm:grid-cols-5 gap-2">
          {(allowedPages?.deliveries !== false) && (
            <button
              type="button"
              onClick={() => onNavigate('deliveries', undefined, 'beat')}
              className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] hover:border-[#a8e328] p-2.5 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <span className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <Route className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-bold text-[#141A17] dark:text-white leading-tight">
                Beat Plan
              </span>
            </button>
          )}
          {(allowedPages?.customers !== false) && (
            <button
              type="button"
              onClick={() => onNavigate('sm_customers')}
              className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] hover:border-[#a8e328] p-2.5 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <span className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center">
                <Store className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-bold text-[#141A17] dark:text-white leading-tight">
                Customers
              </span>
            </button>
          )}
          {(allowedPages?.collections !== false) && (
            <button
              type="button"
              onClick={() => onNavigate('sm_collections')}
              className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] hover:border-[#a8e328] p-2.5 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <span className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-bold text-[#141A17] dark:text-white leading-tight">
                Collections
              </span>
            </button>
          )}
          {(allowedPages?.reports !== false) && (
            <button
              type="button"
              onClick={() => onNavigate('sm_reports')}
              className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] hover:border-[#a8e328] p-2.5 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <span className="w-8 h-8 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-bold text-[#141A17] dark:text-white leading-tight">
                Reports / EOD
              </span>
            </button>
          )}
          {(allowedPages?.utilities !== false) && (
            <button
              type="button"
              onClick={() => onNavigate('sm_utilities', 'attendance')}
              className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] hover:border-[#a8e328] p-2.5 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <span className="w-8 h-8 rounded-xl bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-bold text-[#141A17] dark:text-white leading-tight">
                Attendance / Sync
              </span>
            </button>
          )}
        </section>
      )}

      {/* Section 1: Sales List */}
      <section id="sales-section" className="scroll-mt-4 space-y-3">
        <div className="flex items-end justify-between gap-3 px-0.5">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-bold tracking-tight text-[#141A17] dark:text-white">
                Daily Sales
              </h2>
              <span className="text-xs font-num font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                {nonReturnBills.length}
              </span>
            </div>
            {metrics.qtySold > 0 && (
              <p className="text-xs font-num font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                {fmt(metrics.qtySold)} {t('qty')} sold
              </p>
            )}
          </div>
          {(filteredNonReturnBills.length > 5 || onOpenDailySalesDeliveries) &&
            nonReturnBills.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const targetFilter =
                    billFilter === 'pending'
                      ? 'cash_pending'
                      : billFilter === 'cash' || billFilter === 'transfer'
                      ? 'paid'
                      : 'all';
                  if (onOpenDailySalesDeliveries) {
                    onOpenDailySalesDeliveries(targetFilter);
                  } else {
                    setExpandAllSales((v) => !v);
                  }
                }}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:underline whitespace-nowrap shrink-0 py-1"
              >
                <span>
                  {onOpenDailySalesDeliveries
                    ? 'View all'
                    : expandAllSales
                    ? 'Show less'
                    : 'View all'}
                </span>
                <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            )}
        </div>

        {/* Status Filter Tabs (All / Pending / Paid / Transfer) + Client Search */}
        <div className="space-y-2.5">
          <div
            role="tablist"
            aria-label="Filter salesman bills"
            className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
          >
            {(
              [
                {
                  id: 'all',
                  label: t('all'),
                  count: nonReturnBills.length,
                  activeClass:
                    'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold',
                },
                {
                  id: 'pending',
                  label: t('pending'),
                  count: metrics.pendingCount,
                  activeClass:
                    'border-amber-500 dark:border-amber-400 text-amber-700 dark:text-amber-300 font-bold',
                },
                {
                  id: 'cash',
                  label: t('paid'),
                  count: metrics.cashCount,
                  activeClass:
                    'border-emerald-600 dark:border-[#c8ff4d] text-emerald-700 dark:text-[#c8ff4d] font-bold',
                },
                {
                  id: 'transfer',
                  label: t('transfer'),
                  count: metrics.transferCount,
                  activeClass:
                    'border-[#0e7562] dark:border-[#2de2c4] text-[#0e7562] dark:text-[#2de2c4] font-bold',
                },
              ] as const
            ).map((f) => {
              const active = billFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setBillFilter(f.id)}
                  className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? f.activeClass
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                  }`}
                >
                  <span>{f.label}</span>
                  <span className="font-num text-[12px] opacity-75">{f.count}</span>
                </button>
              );
            })}
          </div>

          {(nonReturnBills.length >= 2 || billSearch.trim() !== '') && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                placeholder={t('search_client')}
                aria-label={t('search_client')}
                className="w-full min-h-[42px] pl-9 pr-8 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-xs font-medium text-[#141A17] dark:text-white placeholder:text-slate-400"
              />
              {billSearch && (
                <button
                  type="button"
                  onClick={() => setBillSearch('')}
                  aria-label={t('clear')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {nonReturnBills.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('no_sales_today')} {date}.
          </div>
        ) : filteredNonReturnBills.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 text-center space-y-2.5">
            <div className="text-sm text-slate-500 dark:text-slate-400">
              {t('no_matching_bills')}
            </div>
            <button
              type="button"
              onClick={() => {
                setBillFilter('all');
                setBillSearch('');
              }}
              className="min-h-[36px] px-3.5 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-xs font-bold text-[#0e7562] dark:text-[#2de2c4]"
            >
              {t('show_all_bills')} ({nonReturnBills.length})
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {(expandAllSales ? filteredNonReturnBills : filteredNonReturnBills.slice(0, 5)).map(
              renderBillCard
            )}
            {(() => {
              const remainingSales = Math.max(0, filteredNonReturnBills.length - 5);
              if (remainingSales <= 0) return null;
              const targetFilter =
                billFilter === 'pending'
                  ? 'cash_pending'
                  : billFilter === 'cash' || billFilter === 'transfer'
                  ? 'paid'
                  : 'all';
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenDailySalesDeliveries) {
                      onOpenDailySalesDeliveries(targetFilter);
                    } else {
                      setExpandAllSales((v) => !v);
                    }
                  }}
                  className="w-full py-2.5 text-center text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:underline inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <span>
                    {onOpenDailySalesDeliveries
                      ? `+${remainingSales} more sales`
                      : expandAllSales
                      ? 'Show less'
                      : `+${remainingSales} more sales`}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              );
            })()}
          </div>
        )}
      </section>

      {/* Section: My Invoices — Live Synced with Admin Approvals & Payment */}
      {deliveryAssignments.length > 0 && (() => {
        const sortedInvoices = [...deliveryAssignments].sort((a, b) => {
          const rank = (x: DeliveryAssignment) =>
            x.status !== 'completed' ? 0 : !x.adminApproved ? 1 : !isDeliveryFullyPaid(x) ? 2 : 3;
          const rDiff = rank(a) - rank(b);
          if (rDiff !== 0) return rDiff;
          return (b.d || '').localeCompare(a.d || '');
        });
        return (
          <section className="space-y-3 pt-1">
            <div className="flex items-end justify-between gap-3 px-0.5">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <h2 className="type-section text-[#141A17] dark:text-white truncate">
                    My Invoices
                  </h2>
                  <span className="text-xs font-num font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                    {sortedInvoices.length}
                  </span>
                </div>
                <p className="type-meta text-slate-500 dark:text-slate-400 mt-0.5">
                  Live status synced with Admin
                </p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('deliveries')}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:underline whitespace-nowrap shrink-0 py-1 cursor-pointer"
                >
                  <span>View all</span>
                  <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              )}
            </div>

            <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory touch-pan-x pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
              {sortedInvoices.slice(0, 15).map((inv) => {
                const isDone = inv.status === 'completed';
                const isPaid = isDeliveryFullyPaid(inv);
                const bal = getPendingCashAmount(inv);
                const statusLabel = isDone
                  ? inv.adminApproved
                    ? isPaid
                      ? 'Approved · Paid'
                      : 'Approved · Bal Due'
                    : 'Waiting Approval'
                  : inv.status === 'en_route'
                  ? 'On the Way'
                  : 'Assigned';
                const statusTone = isDone
                  ? inv.adminApproved
                    ? isPaid
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-sky-600 dark:text-sky-400'
                    : 'text-amber-700 dark:text-amber-300'
                  : inv.status === 'en_route'
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-600 dark:text-slate-300';

                return (
                  <button
                    key={inv.id || inv.invoiceId}
                    type="button"
                    onClick={(e) =>
                      setSelectedInvoiceState({
                        id: inv.id || inv.invoiceId,
                        originRect: captureOriginRect(e.currentTarget),
                      })
                    }
                    className={`group shrink-0 snap-start text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-[#0e7562]/40 dark:hover:border-[#c8ff4d]/40 rounded-2xl p-3.5 flex flex-col justify-between gap-2 active:scale-[0.98] transition-all cursor-pointer ${
                      sortedInvoices.length === 1 ? 'w-full' : 'w-[76%] sm:w-[272px]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 type-meta font-num font-semibold text-slate-600 dark:text-slate-300 min-w-0 truncate">
                        <FileText className="w-3.5 h-3.5 shrink-0 text-[#0e7562] dark:text-[#2de2c4]" />
                        <span className="truncate">{inv.invoiceNo}</span>
                      </span>
                      <span className={`inline-flex items-center gap-1 type-label shrink-0 ${statusTone}`}>
                        {isDone && inv.adminApproved ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{statusLabel}</span>
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 min-w-0">
                      <span className="type-card-title text-[#141A17] dark:text-white truncate">
                        {inv.customer || inv.invoiceNo}
                      </span>
                      <span className="type-kpi-sm text-[#141A17] dark:text-white shrink-0">
                        {fmtSAR(inv.payable)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#eef4f1] dark:border-[#24302a] type-meta text-slate-500 dark:text-slate-400">
                      <span className="font-num truncate">
                        {inv.d} · {inv.sheet === 'shop' ? 'Shop' : 'WH'}
                      </span>
                      {isDone && bal > 0.01 ? (
                        <span className="font-num font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                          Bal {fmtSAR(bal)}
                        </span>
                      ) : isDone && isPaid ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                          {(inv.transferAmt || 0) > 0.01 && (inv.paidAmt || 0) <= 0.01
                            ? 'Transfer Paid'
                            : 'Cash Paid'}
                        </span>
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 rtl:rotate-180" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* Section: Cash Pending (Modern Button-Free White Cards, max 5 + View all) */}
      <section id="cash-pending-section" className="scroll-mt-4 space-y-3 pt-1">
        {/* Clean Editorial Section Header */}
        <div className="flex items-end justify-between gap-3 px-0.5">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-bold tracking-tight text-[#141A17] dark:text-white truncate">
                Cash Pending
              </h2>
              <span className="text-xs font-num font-semibold text-rose-600 dark:text-rose-400">
                {allPendingCashCount}
              </span>
            </div>
            <p className="text-xs font-num font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              {fmtSAR(allPendingCashTotal)} awaiting collection
            </p>
          </div>
          {(allPendingCashCount > 5 || onOpenCashPendingDeliveries) &&
            allPendingCashCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenCashPendingDeliveries) {
                    onOpenCashPendingDeliveries();
                  } else {
                    setExpandAllPending((v) => !v);
                  }
                }}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 py-1"
              >
                <span>
                  {onOpenCashPendingDeliveries
                    ? 'View all'
                    : expandAllPending
                    ? 'Show less'
                    : 'View all'}
                </span>
                <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            )}
        </div>

        {(() => {
          type SalesmanPendingRow =
            | { kind: 'delivery'; item: (typeof pendingDeliveryCash)[number] }
            | { kind: 'sale'; item: (typeof allPendingSales)[number] };
          const allRows: SalesmanPendingRow[] = [
            ...pendingDeliveryCash.map((item) => ({ kind: 'delivery' as const, item })),
            ...allPendingSales.map((item) => ({ kind: 'sale' as const, item })),
          ];
          const visibleRows = expandAllPending ? allRows : allRows.slice(0, 5);
          const remaining = Math.max(0, allRows.length - 5);

          if (allRows.length === 0) {
            return (
              <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-6 text-center text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>No cash pending bills</span>
              </div>
            );
          }

          return (
            <div className="space-y-2">
              {visibleRows.map((row) =>
                row.kind === 'delivery' ? (
                  <button
                    key={`spd-${row.item.assignment.invoiceId}`}
                    type="button"
                    onClick={() => onOpenCashPendingDeliveries?.()}
                    className="group w-full text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-rose-300 dark:hover:border-rose-800/80 rounded-2xl px-3.5 py-3 shadow-[0_1px_2px_rgba(16,24,20,0.03)] active:scale-[0.99] transition-all flex items-center gap-3 min-h-[64px]"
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
                        <div className="text-[10px] font-medium text-rose-500/80 dark:text-rose-400/80 mt-0.5">
                          Cash pending
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-rose-500 group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
                    </div>
                  </button>
                ) : (
                  <button
                    key={`sps-${row.item.sheet}-${row.item.idx}`}
                    type="button"
                    onClick={() => onEditEntry(row.item.sheet, row.item.idx)}
                    className="group w-full text-left bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-rose-300 dark:hover:border-rose-800/80 rounded-2xl px-3.5 py-3 shadow-[0_1px_2px_rgba(16,24,20,0.03)] active:scale-[0.99] transition-all flex items-center gap-3 min-h-[64px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 text-xs font-bold">
                      {(row.item.entry.cl || 'S').trim().slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug">
                        {row.item.entry.cl || 'Walk-in Sale'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                        <span>{row.item.sheet === 'shop' ? 'Shop' : 'WH'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-num">{row.item.entry.d}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-num">{fmt(row.item.qty)} qty</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-num font-bold text-rose-600 dark:text-rose-400 leading-snug">
                          {fmtSAR(row.item.pendingAmt)}
                        </div>
                        <div className="text-[10px] font-medium text-rose-500/80 dark:text-rose-400/80 mt-0.5">
                          Cash pending
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-rose-500 group-hover:translate-x-0.5 transition-all shrink-0 rtl:rotate-180" />
                    </div>
                  </button>
                )
              )}

              {remaining > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenCashPendingDeliveries) {
                      onOpenCashPendingDeliveries();
                    } else {
                      setExpandAllPending((v) => !v);
                    }
                  }}
                  className="w-full py-2.5 text-center text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <span>
                    {onOpenCashPendingDeliveries
                      ? `+${remaining} more pending`
                      : expandAllPending
                      ? 'Show less'
                      : `+${remaining} more pending`}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              )}
            </div>
          );
        })()}
      </section>

      {/* Section 2: Returns List (with collapsible Quick Add Return form) */}
      <section id="returns-section" className="scroll-mt-4 space-y-3 pt-1">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
              <RotateCcw className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#141A17] dark:text-white tracking-tight">
                  {t('returns')}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-violet-100/80 dark:bg-violet-950/60 text-[11px] font-num font-bold text-violet-700 dark:text-violet-300">
                  {returnBills.length}
                </span>
              </div>
              <div className="text-[11px] font-num font-semibold text-slate-500 dark:text-slate-400 truncate">
                {fmt(metrics.retTray)} {t('tray')} · {fmt(metrics.retCarton)} {t('carton')}
                {metrics.retOther > 0 ? ` · ${fmt(metrics.retOther)} ${t('other')}` : ''}
                {retTotalPrice > 0 ? ` · ${fmtSAR(retTotalPrice)}` : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (showReturnForm || retEditId) {
                resetReturnForm();
              } else {
                setShowReturnForm(true);
              }
            }}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 transition-colors ${
              showReturnForm || retEditId
                ? 'border border-[#cfddd6] dark:border-[#314139] bg-white dark:bg-[#141A17] text-slate-600 dark:text-slate-300'
                : 'bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-200 hover:bg-violet-200/80 dark:hover:bg-violet-900/60'
            }`}
          >
            {showReturnForm || retEditId ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>{t('close')}</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{t('add')}</span>
              </>
            )}
          </button>
        </div>

        {(showReturnForm || retEditId) && (
          <div
            className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={retEditId ? t('edit_return') : t('quick_add_return')}
            onClick={resetReturnForm}
          >
            <form
              id="quick-return-form"
              onSubmit={(e) => void handleQuickReturnSubmit(e)}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-lg max-h-[calc(100dvh-108px)] sm:max-h-[90vh] overflow-y-auto bg-white dark:bg-[#141A17] border rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xl ${
                retEditId
                  ? 'border-violet-500 ring-2 ring-violet-400/30'
                  : 'border-violet-200 dark:border-violet-900/60'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <span className="text-sm font-bold text-[#141A17] dark:text-white">
                    {retEditId ? t('edit_return') : t('quick_add_return')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {!retEditId && sourceFilter === 'all' && (
                    <div className="flex items-center gap-4 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]">
                      {(['warehouse', 'shop'] as SheetId[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setRetSheet(s);
                            setRetProductIdx('');
                          }}
                          className={`pb-1.5 pt-0.5 text-[12px] border-b-2 bg-transparent transition-colors cursor-pointer ${
                            activeRetSheet === s
                              ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                              : 'border-transparent text-slate-500 dark:text-slate-400 font-medium'
                          }`}
                        >
                          {s === 'shop' ? t('shop') : t('wh')}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={resetReturnForm}
                    aria-label={t('close')}
                    className="min-h-[34px] min-w-[34px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

            {/* 1. Date & Client Name */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-4">
                <label
                  htmlFor="ret-date"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {t('entry_date')}
                </label>
                <DateInputField
                  id="ret-date"
                  value={retDate}
                  onChange={(d) => d && setRetDate(d)}
                  ariaLabel="Return date"
                />
              </div>
              <div className="sm:col-span-8">
                <label
                  htmlFor="ret-client"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {t('client_name')}
                </label>
                <input
                  id="ret-client"
                  type="text"
                  value={retClient}
                  onFocus={() => setRetClientFocused(true)}
                  onBlur={() => setTimeout(() => setRetClientFocused(false), 160)}
                  onChange={(e) => setRetClient(e.target.value)}
                  placeholder={t('type_or_tap_client')}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
                {retClientFocused && retClientSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1.5">
                    {retClientSuggestions.map((cl) => (
                      <button
                        key={cl}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setRetClient(cl);
                          setRetClientFocused(false);
                        }}
                        onClick={() => {
                          setRetClient(cl);
                          setRetClientFocused(false);
                        }}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {cl}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Clickable Brand & Size */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t('brand')} *
              </div>
              {retGroups.length === 0 ? (
                <div className="text-xs text-slate-400">{t('no_items_loaded')}</div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {retGroups.map((g) => {
                      const active = retSelectedGroup === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            setRetGroup(g);
                            const firstItem = retSheetData.P.findIndex((p) => p.g === g && !p.hidden);
                            setRetProductIdx(firstItem >= 0 ? String(firstItem) : '');
                          }}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-all ${
                            active
                              ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                              : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                  {retGroupItems.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {retGroupItems.map(({ p, idx }) => {
                        const key = String(idx);
                        const active = retEffectiveProductIdx === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setRetProductIdx(key)}
                            className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold border transition-all ${
                              active
                                ? 'bg-[#2de2c4] border-[#2de2c4] text-[#0a0c0a]'
                                : 'bg-white dark:bg-[#0d110f] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {p.s}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 3. Tray / Carton + Qty + Quick Taps */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {t('return_type')} *
                </div>
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={t('return_unit')}>
                  {(['tray', 'carton'] as ReturnUnit[]).map((u) => {
                    const active = retUnit === u;
                    return (
                      <button
                        key={u}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setRetUnit(u)}
                        className={`min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-bold border transition-all ${
                          active
                            ? 'bg-violet-500 border-violet-500 text-white'
                            : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {u === 'tray' ? t('tray') : t('carton')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="ret-qty"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {t('qty')} ({retUnit === 'tray' ? t('tray') : t('carton')}) *
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => bumpRetQty(-1)}
                    aria-label="Decrease qty"
                    className="min-h-[44px] min-w-[40px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white"
                  >
                    −
                  </button>
                  <input
                    id="ret-qty"
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    required
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    placeholder="0"
                    className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-center text-base font-num font-bold text-[#141A17] dark:text-[#c8ff4d]"
                  />
                  <button
                    type="button"
                    onClick={() => bumpRetQty(1)}
                    aria-label="Increase qty"
                    className="min-h-[44px] min-w-[40px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="ret-price"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {t('price_optional')}
                </label>
                <input
                  id="ret-price"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={retPrice}
                  onChange={(e) => setRetPrice(e.target.value)}
                  placeholder="SAR"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
              </div>
            </div>

            {/* Optional Return Reason & Resolution */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Reason (optional)
                </div>
                <div className="flex flex-wrap gap-1">
                  {(['Expired', 'Damaged', 'Shortage', 'Other'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRetReason((prev) => (prev === r ? '' : r))}
                      className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold border ${
                        retReason === r
                          ? 'bg-rose-500 border-rose-500 text-white'
                          : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Resolution (optional)
                </div>
                <div className="flex flex-wrap gap-1">
                  {(['Credit Note', 'Replacement'] as const).map((res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() => setRetResolution((prev) => (prev === res ? '' : res))}
                      className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold border ${
                        retResolution === res
                          ? 'bg-violet-500 border-violet-500 text-white'
                          : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {res}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[1, 5, 10, 20].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => bumpRetQty(n)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] text-xs font-num font-bold text-[#0e7562] dark:text-[#2de2c4]"
                  >
                    +{n}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={savingRet || needsRepSetup}
                className="w-full sm:w-auto min-h-[46px] px-5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>
                  {savingRet
                    ? t('saving')
                    : retEditId
                    ? t('update_return')
                    : `${t('save_return')}${Number(retQty) > 0 ? ` · ${fmt(Number(retQty))} ${retUnit === 'tray' ? t('tray') : t('carton')}` : ''}`}
                </span>
              </button>
            </div>
            </form>
          </div>
        )}

        {returnBills.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl px-4 py-5 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('no_returns_today')} {date}.
          </div>
        ) : (
          <div className="space-y-2">{returnBills.map(renderBillCard)}</div>
        )}
      </section>

      {/* Modern Bill Actions Bottom Sheet */}
      {activeBill && (() => {
        const { sheet, idx, entry, products, total, qty } = activeBill;
        const status = entry.payStatus || 'pending';
        const isReturn = entry.t === 'ret';
        const paidVal =
          status === 'cash' || status === 'transfer'
            ? Number(entry.paidAmt) > 0
              ? Number(entry.paidAmt)
              : total
            : 0;
        const balVal =
          status === 'cash' || status === 'transfer'
            ? Math.max(0, Math.round((total - paidVal) * 100) / 100)
            : 0;
        return (
          <div
            className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4"
            onClick={() => setActiveBill(null)}
          >
            <div
              className="w-full sm:max-w-md max-h-[calc(100dvh-108px)] sm:max-h-[88vh] overflow-y-auto bg-white dark:bg-[#141A17] rounded-2xl border border-[#dce6e0] dark:border-[#24302a] p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[#141A17] dark:text-white truncate">
                    {entry.cl || ENTRY_LABEL[entry.t]}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span>{sheet === 'shop' ? 'Shop' : 'Warehouse'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-num">{entry.d}</span>
                    {entry.t === 'sale' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          <span>{t('admin_only')}</span>
                        </span>
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveBill(null)}
                  aria-label="Close"
                  className="min-h-[38px] min-w-[38px] rounded-full bg-[#eef4f1] dark:bg-[#1c2420] text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-2xl bg-[#f4f8f6] dark:bg-[#1a221e] px-4 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {isReturn ? retUnitLabel(entry.retUnit) : ENTRY_LABEL[entry.t]}
                    </div>
                    <div className="text-xl font-num font-bold text-[#141A17] dark:text-white mt-0.5">
                      {entry.t === 'sale' || (isReturn && total > 0)
                        ? fmtSAR(total)
                        : `${fmt(qty)} ${isReturn ? retUnitLabel(entry.retUnit) : 'qty'}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {fmt(qty)} {isReturn ? retUnitLabel(entry.retUnit) : 'qty'}
                    </div>
                    {entry.t === 'sale' && (
                      <div
                        className={`text-xs font-semibold mt-0.5 ${
                          status === 'pending' || balVal > 0.01
                            ? 'text-amber-600 dark:text-amber-400'
                            : status === 'transfer'
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {status === 'cash'
                          ? balVal > 0.01
                            ? `${t('bal')}: ${fmtSAR(balVal)}`
                            : t('cash_paid')
                          : status === 'transfer'
                          ? balVal > 0.01
                            ? `${t('bal')}: ${fmtSAR(balVal)}`
                            : t('transfer')
                          : t('pending')}
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 border-t border-[#e2ece7] dark:border-[#2a3831] pt-2">
                  {billItemsText(entry, products)}
                </div>
                {entry.payNote && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('note')}: {entry.payNote}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveBill(null);
                    onEditEntry(sheet, idx);
                  }}
                  className="min-h-[46px] rounded-xl bg-[#141A17] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{t('edit')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handlePrintBill(activeBill);
                    setActiveBill(null);
                  }}
                  className="min-h-[46px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleShareBill(activeBill);
                    setActiveBill(null);
                  }}
                  className="min-h-[46px] rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('share')}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Salesman Expandable Full-Screen Invoice View (Card-to-Detail Animation) */}
      {selectedInvoiceState && (() => {
        const inv = deliveryAssignments.find(
          (a) => (a.id || a.invoiceId) === selectedInvoiceState.id
        );
        if (!inv) return null;
        const isDone = inv.status === 'completed';
        const isPaid = isDeliveryFullyPaid(inv);
        const bal = getPendingCashAmount(inv);
        const statusLabel = isDone
          ? inv.adminApproved
            ? isPaid
              ? 'Approved · Paid'
              : 'Approved · Balance Due'
            : 'Waiting Approval'
          : inv.status === 'en_route'
          ? 'On the Way'
          : 'Assigned';
        const statusToneClass =
          isDone && inv.adminApproved && isPaid
            ? 'text-emerald-700 dark:text-emerald-300'
            : isDone && bal > 0.01
            ? 'text-rose-600 dark:text-rose-400'
            : 'text-sky-600 dark:text-sky-400';
        const heroGradient =
          isDone && inv.adminApproved && isPaid
            ? 'bg-gradient-to-br from-[#0e4434] via-[#132c24] to-[#0a0c0a]'
            : isDone && bal > 0.01
            ? 'bg-gradient-to-br from-[#3b2024] via-[#22191c] to-[#0a0c0a]'
            : 'bg-gradient-to-br from-[#0f3443] via-[#16262e] to-[#0a0c0a]';
        const hasGeo =
          typeof inv.completedLat === 'number' &&
          typeof inv.completedLng === 'number';
        const shareLines = [
          `Dorar ${inv.sheet === 'shop' ? 'Shop' : 'Warehouse'} — Invoice ${inv.invoiceNo}`,
          `Date: ${inv.d}`,
          `Customer: ${inv.customer}`,
          ...(inv.customerPhone ? [`Tel: ${inv.customerPhone}`] : []),
          `Status: ${statusLabel}`,
          ...(inv.itemsSummary ? [`Items: ${inv.itemsSummary}`] : []),
          `Qty: ${fmt(inv.totalQty)}`,
          `Payable: ${fmtSAR(inv.payable)}`,
          ...(isDone
            ? [
                `Cash: ${fmtSAR(inv.paidAmt || 0)} · Transfer: ${fmtSAR(inv.transferAmt || 0)}`,
                ...(bal > 0.01 ? [`Balance Due: ${fmtSAR(bal)}`] : []),
              ]
            : []),
          ...(inv.completionNote ? [`Note: ${inv.completionNote}`] : []),
        ];

        return (
          <ExpandableCardView
            originRect={selectedInvoiceState.originRect}
            onClose={() => setSelectedInvoiceState(null)}
            onShare={() =>
              void shareTextSummary(
                `Invoice ${inv.invoiceNo}`,
                shareLines.join('\n'),
                onToast
              )
            }
            heroClassName={heroGradient}
            ariaLabel={`Invoice ${inv.invoiceNo}`}
            heroContent={
              <div className="space-y-3">
                <div className="inline-flex items-center gap-1.5 type-label text-[#c8ff4d]">
                  {isDone && inv.adminApproved ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{statusLabel}</span>
                </div>

                <div>
                  <div className="type-meta text-slate-300/80 truncate">
                    {inv.invoiceNo}
                  </div>
                  <div className="mt-1 type-hero text-white">
                    {fmtSAR(bal > 0.01 && isDone ? bal : inv.payable)}
                  </div>
                </div>

                <div className="flex items-center gap-4 type-meta text-slate-200/85 font-num">
                  <span>{fmt(inv.totalQty)} qty</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>{inv.d}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>{inv.sheet === 'shop' ? 'Shop' : 'WH'}</span>
                </div>
              </div>
            }
            heroFloatingAction={
              hasGeo ? (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${inv.completedLat},${inv.completedLng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open GPS location"
                  title="Open GPS location"
                  className="w-13 h-13 rounded-full bg-[#0a0c0a] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] shadow-xl ring-4 ring-white dark:ring-[#141A17] hover:scale-105 active:scale-95 transition-transform inline-flex items-center justify-center"
                >
                  <MapPin className="w-5 h-5" />
                </a>
              ) : onNavigate ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedInvoiceState(null);
                    onNavigate('deliveries');
                  }}
                  aria-label="Open deliveries"
                  title="Open deliveries"
                  className="w-13 h-13 rounded-full bg-[#0a0c0a] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] shadow-xl ring-4 ring-white dark:ring-[#141A17] hover:scale-105 active:scale-95 transition-transform inline-flex items-center justify-center cursor-pointer"
                >
                  <Truck className="w-5 h-5" />
                </button>
              ) : undefined
            }
          >
            {/* Title & Amount Row */}
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-[22px] font-bold tracking-tight text-[#141A17] dark:text-white leading-snug min-w-0">
                  {inv.customer || inv.invoiceNo}
                </h2>
                <div className="font-num text-[20px] font-bold text-[#141A17] dark:text-white shrink-0 leading-snug">
                  {fmtSAR(inv.payable)}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap type-meta">
                <span className="text-slate-500 dark:text-slate-400">
                  {inv.sheet === 'shop' ? 'Shop' : 'Warehouse'}
                  {inv.rep ? ` · ${inv.rep}` : ''}
                </span>
                <span className={`inline-flex items-center gap-1 font-semibold ${statusToneClass}`}>
                  {isDone && inv.adminApproved ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{statusLabel}</span>
                </span>
              </div>
            </div>

            {/* Contact, Location & Deliveries Quick Links */}
            {(inv.customerPhone || hasGeo || (hasGeo && onNavigate)) && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 type-meta">
                {inv.customerPhone && (
                  <a
                    href={`tel:${inv.customerPhone}`}
                    className="inline-flex items-center gap-1.5 font-num font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>{inv.customerPhone}</span>
                  </a>
                )}
                {hasGeo && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${inv.completedLat},${inv.completedLng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>Location</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                )}
                {hasGeo && onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInvoiceState(null);
                      onNavigate('deliveries');
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[#141A17] dark:text-[#c8ff4d] hover:underline cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                    <span>Deliveries</span>
                  </button>
                )}
              </div>
            )}

            {/* Items Summary */}
            {inv.itemsSummary && (
              <div className="border-t border-b border-[#e2ece7] dark:border-[#24302a] py-3.5 space-y-1.5">
                <div className="type-label text-slate-500 dark:text-slate-400">
                  Items
                </div>
                <div className="type-meta text-[#141A17] dark:text-slate-200 leading-relaxed">
                  {inv.itemsSummary}
                </div>
              </div>
            )}

            {/* Payment Split */}
            <div className="space-y-1.5 type-meta font-num">
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Total Payable</span>
                <span>{fmtSAR(inv.payable)}</span>
              </div>
              {isDone && (
                <>
                  <div className="flex justify-between text-[#0e7562] dark:text-[#c8ff4d] font-semibold">
                    <span>Cash Paid</span>
                    <span>{fmtSAR(inv.paidAmt || 0)}</span>
                  </div>
                  <div className="flex justify-between text-sky-600 dark:text-sky-400 font-semibold">
                    <span>Transfer</span>
                    <span>{fmtSAR(inv.transferAmt || 0)}</span>
                  </div>
                  {bal > 0.01 && (
                    <div className="flex justify-between text-rose-600 dark:text-rose-400 font-bold pt-1.5 border-t border-[#dce6e0] dark:border-[#24302a]">
                      <span>Balance Due</span>
                      <span>{fmtSAR(bal)}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {inv.completionNote && (
              <div className="rounded-2xl bg-[#eef4f1] dark:bg-[#1c2420] px-3.5 py-2.5 type-meta text-slate-600 dark:text-slate-300">
                {inv.completionNote}
              </div>
            )}

            {inv.invoiceProofData && (
              <div className="space-y-1.5">
                <div className="type-label text-slate-500 dark:text-slate-400">
                  Invoice Photo
                </div>
                <img
                  src={inv.invoiceProofData}
                  alt={`${inv.invoiceNo} proof`}
                  className="w-full max-h-56 object-cover rounded-2xl border border-[#dce6e0] dark:border-[#24302a]"
                />
              </div>
            )}
          </ExpandableCardView>
        );
      })()}
    </div>
  );
};
