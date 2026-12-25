import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Plus,
  Receipt,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { fmtSAR } from '../data/seed';
import { useI18n } from '../lib/i18n';
import { processProofPhoto } from '../lib/photoImage';
import { shareTextSummary } from '../lib/shareSummary';
import { SALESMAN_EXPENSE_CATEGORIES } from '../lib/validation';
import {
  SalesmanExpenseCategory,
  SalesmanExpenseItem,
  SheetId,
} from '../types/warehouse';
import { DatePickerBar } from './DatePickerBar';

interface SalesmanExpensesViewProps {
  defaultSheet: SheetId;
  repName: string;
  userEmail: string;
  displayName?: string;
  date: string;
  onDateChange: (d: string) => void;
  expenses: SalesmanExpenseItem[];
  onAddExpense: (item: Omit<SalesmanExpenseItem, 'id' | 'createdAtMs'>) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onToast: (msg: string) => void;
}

export const SalesmanExpensesView: React.FC<SalesmanExpensesViewProps> = ({
  defaultSheet,
  repName,
  userEmail,
  displayName,
  date,
  onDateChange,
  expenses,
  onAddExpense,
  onDeleteExpense,
  onToast,
}) => {
  const { t } = useI18n();
  const sourceFilter: 'all' | SheetId = 'all';
  const [viewMode, setViewMode] = useState<'day' | 'month'>('day');
  const [categoryFilter, setCategoryFilter] = useState<'all' | SalesmanExpenseCategory>('all');
  const [showAddModal, setShowAddModal] = useState(false);

  const [expDate, setExpDate] = useState<string>(date);
  const [expSheet, setExpSheet] = useState<SheetId>(defaultSheet);
  const [expCategory, setExpCategory] = useState<SalesmanExpenseCategory>('Vehicle Work');
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');
  const [expReceiptData, setExpReceiptData] = useState<string>('');
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ src: string; title: string } | null>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const [savingExp, setSavingExp] = useState(false);

  const needsRepSetup = !repName.trim();
  const monthKey = date.slice(0, 7);

  const scopedExpenses = useMemo(
    () =>
      expenses.filter((x) => sourceFilter === 'all' || x.sheet === sourceFilter),
    [expenses, sourceFilter]
  );

  const dayExpenses = useMemo(
    () =>
      scopedExpenses
        .filter((x) => x.d === date)
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
    [scopedExpenses, date]
  );

  const monthExpenses = useMemo(
    () =>
      scopedExpenses
        .filter((x) => x.d.slice(0, 7) === monthKey)
        .sort((a, b) => {
          if (b.d !== a.d) return b.d.localeCompare(a.d);
          return (b.createdAtMs || 0) - (a.createdAtMs || 0);
        }),
    [scopedExpenses, monthKey]
  );

  const activeBaseList = viewMode === 'day' ? dayExpenses : monthExpenses;

  const visibleExpenses = useMemo(
    () =>
      categoryFilter === 'all'
        ? activeBaseList
        : activeBaseList.filter((x) => x.category === categoryFilter),
    [activeBaseList, categoryFilter]
  );

  const dayTotal = useMemo(
    () => Math.round(dayExpenses.reduce((sum, x) => sum + (Number(x.amt) || 0), 0) * 100) / 100,
    [dayExpenses]
  );

  const monthTotal = useMemo(
    () => Math.round(monthExpenses.reduce((sum, x) => sum + (Number(x.amt) || 0), 0) * 100) / 100,
    [monthExpenses]
  );

  const categoryTotals = useMemo(() => {
    const map = new Map<SalesmanExpenseCategory, { amt: number; count: number }>();
    for (const item of activeBaseList) {
      const prev = map.get(item.category) || { amt: 0, count: 0 };
      map.set(item.category, {
        amt: Math.round((prev.amt + (Number(item.amt) || 0)) * 100) / 100,
        count: prev.count + 1,
      });
    }
    return Array.from(map.entries()).sort((a, b) => b[1].amt - a[1].amt);
  }, [activeBaseList]);

  const openAddModal = () => {
    setExpDate(date);
    setExpSheet(sourceFilter === 'all' ? defaultSheet : sourceFilter);
    setShowAddModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(expAmt);
    if (!Number.isFinite(num) || num <= 0) {
      onToast('Enter a valid expense amount');
      return;
    }
    if (!repName.trim()) {
      onToast('Ask Admin to assign your Rep Name first');
      return;
    }
    setSavingExp(true);
    try {
      const targetDate = expDate || date;
      await onAddExpense({
        d: targetDate,
        rep: repName.trim(),
        email: userEmail,
        sheet: sourceFilter === 'all' ? expSheet : sourceFilter,
        category: expCategory,
        note: expNote.trim(),
        amt: Math.round(num * 100) / 100,
        ...(expReceiptData ? { receiptData: expReceiptData } : {}),
      });
      if (targetDate !== date) {
        onDateChange(targetDate);
      }
      setExpAmt('');
      setExpNote('');
      setExpReceiptData('');
      setShowAddModal(false);
    } finally {
      setSavingExp(false);
    }
  };

  const handleReceiptPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessingPhoto(true);
    try {
      const dataUrl = await processProofPhoto(file);
      setExpReceiptData(dataUrl);
      onToast('Receipt photo attached');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not process photo');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleShare = () => {
    const list = visibleExpenses;
    const periodLabel = viewMode === 'day' ? date : monthKey;
    const total = Math.round(list.reduce((s, x) => s + (Number(x.amt) || 0), 0) * 100) / 100;
    const scopeLabel =
      sourceFilter === 'all'
        ? 'Warehouse + Shop'
        : sourceFilter === 'shop'
        ? 'Shop'
        : 'Warehouse';
    const lines = [
      `🧾 Dorar Salesman Expenses`,
      `Name: ${repName || displayName || userEmail}`,
      `Source: ${scopeLabel}`,
      `Period: ${periodLabel}`,
      `────────────────`,
      `Total: ${fmtSAR(total)} (${list.length})`,
    ];
    if (list.length > 0) {
      lines.push('');
      list.forEach((x) => {
        lines.push(
          `• ${viewMode === 'month' ? `${x.d} · ` : ''}${x.category} (${
            x.sheet === 'shop' ? 'Shop' : 'WH'
          }): ${fmtSAR(x.amt)}${x.note ? ` — ${x.note}` : ''}`
        );
      });
    }
    void shareTextSummary('Salesman Expenses', lines.join('\n'), onToast);
  };

  const visibleTotal = useMemo(
    () => Math.round(visibleExpenses.reduce((s, x) => s + (Number(x.amt) || 0), 0) * 100) / 100,
    [visibleExpenses]
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate leading-tight">
              {t('my_expenses')}
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
              {sourceFilter === 'all'
                ? t('wh_and_shop')
                : sourceFilter === 'shop'
                ? t('shop_only')
                : t('wh_only')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[38px] px-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-xs font-bold text-[#0a0c0a] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>{t('add')}</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            aria-label={t('share')}
            title={t('share')}
            className="min-h-[38px] min-w-[38px] rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-white dark:bg-[#141A17] text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] shrink-0 transition-colors"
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
          Your Salesman account is waiting for Main Admin to assign your <strong>Rep Name</strong> in{' '}
          <strong>Staff Permissions</strong>.
        </div>
      )}

      {/* Redesigned Full-Width Date Picker */}
      <DatePickerBar
        date={date}
        onChange={onDateChange}
        ariaLabel={t('entry_date')}
      />

      {/* Summary Hero Card */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#2b151a] via-[#1b1a1c] to-[#0a0c0a] border border-rose-400/25 text-white rounded-[28px] p-5 space-y-4 shadow-lg shadow-black/20">
        <div
          className="pointer-events-none absolute -top-20 right-1/4 w-64 h-40 rounded-full bg-rose-500/18 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setViewMode('day');
              setCategoryFilter('all');
            }}
            className={`text-left rounded-2xl p-3.5 border transition-all ${
              viewMode === 'day'
                ? 'bg-rose-500/20 border-rose-300/70'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <div className="text-[11px] text-rose-200 flex items-center gap-1.5 font-semibold">
              <Calendar className="w-3.5 h-3.5 text-rose-300" />
              <span>{t('day_total')}</span>
            </div>
            <div className="mt-1.5 text-2xl sm:text-3xl font-num font-bold text-white leading-tight">
              {fmtSAR(dayTotal)}
            </div>
            <div className="mt-1 text-[11px] font-num text-rose-200/80">
              {dayExpenses.length} {dayExpenses.length === 1 ? t('item') : t('items')} · {date}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('month');
              setCategoryFilter('all');
            }}
            className={`text-left rounded-2xl p-3.5 border transition-all ${
              viewMode === 'month'
                ? 'bg-[#c8ff4d]/15 border-[#c8ff4d]/70'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <div className="text-[11px] text-slate-300 flex items-center gap-1.5 font-semibold">
              <Receipt className="w-3.5 h-3.5 text-[#c8ff4d]" />
              <span>{t('month_total')}</span>
            </div>
            <div className="mt-1.5 text-2xl sm:text-3xl font-num font-bold text-[#c8ff4d] leading-tight">
              {fmtSAR(monthTotal)}
            </div>
            <div className="mt-1 text-[11px] font-num text-slate-300/85">
              {monthExpenses.length} {monthExpenses.length === 1 ? t('item') : t('items')} · {monthKey}
            </div>
          </button>
        </div>

        {/* Period Switcher */}
        <div className="relative grid grid-cols-2 gap-1 p-1 rounded-2xl bg-black/35 border border-white/10">
          <button
            type="button"
            onClick={() => setViewMode('day')}
            className={`min-h-[38px] rounded-xl text-xs font-bold transition-colors ${
              viewMode === 'day'
                ? 'bg-white text-[#0a0c0a]'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {t('selected_day')} ({dayExpenses.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('month')}
            className={`min-h-[38px] rounded-xl text-xs font-bold transition-colors ${
              viewMode === 'month'
                ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {t('this_month')} ({monthExpenses.length})
          </button>
        </div>
      </section>

      {/* Category Filter Strip */}
      {categoryTotals.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors ${
              categoryFilter === 'all'
                ? 'bg-[#0a0c0a] dark:bg-white border-[#0a0c0a] dark:border-white text-white dark:text-[#0a0c0a]'
                : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] text-slate-700 dark:text-slate-300'
            }`}
          >
            {t('all')} ({activeBaseList.length})
          </button>
          {categoryTotals.map(([cat, info]) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(active ? 'all' : cat)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-rose-600 border-rose-600 text-white'
                    : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] text-slate-700 dark:text-slate-300'
                }`}
              >
                <span>{cat}</span>
                <span className={`font-num text-[11px] ${active ? 'text-rose-100' : 'text-rose-600 dark:text-rose-400'}`}>
                  {fmtSAR(info.amt)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Expense List */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-[#141A17] dark:text-white tracking-tight">
              {viewMode === 'day' ? date : monthKey}
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-rose-100/80 dark:bg-rose-950/60 text-[11px] font-num font-bold text-rose-700 dark:text-rose-300">
              {visibleExpenses.length}
            </span>
          </div>
          {visibleExpenses.length > 0 && (
            <span className="text-sm font-num font-bold text-rose-600 dark:text-rose-400">
              {fmtSAR(visibleTotal)}
            </span>
          )}
        </div>

        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl divide-y divide-[#e2ece7] dark:divide-[#26322c]">
          {visibleExpenses.length === 0 ? (
            <div className="px-4 py-8 text-center space-y-3">
              <div className="text-sm text-slate-500 dark:text-slate-400">
                {viewMode === 'day'
                  ? `${t('no_expenses_today')} ${date}.`
                  : `${t('no_expenses_month')} ${monthKey}.`}
              </div>
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[40px] px-4 rounded-xl bg-rose-100 hover:bg-rose-200/80 dark:bg-rose-950/70 dark:hover:bg-rose-900/60 text-xs font-bold text-rose-800 dark:text-rose-200 inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>{t('add_expense')}</span>
              </button>
            </div>
          ) : (
            visibleExpenses.map((item) => (
              <div
                key={item.id || `${item.d}-${item.category}-${item.amt}`}
                className="px-4 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        item.sheet === 'shop'
                          ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4]'
                      }`}
                    >
                      {item.sheet === 'shop' ? t('shop') : t('wh')}
                    </span>
                    <span className="text-sm font-bold text-[#141A17] dark:text-white">
                      {item.category}
                    </span>
                    {viewMode === 'month' && (
                      <span className="text-[11px] font-num text-slate-400 dark:text-slate-500">
                        {item.d}
                      </span>
                    )}
                  </div>
                  {item.note && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.note}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.receiptData && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPhoto({
                          src: item.receiptData!,
                          title: `${item.category} · ${item.d} · ${fmtSAR(item.amt)}`,
                        })
                      }
                      aria-label="View receipt photo"
                      title="View receipt photo"
                      className="w-9 h-9 rounded-lg overflow-hidden border border-[#cfddd6] dark:border-[#314139] shrink-0"
                    >
                      <img
                        src={item.receiptData}
                        alt="Receipt thumbnail"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  )}
                  <span className="text-sm font-num font-bold text-rose-600 dark:text-rose-400">
                    {fmtSAR(item.amt)}
                  </span>
                  {item.id && (
                    <button
                      type="button"
                      onClick={() => void onDeleteExpense(item.id!)}
                      aria-label={`${t('delete')} ${item.category}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Add Expense Popup Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={t('add_expense')}
          onClick={() => setShowAddModal(false)}
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#141A17] border border-rose-200 dark:border-rose-900/60 rounded-3xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <Receipt className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-[#141A17] dark:text-white leading-tight">
                    {t('add_expense')}
                  </h3>
                  <div className="text-[11px] font-num text-slate-500 dark:text-slate-400">
                    {expDate}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label={t('close')}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label
                htmlFor="exp-modal-date"
                className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
              >
                {t('entry_date')}
              </label>
              <input
                id="exp-modal-date"
                type="date"
                required
                value={expDate}
                onChange={(e) => e.target.value && setExpDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-semibold text-[#141A17] dark:text-white"
              />
            </div>

            {sourceFilter === 'all' && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#e2ece7] dark:bg-[#1c2420]">
                {(['warehouse', 'shop'] as SheetId[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setExpSheet(s)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors ${
                      expSheet === s
                        ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {s === 'shop' ? t('shop') : t('warehouse')}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {SALESMAN_EXPENSE_CATEGORIES.map((cat) => {
                const active = expCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setExpCategory(cat)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition-colors ${
                      active
                        ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                        : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5">
              <input
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                required
                autoFocus
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                placeholder={t('amount_sar')}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#b4c9bf] dark:border-[#3a4f45] text-base font-num font-bold text-[#141A17] dark:text-white placeholder:font-normal placeholder:text-slate-400"
              />
              <input
                type="text"
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                placeholder={t('note_optional')}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
              />
              <div className="flex items-center gap-2.5">
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleReceiptPick(e)}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={processingPhoto}
                  onClick={() => receiptInputRef.current?.click()}
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-dashed border-[#9eb8ac] dark:border-[#3a4f45] bg-[#eef4f1]/70 dark:bg-[#1c2420]/70 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4 text-[#0e7562] dark:text-[#2de2c4]" />
                  <span>
                    {processingPhoto
                      ? 'Compressing photo…'
                      : expReceiptData
                      ? 'Change Receipt Photo'
                      : 'Attach Receipt Photo (optional)'}
                  </span>
                </button>
                {expReceiptData && (
                  <div className="relative shrink-0">
                    <img
                      src={expReceiptData}
                      alt="Receipt preview"
                      className="w-11 h-11 rounded-xl object-cover border border-[#cfddd6] dark:border-[#314139]"
                    />
                    <button
                      type="button"
                      onClick={() => setExpReceiptData('')}
                      aria-label="Remove receipt photo"
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingExp || processingPhoto || needsRepSetup}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{savingExp ? t('saving') : t('save_expense')}</span>
            </button>
          </form>
        </div>
      )}

      {/* Receipt Photo Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#141A17] rounded-2xl p-3 space-y-2.5 shadow-2xl border border-[#cfddd6] dark:border-[#26322c]"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="text-xs font-bold text-[#141A17] dark:text-white truncate">
                {previewPhoto.title}
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="Close"
                className="w-8 h-8 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewPhoto.src}
              alt={previewPhoto.title}
              className="w-full max-h-[70vh] object-contain rounded-xl bg-black/5 dark:bg-black/30"
            />
          </div>
        </div>
      )}
    </div>
  );
};
