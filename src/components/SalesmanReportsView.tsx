import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Share2,
  Target,
} from 'lucide-react';
import { fmt, fmtSAR, sumQty } from '../data/seed';
import { shareTextSummary } from '../lib/shareSummary';
import {
  Entry,
  SalesmanDayClose,
  SalesmanExpenseItem,
  SalesmanReceipt,
  SalesmanTarget,
} from '../types/warehouse';
import { DatePickerBar } from './DatePickerBar';

interface SalesmanReportsViewProps {
  repName: string;
  userEmail: string;
  date: string;
  onDateChange: (d: string) => void;
  entries: Entry[];
  receipts: SalesmanReceipt[];
  expenses: SalesmanExpenseItem[];
  targets: SalesmanTarget[];
  dayCloses: SalesmanDayClose[];
  onCloseDay: (item: Omit<SalesmanDayClose, 'id'>) => Promise<void>;
  onToast: (msg: string) => void;
}

type ReportSubTab = 'sales' | 'ageing' | 'target' | 'close';

function daysBetween(isoA: string, isoB: string): number {
  const a = new Date(`${isoA}T00:00:00Z`).getTime();
  const b = new Date(`${isoB}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.floor((b - a) / 86400000));
}

function startOfWeekISO(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const offset = day === 6 ? 0 : day + 1; // Saudi week starts Saturday
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
}

export const SalesmanReportsView: React.FC<SalesmanReportsViewProps> = ({
  repName,
  userEmail,
  date,
  onDateChange,
  entries,
  receipts,
  expenses,
  targets,
  dayCloses,
  onCloseDay,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<ReportSubTab>('sales');
  const [physicalCash, setPhysicalCash] = useState('');
  const [physicalCheque, setPhysicalCheque] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [savingClose, setSavingClose] = useState(false);

  const monthKey = date.slice(0, 7);
  const weekStart = startOfWeekISO(date);

  const ownEntries = useMemo(
    () =>
      entries.filter((e) =>
        repName ? e.rep.trim().toLowerCase() === repName.trim().toLowerCase() : true
      ),
    [entries, repName]
  );

  // Sales Report (Daily / Weekly / Monthly)
  const salesSummary = useMemo(() => {
    const calc = (list: Entry[]) => {
      let salesAmt = 0;
      let salesQty = 0;
      let bills = 0;
      let returnsQty = 0;
      for (const e of list) {
        if (e.t === 'sale') {
          salesAmt += Number(e.amt) || 0;
          salesQty += sumQty(e.q);
          bills += 1;
        } else if (e.t === 'ret') {
          returnsQty += sumQty(e.q);
        }
      }
      return { salesAmt, salesQty, bills, returnsQty };
    };
    return {
      daily: calc(ownEntries.filter((e) => e.d === date)),
      weekly: calc(ownEntries.filter((e) => e.d >= weekStart && e.d <= date)),
      monthly: calc(ownEntries.filter((e) => e.d.slice(0, 7) === monthKey)),
    };
  }, [ownEntries, date, weekStart, monthKey]);

  // Outstanding / Ageing Buckets (0-30, 31-60, 60+)
  const ageing = useMemo(() => {
    const byParty = new Map<
      string,
      { name: string; b0_30: number; b31_60: number; b60p: number; total: number }
    >();
    const receiptsByParty = new Map<string, number>();
    for (const r of receipts) {
      const k = r.customer.trim().toLowerCase();
      receiptsByParty.set(k, (receiptsByParty.get(k) || 0) + r.amt);
    }
    // Sort oldest pending first so receipts settle oldest invoices first
    const pendingSales = ownEntries
      .filter((e) => e.t === 'sale' && e.cl.trim())
      .sort((a, b) => a.d.localeCompare(b.d));
    for (const e of pendingSales) {
      const k = e.cl.trim().toLowerCase();
      const total = Number(e.amt) || 0;
      const directPaid = e.payStatus === 'pending' ? 0 : Number(e.paidAmt) || total;
      let due = Math.max(0, total - directPaid);
      if (due <= 0) continue;
      const availCredit = receiptsByParty.get(k) || 0;
      if (availCredit > 0) {
        const applied = Math.min(availCredit, due);
        due -= applied;
        receiptsByParty.set(k, availCredit - applied);
      }
      if (due <= 0.01) continue;
      const age = daysBetween(e.d, date);
      const row = byParty.get(k) || {
        name: e.cl.trim(),
        b0_30: 0,
        b31_60: 0,
        b60p: 0,
        total: 0,
      };
      if (age <= 30) row.b0_30 += due;
      else if (age <= 60) row.b31_60 += due;
      else row.b60p += due;
      row.total += due;
      byParty.set(k, row);
    }
    const rows = Array.from(byParty.values()).sort((a, b) => b.total - a.total);
    const totals = rows.reduce(
      (acc, r) => ({
        b0_30: acc.b0_30 + r.b0_30,
        b31_60: acc.b31_60 + r.b31_60,
        b60p: acc.b60p + r.b60p,
        total: acc.total + r.total,
      }),
      { b0_30: 0, b31_60: 0, b60p: 0, total: 0 }
    );
    return { rows, totals };
  }, [ownEntries, receipts, date]);

  // Monthly Target vs Achievement
  const activeTarget = useMemo(
    () => targets.find((t) => t.month === monthKey) || null,
    [targets, monthKey]
  );
  const targetStats = useMemo(() => {
    const achieved = salesSummary.monthly.salesAmt;
    const quota = activeTarget?.targetAmt || 0;
    const pct = quota > 0 ? Math.min(999, Math.round((achieved / quota) * 1000) / 10) : 0;
    const remaining = Math.max(0, quota - achieved);
    const incentiveRate = activeTarget?.incentivePct || 0;
    const incentiveEarned =
      quota > 0 && achieved >= quota
        ? Math.round((achieved * incentiveRate) / 100 * 100) / 100
        : 0;
    return { achieved, quota, pct, remaining, incentiveRate, incentiveEarned };
  }, [salesSummary.monthly.salesAmt, activeTarget]);

  // Day Summary (End-of-Day Reconciliation)
  const eod = useMemo(() => {
    const dEntries = ownEntries.filter((e) => e.d === date);
    let totalBilled = 0;
    let totalReturns = 0;
    let entryCash = 0;
    let entryTransfer = 0;
    for (const e of dEntries) {
      if (e.t === 'sale') {
        const amt = Number(e.amt) || 0;
        totalBilled += amt;
        if (e.payStatus === 'cash') entryCash += Number(e.paidAmt) || amt;
        else if (e.payStatus === 'transfer') entryTransfer += Number(e.paidAmt) || amt;
      } else if (e.t === 'ret') {
        totalReturns += Number(e.amt) || 0;
      }
    }
    const dReceipts = receipts.filter((r) => r.d === date);
    const rcpCash = dReceipts.filter((r) => r.mode === 'cash').reduce((s, r) => s + r.amt, 0);
    const rcpDigital = dReceipts
      .filter((r) => r.mode === 'upi' || r.mode === 'transfer')
      .reduce((s, r) => s + r.amt, 0);
    const rcpCheque = dReceipts.filter((r) => r.mode === 'cheque').reduce((s, r) => s + r.amt, 0);

    const totalExpenses = expenses
      .filter((x) => x.d === date)
      .reduce((s, x) => s + (Number(x.amt) || 0), 0);

    const cashCollected = entryCash + rcpCash;
    const digitalCollected = entryTransfer + rcpDigital;
    const chequeCollected = rcpCheque;
    const expectedCash = Math.round((cashCollected - totalExpenses) * 100) / 100;
    return {
      totalBilled,
      totalReturns,
      cashCollected,
      digitalCollected,
      chequeCollected,
      totalExpenses,
      expectedCash,
    };
  }, [ownEntries, receipts, expenses, date]);

  const physCashNum = Number(physicalCash || 0);
  const physChequeNum = Number(physicalCheque || 0);
  const variance = Math.round((physCashNum - eod.expectedCash) * 100) / 100;
  const existingDayClose = dayCloses.find((c) => c.d === date);

  const handleCloseDaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (physicalCash === '') {
      onToast('Enter counted physical cash amount');
      return;
    }
    setSavingClose(true);
    try {
      await onCloseDay({
        d: date,
        rep: repName.trim() || 'Salesman',
        email: userEmail,
        totalBilled: eod.totalBilled,
        totalReturns: eod.totalReturns,
        cashCollected: eod.cashCollected,
        digitalCollected: eod.digitalCollected,
        chequeCollected: eod.chequeCollected,
        totalExpenses: eod.totalExpenses,
        expectedCash: eod.expectedCash,
        physicalCash: Math.max(0, physCashNum),
        physicalCheque: Math.max(0, physChequeNum),
        variance,
        note: closeNote.trim(),
        closedAtMs: Date.now(),
      });
      setCloseNote('');
      onToast(`Day closed for ${date}`);
    } finally {
      setSavingClose(false);
    }
  };

  const handleShareEod = () => {
    const lines = [
      `Dorar End-of-Day Summary`,
      `Rep: ${repName || userEmail}`,
      `Date: ${date}`,
      `────────────────`,
      `Total Billed: ${fmtSAR(eod.totalBilled)}`,
      `Returns: ${fmtSAR(eod.totalReturns)}`,
      `Cash Collected: ${fmtSAR(eod.cashCollected)}`,
      `Digital/Transfer: ${fmtSAR(eod.digitalCollected)}`,
      `Cheques: ${fmtSAR(eod.chequeCollected)}`,
      `Expenses: ${fmtSAR(eod.totalExpenses)}`,
      `Expected Cash: ${fmtSAR(eod.expectedCash)}`,
      ...(physicalCash !== ''
        ? [
            `Physical Cash: ${fmtSAR(physCashNum)}`,
            `Variance: ${fmtSAR(variance)}`,
          ]
        : []),
    ];
    void shareTextSummary(`Day Close ${date}`, lines.join('\n'), onToast);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-10 h-10 rounded-2xl bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] flex items-center justify-center shrink-0">
          <BarChart3 className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate leading-tight">
            Reports / EOD
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
            Sales, Target & Day Close
          </p>
        </div>
      </div>

      <DatePickerBar date={date} onChange={onDateChange} ariaLabel="Report date" />

      {/* Sub-tabs */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#e2ece7] dark:bg-[#1c2420]">
        {(
          [
            { id: 'sales', label: 'Sales', Icon: BarChart3 },
            { id: 'ageing', label: 'Ageing', Icon: Clock },
            { id: 'target', label: 'Target', Icon: Target },
            { id: 'close', label: 'Day Close', Icon: ClipboardCheck },
          ] as { id: ReportSubTab; label: string; Icon: React.FC<{ className?: string }> }[]
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[40px] px-2 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all ${
              subTab === id
                ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* 1. Sales Report: Daily / Weekly / Monthly */}
      {subTab === 'sales' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { label: `Daily (${date})`, data: salesSummary.daily, dark: true },
            { label: `Weekly (from ${weekStart})`, data: salesSummary.weekly, dark: false },
            { label: `Monthly (${monthKey})`, data: salesSummary.monthly, dark: false },
          ].map(({ label, data, dark }) => (
            <div
              key={label}
              className={`rounded-2xl p-4 space-y-2 border ${
                dark
                  ? 'bg-[#133126] border-[#2de2c4]/25 text-white'
                  : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
              }`}
            >
              <div className={`text-xs font-semibold ${dark ? 'text-[#c8ff4d]' : 'text-slate-500 dark:text-slate-400'}`}>
                {label}
              </div>
              <div className={`text-2xl font-num font-bold ${dark ? 'text-white' : 'text-[#141A17] dark:text-white'}`}>
                {fmtSAR(data.salesAmt)}
              </div>
              <div className={`text-xs font-num flex flex-wrap gap-x-3 gap-y-1 ${dark ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                <span>{data.bills} bills</span>
                <span>{fmt(data.salesQty)} sold</span>
                {data.returnsQty > 0 && (
                  <span className={dark ? 'text-rose-300' : 'text-rose-600 dark:text-rose-400'}>
                    {fmt(data.returnsQty)} ret
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 2. Outstanding / Ageing */}
      {subTab === 'ageing' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3 text-center">
              <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">0–30 days</div>
              <div className="text-base font-num font-bold text-[#141A17] dark:text-white mt-0.5">
                {fmtSAR(ageing.totals.b0_30)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-amber-200 dark:border-amber-900/60 p-3 text-center">
              <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">31–60 days</div>
              <div className="text-base font-num font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                {fmtSAR(ageing.totals.b31_60)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-rose-200 dark:border-rose-900/60 p-3 text-center">
              <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">60+ days</div>
              <div className="text-base font-num font-bold text-rose-700 dark:text-rose-300 mt-0.5">
                {fmtSAR(ageing.totals.b60p)}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl divide-y divide-[#e2ece7] dark:divide-[#26322c]">
            {ageing.rows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No overdue receivables 🎉
              </div>
            ) : (
              ageing.rows.map((r) => (
                <div key={r.name} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#141A17] dark:text-white truncate">{r.name}</div>
                    <div className="text-[11px] font-num text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2.5 mt-0.5">
                      <span>0–30d: {fmtSAR(r.b0_30)}</span>
                      {r.b31_60 > 0 && <span className="text-amber-600 dark:text-amber-400">31–60d: {fmtSAR(r.b31_60)}</span>}
                      {r.b60p > 0 && <span className="text-rose-600 dark:text-rose-400">60+d: {fmtSAR(r.b60p)}</span>}
                    </div>
                  </div>
                  <div className="font-num font-bold text-sm text-rose-600 dark:text-rose-400">
                    {fmtSAR(r.total)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 3. Target vs Achievement */}
      {subTab === 'target' && (
        <div className="rounded-3xl bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#c8ff4d]">
                Monthly Target · {monthKey}
              </div>
              <div className="text-3xl font-num font-bold mt-1">
                {targetStats.quota > 0 ? `${targetStats.pct}%` : 'No Quota Set'}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {targetStats.quota > 0
                  ? `Achieved ${fmtSAR(targetStats.achieved)} of ${fmtSAR(targetStats.quota)}`
                  : 'Ask Admin to set your monthly target in More → Staff Permissions.'}
              </div>
            </div>
            <Target className="w-8 h-8 text-[#c8ff4d] shrink-0" />
          </div>

          {targetStats.quota > 0 && (
            <>
              <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#c8ff4d] transition-all"
                  style={{ width: `${Math.min(100, targetStats.pct)}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="text-[10px] text-slate-400">Remaining</div>
                  <div className="text-sm font-num font-bold text-amber-300 mt-0.5">
                    {fmtSAR(targetStats.remaining)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="text-[10px] text-slate-400">Incentive Rate</div>
                  <div className="text-sm font-num font-bold text-[#2de2c4] mt-0.5">
                    {targetStats.incentiveRate}%
                  </div>
                </div>
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="text-[10px] text-slate-400">Earned</div>
                  <div className="text-sm font-num font-bold text-[#c8ff4d] mt-0.5">
                    {fmtSAR(targetStats.incentiveEarned)}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. Day Summary (End-of-Day Reconciliation) */}
      {subTab === 'close' && (
        <div className="space-y-3">
          {existingDayClose && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 p-3.5 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Day closed at {new Date(existingDayClose.closedAtMs).toLocaleTimeString()} · Physical Cash {fmtSAR(existingDayClose.physicalCash)} · Variance {fmtSAR(existingDayClose.variance)}
              </span>
            </div>
          )}

          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#141A17] dark:text-white">
                End-of-Day Totals ({date})
              </h3>
              <button
                type="button"
                onClick={handleShareEod}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] text-[#0e7562] dark:text-[#2de2c4] text-xs font-bold inline-flex items-center gap-1"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]">
                <div className="text-slate-500">Total Billed</div>
                <div className="font-num font-bold text-sm text-[#141A17] dark:text-white">{fmtSAR(eod.totalBilled)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]">
                <div className="text-slate-500">Cash Collected</div>
                <div className="font-num font-bold text-sm text-emerald-700 dark:text-emerald-400">{fmtSAR(eod.cashCollected)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]">
                <div className="text-slate-500">UPI / Transfer</div>
                <div className="font-num font-bold text-sm text-sky-700 dark:text-sky-400">{fmtSAR(eod.digitalCollected)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]">
                <div className="text-slate-500">Cheques</div>
                <div className="font-num font-bold text-sm text-amber-700 dark:text-amber-400">{fmtSAR(eod.chequeCollected)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]">
                <div className="text-slate-500">Expenses</div>
                <div className="font-num font-bold text-sm text-rose-600 dark:text-rose-400">{fmtSAR(eod.totalExpenses)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#133126] text-white">
                <div className="text-[#c8ff4d]">Expected Cash</div>
                <div className="font-num font-bold text-sm">{fmtSAR(eod.expectedCash)}</div>
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleCloseDaySubmit(e)}
            className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3"
          >
            <h3 className="text-sm font-bold text-[#141A17] dark:text-white">
              Physical Cash & Cheque Count
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                min="0"
                step="0.01"
                inputMode="decimal"
                value={physicalCash}
                onChange={(e) => setPhysicalCash(e.target.value)}
                placeholder="Physical Cash (SAR)"
                className="min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-bold text-[#141A17] dark:text-white"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={physicalCheque}
                onChange={(e) => setPhysicalCheque(e.target.value)}
                placeholder="Physical Cheques (SAR)"
                className="min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-bold text-[#141A17] dark:text-white"
              />
            </div>

            {physicalCash !== '' && (
              <div
                className={`rounded-xl p-3 text-xs font-bold flex items-center gap-2 ${
                  Math.abs(variance) < 0.01
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                }`}
              >
                {Math.abs(variance) < 0.01 ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  Variance: {fmtSAR(variance)}{' '}
                  {Math.abs(variance) < 0.01
                    ? '(Balanced!)'
                    : variance < 0
                    ? '(Cash Short)'
                    : '(Cash Excess)'}
                </span>
              </div>
            )}

            <input
              type="text"
              value={closeNote}
              onChange={(e) => setCloseNote(e.target.value)}
              placeholder="Closeout remark (optional)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
            />

            <button
              type="submit"
              disabled={savingClose}
              className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold disabled:opacity-60"
            >
              {savingClose ? 'Closing…' : 'Close Day & Submit Summary'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
