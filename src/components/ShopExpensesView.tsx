import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Receipt, Search, Share2, Trash2, X } from 'lucide-react';
import { fmtSAR, formatShortDate } from '../data/seed';
import { useI18n } from '../lib/i18n';
import { shareTextSummary } from '../lib/shareSummary';
import { ExpenseItem, UserRole } from '../types/warehouse';
import { ConfirmSheet } from './ConfirmSheet';
import {
  DateInputField,
  DatePickerBar,
  MonthPickerBar,
  formatMonthPickerParts,
} from './DatePickerBar';

interface ShopExpensesViewProps {
  expenses: ExpenseItem[];
  date: string;
  onDateChange: (d: string) => void;
  userRole: UserRole;
  currentUid?: string;
  onAddExpense: (exp: ExpenseItem) => Promise<void>;
  onDeleteExpense: (itemId: string) => Promise<void>;
  onToast: (msg: string) => void;
}

const QUICK_NOTES = [
  'Tea / Food',
  'Cleaning',
  'Electricity',
  'Packaging',
  'Repairs',
  'Transport',
  'Shop Rent',
  'Other',
];

export const ShopExpensesView: React.FC<ShopExpensesViewProps> = ({
  expenses,
  date,
  onDateChange,
  userRole,
  currentUid,
  onAddExpense,
  onDeleteExpense,
  onToast,
}) => {
  const { lang } = useI18n();
  const [viewMode, setViewMode] = useState<'day' | 'month'>('day');
  const [monthKey, setMonthKey] = useState(() => date.slice(0, 7));
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [expDate, setExpDate] = useState(date);
  const [expNote, setExpNote] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseItem | null>(null);

  useEffect(() => {
    setMonthKey(date.slice(0, 7));
  }, [date]);

  const activeDates = useMemo(() => new Set(expenses.map((x) => x.d)), [expenses]);
  const activeMonths = useMemo(
    () => new Set(expenses.map((x) => x.d.slice(0, 7))),
    [expenses]
  );

  const dayExpenses = useMemo(
    () =>
      expenses
        .filter((x) => x.d === date)
        .sort((a, b) => (b.id || '').localeCompare(a.id || '')),
    [expenses, date]
  );

  const monthExpenses = useMemo(
    () =>
      expenses
        .filter((x) => x.d.slice(0, 7) === monthKey)
        .sort((a, b) => {
          if (b.d !== a.d) return b.d.localeCompare(a.d);
          return (b.id || '').localeCompare(a.id || '');
        }),
    [expenses, monthKey]
  );

  const dayTotal = useMemo(
    () =>
      Math.round(
        dayExpenses.reduce((sum, x) => sum + (Number(x.amt) || 0), 0) * 100
      ) / 100,
    [dayExpenses]
  );

  const monthTotal = useMemo(
    () =>
      Math.round(
        monthExpenses.reduce((sum, x) => sum + (Number(x.amt) || 0), 0) * 100
      ) / 100,
    [monthExpenses]
  );

  const baseList = viewMode === 'day' ? dayExpenses : monthExpenses;
  const visibleList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter(
      (x) => (x.n || '').toLowerCase().includes(q) || x.d.includes(q)
    );
  }, [baseList, search]);

  const visibleTotal = useMemo(
    () =>
      Math.round(
        visibleList.reduce((sum, x) => sum + (Number(x.amt) || 0), 0) * 100
      ) / 100,
    [visibleList]
  );

  const shortDate = formatShortDate(date);
  const monthParts = useMemo(
    () => formatMonthPickerParts(monthKey, lang),
    [monthKey, lang]
  );
  const dayLabel = `${shortDate.day} ${shortDate.month}`;
  const monthLabel = `${monthParts.monthShort} ${monthParts.yearNum}`;

  const canDeleteItem = (item: ExpenseItem): boolean => {
    if (!item.id) return false;
    if (userRole === 'admin') return true;
    return (
      userRole === 'shop_staff' &&
      Boolean(currentUid) &&
      item.createdBy === currentUid
    );
  };

  const openAddModal = () => {
    setExpDate(date.slice(0, 7) === monthKey ? date : `${monthKey}-01`);
    setExpNote('');
    setExpAmt('');
    setShowAddModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      onToast('Enter a valid expense amount');
      return;
    }
    const cleanNote = expNote.trim() || 'Shop Expense';
    setSaving(true);
    try {
      const targetDate = expDate || date;
      await onAddExpense({
        d: targetDate,
        n: cleanNote,
        amt: Math.round(amt * 100) / 100,
      });
      setShowAddModal(false);
      setExpNote('');
      setExpAmt('');
      if (targetDate !== date) {
        onDateChange(targetDate);
      }
      setMonthKey(targetDate.slice(0, 7));
    } finally {
      setSaving(false);
    }
  };

  const handleShare = () => {
    const periodLabel = viewMode === 'day' ? dayLabel : monthLabel;
    const lines = [
      `Shop Expenses — ${periodLabel}`,
      `Total: ${fmtSAR(visibleTotal)} (${visibleList.length} ${
        visibleList.length === 1 ? 'item' : 'items'
      })`,
      '',
      ...visibleList
        .slice(0, 40)
        .map((x) => `• ${x.d} · ${x.n}: ${fmtSAR(x.amt)}`),
    ];
    void shareTextSummary(
      `Shop Expenses ${periodLabel}`,
      lines.join('\n'),
      onToast
    );
  };

  const handleSelectDay = (nextDate: string) => {
    onDateChange(nextDate);
    setMonthKey(nextDate.slice(0, 7));
    setViewMode('day');
  };

  const handleSelectMonth = (nextMonth: string) => {
    setMonthKey(nextMonth);
    setViewMode('month');
  };

  return (
    <div className="space-y-4">
      {/* Compact Action Bar (title lives in app shell header) */}
      <div className="flex items-center justify-between gap-2.5">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
          Dorar Shop · {viewMode === 'day' ? dayLabel : monthLabel}
        </p>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleShare}
            disabled={visibleList.length === 0}
            aria-label="Share shop expenses"
            className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">Share</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-[0.98] text-[#0a0c0a] text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      {/* Unified Date / Month Picker */}
      {viewMode === 'day' ? (
        <DatePickerBar
          date={date}
          onChange={handleSelectDay}
          activeDates={activeDates}
          activeMonths={activeMonths}
          onSelectMonth={handleSelectMonth}
          ariaLabel="Choose shop expense date or month"
        />
      ) : (
        <MonthPickerBar
          month={monthKey}
          onChange={handleSelectMonth}
          activeMonths={activeMonths}
          activeDates={activeDates}
          onSelectDate={handleSelectDay}
          ariaLabel="Choose shop expense month or date"
        />
      )}

      {/* Interactive Summary Switcher (replaces redundant Day | Month toggle) */}
      <div
        className="grid grid-cols-2 gap-2.5"
        role="tablist"
        aria-label="Expense period"
      >
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'day'}
          onClick={() => setViewMode('day')}
          className={`text-left rounded-2xl p-3.5 border transition-colors cursor-pointer ${
            viewMode === 'day'
              ? 'bg-white dark:bg-[#141A17] border-[#0e7562] dark:border-[#c8ff4d]'
              : 'bg-white/70 dark:bg-[#141A17]/70 border-[#cfddd6] dark:border-[#26322c] hover:bg-white dark:hover:bg-[#141A17]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {dayLabel}
            </span>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                viewMode === 'day'
                  ? 'bg-[#0e7562] dark:bg-[#c8ff4d]'
                  : 'bg-transparent'
              }`}
            />
          </div>
          <div className="mt-1 text-lg font-num font-bold text-[#141A17] dark:text-white truncate">
            {fmtSAR(dayTotal)}
          </div>
          <div className="mt-0.5 text-[11px] font-num text-slate-500 dark:text-slate-400">
            {dayExpenses.length} {dayExpenses.length === 1 ? 'item' : 'items'}
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'month'}
          onClick={() => setViewMode('month')}
          className={`text-left rounded-2xl p-3.5 border transition-colors cursor-pointer ${
            viewMode === 'month'
              ? 'bg-white dark:bg-[#141A17] border-[#0e7562] dark:border-[#c8ff4d]'
              : 'bg-white/70 dark:bg-[#141A17]/70 border-[#cfddd6] dark:border-[#26322c] hover:bg-white dark:hover:bg-[#141A17]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {monthLabel}
            </span>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                viewMode === 'month'
                  ? 'bg-[#0e7562] dark:bg-[#c8ff4d]'
                  : 'bg-transparent'
              }`}
            />
          </div>
          <div className="mt-1 text-lg font-num font-bold text-[#0e7562] dark:text-[#c8ff4d] truncate">
            {fmtSAR(monthTotal)}
          </div>
          <div className="mt-0.5 text-[11px] font-num text-slate-500 dark:text-slate-400">
            {monthExpenses.length} {monthExpenses.length === 1 ? 'item' : 'items'}
          </div>
        </button>
      </div>

      {/* Expense List */}
      <section className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-500 dark:text-slate-400 truncate">
            {viewMode === 'day' ? dayLabel : monthLabel} · {visibleList.length}{' '}
            {visibleList.length === 1 ? 'entry' : 'entries'}
          </span>
          <span className="font-num font-bold text-[#141A17] dark:text-white shrink-0">
            {fmtSAR(visibleTotal)}
          </span>
        </div>

        {baseList.length > 0 && (
          <div className="px-3 py-2.5 border-b border-[#e2ece7] dark:border-[#26322c]">
            <label className="relative block">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search note or date..."
                className="w-full min-h-[38px] pl-9 pr-3 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#dce6e0] dark:border-[#26322c] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
              />
            </label>
          </div>
        )}

        {visibleList.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-[#eef4f1] dark:bg-[#1c2420] text-slate-400 mx-auto flex items-center justify-center">
              <Receipt className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#141A17] dark:text-white">
              {search.trim()
                ? 'No matching expenses'
                : `No expenses for ${viewMode === 'day' ? dayLabel : monthLabel}`}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {search.trim()
                ? 'Try a different note or date.'
                : 'Use Add Expense above to record rent, electricity, tea, or other costs.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#e2ece7] dark:divide-[#26322c]">
            {visibleList.map((item, idx) => {
              const dt = formatShortDate(item.d);
              const deletable = canDeleteItem(item);
              return (
                <div
                  key={item.id || `${item.d}-${idx}`}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#0e7562] dark:text-[#c8ff4d] flex flex-col items-center justify-center shrink-0 leading-none">
                      <span className="text-xs font-num font-bold">{dt.day}</span>
                      <span className="text-[9px] font-semibold uppercase mt-0.5 text-slate-500 dark:text-slate-400">
                        {dt.month}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate">
                        {item.n || 'Shop Expense'}
                      </div>
                      <div className="text-[11px] font-num text-slate-500 dark:text-slate-400">
                        {item.d}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-num font-bold text-[#141A17] dark:text-white">
                      {fmtSAR(item.amt)}
                    </span>
                    {deletable && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete ${item.n}`}
                        className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Shop Expense Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add Shop Expense"
          onClick={() => setShowAddModal(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
            className="w-full sm:max-w-md bg-white dark:bg-[#141A17] border-t sm:border border-[#cfddd6] dark:border-[#26322c] rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(20px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                  Add Shop Expense
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Saved directly to Dorar Shop expenses
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Date
                </span>
                <DateInputField
                  value={expDate}
                  onChange={setExpDate}
                  ariaLabel="Expense date"
                  title="Expense Date"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Quick Note
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_NOTES.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setExpNote(label)}
                      className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        expNote === label
                          ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                          : 'bg-[#f4f8f6] dark:bg-[#0f1512] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Description / Note
                </span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  placeholder="e.g. Electricity bill, Tea, Cleaning..."
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Amount (SAR)
                </span>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={expAmt}
                  onChange={(e) => setExpAmt(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-base font-num font-bold text-[#141A17] dark:text-white"
                />
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="flex-1 min-h-[46px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving…' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title="Delete shop expense?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.n}" (${fmtSAR(deleteTarget.amt)}) on ${deleteTarget.d}?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const id = deleteTarget?.id;
          setDeleteTarget(null);
          if (id) void onDeleteExpense(id);
        }}
      />
    </div>
  );
};
