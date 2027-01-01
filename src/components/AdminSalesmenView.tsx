import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  GitMerge,
  Layers,
  LogIn,
  LogOut,
  MapPin,
  Package,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Settings2,
  Share2,
  Target,
  Trash2,
  Truck,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  ENTRY_LABEL,
  calcEntryTotal,
  fmt,
  fmtSAR,
  productName,
  sumQty,
} from '../data/seed';
import { DuplicateGroup, findDayDuplicateGroups } from '../lib/duplicateMerge';
import { useI18n } from '../lib/i18n';
import { shareTextSummary } from '../lib/shareSummary';
import { SALESMAN_EXPENSE_CATEGORIES, normalizeEmail } from '../lib/validation';
import { formatRelativeTime } from '../lib/dispatchStore';
import {
  DeliveryAssignment,
  Entry,
  PaymentStatus,
  SalesmanAttendance,
  SalesmanExpenseCategory,
  SalesmanExpenseItem,
  SalesmanLocation,
  SalesmanPageKey,
  SalesmanTarget,
  SheetId,
  StaffMember,
  UserRole,
  WarehouseState,
} from '../types/warehouse';
import { DateInputField, DatePickerBar, MonthPickerBar } from './DatePickerBar';
import { DuplicateMergeModal } from './DuplicateMergeModal';
import { ProfileAvatar } from './ProfileAvatar';
import { SalesmanProfileLocationCard } from './SalesmanProfileLocationCard';
import { StaffDetailModal } from './StaffDetailModal';

interface AdminSalesmenViewProps {
  state: WarehouseState;
  staffList: StaffMember[];
  avatarMap: Record<string, string>;
  salesmanExpenses: SalesmanExpenseItem[];
  date: string;
  currentUid?: string;
  initialSalesmanKey?: string | null;
  onDateChange: (d: string) => void;
  onBack: () => void;
  onEditEntry?: (sheet: SheetId, index: number) => void;
  onUpdatePayment: (
    sheet: SheetId,
    index: number,
    patch: { payStatus: PaymentStatus; paidAmt: number; payNote?: string }
  ) => void;
  onAddExpense: (item: Omit<SalesmanExpenseItem, 'id' | 'createdAtMs'>) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onMergeGroup: (
    keepSheet: SheetId,
    keepEntryId: string,
    mergedEntry: Entry,
    deleteTargets: { sheet: SheetId; id: string }[]
  ) => Promise<void>;
  onMergeAllExact: (groups: DuplicateGroup[]) => Promise<void>;
  onGoStaffSetup: () => void;
  locations?: SalesmanLocation[];
  assignments?: DeliveryAssignment[];
  attendance?: SalesmanAttendance[];
  onStartShift?: (email: string, repName: string, date: string) => Promise<void>;
  onEndShift?: (docId: string, repName?: string) => Promise<void>;
  onToggleGps?: (assignment: DeliveryAssignment, enabled: boolean) => Promise<void>;
  onOpenLiveMap?: () => void;
  salesmanTargets?: SalesmanTarget[];
  onSaveSalesmanTarget?: (
    item: Omit<SalesmanTarget, 'id' | 'updatedAtMs'>
  ) => Promise<boolean | void>;
  onToggleSalesmanPage?: (
    email: string,
    pageKey: SalesmanPageKey,
    enabled: boolean
  ) => Promise<void>;
  onUpdateStaff?: (
    email: string,
    role: UserRole,
    name: string,
    repName?: string,
    assignedSheet?: SheetId,
    pageFlags?: Partial<Record<SalesmanPageKey, boolean>>,
    phone?: string
  ) => Promise<boolean | void>;
  onRemoveStaff?: (email: string) => Promise<void>;
  onUploadAvatar?: (email: string, file: File) => Promise<void>;
  onDeleteAvatar?: (email: string) => Promise<void>;
  onToast: (msg: string) => void;
}

interface BillRecord {
  sheet: SheetId;
  idx: number;
  entry: Entry;
  total: number;
  qty: number;
}

interface SalesmanRowSummary {
  key: string;
  repName: string;
  email: string;
  defaultSheet: SheetId;
  linked: boolean;
  displayName: string;
  salesAmt: number;
  qtySold: number;
  whSales: number;
  whQty: number;
  shopSales: number;
  shopQty: number;
  retQty: number;
  retTray: number;
  retCarton: number;
  otherQty: number;
  cashPaid: number;
  cashCount: number;
  transferPaid: number;
  transferCount: number;
  pendingAmt: number;
  pendingCount: number;
  expTotal: number;
  handoverCash: number;
  saleBills: BillRecord[];
  returnBills: BillRecord[];
  otherBills: BillRecord[];
  expenses: SalesmanExpenseItem[];
}

const LOCALE_MAP: Record<string, string> = {
  en: 'en-US',
  ml: 'ml-IN',
  ar: 'ar-SA',
  hi: 'hi-IN',
  ur: 'ur-PK',
};

function shiftMonthISO(iso: string, delta: number): string {
  const [y, m] = iso.slice(0, 7).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1 + delta, 1, 12, 0, 0);
  const nextY = dt.getFullYear();
  const nextM = String(dt.getMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}-01`;
}

function formatMonthLabel(monthKey: string, lang: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, 15, 12, 0, 0);
  const locale = LOCALE_MAP[lang] || 'en-US';
  try {
    return new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      numberingSystem: 'latn',
    }).format(dt);
  } catch {
    return monthKey;
  }
}

export const AdminSalesmenView: React.FC<AdminSalesmenViewProps> = ({
  state,
  staffList,
  avatarMap,
  salesmanExpenses,
  date,
  currentUid,
  initialSalesmanKey = null,
  onDateChange,
  onBack,
  onEditEntry,
  onUpdatePayment,
  onAddExpense,
  onDeleteExpense,
  onMergeGroup,
  onMergeAllExact,
  onGoStaffSetup,
  locations = [],
  assignments = [],
  attendance = [],
  onStartShift,
  onEndShift,
  onToggleGps,
  onOpenLiveMap,
  salesmanTargets = [],
  onSaveSalesmanTarget,
  onToggleSalesmanPage,
  onUpdateStaff,
  onRemoveStaff,
  onUploadAvatar,
  onDeleteAvatar,
  onToast,
}) => {
  const { t, lang } = useI18n();
  const [periodMode, setPeriodMode] = useState<'day' | 'month'>('day');
  const [selectedKey, setSelectedKey] = useState<string | null>(
    initialSalesmanKey ? initialSalesmanKey.trim().toLowerCase() : null
  );
  const [detailTab, setDetailTab] = useState<'sales' | 'returns' | 'expenses' | 'other'>('sales');
  const [saleStatusFilter, setSaleStatusFilter] = useState<'all' | 'pending' | 'cash' | 'transfer'>('all');
  const [saleSearch, setSaleSearch] = useState('');
  const [mergeOpen, setMergeOpen] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [busyShift, setBusyShift] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  const [expCategory, setExpCategory] = useState<SalesmanExpenseCategory>('Vehicle Work');
  const [expSheet, setExpSheet] = useState<SheetId>('warehouse');
  const [expDate, setExpDate] = useState<string>(date);
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  const monthKey = date.slice(0, 7);
  const periodLabel = periodMode === 'day' ? date : formatMonthLabel(monthKey, lang);

  const matchesPeriod = (entryDate: string) =>
    periodMode === 'day' ? entryDate === date : entryDate.slice(0, 7) === monthKey;

  const locationByKey = useMemo(() => {
    const rec: Record<string, SalesmanLocation> = {};
    for (const loc of locations) {
      if (loc.email) rec[loc.email.toLowerCase()] = loc;
      if (loc.rep) rec[loc.rep.trim().toLowerCase()] = loc;
    }
    return rec;
  }, [locations]);

  const getRowLocation = (r: { email: string; repName: string }): SalesmanLocation | null => {
    if (r.email && locationByKey[r.email.toLowerCase()]) {
      return locationByKey[r.email.toLowerCase()];
    }
    if (r.repName && locationByKey[r.repName.trim().toLowerCase()]) {
      return locationByKey[r.repName.trim().toLowerCase()];
    }
    return null;
  };

  const getRowAssignments = (r: { email: string; repName: string }): DeliveryAssignment[] => {
    const emailLow = (r.email || '').toLowerCase();
    const repLow = (r.repName || '').trim().toLowerCase();
    return assignments.filter((a) => {
      if (emailLow && a.assignedEmail.toLowerCase() === emailLow) return true;
      if (repLow && a.rep.trim().toLowerCase() === repLow) return true;
      return false;
    });
  };

  const qtyStatsByRep = useMemo(() => {
    const map = new Map<
      string,
      { monthWh: number; monthShop: number; dayWh: number; dayShop: number }
    >();
    const bump = (repRaw: string, isShop: boolean, d: string, qty: number) => {
      const k = (repRaw || 'Unassigned').trim().toLowerCase();
      const cur = map.get(k) || { monthWh: 0, monthShop: 0, dayWh: 0, dayShop: 0 };
      if (d.slice(0, 7) === monthKey) {
        if (isShop) cur.monthShop += qty;
        else cur.monthWh += qty;
      }
      if (d === date) {
        if (isShop) cur.dayShop += qty;
        else cur.dayWh += qty;
      }
      map.set(k, cur);
    };
    for (const e of state.E) {
      if (e.t !== 'sale') continue;
      if (e.d.slice(0, 7) !== monthKey && e.d !== date) continue;
      bump(e.rep, false, e.d, sumQty(e.q));
    }
    for (const e of state.shop.E) {
      if (e.t !== 'sale') continue;
      if (e.d.slice(0, 7) !== monthKey && e.d !== date) continue;
      bump(e.rep, true, e.d, sumQty(e.q));
    }
    return map;
  }, [state, monthKey, date]);

  const getTargetStats = (r: { email: string; repName: string }) => {
    const emailLow = (r.email || '').trim().toLowerCase();
    const repLow = (r.repName || '').trim().toLowerCase();
    const rec = salesmanTargets.find((tg) => {
      if (tg.month !== monthKey) return false;
      if (emailLow && normalizeEmail(tg.email) === emailLow) return true;
      if (repLow && (tg.rep || '').trim().toLowerCase() === repLow) return true;
      return false;
    });
    const q = qtyStatsByRep.get(repLow) || { monthWh: 0, monthShop: 0, dayWh: 0, dayShop: 0 };
    const monthTotal = q.monthWh + q.monthShop;
    const dayTotal = q.dayWh + q.dayShop;
    const targetQty = Number(rec?.targetAmt) || 0;
    const pct = targetQty > 0 ? Math.min(100, Math.round((monthTotal / targetQty) * 100)) : 0;
    const rawPct = targetQty > 0 ? Math.round((monthTotal / targetQty) * 100) : 0;
    const remainingQty = Math.max(0, targetQty - monthTotal);
    return {
      monthWh: q.monthWh,
      monthShop: q.monthShop,
      monthTotal,
      dayWh: q.dayWh,
      dayShop: q.dayShop,
      dayTotal,
      targetQty,
      pct,
      rawPct,
      remainingQty,
      incentivePct: Number(rec?.incentivePct) || 0,
    };
  };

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

  const rows: SalesmanRowSummary[] = useMemo(() => {
    const map = new Map<string, SalesmanRowSummary>();

    const ensureRow = (
      repRaw: string,
      sheetHint: SheetId,
      staff?: StaffMember
    ): SalesmanRowSummary => {
      const repName = (repRaw || 'Unassigned').trim();
      const key = repName.toLowerCase();
      let existing = map.get(key);
      if (!existing) {
        existing = {
          key,
          repName,
          email: staff ? normalizeEmail(staff.email) : '',
          defaultSheet: staff?.assignedSheet === 'shop' ? 'shop' : sheetHint,
          linked: Boolean(staff),
          displayName: staff?.name || repName,
          salesAmt: 0,
          qtySold: 0,
          whSales: 0,
          whQty: 0,
          shopSales: 0,
          shopQty: 0,
          retQty: 0,
          retTray: 0,
          retCarton: 0,
          otherQty: 0,
          cashPaid: 0,
          cashCount: 0,
          transferPaid: 0,
          transferCount: 0,
          pendingAmt: 0,
          pendingCount: 0,
          expTotal: 0,
          handoverCash: 0,
          saleBills: [],
          returnBills: [],
          otherBills: [],
          expenses: [],
        };
        map.set(key, existing);
      } else if (staff && !existing.linked) {
        existing.linked = true;
        existing.email = normalizeEmail(staff.email);
        existing.displayName = staff.name || repName;
        if (staff.assignedSheet) existing.defaultSheet = staff.assignedSheet;
      }
      return existing;
    };

    for (const member of staffList) {
      if (member.role !== 'salesman') continue;
      const sh: SheetId = member.assignedSheet === 'shop' ? 'shop' : 'warehouse';
      if (member.repName?.trim()) {
        ensureRow(member.repName.trim(), sh, member);
      }
    }

    const processSheet = (sh: SheetId) => {
      const sheetData = sh === 'shop' ? state.shop : state;
      sheetData.E.forEach((entry, idx) => {
        if (!matchesPeriod(entry.d)) return;
        if (entry.t !== 'sale' && entry.t !== 'ret' && entry.t !== 'loose' && entry.t !== 'broken') {
          return;
        }
        const repLabel = (entry.rep || 'Unassigned').trim();
        const linkedStaff = staffList.find(
          (m) =>
            m.role === 'salesman' &&
            (m.repName || '').trim().toLowerCase() === repLabel.toLowerCase()
        );
        const row = ensureRow(repLabel, sh, linkedStaff);
        const qty = sumQty(entry.q);
        const total =
          entry.t === 'sale'
            ? Number(entry.amt) > 0
              ? Number(entry.amt)
              : calcEntryTotal(sheetData.P, entry.q)
            : entry.t === 'ret' && Number(entry.amt) > 0
            ? Number(entry.amt)
            : 0;
        const rec: BillRecord = { sheet: sh, idx, entry, total, qty };

        if (entry.t === 'ret') {
          row.returnBills.push(rec);
          row.retQty += qty;
          if (entry.retUnit === 'tray') row.retTray += qty;
          else if (entry.retUnit === 'carton') row.retCarton += qty;
          return;
        }
        if (entry.t === 'loose' || entry.t === 'broken') {
          row.otherBills.push(rec);
          row.otherQty += qty;
          return;
        }

        row.saleBills.push(rec);
        row.qtySold += qty;
        row.salesAmt += total;
        if (sh === 'shop') {
          row.shopSales += total;
          row.shopQty += qty;
        } else {
          row.whSales += total;
          row.whQty += qty;
        }
        const ps = entry.payStatus || 'pending';
        if (ps === 'cash') {
          const paid = Number(entry.paidAmt) > 0 ? Number(entry.paidAmt) : total;
          row.cashPaid += paid;
          row.cashCount++;
          if (total - paid > 0.01) {
            row.pendingAmt += total - paid;
            row.pendingCount++;
          }
        } else if (ps === 'transfer') {
          const paid = Number(entry.paidAmt) > 0 ? Number(entry.paidAmt) : total;
          row.transferPaid += paid;
          row.transferCount++;
          if (total - paid > 0.01) {
            row.pendingAmt += total - paid;
            row.pendingCount++;
          }
        } else {
          row.pendingAmt += total;
          row.pendingCount++;
        }
      });
    };

    processSheet('warehouse');
    processSheet('shop');

    for (const exp of salesmanExpenses) {
      if (!matchesPeriod(exp.d)) continue;
      const linkedStaff = staffList.find(
        (m) => normalizeEmail(m.email) === normalizeEmail(exp.email)
      );
      const row = ensureRow(exp.rep, exp.sheet, linkedStaff);
      row.expenses.push(exp);
      row.expTotal += Number(exp.amt) || 0;
      if (!row.email && exp.email) row.email = normalizeEmail(exp.email);
    }

    const byNewest = (a: { entry: Entry }, b: { entry: Entry }) => {
      if (b.entry.d !== a.entry.d) return b.entry.d.localeCompare(a.entry.d);
      return (b.entry.createdAtMs || 0) - (a.entry.createdAtMs || 0);
    };

    return Array.from(map.values())
      .map((r) => ({
        ...r,
        saleBills: r.saleBills.sort(byNewest),
        returnBills: r.returnBills.sort(byNewest),
        otherBills: r.otherBills.sort(byNewest),
        expenses: r.expenses.sort((a, b) => {
          if (b.d !== a.d) return b.d.localeCompare(a.d);
          return (b.createdAtMs || 0) - (a.createdAtMs || 0);
        }),
        salesAmt: Math.round(r.salesAmt * 100) / 100,
        whSales: Math.round(r.whSales * 100) / 100,
        shopSales: Math.round(r.shopSales * 100) / 100,
        cashPaid: Math.round(r.cashPaid * 100) / 100,
        transferPaid: Math.round(r.transferPaid * 100) / 100,
        pendingAmt: Math.round(r.pendingAmt * 100) / 100,
        expTotal: Math.round(r.expTotal * 100) / 100,
        handoverCash: Math.round((r.cashPaid - r.expTotal) * 100) / 100,
      }))
      .sort((a, b) => {
        if (a.salesAmt !== b.salesAmt) return b.salesAmt - a.salesAmt;
        return a.repName.localeCompare(b.repName);
      });
  }, [staffList, state, salesmanExpenses, date, periodMode, monthKey]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        salesAmt: Math.round((acc.salesAmt + r.salesAmt) * 100) / 100,
        saleCount: acc.saleCount + r.saleBills.length,
        qtySold: acc.qtySold + r.qtySold,
        whSales: Math.round((acc.whSales + r.whSales) * 100) / 100,
        shopSales: Math.round((acc.shopSales + r.shopSales) * 100) / 100,
        cashPaid: Math.round((acc.cashPaid + r.cashPaid) * 100) / 100,
        cashCount: acc.cashCount + r.cashCount,
        transferPaid: Math.round((acc.transferPaid + r.transferPaid) * 100) / 100,
        transferCount: acc.transferCount + r.transferCount,
        pendingAmt: Math.round((acc.pendingAmt + r.pendingAmt) * 100) / 100,
        pendingCount: acc.pendingCount + r.pendingCount,
        retTray: acc.retTray + r.retTray,
        retCarton: acc.retCarton + r.retCarton,
        otherCount: acc.otherCount + r.otherBills.length,
        expTotal: Math.round((acc.expTotal + r.expTotal) * 100) / 100,
        expCount: acc.expCount + r.expenses.length,
        handoverCash: Math.round((acc.handoverCash + r.handoverCash) * 100) / 100,
      }),
      {
        salesAmt: 0,
        saleCount: 0,
        qtySold: 0,
        whSales: 0,
        shopSales: 0,
        cashPaid: 0,
        cashCount: 0,
        transferPaid: 0,
        transferCount: 0,
        pendingAmt: 0,
        pendingCount: 0,
        retTray: 0,
        retCarton: 0,
        otherCount: 0,
        expTotal: 0,
        expCount: 0,
        handoverCash: 0,
      }
    );
  }, [rows]);

  const selectedRow = useMemo(
    () => (selectedKey ? rows.find((r) => r.key === selectedKey) || null : null),
    [rows, selectedKey]
  );

  const selectedExpenseBreakdown = useMemo(() => {
    if (!selectedRow) return [];
    const map = new Map<SalesmanExpenseCategory, { amt: number; count: number }>();
    for (const item of selectedRow.expenses) {
      const prev = map.get(item.category) || { amt: 0, count: 0 };
      map.set(item.category, {
        amt: Math.round((prev.amt + (Number(item.amt) || 0)) * 100) / 100,
        count: prev.count + 1,
      });
    }
    return Array.from(map.entries()).sort((a, b) => b[1].amt - a[1].amt);
  }, [selectedRow]);

  const filteredSaleBills = useMemo(() => {
    if (!selectedRow) return [];
    const q = saleSearch.trim().toLowerCase();
    return selectedRow.saleBills.filter((b) => {
      if (q && !(b.entry.cl || '').toLowerCase().includes(q)) return false;
      if (saleStatusFilter === 'all') return true;
      const ps = b.entry.payStatus || 'pending';
      if (saleStatusFilter === 'cash') return ps === 'cash';
      if (saleStatusFilter === 'transfer') return ps === 'transfer';
      if (saleStatusFilter === 'pending') {
        if (ps === 'pending') return true;
        const paid = Number(b.entry.paidAmt) > 0 ? Number(b.entry.paidAmt) : b.total;
        return b.total - paid > 0.01;
      }
      return true;
    });
  }, [selectedRow, saleStatusFilter, saleSearch]);

  const assignedCount = staffList.filter((m) => m.role === 'salesman').length;

  const openSalesmanDetail = (row: SalesmanRowSummary) => {
    setSelectedKey(row.key);
    setDetailTab('sales');
    setSaleStatusFilter('all');
    setSaleSearch('');
    setExpSheet(row.defaultSheet);
    setExpDate(date);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const shareAllSummary = () => {
    const lines = [
      `📊 Dorar Salesmen Report (${periodLabel})`,
      `────────────────`,
      `Total Sales: ${fmtSAR(totals.salesAmt)} (WH: ${fmtSAR(totals.whSales)} | Shop: ${fmtSAR(totals.shopSales)})`,
      `Total Qty: ${fmt(totals.qtySold)}`,
      `Cash Paid: ${fmtSAR(totals.cashPaid)} (${totals.cashCount})`,
      `Transfer: ${fmtSAR(totals.transferPaid)} (${totals.transferCount})`,
      `Pending: ${fmtSAR(totals.pendingAmt)} (${totals.pendingCount})`,
      `Returns: ${fmt(totals.retTray)} Tray · ${fmt(totals.retCarton)} Carton`,
      `Expenses: ${fmtSAR(totals.expTotal)}`,
      `Net Cash Handover: ${fmtSAR(totals.handoverCash)}`,
      '',
    ];
    rows.forEach((r) => {
      const split =
        r.whQty > 0 || r.shopQty > 0 ? ` [WH:${fmt(r.whQty)}/SH:${fmt(r.shopQty)}]` : '';
      lines.push(
        `• ${r.repName}${split}: Sales ${fmtSAR(r.salesAmt)} | Qty ${fmt(r.qtySold)} | Cash ${fmtSAR(r.cashPaid)} (${r.cashCount}) | Tr ${r.transferCount} | Pend ${r.pendingCount} | Exp ${fmtSAR(r.expTotal)} | Handover ${fmtSAR(r.handoverCash)}`
      );
    });
    void shareTextSummary('Salesmen Summary', lines.join('\n'), onToast);
  };

  const shareOneSalesman = (r: SalesmanRowSummary) => {
    const retStr =
      r.retTray > 0 || r.retCarton > 0
        ? `${fmt(r.retTray)} Tray · ${fmt(r.retCarton)} Carton`
        : r.retQty > 0
        ? `${fmt(r.retQty)}`
        : '0';
    const lines = [
      `📋 ${r.repName} — ${periodMode === 'day' ? 'Daily' : 'Monthly'} Report (${periodLabel})`,
      `Sources: WH ${fmtSAR(r.whSales)} (${fmt(r.whQty)} qty) · Shop ${fmtSAR(r.shopSales)} (${fmt(r.shopQty)} qty)`,
      `────────────────`,
      `Sales: ${fmtSAR(r.salesAmt)} (${r.saleBills.length} bills)`,
      `Qty Sold: ${fmt(r.qtySold)}`,
      `Returns: ${retStr}`,
      `Other (Loose/Broken): ${r.otherBills.length} (${fmt(r.otherQty)} qty)`,
      `Cash Paid: ${fmtSAR(r.cashPaid)} (${r.cashCount})`,
      `Transfer: ${fmtSAR(r.transferPaid)} (${r.transferCount})`,
      `Pending: ${fmtSAR(r.pendingAmt)} (${r.pendingCount})`,
      `Expenses: ${fmtSAR(r.expTotal)} (${r.expenses.length})`,
      `💵 Cash to Handover: ${fmtSAR(r.handoverCash)}`,
    ];
    if (r.expenses.length > 0) {
      lines.push('', 'Expenses:');
      r.expenses.forEach((x) => {
        lines.push(
          `• ${periodMode === 'month' ? `${x.d} · ` : ''}${x.category} (${x.sheet === 'shop' ? 'Shop' : 'WH'}): ${fmtSAR(x.amt)}${x.note ? ` — ${x.note}` : ''}`
        );
      });
    }
    void shareTextSummary(`${r.repName} Report`, lines.join('\n'), onToast);
  };

  const handleAdminAddExpense = async (row: SalesmanRowSummary, e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(expAmt);
    if (!Number.isFinite(num) || num <= 0) {
      onToast('Enter a valid expense amount');
      return;
    }
    const targetEmail =
      row.email || `rep_${row.repName.toLowerCase().replace(/[^a-z0-9]/g, '')}@dorar.local`;
    const targetDate = expDate || date;
    setSavingExp(true);
    try {
      await onAddExpense({
        d: targetDate,
        rep: row.repName,
        email: targetEmail,
        sheet: expSheet,
        category: expCategory,
        note: expNote.trim(),
        amt: Math.round(num * 100) / 100,
      });
      setExpAmt('');
      setExpNote('');
    } finally {
      setSavingExp(false);
    }
  };

  const renderDateAndPeriodControls = () => (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          {periodMode === 'day' ? (
            <DatePickerBar date={date} onChange={onDateChange} ariaLabel="Select date" />
          ) : (
            <MonthPickerBar
              month={monthKey}
              onChange={(m) => onDateChange(`${m}-01`)}
              ariaLabel="Choose month"
            />
          )}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Period mode"
        className="flex items-center gap-5 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={periodMode === 'day'}
          onClick={() => setPeriodMode('day')}
          className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            periodMode === 'day'
              ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
          }`}
        >
          {t('selected_day')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={periodMode === 'month'}
          onClick={() => setPeriodMode('month')}
          className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            periodMode === 'month'
              ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
          }`}
        >
          {t('this_month')}
        </button>
      </div>
    </div>
  );

  // =========================================================
  // DEDICATED PER-SALESMAN DETAIL VIEW
  // =========================================================
  if (selectedRow) {
    const r = selectedRow;
    const avatarSrc = r.email ? avatarMap[r.email] : undefined;
    const linkedMember = r.email
      ? staffList.find((m) => normalizeEmail(m.email) === normalizeEmail(r.email))
      : staffList.find(
          (m) =>
            m.role === 'salesman' &&
            (m.repName || '').trim().toLowerCase() === r.repName.trim().toLowerCase()
        );
    const hasDup =
      periodMode === 'day' &&
      [...r.saleBills, ...r.returnBills, ...r.otherBills].some((b) =>
        dupEntryKeys.has(`${b.sheet}__${b.entry.id || b.idx}`)
      );

    return (
      <div className="space-y-4">
        {/* Clean Single-Row Header */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setManageOpen(false);
                setSelectedKey(null);
              }}
              aria-label="Back to Salesmen list"
              className="min-h-[42px] min-w-[42px] rounded-full bg-transparent flex items-center justify-center text-slate-600 dark:text-slate-200 shrink-0 hover:bg-[#e2ece7]/80 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            </button>
            <ProfileAvatar
              src={avatarSrc}
              name={r.displayName}
              email={r.email || r.repName}
              role="salesman"
              sizeClass="w-10 h-10 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#141A17] dark:text-white truncate leading-tight">
                {r.repName}
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                {r.linked ? 'Linked · ' : ''}
                {r.email || 'Sales rep'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {linkedMember && (
              <button
                type="button"
                onClick={() => setManageOpen(true)}
                aria-label={`Edit profile and permissions for ${r.repName}`}
                title="Edit & permissions"
                className="min-h-[42px] min-w-[42px] rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] text-[#141A17] dark:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <Settings2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => shareOneSalesman(r)}
              aria-label={`Share report for ${r.repName}`}
              title={t('share')}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Date/Month Picker + Day/Month Toggle */}
        {renderDateAndPeriodControls()}

        {/* Salesman Hero Summary Card — Balanced 2x2 Grid */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white rounded-2xl p-5 space-y-4 shadow-lg shadow-black/25">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#2de2c4] flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Cash Handover</span>
              </p>
              <div className="mt-1 text-3xl sm:text-4xl font-num font-bold text-[#c8ff4d] leading-tight">
                {fmtSAR(r.handoverCash)}
              </div>
              <div className="mt-1 text-[11px] font-num text-slate-300">
                WH {fmtSAR(r.whSales)} ({fmt(r.whQty)}) · Shop {fmtSAR(r.shopSales)} ({fmt(r.shopQty)})
              </div>
            </div>
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/30 px-3 py-2 text-right shrink-0">
              <div className="text-[10px] font-semibold text-amber-200 flex items-center justify-end gap-1">
                <Clock className="w-3 h-3" />
                <span>{t('pending')} ({r.pendingCount})</span>
              </div>
              <div className="mt-0.5 text-sm sm:text-base font-num font-bold text-amber-300">
                {fmtSAR(r.pendingAmt)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
              <div className="text-[11px] text-slate-300">{t('sales')} ({r.saleBills.length})</div>
              <div className="mt-0.5 font-num font-bold text-sm sm:text-base text-white">
                {fmtSAR(r.salesAmt)}
              </div>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
              <div className="text-[11px] text-slate-300">{t('cash_paid')} ({r.cashCount})</div>
              <div className="mt-0.5 font-num font-bold text-sm sm:text-base text-[#c8ff4d]">
                {fmtSAR(r.cashPaid)}
              </div>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
              <div className="text-[11px] text-slate-300">{t('transfer')} ({r.transferCount})</div>
              <div className="mt-0.5 font-num font-bold text-sm sm:text-base text-[#2de2c4]">
                {fmtSAR(r.transferPaid)}
              </div>
            </div>
            <div className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-3">
              <div className="text-[11px] text-rose-200">{t('expenses')} ({r.expenses.length})</div>
              <div className="mt-0.5 font-num font-bold text-sm sm:text-base text-rose-300">
                {fmtSAR(r.expTotal)}
              </div>
            </div>
          </div>

          {(() => {
            const ts = getTargetStats(r);
            if (ts.targetQty <= 0 && !linkedMember) return null;
            return (
              <div className="pt-2.5 border-t border-white/10 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <Target className="w-3.5 h-3.5 text-[#c8ff4d] shrink-0" />
                    <span>Monthly Qty Target ({monthKey})</span>
                  </span>
                  {ts.targetQty > 0 ? (
                    <span className="font-num font-bold text-[#c8ff4d]">
                      {fmt(ts.monthTotal)} / {fmt(ts.targetQty)} Qty ({ts.rawPct}%)
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setManageOpen(true)}
                      className="text-[11px] font-bold text-[#c8ff4d] underline cursor-pointer"
                    >
                      Set Target
                    </button>
                  )}
                </div>
                {ts.targetQty > 0 && (
                  <>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#2de2c4] to-[#c8ff4d] transition-all"
                        style={{ width: `${ts.pct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] font-num text-slate-300">
                      <span>
                        Month: WH {fmt(ts.monthWh)} · Shop {fmt(ts.monthShop)} · Rem {fmt(ts.remainingQty)}
                      </span>
                      <span>
                        Day ({date.slice(5)}): <strong className="text-white">{fmt(ts.dayTotal)} Qty</strong> (WH {fmt(ts.dayWh)} · Shop {fmt(ts.dayShop)})
                      </span>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] font-num text-slate-300">
            <span>
              Qty Sold: <strong className="text-white">{fmt(r.qtySold)}</strong>
            </span>
            <span>
              Returns: <strong className="text-violet-300">{fmt(r.retTray)}T · {fmt(r.retCarton)}C</strong>
            </span>
            <span>
              Other: <strong className="text-amber-300">{r.otherBills.length}</strong>
            </span>
          </div>
        </section>

        {/* Shift Attendance Control (Admin can start/end shift if salesman forgot) */}
        {(() => {
          const emailLower = (r.email || '').trim().toLowerCase();
          const repLower = (r.repName || '').trim().toLowerCase();
          const dayShifts = attendance
            .filter((a) => {
              if (a.d !== date) return false;
              const aEmail = (a.email || '').trim().toLowerCase();
              const aRep = (a.rep || '').trim().toLowerCase();
              if (emailLower && aEmail === emailLower) return true;
              return Boolean(repLower) && aRep === repLower;
            })
            .sort((a, b) => (b.checkInAtMs || 0) - (a.checkInAtMs || 0));
          const activeShift = dayShifts.find((a) => !a.checkOutAtMs) || null;
          const latestShift = activeShift || dayShifts[0] || null;
          const fmtShiftTime = (ms?: number) =>
            ms
              ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : '';
          const shiftDur =
            latestShift?.checkInAtMs && latestShift?.checkOutAtMs
              ? (() => {
                  const mins = Math.max(
                    1,
                    Math.round((latestShift.checkOutAtMs - latestShift.checkInAtMs) / 60000)
                  );
                  const h = Math.floor(mins / 60);
                  const m = mins % 60;
                  return h > 0 ? `${h}h ${m}m` : `${m}m`;
                })()
              : '';

          return (
            <section className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    activeShift
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-[#eef4f1] text-slate-500 dark:bg-[#1c2420] dark:text-slate-400'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-[#141A17] dark:text-white">
                      Shift ({date})
                    </span>
                    {activeShift ? (
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        On Duty
                      </span>
                    ) : latestShift?.checkOutAtMs ? (
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                        Done{shiftDur ? ` · ${shiftDur}` : ''}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-num truncate">
                    {!r.email
                      ? 'Link salesman email in Staff Setup to start shifts'
                      : activeShift
                      ? `In ${fmtShiftTime(activeShift.checkInAtMs)}${activeShift.note ? ` · ${activeShift.note}` : ''}`
                      : latestShift?.checkOutAtMs
                      ? `In ${fmtShiftTime(latestShift.checkInAtMs)} · Out ${fmtShiftTime(latestShift.checkOutAtMs)}`
                      : 'Shift not started yet'}
                  </p>
                </div>
              </div>

              {!r.email ? (
                <button
                  type="button"
                  onClick={onGoStaffSetup}
                  className="min-h-[38px] px-3.5 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-[#0e7562] dark:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] shrink-0"
                >
                  Staff Setup
                </button>
              ) : activeShift && activeShift.id && onEndShift ? (
                <button
                  type="button"
                  disabled={busyShift}
                  onClick={async () => {
                    if (!activeShift.id) return;
                    setBusyShift(true);
                    try {
                      await onEndShift(activeShift.id, r.repName || r.displayName);
                    } finally {
                      setBusyShift(false);
                    }
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{busyShift ? 'Ending…' : 'End Shift'}</span>
                </button>
              ) : onStartShift ? (
                <button
                  type="button"
                  disabled={busyShift}
                  onClick={async () => {
                    setBusyShift(true);
                    try {
                      await onStartShift(r.email, r.repName || r.displayName, date);
                    } finally {
                      setBusyShift(false);
                    }
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{busyShift ? 'Starting…' : 'Start Shift'}</span>
                </button>
              ) : null}
            </section>
          );
        })()}

        {/* Live Location & Active Assigned Invoices for this Salesman */}
        <SalesmanProfileLocationCard
          salesmanName={r.displayName}
          repName={r.repName}
          location={getRowLocation(r)}
          assignments={getRowAssignments(r)}
          onToggleGps={onToggleGps}
          onOpenFullMap={onOpenLiveMap}
        />

        {/* Sub-Tabs: Sales / Returns / Expenses / Other */}
        <div
          role="tablist"
          aria-label="Salesman details"
          className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
        >
          {(
            [
              { id: 'sales', label: t('sales'), count: r.saleBills.length, Icon: Package, activeClass: 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold' },
              { id: 'returns', label: t('returns'), count: r.returnBills.length, Icon: RotateCcw, activeClass: 'border-violet-600 dark:border-violet-400 text-violet-700 dark:text-violet-300 font-bold' },
              { id: 'expenses', label: t('expenses'), count: r.expenses.length, Icon: Receipt, activeClass: 'border-rose-600 dark:border-rose-400 text-rose-600 dark:text-rose-400 font-bold' },
              { id: 'other', label: 'Other', count: r.otherBills.length, Icon: Layers, activeClass: 'border-[#141A17] dark:border-white text-[#141A17] dark:text-white font-bold' },
            ] as const
          ).map(({ id, label, count, Icon, activeClass }) => {
            const active = detailTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDetailTab(id)}
                className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? activeClass
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
                <span className="font-num text-[12px] opacity-75">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Sales */}
        {detailTab === 'sales' && (
          <section className="space-y-3">
            {/* Flush underline status filter */}
            <div
              role="tablist"
              aria-label="Filter salesman sales"
              className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
            >
              {(
                [
                  { id: 'all', label: t('all'), count: r.saleBills.length },
                  { id: 'pending', label: t('pending'), count: r.pendingCount },
                  { id: 'cash', label: 'Cash', count: r.cashCount },
                  { id: 'transfer', label: t('transfer'), count: r.transferCount },
                ] as const
              ).map((st) => {
                const active = saleStatusFilter === st.id;
                const activeColor =
                  st.id === 'pending'
                    ? 'border-rose-600 dark:border-rose-400 text-rose-600 dark:text-rose-400 font-bold'
                    : st.id === 'cash'
                    ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-300 font-bold'
                    : 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold';
                return (
                  <button
                    key={st.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSaleStatusFilter(st.id)}
                    className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? activeColor
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                    }`}
                  >
                    <span>{st.label}</span>
                    <span className="font-num text-[12px] opacity-75">{st.count}</span>
                  </button>
                );
              })}
            </div>

            {hasDup && (
              <button
                type="button"
                onClick={() => setMergeOpen(true)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center justify-center gap-1.5"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>Auto-Merge Duplicates</span>
              </button>
            )}

            {r.saleBills.length >= 2 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={saleSearch}
                  onChange={(e) => setSaleSearch(e.target.value)}
                  placeholder={t('search_client')}
                  className="w-full min-h-[42px] pl-9 pr-8 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-xs text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
                {saleSearch && (
                  <button
                    type="button"
                    onClick={() => setSaleSearch('')}
                    aria-label={t('clear')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {filteredSaleBills.length === 0 ? (
              <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No sales found for {periodLabel}.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredSaleBills.map((b) => {
                  const ps = b.entry.payStatus || 'pending';
                  const billProducts = b.sheet === 'shop' ? state.shop.P : state.P;
                  const items = Object.entries(b.entry.q)
                    .filter(([, q]) => Number(q) > 0)
                    .map(([k, q]) => `${productName(billProducts, k)} ×${q}`)
                    .join(', ');
                  const isDup =
                    periodMode === 'day' &&
                    dupEntryKeys.has(`${b.sheet}__${b.entry.id || b.idx}`);
                  const paidVal =
                    ps === 'cash' || ps === 'transfer'
                      ? Number(b.entry.paidAmt) > 0
                        ? Number(b.entry.paidAmt)
                        : b.total
                      : 0;
                  const balVal =
                    ps === 'cash' || ps === 'transfer'
                      ? Math.max(0, Math.round((b.total - paidVal) * 100) / 100)
                      : 0;
                  const selectColor =
                    ps === 'cash'
                      ? 'bg-[#c8ff4d]/20 border-[#a8e328] text-[#355400] dark:text-[#c8ff4d]'
                      : ps === 'transfer'
                      ? 'bg-[#2de2c4]/15 border-[#2de2c4]/60 text-[#0e7562] dark:text-[#2de2c4]'
                      : 'bg-amber-400/15 border-amber-400/60 text-amber-800 dark:text-amber-300';

                  return (
                    <div
                      key={`${b.sheet}_${b.entry.id || b.idx}`}
                      className={`rounded-2xl bg-white dark:bg-[#141A17] border p-4 space-y-2.5 text-xs ${
                        isDup
                          ? 'border-amber-300 dark:border-amber-700/80'
                          : 'border-[#cfddd6] dark:border-[#26322c]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                b.sheet === 'shop'
                                  ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                                  : 'bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4]'
                              }`}
                            >
                              {b.sheet === 'shop' ? 'Shop' : 'WH'}
                            </span>
                            <span className="text-sm font-bold text-[#141A17] dark:text-white">
                              {b.entry.cl || ENTRY_LABEL[b.entry.t]}
                            </span>
                            {periodMode === 'month' && (
                              <span className="text-[11px] font-num text-slate-400">
                                {b.entry.d}
                              </span>
                            )}
                            {isDup && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                                Duplicate?
                              </span>
                            )}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 break-words mt-1">
                            {items}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-num font-bold text-[#141A17] dark:text-white">
                            {fmtSAR(b.total)}
                          </div>
                          <div className="text-[11px] font-num font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                            {fmt(b.qty)} qty
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#e2ece7] dark:border-[#26322c]">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <select
                            value={ps}
                            onChange={(e) => {
                              const nextPs = e.target.value as PaymentStatus;
                              onUpdatePayment(b.sheet, b.idx, {
                                payStatus: nextPs,
                                paidAmt: nextPs === 'pending' ? 0 : b.total,
                              });
                            }}
                            aria-label="Payment status"
                            className={`min-h-[34px] px-2.5 rounded-xl border text-[11px] font-bold ${selectColor}`}
                          >
                            <option value="pending">Pending</option>
                            <option value="cash">Cash Paid</option>
                            <option value="transfer">Transfer</option>
                          </select>
                          {balVal > 0.01 && (
                            <span className="px-2 py-1 rounded-lg bg-amber-400/20 text-amber-800 dark:text-amber-300 text-[10px] font-num font-bold">
                              Paid {fmt(paidVal)} · Bal {fmt(balVal)}
                            </span>
                          )}
                        </div>
                        {onEditEntry && (
                          <button
                            type="button"
                            onClick={() => onEditEntry(b.sheet, b.idx)}
                            aria-label={t('edit')}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-[#141A17] dark:text-white flex items-center gap-1 shrink-0"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{t('edit')}</span>
                          </button>
                        )}
                      </div>

                      {b.entry.payNote && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-[#f4f8f6] dark:bg-[#1a221e] rounded-lg px-2.5 py-1.5">
                          {t('note')}: {b.entry.payNote}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Tab 2: Returns */}
        {detailTab === 'returns' && (
          <section className="space-y-2.5">
            {r.returnBills.length === 0 ? (
              <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No returns found for {periodLabel}.
              </div>
            ) : (
              r.returnBills.map((b) => {
                const billProducts = b.sheet === 'shop' ? state.shop.P : state.P;
                const items = Object.entries(b.entry.q)
                  .filter(([, q]) => Number(q) > 0)
                  .map(([k, q]) => `${productName(billProducts, k)} ×${q}`)
                  .join(', ');
                return (
                  <div
                    key={`${b.sheet}_${b.entry.id || b.idx}`}
                    className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-4 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            b.sheet === 'shop'
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4]'
                          }`}
                        >
                          {b.sheet === 'shop' ? 'Shop' : 'WH'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300 text-[10px] font-bold">
                          {b.entry.retUnit === 'tray' ? 'Tray' : 'Carton'}
                        </span>
                        <span className="text-sm font-bold text-[#141A17] dark:text-white">
                          {b.entry.cl || ENTRY_LABEL[b.entry.t]}
                        </span>
                        {periodMode === 'month' && (
                          <span className="text-[11px] font-num text-slate-400">{b.entry.d}</span>
                        )}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 break-words mt-1">
                        {items}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-num font-bold text-violet-700 dark:text-violet-300">
                          {fmt(b.qty)} {b.entry.retUnit === 'tray' ? 'T' : 'C'}
                        </div>
                        {b.total > 0 && (
                          <div className="text-[11px] font-num text-slate-500 dark:text-slate-400">
                            {fmtSAR(b.total)}
                          </div>
                        )}
                      </div>
                      {onEditEntry && (
                        <button
                          type="button"
                          onClick={() => onEditEntry(b.sheet, b.idx)}
                          aria-label={t('edit')}
                          className="min-h-[34px] min-w-[34px] rounded-full bg-transparent hover:bg-[#eef4f1] dark:hover:bg-white/10 text-[#141A17] dark:text-white flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}

        {/* Tab 3: Expenses — Clean Breakdown + Well-Aligned Add Form */}
        {detailTab === 'expenses' && (
          <section className="space-y-3">
            {selectedExpenseBreakdown.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedExpenseBreakdown.map(([cat, info]) => (
                  <div
                    key={cat}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#141A17] border border-rose-200 dark:border-rose-900/50 text-xs font-bold flex items-center gap-1.5"
                  >
                    <span className="text-[#141A17] dark:text-white">{cat}</span>
                    <span className="font-num text-rose-600 dark:text-rose-400">
                      {fmtSAR(info.amt)}
                    </span>
                    <span className="text-[10px] font-num text-slate-400">({info.count})</span>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl divide-y divide-[#e2ece7] dark:divide-[#26322c]">
              {r.expenses.length === 0 ? (
                <div className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  No expenses logged for {periodLabel}.
                </div>
              ) : (
                r.expenses.map((x) => (
                  <div
                    key={x.id || `${x.d}-${x.category}-${x.amt}`}
                    className="px-4 py-3.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            x.sheet === 'shop'
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4]'
                          }`}
                        >
                          {x.sheet === 'shop' ? 'Shop' : 'WH'}
                        </span>
                        <span className="text-sm font-bold text-[#141A17] dark:text-white">
                          {x.category}
                        </span>
                        <span className="text-[11px] font-num text-slate-400">{x.d}</span>
                      </div>
                      {x.note && (
                        <div className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {x.note}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-num font-bold text-rose-600 dark:text-rose-400">
                        {fmtSAR(x.amt)}
                      </span>
                      {x.id && (
                        <button
                          type="button"
                          onClick={() => void onDeleteExpense(x.id!)}
                          aria-label="Delete expense"
                          className="min-h-[34px] min-w-[34px] rounded-full bg-transparent text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Clean Structured Add Expense Form */}
            <form
              onSubmit={(e) => void handleAdminAddExpense(r, e)}
              className="bg-white dark:bg-[#141A17] border border-rose-200 dark:border-rose-900/50 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#141A17] dark:text-white">
                  {t('add_expense')} · {r.repName}
                </span>
                <div className="flex items-center gap-4 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]">
                  {(['warehouse', 'shop'] as SheetId[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setExpSheet(s)}
                      className={`pb-1.5 pt-0.5 text-[12px] border-b-2 bg-transparent transition-colors cursor-pointer ${
                        expSheet === s
                          ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                          : 'border-transparent text-slate-500 dark:text-slate-400 font-medium'
                      }`}
                    >
                      {s === 'shop' ? 'Shop' : 'WH'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SALESMAN_EXPENSE_CATEGORIES.map((c) => {
                  const active = expCategory === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setExpCategory(c)}
                      className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-bold border transition-colors ${
                        active
                          ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                          : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DateInputField
                  value={expDate}
                  onChange={(d) => d && setExpDate(d)}
                  ariaLabel="Expense date"
                />
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  required
                  value={expAmt}
                  onChange={(e) => setExpAmt(e.target.value)}
                  placeholder={t('amount_sar')}
                  className="min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-bold text-[#141A17] dark:text-white placeholder:font-normal placeholder:text-slate-400"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  placeholder={t('note_optional')}
                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={savingExp}
                  className="min-h-[44px] px-5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>{savingExp ? t('saving') : t('add')}</span>
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Tab 4: Other Details (Loose / Broken) */}
        {detailTab === 'other' && (
          <section className="space-y-2.5">
            {r.otherBills.length === 0 ? (
              <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No loose or broken entries for {periodLabel}.
              </div>
            ) : (
              r.otherBills.map((b) => {
                const billProducts = b.sheet === 'shop' ? state.shop.P : state.P;
                const items = Object.entries(b.entry.q)
                  .filter(([, q]) => Number(q) > 0)
                  .map(([k, q]) => `${productName(billProducts, k)} ×${q}`)
                  .join(', ');
                return (
                  <div
                    key={`${b.sheet}_${b.entry.id || b.idx}`}
                    className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-4 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            b.sheet === 'shop'
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4]'
                          }`}
                        >
                          {b.sheet === 'shop' ? 'Shop' : 'WH'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                          {ENTRY_LABEL[b.entry.t]}
                        </span>
                        <span className="text-sm font-bold text-[#141A17] dark:text-white">
                          {b.entry.cl || ENTRY_LABEL[b.entry.t]}
                        </span>
                        <span className="text-[11px] font-num text-slate-400">{b.entry.d}</span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 break-words mt-1">
                        {items}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-num font-bold text-[#141A17] dark:text-white">
                        {fmt(b.qty)} qty
                      </span>
                      {onEditEntry && (
                        <button
                          type="button"
                          onClick={() => onEditEntry(b.sheet, b.idx)}
                          aria-label={t('edit')}
                          className="min-h-[34px] min-w-[34px] rounded-full bg-transparent hover:bg-[#eef4f1] dark:hover:bg-white/10 text-[#141A17] dark:text-white flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}

        <DuplicateMergeModal
          open={mergeOpen}
          groups={duplicateGroups}
          state={state}
          currentUid={currentUid}
          onClose={() => setMergeOpen(false)}
          onMergeGroup={onMergeGroup}
          onMergeAllExact={() => onMergeAllExact(duplicateGroups.filter((g) => g.kind === 'exact'))}
        />

        {linkedMember && (
          <StaffDetailModal
            open={manageOpen}
            email={linkedMember.email}
            member={linkedMember}
            avatarMap={avatarMap}
            state={state}
            salesmanTargets={salesmanTargets}
            defaultMonth={monthKey}
            onClose={() => setManageOpen(false)}
            onUploadAvatar={onUploadAvatar}
            onDeleteAvatar={onDeleteAvatar}
            onToggleSalesmanPage={onToggleSalesmanPage}
            onSaveSalesmanTarget={onSaveSalesmanTarget}
            onUpdateStaff={onUpdateStaff}
            onRemoveStaff={onRemoveStaff}
            onToast={onToast}
          />
        )}
      </div>
    );
  }

  // =========================================================
  // ALL SALESMEN OVERVIEW LIST
  // =========================================================
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2.5">
        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
          {assignedCount} linked · {periodLabel}
        </p>

        <div className="flex items-center gap-1.5 shrink-0">
          {periodMode === 'day' && (
            <button
              type="button"
              onClick={() => setMergeOpen(true)}
              aria-label="Check duplicates"
              title="Check duplicates"
              className="min-h-[42px] min-w-[42px] rounded-full bg-transparent text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center hover:bg-[#e2ece7]/80 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <GitMerge className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onGoStaffSetup}
            className="min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-[#141A17] dark:text-white flex items-center gap-1.5"
          >
            <UserCheck className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d]" />
            <span className="hidden sm:inline">{t('assign')}</span>
          </button>
          <button
            type="button"
            onClick={shareAllSummary}
            aria-label="Share all"
            title={t('share')}
            className="min-h-[42px] min-w-[42px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] flex items-center justify-center transition-colors"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Duplicate Detection Banner */}
      {periodMode === 'day' && duplicateGroups.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 min-w-0">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <strong>
                {duplicateGroups.length} duplicate{' '}
                {duplicateGroups.length === 1 ? 'group' : 'groups'} on {date}
              </strong>
              <div className="text-[11px] opacity-90">
                Auto-merge to avoid double-counting.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMergeOpen(true)}
            className="min-h-[36px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0a0c0a] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>Review &amp; Merge</span>
          </button>
        </div>
      )}

      {/* Date/Month Picker + Day/Month Toggle */}
      {renderDateAndPeriodControls()}

      {/* Combined Hero Card — Balanced 2x2 Grid */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white rounded-2xl p-5 space-y-4 shadow-lg shadow-black/25">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#2de2c4] flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Net Cash to Collect</span>
            </p>
            <div className="mt-1 text-3xl sm:text-4xl font-num font-bold text-[#c8ff4d] leading-tight">
              {fmtSAR(totals.handoverCash)}
            </div>
            {(totals.whSales > 0 || totals.shopSales > 0) && (
              <div className="mt-1 text-[11px] font-num text-slate-300">
                WH {fmtSAR(totals.whSales)} · Shop {fmtSAR(totals.shopSales)}
              </div>
            )}
          </div>
          <div className="rounded-2xl bg-amber-500/15 border border-amber-400/30 px-3 py-2 text-right shrink-0">
            <div className="text-[10px] font-semibold text-amber-200 flex items-center justify-end gap-1">
              <Clock className="w-3 h-3" />
              <span>{t('pending')} ({totals.pendingCount})</span>
            </div>
            <div className="mt-0.5 text-sm sm:text-base font-num font-bold text-amber-300">
              {fmtSAR(totals.pendingAmt)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
            <div className="text-[11px] text-slate-300">{t('sales')} ({totals.saleCount})</div>
            <div className="mt-0.5 font-num font-bold text-sm sm:text-base text-white">
              {fmtSAR(totals.salesAmt)}
            </div>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
            <div className="text-[11px] text-slate-300">{t('cash_paid')} ({totals.cashCount})</div>
            <div className="mt-0.5 font-num font-bold text-sm sm:text-base text-[#c8ff4d]">
              {fmtSAR(totals.cashPaid)}
            </div>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
            <div className="text-[11px] text-slate-300">{t('transfer')} ({totals.transferCount})</div>
            <div className="mt-0.5 font-num font-bold text-sm sm:text-base text-[#2de2c4]">
              {fmtSAR(totals.transferPaid)}
            </div>
          </div>
          <div className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-3">
            <div className="text-[11px] text-rose-200">{t('expenses')} ({totals.expCount})</div>
            <div className="mt-0.5 font-num font-bold text-sm sm:text-base text-rose-300">
              {fmtSAR(totals.expTotal)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] font-num text-slate-300">
          <span>
            Qty Sold: <strong className="text-white">{fmt(totals.qtySold)}</strong>
          </span>
          <span>
            Returns: <strong className="text-violet-300">{fmt(totals.retTray)}T · {fmt(totals.retCarton)}C</strong>
          </span>
          <span>
            Other: <strong className="text-amber-300">{totals.otherCount}</strong>
          </span>
        </div>
      </section>

      {/* Per-Salesman Clickable Cards — Zero Orphan Grid Cells */}
      <div className="space-y-3">
        {rows.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-6 text-center space-y-2.5">
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              No salesman sales or expenses for {periodLabel}.
            </p>
            <button
              type="button"
              onClick={onGoStaffSetup}
              className="min-h-[40px] px-4 rounded-xl bg-[#c8ff4d] text-[#0a0c0a] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <UserCheck className="w-4 h-4" />
              <span>Assign Salesman Login</span>
            </button>
          </div>
        ) : (
          rows.map((r) => {
            const avatarSrc = r.email ? avatarMap[r.email] : undefined;
            const hasDup =
              periodMode === 'day' &&
              [...r.saleBills, ...r.returnBills, ...r.otherBills].some((b) =>
                dupEntryKeys.has(`${b.sheet}__${b.entry.id || b.idx}`)
              );
            return (
              <div
                key={r.key}
                role="button"
                tabIndex={0}
                onClick={() => openSalesmanDetail(r)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openSalesmanDetail(r);
                  }
                }}
                className={`bg-white dark:bg-[#141A17] border rounded-2xl p-4 space-y-3 cursor-pointer hover:border-[#2de2c4]/70 dark:hover:border-[#c8ff4d]/60 active:scale-[0.995] transition-all ${
                  hasDup
                    ? 'border-amber-300 dark:border-amber-700/80'
                    : 'border-[#cfddd6] dark:border-[#26322c]'
                }`}
              >
                {/* Row 1: Identity + Handover Highlight + Share */}
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProfileAvatar
                      src={avatarSrc}
                      name={r.displayName}
                      email={r.email || r.repName}
                      role="salesman"
                      sizeClass="w-10 h-10 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm sm:text-base font-bold text-[#141A17] dark:text-white truncate">
                          {r.repName}
                        </span>
                        {r.whQty > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4] text-[10px] font-bold">
                            WH {fmt(r.whQty)}
                          </span>
                        )}
                        {r.shopQty > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 text-[10px] font-bold">
                            Shop {fmt(r.shopQty)}
                          </span>
                        )}
                        {hasDup && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                            Dup
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          Handover:{' '}
                          <strong className="font-num text-[#0e7562] dark:text-[#c8ff4d]">
                            {fmtSAR(r.handoverCash)}
                          </strong>
                          {r.qtySold > 0 ? ` · ${fmt(r.qtySold)} qty` : ''}
                        </span>
                        {(() => {
                          const rowLoc = getRowLocation(r);
                          const rowAssign = getRowAssignments(r);
                          const enRoute = rowAssign.find((a) => a.status === 'en_route');
                          if (enRoute) {
                            return (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                                <Truck className="w-3 h-3" />
                                On the Way · {enRoute.invoiceNo}
                              </span>
                            );
                          }
                          if (rowLoc) {
                            return (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                                <MapPin className="w-3 h-3" />
                                {formatRelativeTime(rowLoc.updatedAtMs)}
                              </span>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        shareOneSalesman(r);
                      }}
                      aria-label={`Share report for ${r.repName}`}
                      title={t('share')}
                      className="min-h-[36px] min-w-[36px] rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center hover:bg-[#d2f5eb] dark:hover:bg-[#1d3a2c]"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180 shrink-0" />
                  </div>
                </div>

                {/* Row 2: Balanced 2x2 / 4-across metric tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="rounded-xl bg-[#f4f8f6] dark:bg-[#1a221e] px-3 py-2">
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      {t('sales')} ({r.saleBills.length})
                    </div>
                    <div className="font-num font-bold text-xs sm:text-sm text-[#141A17] dark:text-white">
                      {fmtSAR(r.salesAmt)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f4f8f6] dark:bg-[#1a221e] px-3 py-2">
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Cash ({r.cashCount})
                    </div>
                    <div className="font-num font-bold text-xs sm:text-sm text-[#0e7562] dark:text-[#c8ff4d]">
                      {fmtSAR(r.cashPaid)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f4f8f6] dark:bg-[#1a221e] px-3 py-2">
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      {t('transfer')} ({r.transferCount})
                    </div>
                    <div className="font-num font-bold text-xs sm:text-sm text-[#0e7562] dark:text-[#2de2c4]">
                      {fmtSAR(r.transferPaid)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-rose-50/80 dark:bg-rose-950/35 px-3 py-2">
                    <div className="text-[10px] font-medium text-rose-700/80 dark:text-rose-300/80">
                      {t('expenses')} ({r.expenses.length})
                    </div>
                    <div className="font-num font-bold text-xs sm:text-sm text-rose-600 dark:text-rose-400">
                      {fmtSAR(r.expTotal)}
                    </div>
                  </div>
                </div>

                {(() => {
                  const ts = getTargetStats(r);
                  if (ts.targetQty <= 0) return null;
                  return (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                          <Target className="w-3 h-3 text-[#0e7562] dark:text-[#c8ff4d]" />
                          <span>Qty Target ({monthKey})</span>
                        </span>
                        <span className="font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                          {fmt(ts.monthTotal)} / {fmt(ts.targetQty)} Qty ({ts.rawPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#e2ece7] dark:bg-[#24302a] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0e7562] to-[#c8ff4d] transition-all"
                          style={{ width: `${ts.pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Row 3: Compact Secondary Footer (only relevant counts) */}
                {(r.pendingCount > 0 || r.returnBills.length > 0 || r.otherBills.length > 0) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-[#e2ece7] dark:border-[#26322c] text-[11px] font-num">
                    {r.pendingCount > 0 && (
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        Pending {r.pendingCount} ({fmtSAR(r.pendingAmt)})
                      </span>
                    )}
                    {r.returnBills.length > 0 && (
                      <span className="font-semibold text-violet-700 dark:text-violet-300">
                        Returns {fmt(r.retTray)}T · {fmt(r.retCarton)}C
                      </span>
                    )}
                    {r.otherBills.length > 0 && (
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Other {r.otherBills.length}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <DuplicateMergeModal
        open={mergeOpen}
        groups={duplicateGroups}
        state={state}
        currentUid={currentUid}
        onClose={() => setMergeOpen(false)}
        onMergeGroup={onMergeGroup}
        onMergeAllExact={() => onMergeAllExact(duplicateGroups.filter((g) => g.kind === 'exact'))}
      />
    </div>
  );
};
