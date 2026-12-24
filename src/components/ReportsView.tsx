import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckSquare,
  Search,
  Share2,
  Square,
  Store,
  TrendingUp,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import {
  calcEntryTotal,
  fmt,
  fmtSAR,
  getSheet,
  productName,
  sumQty,
  todayISO,
} from '../data/seed';
import {
  Entry,
  PaymentStatus,
  SheetId,
  ViewScope,
  WarehouseState,
} from '../types/warehouse';
import { shareTextSummary } from '../lib/shareSummary';
import { useI18n } from '../lib/i18n';

interface ReportsViewProps {
  state: WarehouseState;
  date: string;
  onBack: () => void;
  onUpdatePayment: (
    sheet: SheetId,
    index: number,
    patch: { payStatus: PaymentStatus; paidAmt: number; payNote?: string }
  ) => void;
  onLoadDateRange: (from: string, to: string) => Promise<void>;
  onClearLoadedHistory: () => void;
  loadingHistory: boolean;
  loadedRangeLabel: string | null;
  onToast: (msg: string) => void;
}

type ReportTab = 'pending' | 'reps' | 'monthly';
type PeriodFilter = 'today' | 'month' | 'all';

interface PendingRow {
  sheet: SheetId;
  index: number;
  entry: Entry;
  amt: number;
  qty: number;
  itemsSummary: string;
}

interface RepStats {
  rep: string;
  bills: number;
  qty: number;
  sales: number;
  received: number;
  pending: number;
}

interface SheetMonthStats {
  sales: number;
  cash: number;
  transfer: number;
  pending: number;
  expenses: number;
  manualPaid: number;
  qty: number;
  bills: number;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  state,
  date,
  onBack,
  onUpdatePayment,
  onLoadDateRange,
  onClearLoadedHistory,
  loadingHistory,
  loadedRangeLabel,
  onToast,
}) => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<ReportTab>('pending');
  const [scope, setScope] = useState<ViewScope>('combined');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<PeriodFilter>('month');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => (date || todayISO()).slice(0, 7));

  const includeWh = scope === 'warehouse' || scope === 'combined';
  const includeShop = scope === 'shop' || scope === 'combined';

  // All Pending Sale Bills across ALL dates
  const allPending: PendingRow[] = useMemo(() => {
    const rows: PendingRow[] = [];
    const scan = (sheet: SheetId) => {
      const sheetData = getSheet(state, sheet);
      sheetData.E.forEach((entry, index) => {
        if (entry.t !== 'sale') return;
        const payStatus: PaymentStatus =
          entry.payStatus === 'cash' || entry.payStatus === 'transfer'
            ? entry.payStatus
            : 'pending';
        if (payStatus !== 'pending') return;
        const autoAmt = calcEntryTotal(sheetData.P, entry.q);
        const amt = Number(entry.amt) > 0 ? Number(entry.amt) : autoAmt;
        const itemsSummary = Object.entries(entry.q)
          .filter(([, q]) => Number(q) > 0)
          .map(([k, q]) => `${productName(sheetData.P, k)} × ${fmt(Number(q))}`)
          .join(', ');
        rows.push({
          sheet,
          index,
          entry,
          amt,
          qty: sumQty(entry.q),
          itemsSummary,
        });
      });
    };
    if (includeWh) scan('warehouse');
    if (includeShop) scan('shop');
    return rows.sort((a, b) => b.entry.d.localeCompare(a.entry.d));
  }, [state, includeWh, includeShop]);

  const filteredPending = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allPending;
    return allPending.filter(
      (r) =>
        r.entry.cl.toLowerCase().includes(q) ||
        r.entry.rep.toLowerCase().includes(q) ||
        r.itemsSummary.toLowerCase().includes(q) ||
        r.entry.d.includes(q)
    );
  }, [allPending, search]);

  const pendingTotal = useMemo(
    () => filteredPending.reduce((acc, r) => acc + r.amt, 0),
    [filteredPending]
  );

  const clientTotals = useMemo(() => {
    const map = new Map<string, { client: string; count: number; amt: number }>();
    for (const r of allPending) {
      const key = r.entry.cl.trim() || 'Walk-in / Unnamed';
      const cur = map.get(key) || { client: key, count: 0, amt: 0 };
      cur.count += 1;
      cur.amt += r.amt;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.amt - a.amt);
  }, [allPending]);

  // Rep Performance
  const repStats: RepStats[] = useMemo(() => {
    const map = new Map<string, RepStats>();
    const monthPrefix = (date || todayISO()).slice(0, 7);
    const scan = (sheet: SheetId) => {
      const sheetData = getSheet(state, sheet);
      for (const entry of sheetData.E) {
        if (entry.t !== 'sale') continue;
        if (period === 'today' && entry.d !== date) continue;
        if (period === 'month' && !entry.d.startsWith(monthPrefix)) continue;
        const rep = entry.rep.trim() || 'Unassigned';
        const cur = map.get(rep) || {
          rep,
          bills: 0,
          qty: 0,
          sales: 0,
          received: 0,
          pending: 0,
        };
        const autoAmt = calcEntryTotal(sheetData.P, entry.q);
        const amt = Number(entry.amt) > 0 ? Number(entry.amt) : autoAmt;
        const payStatus: PaymentStatus =
          entry.payStatus === 'cash' || entry.payStatus === 'transfer'
            ? entry.payStatus
            : 'pending';
        const rec =
          payStatus === 'pending'
            ? 0
            : Number(entry.paidAmt) > 0
            ? Number(entry.paidAmt)
            : amt;
        cur.bills += 1;
        cur.qty += sumQty(entry.q);
        cur.sales += amt;
        cur.received += rec;
        if (payStatus === 'pending') cur.pending += amt;
        map.set(rep, cur);
      }
    };
    if (includeWh) scan('warehouse');
    if (includeShop) scan('shop');
    return Array.from(map.values()).sort((a, b) => b.sales - a.sales);
  }, [state, date, period, includeWh, includeShop]);

  // Monthly Summary
  const computeMonthSheet = (sheet: SheetId): SheetMonthStats => {
    const sheetData = getSheet(state, sheet);
    const stats: SheetMonthStats = {
      sales: 0,
      cash: 0,
      transfer: 0,
      pending: 0,
      expenses: 0,
      manualPaid: 0,
      qty: 0,
      bills: 0,
    };
    for (const entry of sheetData.E) {
      if (!entry.d.startsWith(selectedMonth)) continue;
      if (entry.t !== 'sale') continue;
      const autoAmt = calcEntryTotal(sheetData.P, entry.q);
      const amt = Number(entry.amt) > 0 ? Number(entry.amt) : autoAmt;
      const payStatus: PaymentStatus =
        entry.payStatus === 'cash' || entry.payStatus === 'transfer'
          ? entry.payStatus
          : 'pending';
      const rec =
        payStatus === 'pending'
          ? 0
          : Number(entry.paidAmt) > 0
          ? Number(entry.paidAmt)
          : amt;
      stats.sales += amt;
      stats.qty += sumQty(entry.q);
      stats.bills += 1;
      if (payStatus === 'cash') stats.cash += rec;
      else if (payStatus === 'transfer') stats.transfer += rec;
      else stats.pending += amt;
    }
    for (const c of sheetData.C) {
      if (!c.d.startsWith(selectedMonth)) continue;
      stats.manualPaid += (Number(c.cash) || 0) + (Number(c.tr) || 0) + (Number(c.coin) || 0);
    }
    for (const x of sheetData.X) {
      if (!x.d.startsWith(selectedMonth)) continue;
      stats.expenses += Number(x.amt) || 0;
    }
    return stats;
  };

  const monthWh = useMemo(() => computeMonthSheet('warehouse'), [state, selectedMonth]);
  const monthShop = useMemo(() => computeMonthSheet('shop'), [state, selectedMonth]);
  const monthTotal = useMemo<SheetMonthStats>(
    () => ({
      sales: monthWh.sales + monthShop.sales,
      cash: monthWh.cash + monthShop.cash,
      transfer: monthWh.transfer + monthShop.transfer,
      pending: monthWh.pending + monthShop.pending,
      expenses: monthWh.expenses + monthShop.expenses,
      manualPaid: monthWh.manualPaid + monthShop.manualPaid,
      qty: monthWh.qty + monthShop.qty,
      bills: monthWh.bills + monthShop.bills,
    }),
    [monthWh, monthShop]
  );

  const handleShare = () => {
    if (activeTab === 'pending') {
      const lines = [
        `Dorar Pending Bills (${scope === 'combined' ? 'WH + Shop' : scope.toUpperCase()})`,
        `Total Pending: ${fmtSAR(pendingTotal)} (${filteredPending.length} bills)`,
        '---',
        ...filteredPending.slice(0, 30).map(
          (r) =>
            `${r.entry.d} · ${r.entry.cl || 'Unnamed'} (${r.sheet === 'shop' ? 'SH' : 'WH'}) — ${fmtSAR(r.amt)}`
        ),
      ];
      void shareTextSummary('Pending Bills', lines.join('\n'), onToast);
    } else if (activeTab === 'reps') {
      const lines = [
        `Dorar Salesperson Summary (${period === 'today' ? date : period === 'month' ? date.slice(0, 7) : 'All Time'})`,
        '---',
        ...repStats.map(
          (r) =>
            `${r.rep}: ${r.bills} bills, ${fmt(r.qty)} qty, Sales ${fmtSAR(r.sales)}, Received ${fmtSAR(r.received)}, Pending ${fmtSAR(r.pending)}`
        ),
      ];
      void shareTextSummary('Rep Summary', lines.join('\n'), onToast);
    } else {
      const lines = [
        `Dorar Monthly Summary — ${selectedMonth}`,
        `Total Sales: ${fmtSAR(monthTotal.sales)} (${monthTotal.bills} bills / ${fmt(monthTotal.qty)} qty)`,
        `Cash Received: ${fmtSAR(monthTotal.cash)}`,
        `Transfer Received: ${fmtSAR(monthTotal.transfer)}`,
        `Manual Collections: ${fmtSAR(monthTotal.manualPaid)}`,
        `Pending Due: ${fmtSAR(monthTotal.pending)}`,
        `Daily Expenses: ${fmtSAR(monthTotal.expenses)}`,
        `Warehouse Sales: ${fmtSAR(monthWh.sales)} | Shop Sales: ${fmtSAR(monthShop.sales)}`,
      ];
      void shareTextSummary('Monthly Summary', lines.join('\n'), onToast);
    }
  };

  const monthCollected = monthTotal.cash + monthTotal.transfer + monthTotal.manualPaid;
  const monthNetAfterExp = monthCollected - monthTotal.expenses;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Accounts Hub"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate">
              {t('pending_reports')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
              {t('pending_reports_desc')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleShare}
          aria-label={t('share')}
          title={t('share')}
          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] flex items-center justify-center shrink-0 transition-colors"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Section Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#e2ece7] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#26322c]">
        {(
          [
            { id: 'pending', label: `Pending (${allPending.length})`, Icon: Users },
            { id: 'reps', label: 'Reps', Icon: TrendingUp },
            { id: 'monthly', label: 'Monthly', Icon: Warehouse },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0a0c0a] dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Scope Switch for Pending & Reps */}
      {activeTab !== 'monthly' && (
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'combined', label: 'All (WH + Shop)' },
              { id: 'warehouse', label: 'Warehouse' },
              { id: 'shop', label: 'Shop' },
            ] as const
          ).map((opt) => {
            const active = scope === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScope(opt.id)}
                className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#e6fbf5] dark:bg-[#162c22] border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4]'
                    : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] text-slate-600 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {loadedRangeLabel && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-xs text-[#0e7562] dark:text-[#2de2c4]">
          <span className="font-semibold font-num truncate">
            Extra history loaded: {loadedRangeLabel}
          </span>
          <button
            type="button"
            onClick={onClearLoadedHistory}
            className="font-bold underline whitespace-nowrap shrink-0"
          >
            Reset to latest 500
          </button>
        </div>
      )}

      {/* ---------------- TAB 1: ALL PENDING BILLS ---------------- */}
      {activeTab === 'pending' && (
        <div className="space-y-4">
          <section className="relative overflow-hidden rounded-[22px] bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 p-4 sm:p-5 text-white">
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-[#c8ff4d]">Total Pending Due</div>
                <div className="mt-1 text-3xl font-bold font-num text-white">
                  {fmtSAR(pendingTotal)}
                </div>
                <div className="mt-0.5 text-xs text-slate-400">
                  {filteredPending.length} unpaid sale {filteredPending.length === 1 ? 'bill' : 'bills'} across all dates
                </div>
              </div>
              <div className="text-right text-xs font-num text-slate-300">
                <div>{clientTotals.length} clients</div>
              </div>
            </div>
          </section>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client, salesperson, date, or item..."
              className="w-full min-h-[44px] pl-10 pr-9 py-2 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-sm text-[#141A17] dark:text-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Client-wise quick filter buttons */}
          {clientTotals.length > 0 && !search && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {clientTotals.slice(0, 10).map((c) => (
                <button
                  key={c.client}
                  type="button"
                  onClick={() => setSearch(c.client === 'Walk-in / Unnamed' ? '' : c.client)}
                  className="min-h-[36px] px-3 py-1 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-xs font-semibold text-[#141A17] dark:text-white whitespace-nowrap shrink-0 hover:border-[#2de2c4]"
                >
                  {c.client}{' '}
                  <span className="font-num text-amber-700 dark:text-amber-300">
                    {fmtSAR(c.amt)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Pending Bill Rows */}
          {filteredPending.length === 0 ? (
            <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              All clear — no pending bills match.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredPending.map(({ sheet, index, entry, amt, qty, itemsSummary }) => (
                <div
                  key={`${sheet}-${entry.id || index}`}
                  className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                          {entry.cl || 'Walk-in / Unnamed'}
                        </span>
                        <span className="text-[11px] font-semibold text-[#0e7562] dark:text-[#2de2c4]">
                          {sheet === 'shop' ? 'Shop' : 'Warehouse'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-num">
                        {entry.d}
                        {entry.rep ? ` · ${entry.rep}` : ''} · {fmt(qty)} qty
                      </div>
                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {itemsSummary}
                      </div>
                    </div>
                    <div className="text-right font-num shrink-0">
                      <div className="text-base font-bold text-amber-700 dark:text-amber-300">
                        {fmtSAR(amt)}
                      </div>
                      <div className="text-[11px] font-semibold text-amber-700/80 dark:text-amber-400/80">
                        Pending
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1 border-t border-[#e2ece7] dark:border-[#26322c]">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePayment(sheet, index, {
                          payStatus: 'cash',
                          paidAmt: amt,
                          payNote: entry.payNote,
                        })
                      }
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>Cash Paid</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePayment(sheet, index, {
                          payStatus: 'transfer',
                          paidAmt: amt,
                          payNote: entry.payNote,
                        })
                      }
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Transfer</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB 2: SALESPERSON PERFORMANCE ---------------- */}
      {activeTab === 'reps' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'month', label: 'This Month' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`min-h-[38px] px-3.5 py-1 rounded-xl text-xs font-semibold border transition-colors ${
                  period === opt.id
                    ? 'bg-[#c8ff4d] text-[#0a0c0a] border-[#a8e328]'
                    : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {repStats.length === 0 ? (
            <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No sales found for this period.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {repStats.map((r) => {
                const pct = r.sales > 0 ? Math.round((r.received / r.sales) * 100) : 0;
                return (
                  <div
                    key={r.rep}
                    className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                          {r.rep}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-num">
                          {r.bills} bills · {fmt(r.qty)} qty
                        </p>
                      </div>
                      <div className="text-right font-num">
                        <div className="text-lg font-bold text-[#141A17] dark:text-white">
                          {fmtSAR(r.sales)}
                        </div>
                        <div className="text-[11px] font-semibold text-[#0e7562] dark:text-[#2de2c4]">
                          {pct}% collected
                        </div>
                      </div>
                    </div>

                    <div className="h-2 w-full rounded-full bg-[#e2ece7] dark:bg-[#1c2420] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#c8ff4d] to-[#2de2c4] transition-all"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs font-num">
                      <div className="rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] p-2.5">
                        <div className="text-slate-500 dark:text-slate-400">Received</div>
                        <div className="mt-0.5 font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                          {fmtSAR(r.received)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] p-2.5">
                        <div className="text-slate-500 dark:text-slate-400">Pending</div>
                        <div className="mt-0.5 font-bold text-amber-700 dark:text-amber-300">
                          {fmtSAR(r.pending)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB 3: MONTHLY SUMMARY ---------------- */}
      {activeTab === 'monthly' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Month
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-sm font-semibold font-num text-[#141A17] dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={loadingHistory}
              onClick={() => {
                const [y, m] = selectedMonth.split('-').map(Number);
                if (!y || !m) return;
                const lastDay = new Date(y, m, 0).getDate();
                const from = `${selectedMonth}-01`;
                const to = `${selectedMonth}-${String(lastDay).padStart(2, '0')}`;
                void onLoadDateRange(from, to);
              }}
              className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              <CalendarClock className="w-4 h-4 shrink-0" />
              <span>{loadingHistory ? 'Loading...' : 'Load Full Month'}</span>
            </button>
          </div>

          <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 p-5 text-white space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#c8ff4d]">
                  Monthly Sales ({selectedMonth})
                </div>
                <div className="mt-1 text-3xl sm:text-4xl font-bold font-num">
                  {fmtSAR(monthTotal.sales)}
                </div>
                <div className="mt-1 text-xs text-slate-300 font-num">
                  {monthTotal.bills} bills · {fmt(monthTotal.qty)} cartons/units
                </div>
              </div>
              <div className="text-right font-num">
                <div className="text-xs text-slate-400">Collected − Expenses</div>
                <div className="text-xl font-bold text-[#2de2c4]">
                  {fmtSAR(monthNetAfterExp)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-num pt-2 border-t border-white/10">
              <div>
                <div className="text-slate-400">Cash Sales</div>
                <div className="mt-0.5 font-bold text-[#c8ff4d]">{fmtSAR(monthTotal.cash)}</div>
              </div>
              <div>
                <div className="text-slate-400">Transfer</div>
                <div className="mt-0.5 font-bold text-[#2de2c4]">{fmtSAR(monthTotal.transfer)}</div>
              </div>
              <div>
                <div className="text-slate-400">Pending Due</div>
                <div className="mt-0.5 font-bold text-amber-300">{fmtSAR(monthTotal.pending)}</div>
              </div>
              <div>
                <div className="text-slate-400">Expenses</div>
                <div className="mt-0.5 font-bold text-rose-300">{fmtSAR(monthTotal.expenses)}</div>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                { label: 'Warehouse', Icon: Warehouse, data: monthWh },
                { label: 'Shop', Icon: Store, data: monthShop },
              ] as const
            ).map(({ label, Icon, data }) => (
              <div
                key={label}
                className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-[#0e7562] dark:text-[#2de2c4]" />
                    <span className="text-sm font-bold text-[#141A17] dark:text-white">
                      {label}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-num">
                    {data.bills} bills
                  </span>
                </div>
                <div
                  className={`text-2xl font-bold font-num text-[#141A17] ${
                    label === 'Warehouse' ? 'dark:text-[#c8ff4d]' : 'dark:text-[#2de2c4]'
                  }`}
                >
                  {fmtSAR(data.sales)}
                </div>
                <div className="text-xs font-num text-slate-500 dark:text-slate-400 space-y-0.5">
                  <div>Cash: {fmtSAR(data.cash)} · Transfer: {fmtSAR(data.transfer)}</div>
                  <div>Pending: {fmtSAR(data.pending)} · Expenses: {fmtSAR(data.expenses)}</div>
                  {data.manualPaid > 0 && <div>Manual Collections: {fmtSAR(data.manualPaid)}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
