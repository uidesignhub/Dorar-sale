import React, { useMemo, useState } from 'react';
import { CheckSquare, Pencil, Plus, Share2, Square, Store, Trash2, Warehouse } from 'lucide-react';
import { calcEntryTotal, fmt, fmtSAR, getAllClients, getAllReps, getSheet, productName } from '../data/seed';
import { shareTextSummary } from '../lib/shareSummary';
import {
  CollectionItem,
  Entry,
  ExpenseItem,
  PaymentStatus,
  SheetId,
  ViewScope,
  WarehouseState,
} from '../types/warehouse';
import { ConfirmSheet } from './ConfirmSheet';
import { DateStrip } from './DateStrip';
import { SheetSwitcher } from './SheetSwitcher';
import { useI18n } from '../lib/i18n';

interface CollectViewProps {
  state: WarehouseState;
  scope: ViewScope;
  onScopeChange: (s: ViewScope) => void;
  date: string;
  onDateChange: (d: string) => void;
  onUpdateStartBalance: (sheet: SheetId, sb: number) => void;
  onSaveCollection: (sheet: SheetId, item: CollectionItem, editIndex: number | null) => void;
  onDeleteCollection: (sheet: SheetId, index: number) => void;
  onAddExpense: (sheet: SheetId, exp: ExpenseItem) => void;
  onDeleteExpense: (sheet: SheetId, index: number) => void;
  onUpdatePayment?: (
    sheet: SheetId,
    index: number,
    patch: { payStatus: PaymentStatus; paidAmt: number; payNote?: string }
  ) => void;
  onToast: (msg: string) => void;
}

interface CollectionFormState {
  rep: string;
  cl: string;
  item: string;
  qty: string;
  price: string;
  cash: string;
  tr: string;
  coin: string;
  rem: string;
}

const emptyForm = (rep = ''): CollectionFormState => ({
  rep,
  cl: '',
  item: '',
  qty: '',
  price: '',
  cash: '',
  tr: '',
  coin: '',
  rem: '',
});

interface DaySheetStats {
  sales: number;
  cash: number;
  tr: number;
  coin: number;
  paid: number;
  balance: number;
  expenses: number;
  cashInHand: number;
  startBal: number;
  saleCash: number;
  saleTr: number;
  pendingSaleAmt: number;
  pendingSaleCount: number;
  txCount: number;
}

function computeDaySheetStats(state: WarehouseState, sheet: SheetId, date: string): DaySheetStats {
  const sheetData = getSheet(state, sheet);
  let sales = 0;
  let cash = 0;
  let tr = 0;
  let coin = 0;
  let saleCash = 0;
  let saleTr = 0;
  let pendingSaleAmt = 0;
  let pendingSaleCount = 0;
  let txCount = 0;

  for (const c of sheetData.C) {
    if (c.d !== date) continue;
    sales += (Number(c.qty) || 0) * (Number(c.price) || 0);
    cash += Number(c.cash) || 0;
    tr += Number(c.tr) || 0;
    coin += Number(c.coin) || 0;
    txCount += 1;
  }

  for (const e of sheetData.E) {
    if (e.d !== date || e.t !== 'sale') continue;
    const autoAmt = calcEntryTotal(sheetData.P, e.q);
    const amt = Number(e.amt) > 0 ? Number(e.amt) : autoAmt;
    const payStatus: PaymentStatus =
      e.payStatus === 'cash' || e.payStatus === 'transfer' ? e.payStatus : 'pending';
    const receivedAmt =
      payStatus === 'pending' ? 0 : Number(e.paidAmt) > 0 ? Number(e.paidAmt) : amt;

    sales += amt;
    if (payStatus === 'cash') {
      cash += receivedAmt;
      saleCash += receivedAmt;
      txCount += 1;
    } else if (payStatus === 'transfer') {
      tr += receivedAmt;
      saleTr += receivedAmt;
      txCount += 1;
    } else {
      pendingSaleAmt += amt;
      pendingSaleCount += 1;
    }
  }

  let expenses = 0;
  for (const x of sheetData.X) {
    if (x.d !== date) continue;
    expenses += Number(x.amt) || 0;
  }

  const paid = cash + tr + coin;
  const balance = sales - paid;
  const startBal = Number(sheetData.sb) || 0;
  const cashInHand = startBal + cash + coin - expenses;

  return {
    sales,
    cash,
    tr,
    coin,
    paid,
    balance,
    expenses,
    cashInHand,
    startBal,
    saleCash,
    saleTr,
    pendingSaleAmt,
    pendingSaleCount,
    txCount,
  };
}

export const CollectView: React.FC<CollectViewProps> = ({
  state,
  scope,
  onScopeChange,
  date,
  onDateChange,
  onUpdateStartBalance,
  onSaveCollection,
  onDeleteCollection,
  onAddExpense,
  onDeleteExpense,
  onUpdatePayment,
  onToast,
}) => {
  const { t } = useI18n();
  const [form, setForm] = useState<CollectionFormState>(() => emptyForm());
  const [editTarget, setEditTarget] = useState<{ sheet: SheetId; index: number } | null>(null);
  const [expName, setExpName] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [customRepMode, setCustomRepMode] = useState(false);
  const [clientFocused, setClientFocused] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'C'; sheet: SheetId; index: number; label: string }
    | { kind: 'X'; sheet: SheetId; index: number; label: string }
    | null
  >(null);

  const activeSheetId: SheetId = scope === 'shop' ? 'shop' : 'warehouse';
  const activeSheet = getSheet(state, activeSheetId);

  const reps = useMemo(() => getAllReps(activeSheet), [activeSheet]);
  const clients = useMemo(() => getAllClients(activeSheet), [activeSheet]);

  const activeDates = useMemo(() => {
    const s = new Set<string>();
    if (scope === 'warehouse' || scope === 'combined') {
      state.C.forEach((c) => s.add(c.d));
      state.X.forEach((x) => s.add(x.d));
      state.E.forEach((e) => {
        if (e.t === 'sale') s.add(e.d);
      });
    }
    if (scope === 'shop' || scope === 'combined') {
      state.shop.C.forEach((c) => s.add(c.d));
      state.shop.X.forEach((x) => s.add(x.d));
      state.shop.E.forEach((e) => {
        if (e.t === 'sale') s.add(e.d);
      });
    }
    return s;
  }, [state.C, state.X, state.E, state.shop.C, state.shop.X, state.shop.E, scope]);

  const dayCollections = useMemo(() => {
    const list: { sheet: SheetId; item: CollectionItem; index: number }[] = [];
    if (scope === 'warehouse' || scope === 'combined') {
      state.C.forEach((item, index) => {
        if (item.d === date) list.push({ sheet: 'warehouse', item, index });
      });
    }
    if (scope === 'shop' || scope === 'combined') {
      state.shop.C.forEach((item, index) => {
        if (item.d === date) list.push({ sheet: 'shop', item, index });
      });
    }
    return list;
  }, [state.C, state.shop.C, date, scope]);

  const daySaleEntries = useMemo(() => {
    const list: {
      sheet: SheetId;
      entry: Entry;
      index: number;
      amt: number;
      payStatus: PaymentStatus;
      receivedAmt: number;
    }[] = [];
    const collect = (sheet: SheetId) => {
      const sheetData = getSheet(state, sheet);
      sheetData.E.forEach((entry, index) => {
        if (entry.d !== date || entry.t !== 'sale') return;
        const autoAmt = calcEntryTotal(sheetData.P, entry.q);
        const amt = Number(entry.amt) > 0 ? Number(entry.amt) : autoAmt;
        const payStatus: PaymentStatus =
          entry.payStatus === 'cash' || entry.payStatus === 'transfer'
            ? entry.payStatus
            : 'pending';
        const receivedAmt =
          payStatus === 'pending'
            ? 0
            : Number(entry.paidAmt) > 0
            ? Number(entry.paidAmt)
            : amt;
        list.push({ sheet, entry, index, amt, payStatus, receivedAmt });
      });
    };
    if (scope === 'warehouse' || scope === 'combined') collect('warehouse');
    if (scope === 'shop' || scope === 'combined') collect('shop');
    return list;
  }, [state, date, scope]);

  const dayExpenses = useMemo(() => {
    const list: { sheet: SheetId; item: ExpenseItem; index: number }[] = [];
    if (scope === 'warehouse' || scope === 'combined') {
      state.X.forEach((item, index) => {
        if (item.d === date) list.push({ sheet: 'warehouse', item, index });
      });
    }
    if (scope === 'shop' || scope === 'combined') {
      state.shop.X.forEach((item, index) => {
        if (item.d === date) list.push({ sheet: 'shop', item, index });
      });
    }
    return list;
  }, [state.X, state.shop.X, date, scope]);

  const whStats = useMemo(() => computeDaySheetStats(state, 'warehouse', date), [state, date]);
  const shopStats = useMemo(() => computeDaySheetStats(state, 'shop', date), [state, date]);

  const combinedStats = useMemo<DaySheetStats>(
    () => ({
      sales: whStats.sales + shopStats.sales,
      cash: whStats.cash + shopStats.cash,
      tr: whStats.tr + shopStats.tr,
      coin: whStats.coin + shopStats.coin,
      paid: whStats.paid + shopStats.paid,
      balance: whStats.balance + shopStats.balance,
      expenses: whStats.expenses + shopStats.expenses,
      cashInHand: whStats.cashInHand + shopStats.cashInHand,
      startBal: whStats.startBal + shopStats.startBal,
      saleCash: whStats.saleCash + shopStats.saleCash,
      saleTr: whStats.saleTr + shopStats.saleTr,
      pendingSaleAmt: whStats.pendingSaleAmt + shopStats.pendingSaleAmt,
      pendingSaleCount: whStats.pendingSaleCount + shopStats.pendingSaleCount,
      txCount: whStats.txCount + shopStats.txCount,
    }),
    [whStats, shopStats]
  );

  const totals =
    scope === 'warehouse' ? whStats : scope === 'shop' ? shopStats : combinedStats;

  const whSharePct =
    combinedStats.paid > 0 ? Math.round((whStats.paid / combinedStats.paid) * 100) : 0;
  const shopSharePct = combinedStats.paid > 0 ? 100 - whSharePct : 0;

  const draftAmount = (Number(form.qty) || 0) * (Number(form.price) || 0);
  const draftPaid = (Number(form.cash) || 0) + (Number(form.tr) || 0) + (Number(form.coin) || 0);
  const draftBalance = draftAmount - draftPaid;

  const handleSaveCollection = (e: React.FormEvent) => {
    e.preventDefault();
    const cl = form.cl.trim();
    if (!cl) {
      onToast('Enter client name');
      return;
    }
    const payload: CollectionItem = {
      d: date,
      rep: form.rep.trim(),
      cl,
      item: form.item.trim(),
      qty: Number(form.qty) || 0,
      price: Number(form.price) || 0,
      cash: Number(form.cash) || 0,
      tr: Number(form.tr) || 0,
      coin: Number(form.coin) || 0,
      rem: form.rem.trim(),
    };
    const targetSheet = editTarget ? editTarget.sheet : activeSheetId;
    onSaveCollection(targetSheet, payload, editTarget ? editTarget.index : null);
    setForm(emptyForm(editTarget === null ? payload.rep : ''));
    setEditTarget(null);
  };

  const handleEditCollection = (sheet: SheetId, item: CollectionItem, index: number) => {
    if (scope === 'combined') {
      onScopeChange(sheet);
    }
    setForm({
      rep: item.rep,
      cl: item.cl,
      item: item.item,
      qty: item.qty ? String(item.qty) : '',
      price: item.price ? String(item.price) : '',
      cash: item.cash ? String(item.cash) : '',
      tr: item.tr ? String(item.tr) : '',
      coin: item.coin ? String(item.coin) : '',
      rem: item.rem,
    });
    setEditTarget({ sheet, index });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmt);
    if (!amt || amt <= 0) {
      onToast('Enter expense amount');
      return;
    }
    onAddExpense(activeSheetId, { d: date, n: expName.trim() || 'Expense', amt });
    setExpName('');
    setExpAmt('');
  };

  const fillFullPayment = (channel: 'cash' | 'tr') => {
    if (draftAmount <= 0) return;
    if (channel === 'cash') {
      setForm((f) => ({ ...f, cash: String(draftAmount), tr: '', coin: '' }));
    } else {
      setForm((f) => ({ ...f, cash: '', tr: String(draftAmount), coin: '' }));
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white">
            {t('daily_collection')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t('wh')} &amp; {t('shop')} · {date}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-xs font-num font-semibold text-slate-500 dark:text-slate-400">
            {date}
          </div>
          <button
            type="button"
            onClick={() => {
              const lines = [
                `Dorar Daily Collection — ${date}`,
                `Total Received: ${fmtSAR(combinedStats.paid)}`,
                `Cash: ${fmtSAR(combinedStats.cash)} | Transfer: ${fmtSAR(combinedStats.tr)}${combinedStats.coin > 0 ? ` | Coins: ${fmtSAR(combinedStats.coin)}` : ''}`,
                `Warehouse: ${fmtSAR(whStats.paid)} (Cash ${fmtSAR(whStats.cash)}, TR ${fmtSAR(whStats.tr)})`,
                `Shop: ${fmtSAR(shopStats.paid)} (Cash ${fmtSAR(shopStats.cash)}, TR ${fmtSAR(shopStats.tr)})`,
                `Cash in Hand: ${fmtSAR(combinedStats.cashInHand)}`,
                `Expenses: ${fmtSAR(combinedStats.expenses)} | Pending: ${fmtSAR(combinedStats.pendingSaleAmt)}`,
              ];
              void shareTextSummary('Daily Collection', lines.join('\n'), onToast);
            }}
            aria-label="Share daily collection"
            title="Share"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] inline-flex items-center justify-center transition-colors shrink-0"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Top Date Strip for Quick Day Switching */}
      <DateStrip date={date} onChange={onDateChange} activeDates={activeDates} />

      {/* Executive Collection Overview: Today's Total + Warehouse vs Shop Split */}
      <div className="space-y-3">
        {/* Hero Total Received Card */}
        <button
          type="button"
          onClick={() => {
            setEditTarget(null);
            setForm(emptyForm());
            onScopeChange('combined');
          }}
          className={`relative overflow-hidden w-full text-left rounded-[22px] bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border p-4 sm:p-5 text-white transition-all shadow-lg shadow-black/25 ${
            scope === 'combined'
              ? 'border-[#2de2c4]/60 ring-2 ring-[#2de2c4]/20'
              : 'border-[#1f4a3b] hover:border-[#2de2c4]/45'
          }`}
        >
          <div
            className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-64 h-36 rounded-full bg-[#2de2c4]/18 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#c8ff4d]">
                Today&apos;s Total Collection (WH + Shop)
              </div>
              <div className="mt-1 text-3xl sm:text-4xl font-bold font-num tracking-tight text-white">
                {fmtSAR(combinedStats.paid)}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-num text-slate-300">
                <span>Cash {fmtSAR(combinedStats.cash)}</span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>Transfer {fmtSAR(combinedStats.tr)}</span>
                {combinedStats.coin > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>Coins {fmtSAR(combinedStats.coin)}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex sm:flex-col items-end gap-x-4 gap-y-1 text-right font-num shrink-0">
              <div>
                <div className="text-[11px] text-slate-400">Cash in Hand</div>
                <div className="text-lg font-bold text-[#c8ff4d]">
                  {fmtSAR(combinedStats.cashInHand)}
                </div>
              </div>
              <div className="text-[11px] text-slate-400">
                {combinedStats.pendingSaleCount > 0 ? (
                  <span className="text-amber-300 font-semibold">
                    {combinedStats.pendingSaleCount} Pending · {fmtSAR(combinedStats.pendingSaleAmt)}
                  </span>
                ) : (
                  <span>Expenses {fmtSAR(combinedStats.expenses)}</span>
                )}
              </div>
            </div>
          </div>

          {/* Warehouse vs Shop Share Bar */}
          {combinedStats.paid > 0 && (
            <div className="mt-4 space-y-1.5">
              <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden flex">
                <div
                  className="h-full bg-[#c8ff4d] transition-all"
                  style={{ width: `${whSharePct}%` }}
                />
                <div
                  className="h-full bg-[#2de2c4] transition-all"
                  style={{ width: `${shopSharePct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-num text-slate-300">
                <span>
                  Warehouse <strong className="text-[#c8ff4d]">{whSharePct}%</strong>
                </span>
                <span>
                  Shop <strong className="text-[#2de2c4]">{shopSharePct}%</strong>
                </span>
              </div>
            </div>
          )}
        </button>

        {/* Separate Warehouse & Shop Collection Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              {
                id: 'warehouse' as const,
                label: 'Warehouse Collection',
                sub: 'Wholesale & rep cash / transfer',
                icon: Warehouse,
                stats: whStats,
                pct: whSharePct,
              },
              {
                id: 'shop' as const,
                label: 'Shop Collection',
                sub: 'Counter sales & cash drawer',
                icon: Store,
                stats: shopStats,
                pct: shopSharePct,
              },
            ] as const
          ).map(({ id, label, sub, icon: Icon, stats, pct }) => {
            const active = scope === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setEditTarget(null);
                  setForm(emptyForm());
                  onScopeChange(id);
                }}
                className={`text-left rounded-[22px] p-4 border transition-all space-y-3 ${
                  active
                    ? 'bg-[#ecfcf7] dark:bg-[#13261e] border-[#22c9ad] dark:border-[#c8ff4d] ring-2 ring-[#c8ff4d]/20'
                    : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] hover:border-[#a8e328]/70 dark:hover:border-[#c8ff4d]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                          : 'bg-[#eef4f1] dark:bg-[#1c2420] text-[#0e7562] dark:text-[#c8ff4d]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                        {label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {sub}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-num font-bold text-[#0e7562] dark:text-[#c8ff4d] shrink-0">
                    {combinedStats.paid > 0 ? `${pct}%` : '—'}
                  </span>
                </div>

                <div>
                  <div className="text-2xl font-bold font-num text-[#141A17] dark:text-white">
                    {fmtSAR(stats.paid)}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-num text-slate-600 dark:text-slate-300">
                    <span>Cash {fmtSAR(stats.cash)}</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <span>Transfer {fmtSAR(stats.tr)}</span>
                    {stats.coin > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span>Coins {fmtSAR(stats.coin)}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#cfddd6]/80 dark:border-[#26322c] flex items-center justify-between gap-2 text-[11px] font-num text-slate-500 dark:text-slate-400">
                  <span>
                    Drawer:{' '}
                    <strong className="text-[#141A17] dark:text-white">
                      {fmtSAR(stats.cashInHand)}
                    </strong>
                  </span>
                  <span>
                    {stats.pendingSaleCount > 0 ? (
                      <span className="text-amber-700 dark:text-amber-400 font-semibold">
                        Pending {fmtSAR(stats.pendingSaleAmt)}
                      </span>
                    ) : (
                      <span>Exp {fmtSAR(stats.expenses)}</span>
                    )}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <SheetSwitcher
        scope={scope}
        onChange={(next) => {
          setEditTarget(null);
          setForm(emptyForm());
          onScopeChange(next);
        }}
        combinedLabel="Combined"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-5 space-y-4">

          {/* Cash Reconciliation Hero Card */}
          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#e2ece7] dark:border-[#26322c]">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {scope === 'combined' ? 'Total Cash in Hand' : 'Cash in Hand'}
                </div>
                <div className="mt-0.5 text-3xl font-bold font-num text-[#0e7562] dark:text-[#c8ff4d]">
                  {fmt(totals.cashInHand)}
                </div>
              </div>
              {scope === 'combined' ? (
                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Start Balance
                  </div>
                  <div className="mt-1 text-base font-bold font-num text-[#141A17] dark:text-white">
                    {fmt(totals.startBal)}
                  </div>
                </div>
              ) : (
                <div className="text-right">
                  <label
                    htmlFor="start-balance"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Start Balance ({scope === 'shop' ? 'Shop' : 'WH'})
                  </label>
                  <input
                    id="start-balance"
                    type="number"
                    inputMode="decimal"
                    value={activeSheet.sb}
                    onChange={(e) =>
                      onUpdateStartBalance(activeSheetId, Number(e.target.value) || 0)
                    }
                    className="w-28 min-h-[38px] px-2.5 py-1 text-right font-num text-sm font-semibold rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]/60">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Sales</div>
                <div className="mt-0.5 text-base font-bold font-num text-[#141A17] dark:text-white">
                  {fmt(totals.sales)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]/60">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Paid</div>
                <div className="mt-0.5 text-base font-bold font-num text-[#0e7562] dark:text-[#c8ff4d]">
                  {fmt(totals.paid)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]/60">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Balance</div>
                <div
                  className={`mt-0.5 text-base font-bold font-num ${
                    totals.balance > 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[#141A17] dark:text-white'
                  }`}
                >
                  {fmt(totals.balance)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-1 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Cash</div>
                <div className="font-num font-semibold text-[#141A17] dark:text-white">
                  {fmt(totals.cash)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Transfer</div>
                <div className="font-num font-semibold text-[#141A17] dark:text-white">
                  {fmt(totals.tr)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Coins</div>
                <div className="font-num font-semibold text-[#141A17] dark:text-white">
                  {fmt(totals.coin)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Expenses</div>
                <div className="font-num font-semibold text-amber-700 dark:text-amber-400">
                  {fmt(totals.expenses)}
                </div>
              </div>
            </div>

            {(totals.saleCash > 0 || totals.saleTr > 0 || totals.pendingSaleCount > 0) && (
              <div className="pt-2.5 border-t border-[#e2ece7] dark:border-[#26322c] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-num text-slate-500 dark:text-slate-400">
                <span>
                  Sales Cash:{' '}
                  <strong className="text-[#0e7562] dark:text-[#c8ff4d]">
                    {fmtSAR(totals.saleCash)}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Sales Transfer:{' '}
                  <strong className="text-[#141A17] dark:text-white">
                    {fmtSAR(totals.saleTr)}
                  </strong>
                </span>
                {totals.pendingSaleCount > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-amber-700 dark:text-amber-400 font-semibold">
                      {totals.pendingSaleCount} Pending ({fmtSAR(totals.pendingSaleAmt)})
                    </span>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Daily Expenses Card */}
          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
              Daily Expenses
            </h2>
            {scope !== 'combined' && (
              <form onSubmit={handleAddExpenseSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={expName}
                  onChange={(e) => setExpName(e.target.value)}
                  placeholder="e.g. Unloading, Fuel"
                  className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={expAmt}
                  onChange={(e) => setExpAmt(e.target.value)}
                  placeholder="Amt"
                  className="w-24 min-h-[44px] px-2.5 py-2 text-center font-num rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  aria-label="Add expense"
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] dark:bg-[#c8ff4d] dark:hover:bg-[#b6f035] text-[#0a0c0a] dark:text-[#0a0c0a] text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  Add
                </button>
              </form>
            )}

            {dayExpenses.length === 0 ? (
              scope === 'combined' ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No expenses logged for {date}.
                </p>
              ) : null
            ) : (
              <div className="divide-y divide-[#e2ece7] dark:divide-[#26322c] pt-1">
                {dayExpenses.map(({ sheet, item, index }) => (
                  <div
                    key={`${sheet}-${index}`}
                    className="py-2 flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="text-slate-700 dark:text-slate-300 truncate">
                      {scope === 'combined' && (
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1.5">
                          [{sheet === 'shop' ? 'Shop' : 'WH'}]
                        </span>
                      )}
                      {item.n}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-num font-semibold text-[#141A17] dark:text-white">
                        {fmt(item.amt)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'X',
                            sheet,
                            index,
                            label: `${item.n} (${fmt(item.amt)})`,
                          })
                        }
                        aria-label={`Delete expense ${item.n}`}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {scope === 'combined' ? (
            <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  Add Collection or Expense
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select Warehouse or Shop above to record a new payment.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onScopeChange('warehouse')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#eef4f1] dark:hover:bg-[#222c27]"
                >
                  Open Warehouse
                </button>
                <button
                  type="button"
                  onClick={() => onScopeChange('shop')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#c8ff4d] dark:bg-[#c8ff4d] text-[#0a0c0a] dark:text-[#0a0c0a] text-xs font-semibold"
                >
                  Open Shop
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSaveCollection}
              className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  {editTarget !== null
                    ? `Edit ${editTarget.sheet === 'shop' ? 'Shop' : 'Warehouse'} Collection`
                    : `Add ${scope === 'shop' ? 'Shop' : 'Warehouse'} Collection`}
                </h2>
                {editTarget !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditTarget(null);
                      setForm(emptyForm());
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Sales Rep
                  </label>
                  {customRepMode ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={form.rep}
                        onChange={(e) => setForm({ ...form, rep: e.target.value })}
                        placeholder="Type new name"
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm text-[#141A17] dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setCustomRepMode(false)}
                        className="min-h-[44px] px-3 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-[#eef4f1] dark:bg-[#1c2420] text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                      >
                        List
                      </button>
                    </div>
                  ) : (
                    <select
                      value={reps.includes(form.rep) ? form.rep : form.rep ? '__custom__' : ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__new__') {
                          setForm({ ...form, rep: '' });
                          setCustomRepMode(true);
                          return;
                        }
                        if (val === '__custom__') return;
                        setForm({ ...form, rep: val });
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm text-[#141A17] dark:text-white"
                    >
                      <option value="">Select sales rep...</option>
                      {reps.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                      {form.rep && !reps.includes(form.rep) && (
                        <option value="__custom__">{form.rep}</option>
                      )}
                      <option value="__new__">+ Type new name...</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Client *
                  </label>
                  <input
                    type="text"
                    value={form.cl}
                    onFocus={() => setClientFocused(true)}
                    onBlur={() => setTimeout(() => setClientFocused(false), 160)}
                    onChange={(e) => setForm({ ...form, cl: e.target.value })}
                    placeholder="Client name"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm text-[#141A17] dark:text-white"
                  />
                  {clientFocused && clients.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {clients
                        .filter((c) =>
                          c.toLowerCase().includes(form.cl.trim().toLowerCase())
                        )
                        .slice(0, 6)
                        .map((c) => (
                          <button
                            key={c}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setForm({ ...form, cl: c });
                              setClientFocused(false);
                            }}
                            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-[#cfddd6] dark:hover:bg-[#26332d]"
                          >
                            {c}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Item
                  </label>
                  <input
                    type="text"
                    value={form.item}
                    onChange={(e) => setForm({ ...form, item: e.target.value })}
                    placeholder="e.g. L1 / Oil"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Qty
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={form.qty}
                    onChange={(e) => setForm({ ...form, qty: e.target.value })}
                    placeholder="0"
                    className="w-full min-h-[44px] px-2 py-2 text-center font-num rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Price
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    placeholder="0"
                    className="w-full min-h-[44px] px-2 py-2 text-center font-num rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </div>
              </div>

              {draftAmount > 0 && (
                <div className="px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    Bill Amount:{' '}
                    <strong className="font-num text-[#141A17] dark:text-white">
                      {fmt(draftAmount)}
                    </strong>
                    {' · '}
                    Balance:{' '}
                    <strong
                      className={`font-num ${
                        draftBalance > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-[#0e7562] dark:text-[#c8ff4d]'
                      }`}
                    >
                      {fmt(draftBalance)}
                    </strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fillFullPayment('cash')}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#e2ece7]"
                    >
                      Full Cash
                    </button>
                    <button
                      type="button"
                      onClick={() => fillFullPayment('tr')}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#e2ece7]"
                    >
                      Full Transfer
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Cash
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={form.cash}
                    onChange={(e) => setForm({ ...form, cash: e.target.value })}
                    placeholder="0"
                    className="w-full min-h-[44px] px-2 py-2 text-center font-num rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Transfer
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={form.tr}
                    onChange={(e) => setForm({ ...form, tr: e.target.value })}
                    placeholder="0"
                    className="w-full min-h-[44px] px-2 py-2 text-center font-num rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Coins
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={form.coin}
                    onChange={(e) => setForm({ ...form, coin: e.target.value })}
                    placeholder="0"
                    className="w-full min-h-[44px] px-2 py-2 text-center font-num rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={form.rem}
                  onChange={(e) => setForm({ ...form, rem: e.target.value })}
                  placeholder="Return / remarks (optional)"
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] dark:bg-[#c8ff4d] dark:hover:bg-[#b6f035] text-[#0a0c0a] dark:text-[#0a0c0a] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editTarget !== null ? 'Update Collection' : 'Save Collection'}</span>
                </button>
              </div>
            </form>
          )}

          {dayCollections.length === 0 ? (
            <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No collections logged for {date}.
            </div>
          ) : (
            <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl divide-y divide-[#e2ece7] dark:divide-[#26322c]">
              {dayCollections.map(({ sheet, item: c, index }) => {
                const amt = c.qty * c.price;
                const paid = c.cash + c.tr + c.coin;
                const bal = amt - paid;
                return (
                  <div
                    key={`${sheet}-${index}`}
                    className="p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {scope === 'combined' && (
                          <span className="font-semibold text-slate-700 dark:text-slate-200 mr-1.5">
                            {sheet === 'shop' ? 'Shop' : 'Warehouse'} ·
                          </span>
                        )}
                        <span>{c.rep || 'Direct'}</span>
                        {c.item && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>
                              {c.item} ({fmt(c.qty)} × {fmt(c.price)})
                            </span>
                          </>
                        )}
                      </div>
                      <div className="mt-0.5 text-base font-semibold text-[#141A17] dark:text-white truncate">
                        {c.cl}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-num text-slate-600 dark:text-slate-400">
                        <span>Bill {fmt(amt)}</span>
                        <span className="text-[#0e7562] dark:text-[#c8ff4d] font-semibold">
                          Paid {fmt(paid)}
                        </span>
                        <span
                          className={
                            bal > 0
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          Bal {fmt(bal)}
                        </span>
                      </div>
                      {(c.cash > 0 || c.tr > 0 || c.coin > 0 || c.rem) && (
                        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {[
                            c.cash > 0 ? `Cash ${fmt(c.cash)}` : '',
                            c.tr > 0 ? `Transfer ${fmt(c.tr)}` : '',
                            c.coin > 0 ? `Coins ${fmt(c.coin)}` : '',
                            c.rem,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditCollection(sheet, c, index)}
                        aria-label={`Edit collection for ${c.cl}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'C',
                            sheet,
                            index,
                            label: `${c.cl} (${fmt(paid)})`,
                          })
                        }
                        aria-label={`Delete collection for ${c.cl}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {/* Auto-Synced Paid & Pending Sales from Entry Register */}
          {daySaleEntries.length > 0 && (
            <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#141A17] dark:text-white">
                    Sales Payments (Auto-Synced)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cash Paid &amp; Transfer sales automatically count in Cash in Hand &amp; totals
                  </p>
                </div>
                <span className="text-xs font-num font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {daySaleEntries.length} {daySaleEntries.length === 1 ? 'sale' : 'sales'}
                </span>
              </div>

              <div className="divide-y divide-[#e2ece7] dark:divide-[#26322c]">
                {daySaleEntries.map(({ sheet, entry, index, amt, payStatus, receivedAmt }) => {
                  const sheetProducts = getSheet(state, sheet).P;
                  const itemsSummary = Object.entries(entry.q)
                    .map(([k, v]) => `${productName(sheetProducts, k)} ×${fmt(Number(v) || 0)}`)
                    .join(', ');
                  return (
                    <div key={`${sheet}-sale-${entry.id || index}`} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {scope === 'combined' && (
                              <span className="font-semibold text-slate-700 dark:text-slate-200 mr-1.5">
                                {sheet === 'shop' ? 'Shop' : 'Warehouse'} ·
                              </span>
                            )}
                            <span>{entry.rep || 'Direct'}</span>
                            {entry.payNote && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{entry.payNote}</span>
                              </>
                            )}
                          </div>
                          <div className="mt-0.5 text-sm font-bold text-[#141A17] dark:text-white truncate">
                            {entry.cl || 'Walk-in / Sale'}
                          </div>
                          {itemsSummary && (
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                              {itemsSummary}
                            </div>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold font-num text-[#141A17] dark:text-white">
                            {fmtSAR(amt)}
                          </div>
                          <div
                            className={`text-[11px] font-num font-semibold ${
                              payStatus === 'pending'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-[#0e7562] dark:text-[#c8ff4d]'
                            }`}
                          >
                            {payStatus === 'cash'
                              ? `Cash ${fmtSAR(receivedAmt)}`
                              : payStatus === 'transfer'
                              ? `Transfer ${fmtSAR(receivedAmt)}`
                              : 'Pending'}
                          </div>
                        </div>
                      </div>

                      {onUpdatePayment && (
                        <div
                          className="flex items-center gap-1.5 flex-wrap"
                          role="group"
                          aria-label="Update sale payment status"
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
                                    paidAmt: opt.id === 'pending' ? 0 : amt,
                                  })
                                }
                                className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors flex items-center gap-1 whitespace-nowrap ${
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
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title={deleteTarget?.kind === 'X' ? 'Delete expense?' : 'Delete collection?'}
        description={
          deleteTarget
            ? `Remove ${deleteTarget.label} from ${
                deleteTarget.sheet === 'shop' ? 'Shop' : 'Warehouse'
              } (${date})?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            if (deleteTarget.kind === 'C') onDeleteCollection(deleteTarget.sheet, deleteTarget.index);
            else onDeleteExpense(deleteTarget.sheet, deleteTarget.index);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
