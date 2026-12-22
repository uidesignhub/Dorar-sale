import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GitMerge,
  Plus,
  Share2,
  Trash2,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  ENTRY_LABEL,
  calcEntryTotal,
  fmt,
  fmtSAR,
  productName,
  sumQty,
  todayISO,
} from '../data/seed';
import { DuplicateGroup, findDayDuplicateGroups } from '../lib/duplicateMerge';
import { shareTextSummary } from '../lib/shareSummary';
import { SALESMAN_EXPENSE_CATEGORIES, normalizeEmail } from '../lib/validation';
import {
  Entry,
  PaymentStatus,
  SalesmanExpenseCategory,
  SalesmanExpenseItem,
  SheetId,
  StaffMember,
  WarehouseState,
} from '../types/warehouse';
import { DuplicateMergeModal } from './DuplicateMergeModal';
import { ProfileAvatar } from './ProfileAvatar';
import { useI18n } from '../lib/i18n';

interface AdminSalesmenViewProps {
  state: WarehouseState;
  staffList: StaffMember[];
  avatarMap: Record<string, string>;
  salesmanExpenses: SalesmanExpenseItem[];
  date: string;
  currentUid?: string;
  onDateChange: (d: string) => void;
  onBack: () => void;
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
  onToast: (msg: string) => void;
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
  cashPaid: number;
  cashCount: number;
  transferPaid: number;
  transferCount: number;
  pendingAmt: number;
  pendingCount: number;
  expTotal: number;
  handoverCash: number;
  bills: { sheet: SheetId; idx: number; entry: Entry; total: number; qty: number }[];
  expenses: SalesmanExpenseItem[];
}

function shiftISO(iso: string, days: number): string {
  const dt = new Date(`${iso}T12:00:00`);
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export const AdminSalesmenView: React.FC<AdminSalesmenViewProps> = ({
  state,
  staffList,
  avatarMap,
  salesmanExpenses,
  date,
  currentUid,
  onDateChange,
  onBack,
  onUpdatePayment,
  onAddExpense,
  onDeleteExpense,
  onMergeGroup,
  onMergeAllExact,
  onGoStaffSetup,
  onToast,
}) => {
  const { t } = useI18n();
  const [sheetFilter, setSheetFilter] = useState<'all' | SheetId>('all');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [expCategory, setExpCategory] = useState<SalesmanExpenseCategory>('Vehicle Work');
  const [expSheet, setExpSheet] = useState<SheetId>('warehouse');
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');
  const [savingExp, setSavingExp] = useState(false);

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
      // Unified per-salesman row across WH & Shop when viewing All
      const key =
        sheetFilter === 'all'
          ? repName.toLowerCase()
          : `${sheetHint}__${repName.toLowerCase()}`;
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
          cashPaid: 0,
          cashCount: 0,
          transferPaid: 0,
          transferCount: 0,
          pendingAmt: 0,
          pendingCount: 0,
          expTotal: 0,
          handoverCash: 0,
          bills: [],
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

    // 1. Always include all assigned salesman logins
    for (const member of staffList) {
      if (member.role !== 'salesman') continue;
      const sh: SheetId = member.assignedSheet === 'shop' ? 'shop' : 'warehouse';
      if (sheetFilter !== 'all' && sheetFilter !== sh) continue;
      if (member.repName?.trim()) {
        ensureRow(member.repName.trim(), sh, member);
      }
    }

    // 2. Fold in all entries for the selected date from WH and/or Shop
    const processSheet = (sh: SheetId) => {
      if (sheetFilter !== 'all' && sheetFilter !== sh) return;
      const sheetData = sh === 'shop' ? state.shop : state;
      sheetData.E.forEach((entry, idx) => {
        if (entry.d !== date) return;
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
            : 0;
        row.bills.push({ sheet: sh, idx, entry, total, qty });
        if (entry.t === 'ret') {
          row.retQty += qty;
          if (entry.retUnit === 'tray') row.retTray += qty;
          else if (entry.retUnit === 'carton') row.retCarton += qty;
          return;
        }
        if (entry.t !== 'sale') return;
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

    // 3. Fold in salesman expenses for the selected date
    for (const exp of salesmanExpenses) {
      if (exp.d !== date) continue;
      if (sheetFilter !== 'all' && sheetFilter !== exp.sheet) continue;
      const linkedStaff = staffList.find(
        (m) => normalizeEmail(m.email) === normalizeEmail(exp.email)
      );
      const row = ensureRow(exp.rep, exp.sheet, linkedStaff);
      row.expenses.push(exp);
      row.expTotal += Number(exp.amt) || 0;
      if (!row.email && exp.email) row.email = normalizeEmail(exp.email);
    }

    return Array.from(map.values())
      .map((r) => ({
        ...r,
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
  }, [staffList, state, salesmanExpenses, date, sheetFilter]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        salesAmt: Math.round((acc.salesAmt + r.salesAmt) * 100) / 100,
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
        expTotal: Math.round((acc.expTotal + r.expTotal) * 100) / 100,
        handoverCash: Math.round((acc.handoverCash + r.handoverCash) * 100) / 100,
      }),
      {
        salesAmt: 0,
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
        expTotal: 0,
        handoverCash: 0,
      }
    );
  }, [rows]);

  const assignedCount = staffList.filter((m) => m.role === 'salesman').length;

  const shareAllSummary = () => {
    const lines = [
      `📊 Dorar Salesmen Daily Report (${date})`,
      `Filter: ${sheetFilter === 'all' ? 'All (WH + Shop)' : sheetFilter === 'shop' ? 'Shop' : 'Warehouse'}`,
      `────────────────`,
      `Total Sales: ${fmtSAR(totals.salesAmt)}`,
      sheetFilter === 'all'
        ? `  • WH: ${fmtSAR(totals.whSales)} | Shop: ${fmtSAR(totals.shopSales)}`
        : '',
      `Total Qty: ${fmt(totals.qtySold)}`,
      `Cash Paid: ${fmtSAR(totals.cashPaid)} (${totals.cashCount})`,
      `Transfer: ${fmtSAR(totals.transferPaid)} (${totals.transferCount})`,
      `Pending: ${fmtSAR(totals.pendingAmt)} (${totals.pendingCount})`,
      `Returns: ${fmt(totals.retTray)} Tray · ${fmt(totals.retCarton)} Carton`,
      `Expenses: ${fmtSAR(totals.expTotal)}`,
      `Net Cash Handover: ${fmtSAR(totals.handoverCash)}`,
      '',
    ].filter(Boolean);
    rows.forEach((r) => {
      const split =
        sheetFilter === 'all' && (r.whQty > 0 || r.shopQty > 0)
          ? ` [WH:${fmt(r.whQty)}/SH:${fmt(r.shopQty)}]`
          : '';
      lines.push(
        `• ${r.repName}${split}: Sales ${fmtSAR(r.salesAmt)} | Qty ${fmt(r.qtySold)} | Cash ${fmtSAR(r.cashPaid)} (${r.cashCount}) | Tr ${r.transferCount} | Pend ${r.pendingCount} | Exp ${fmtSAR(r.expTotal)} | Handover ${fmtSAR(r.handoverCash)}`
      );
    });
    void shareTextSummary('Salesmen Daily Summary', lines.join('\n'), onToast);
  };

  const shareOneSalesman = (r: SalesmanRowSummary) => {
    const retStr =
      r.retTray > 0 || r.retCarton > 0
        ? `${fmt(r.retTray)} Tray · ${fmt(r.retCarton)} Carton`
        : r.retQty > 0
        ? `${fmt(r.retQty)}`
        : '0';
    const lines = [
      `📋 ${r.repName} — Daily Report (${date})`,
      sheetFilter === 'all'
        ? `Sources: WH ${fmtSAR(r.whSales)} (${fmt(r.whQty)} qty) · Shop ${fmtSAR(r.shopSales)} (${fmt(r.shopQty)} qty)`
        : `Source: ${sheetFilter === 'shop' ? 'Shop' : 'Warehouse'}`,
      `────────────────`,
      `Sales: ${fmtSAR(r.salesAmt)}`,
      `Qty Sold: ${fmt(r.qtySold)}`,
      `Returns: ${retStr}`,
      `Cash Paid: ${fmtSAR(r.cashPaid)} (${r.cashCount})`,
      `Transfer: ${fmtSAR(r.transferPaid)} (${r.transferCount})`,
      `Pending: ${fmtSAR(r.pendingAmt)} (${r.pendingCount})`,
      `Expenses: ${fmtSAR(r.expTotal)}`,
      `💵 Cash to Handover: ${fmtSAR(r.handoverCash)}`,
    ];
    void shareTextSummary(`${r.repName} Daily Report`, lines.join('\n'), onToast);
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
    setSavingExp(true);
    try {
      await onAddExpense({
        d: date,
        rep: row.repName,
        email: targetEmail,
        sheet: sheetFilter === 'all' ? expSheet : sheetFilter,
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Accounts Hub"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate">
              {t('salesmen_daily')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t('salesmen_daily_desc')} · {assignedCount}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGoStaffSetup}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-[#141A17] dark:text-white flex items-center gap-1.5"
          >
            <UserCheck className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d]" />
            <span>{t('assign')}</span>
          </button>
          <button
            type="button"
            onClick={shareAllSummary}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold flex items-center gap-1.5"
          >
            <Share2 className="w-4 h-4" />
            <span>Share All</span>
          </button>
        </div>
      </div>

      {/* Duplicate Detection & Auto-Merge Banner */}
      {duplicateGroups.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 min-w-0">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <strong>
                {duplicateGroups.length} duplicate/overlap{' '}
                {duplicateGroups.length === 1 ? 'group' : 'groups'} detected on {date}
              </strong>
              <div className="text-[11px] opacity-90">
                Review &amp; auto-merge so staff and salesman entries are not counted twice.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMergeOpen(true)}
            className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0a0c0a] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>Review &amp; Merge</span>
          </button>
        </div>
      )}

      {/* Date & Sheet Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-1.5 flex items-center gap-1">
          <button
            type="button"
            onClick={() => onDateChange(shiftISO(date, -1))}
            aria-label="Previous day"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            aria-label="Select date"
            className="min-h-[38px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-sm font-num font-bold text-[#141A17] dark:text-white"
          />
          <button
            type="button"
            onClick={() => onDateChange(shiftISO(date, 1))}
            aria-label="Next day"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {date !== todayISO() && (
            <button
              type="button"
              onClick={() => onDateChange(todayISO())}
              className="min-h-[38px] px-2.5 rounded-xl text-xs font-bold text-[#0e7562] dark:text-[#2de2c4]"
            >
              Today
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {duplicateGroups.length === 0 && (
            <button
              type="button"
              onClick={() => setMergeOpen(true)}
              className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5"
            >
              <GitMerge className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#2de2c4]" />
              <span>Check Duplicates</span>
            </button>
          )}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#e2ece7] dark:bg-[#1c2420]">
            {(['all', 'warehouse', 'shop'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSheetFilter(s)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-bold transition-all ${
                  sheetFilter === s
                    ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {s === 'all' ? 'All' : s === 'warehouse' ? 'WH' : 'Shop'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Combined Hero Card */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white rounded-[28px] p-5 space-y-3 shadow-lg shadow-black/25">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#2de2c4] flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" />
              <span>Total Net Cash to Collect</span>
            </p>
            <div className="mt-1 text-3xl font-num font-bold text-[#c8ff4d]">
              {fmtSAR(totals.handoverCash)}
            </div>
            {sheetFilter === 'all' && (totals.whSales > 0 || totals.shopSales > 0) && (
              <div className="mt-1 text-[11px] font-num text-slate-300">
                WH: <strong className="text-[#2de2c4]">{fmtSAR(totals.whSales)}</strong> · Shop:{' '}
                <strong className="text-sky-300">{fmtSAR(totals.shopSales)}</strong>
              </div>
            )}
          </div>
          <div className="text-right">
            <div className="text-[11px] text-slate-400">
              Total Pending ({totals.pendingCount})
            </div>
            <div className="text-lg font-num font-bold text-amber-300">
              {fmtSAR(totals.pendingAmt)}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-white/10 text-xs">
          <div>
            <div className="text-slate-400">Sales</div>
            <div className="font-num font-bold text-sm">{fmtSAR(totals.salesAmt)}</div>
          </div>
          <div>
            <div className="text-slate-400">Qty Sold</div>
            <div className="font-num font-bold text-sm">{fmt(totals.qtySold)}</div>
          </div>
          <div>
            <div className="text-slate-400">Cash ({totals.cashCount})</div>
            <div className="font-num font-bold text-sm text-[#c8ff4d]">{fmtSAR(totals.cashPaid)}</div>
          </div>
          <div>
            <div className="text-slate-400">Transfer ({totals.transferCount})</div>
            <div className="font-num font-bold text-sm text-[#2de2c4]">{fmtSAR(totals.transferPaid)}</div>
          </div>
          <div>
            <div className="text-slate-400">Returns</div>
            <div className="font-num font-bold text-sm text-violet-300">
              {fmt(totals.retTray)}T · {fmt(totals.retCarton)}C
            </div>
          </div>
          <div>
            <div className="text-slate-400">Expenses</div>
            <div className="font-num font-bold text-sm text-rose-300">{fmtSAR(totals.expTotal)}</div>
          </div>
        </div>
      </section>

      {/* Per-Salesman List */}
      <div className="space-y-3">
        {rows.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              No salesman sales or expenses for {date}.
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
            const expanded = expandedKey === r.key;
            const avatarSrc = r.email ? avatarMap[r.email] : undefined;
            const hasDup = r.bills.some((b) => dupEntryKeys.has(`${b.sheet}__${b.entry.id || b.idx}`));
            return (
              <section
                key={r.key}
                className={`bg-white dark:bg-[#141A17] border rounded-2xl overflow-hidden ${
                  hasDup
                    ? 'border-amber-300 dark:border-amber-700/80'
                    : 'border-[#cfddd6] dark:border-[#26322c]'
                }`}
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <ProfileAvatar
                        src={avatarSrc}
                        name={r.displayName}
                        email={r.email || r.repName}
                        role="salesman"
                        sizeClass="w-11 h-11"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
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
                              Duplicate
                            </span>
                          )}
                          {r.linked && (
                            <span className="text-[10px] font-semibold text-slate-400">
                              Login linked
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {r.email || 'Sales rep entry'}
                          {sheetFilter === 'all' && (r.whSales > 0 || r.shopSales > 0)
                            ? ` · WH ${fmtSAR(r.whSales)} / Shop ${fmtSAR(r.shopSales)}`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => shareOneSalesman(r)}
                        aria-label={`Share report for ${r.repName}`}
                        className="min-h-[38px] min-w-[38px] rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedKey(expanded ? null : r.key)}
                        aria-label={expanded ? 'Collapse details' : 'Expand details'}
                        className="min-h-[38px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1"
                      >
                        <span>Details</span>
                        {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-7 gap-2 pt-2 border-t border-[#e2ece7] dark:border-[#26322c] text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Sales</div>
                      <div className="font-num font-bold text-[#141A17] dark:text-white">
                        {fmtSAR(r.salesAmt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Qty</div>
                      <div className="font-num font-bold text-[#141A17] dark:text-white">
                        {fmt(r.qtySold)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Cash ({r.cashCount})
                      </div>
                      <div className="font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                        {fmtSAR(r.cashPaid)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tr ({r.transferCount})
                      </div>
                      <div className="font-num font-bold text-[#0e7562] dark:text-[#2de2c4]">
                        {fmtSAR(r.transferPaid)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Returns
                      </div>
                      <div className="font-num font-bold text-violet-700 dark:text-violet-300">
                        {fmt(r.retTray)}T · {fmt(r.retCarton)}C
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Expenses</div>
                      <div className="font-num font-bold text-rose-600 dark:text-rose-400">
                        {fmtSAR(r.expTotal)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] px-2 py-1">
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Handover
                      </div>
                      <div className="font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                        {fmtSAR(r.handoverCash)}
                      </div>
                    </div>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-[#e2ece7] dark:border-[#26322c] bg-[#f6faf8] dark:bg-[#0f1512] p-4 space-y-4">
                    {/* Bills */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                          Bills ({r.bills.length}) · Pending {fmtSAR(r.pendingAmt)}
                        </div>
                        {hasDup && (
                          <button
                            type="button"
                            onClick={() => setMergeOpen(true)}
                            className="text-[11px] font-bold text-amber-700 dark:text-amber-300 underline flex items-center gap-1"
                          >
                            <GitMerge className="w-3 h-3" />
                            <span>Auto-Merge</span>
                          </button>
                        )}
                      </div>
                      {r.bills.length === 0 ? (
                        <div className="text-xs text-slate-400">No bills on {date}.</div>
                      ) : (
                        <div className="space-y-2">
                          {r.bills.map((b) => {
                            const ps = b.entry.payStatus || 'pending';
                            const billProducts = b.sheet === 'shop' ? state.shop.P : state.P;
                            const items = Object.entries(b.entry.q)
                              .filter(([, q]) => Number(q) > 0)
                              .map(([k, q]) => `${productName(billProducts, k)} ×${q}`)
                              .join(', ');
                            const isDup = dupEntryKeys.has(`${b.sheet}__${b.entry.id || b.idx}`);
                            return (
                              <div
                                key={`${b.sheet}_${b.entry.id || b.idx}`}
                                className={`rounded-xl bg-white dark:bg-[#141A17] border p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                                  isDup
                                    ? 'border-amber-300 dark:border-amber-700/80'
                                    : 'border-[#e2ece7] dark:border-[#26322c]'
                                }`}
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
                                    <span className="font-bold text-[#141A17] dark:text-white">
                                      {b.entry.cl || ENTRY_LABEL[b.entry.t]}
                                    </span>
                                    <span className="font-normal text-slate-400">
                                      · Qty {fmt(b.qty)}
                                      {b.entry.t === 'ret' && b.entry.retUnit
                                        ? ` ${b.entry.retUnit === 'tray' ? 'Tray' : 'Carton'}`
                                        : ''}
                                    </span>
                                    {isDup && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                                        Duplicate?
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-slate-500 dark:text-slate-400 break-words mt-0.5">
                                    {items}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {b.entry.t === 'ret' && Number(b.entry.amt) > 0 && (
                                    <span className="font-num font-bold text-violet-700 dark:text-violet-300">
                                      {fmtSAR(Number(b.entry.amt))}
                                    </span>
                                  )}
                                  {b.entry.t === 'sale' && (() => {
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
                                    return (
                                      <>
                                        <div className="text-right">
                                          <div className="font-num font-bold text-[#141A17] dark:text-white">
                                            {fmtSAR(b.total)}
                                          </div>
                                          {balVal > 0.01 && (
                                            <div className="text-[10px] font-num font-semibold text-amber-700 dark:text-amber-300">
                                              Paid {fmt(paidVal)} · Bal {fmt(balVal)}
                                            </div>
                                          )}
                                        </div>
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
                                          className="min-h-[32px] px-2 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-[#141A17] dark:text-white"
                                        >
                                          <option value="pending">Pending</option>
                                          <option value="cash">Cash Paid</option>
                                          <option value="transfer">Transfer</option>
                                        </select>
                                      </>
                                    );
                                  })()}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Expenses + Quick Admin Add */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        Expenses ({r.expenses.length}) · {fmtSAR(r.expTotal)}
                      </div>
                      {r.expenses.length > 0 && (
                        <div className="space-y-1.5">
                          {r.expenses.map((x) => (
                            <div
                              key={x.id || `${x.d}-${x.category}-${x.amt}`}
                              className="rounded-xl bg-white dark:bg-[#141A17] border border-[#e2ece7] dark:border-[#26322c] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                    x.sheet === 'shop'
                                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                                      : 'bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4]'
                                  }`}
                                >
                                  {x.sheet === 'shop' ? 'Shop' : 'WH'}
                                </span>
                                <div className="min-w-0 truncate">
                                  <span className="font-bold text-[#141A17] dark:text-white">
                                    {x.category}
                                  </span>
                                  {x.note && (
                                    <span className="text-slate-500 dark:text-slate-400">
                                      {' '}
                                      · {x.note}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-num font-bold text-rose-600 dark:text-rose-400">
                                  {fmtSAR(x.amt)}
                                </span>
                                {x.id && (
                                  <button
                                    type="button"
                                    onClick={() => void onDeleteExpense(x.id!)}
                                    aria-label="Delete expense"
                                    className="min-h-[30px] min-w-[30px] rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 flex items-center justify-center"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => void handleAdminAddExpense(r, e)}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1"
                      >
                        <select
                          value={expCategory}
                          onChange={(e) => setExpCategory(e.target.value as SalesmanExpenseCategory)}
                          className="sm:col-span-3 min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-[#141A17] dark:text-white"
                        >
                          {SALESMAN_EXPENSE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        {sheetFilter === 'all' && (
                          <select
                            value={expSheet}
                            onChange={(e) => setExpSheet(e.target.value as SheetId)}
                            className="sm:col-span-2 min-h-[38px] px-2 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-[#141A17] dark:text-white"
                          >
                            <option value="warehouse">WH</option>
                            <option value="shop">Shop</option>
                          </select>
                        )}
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          required
                          value={expAmt}
                          onChange={(e) => setExpAmt(e.target.value)}
                          placeholder="SAR"
                          className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-xs font-num text-[#141A17] dark:text-white"
                        />
                        <input
                          type="text"
                          value={expNote}
                          onChange={(e) => setExpNote(e.target.value)}
                          placeholder="Note (optional)"
                          className={`${
                            sheetFilter === 'all' ? 'sm:col-span-3' : 'sm:col-span-5'
                          } min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-xs text-[#141A17] dark:text-white`}
                        />
                        <button
                          type="submit"
                          disabled={savingExp}
                          className="sm:col-span-2 min-h-[38px] px-3 rounded-lg bg-[#c8ff4d] text-[#0a0c0a] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-60"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Exp</span>
                        </button>
                      </form>
                    </div>
                  </div>
                )}
              </section>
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
