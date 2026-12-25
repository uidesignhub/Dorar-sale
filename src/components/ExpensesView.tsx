import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../lib/i18n';
import {
  ArrowLeft,
  CloudUpload,
  Download,
  Fuel,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import {
  DetailedExpenseItem,
  DetailedExpenseStatus,
  MONTHS_ORDER,
  downloadLedgerCSV,
  fmtSAR,
  monthNameFromISO,
} from '../types/ledgers';
import { SEED_DETAILED_EXPENSES } from '../data/ledgersSeed';
import {
  deleteDetailedExpense,
  saveDetailedExpense,
  seedDetailedExpenses,
  subscribeDetailedExpenses,
} from '../lib/ledgersStore';
import { ConfirmSheet } from './ConfirmSheet';

interface ExpensesViewProps {
  uid: string;
  onBack: () => void;
  onToast: (msg: string) => void;
  onFatalError: (err: Error) => void;
}

type CategoryKey = 'All' | 'vehicle' | 'loading' | 'diesel' | 'other' | 'packing';

const CATEGORIES: {
  key: Exclude<CategoryKey, 'All'>;
  label: string;
  barClass: string;
  badgeClass: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  {
    key: 'vehicle',
    label: 'Vehicle & Wash',
    barClass: 'bg-[#c8ff4d]',
    badgeClass: 'bg-[#e6fbf5] dark:bg-[#162c22]/70 text-[#175c4a] dark:text-[#c8ff4d]',
    Icon: Wrench,
  },
  {
    key: 'loading',
    label: 'Loading',
    barClass: 'bg-[#2de2c4]',
    badgeClass: 'bg-[#daf8f1] dark:bg-[#152820] text-[#0e7562] dark:text-[#baf53d]',
    Icon: Truck,
  },
  {
    key: 'diesel',
    label: 'Diesel',
    barClass: 'bg-[#19a68e]',
    badgeClass: 'bg-[#e2ece7] dark:bg-[#222c27] text-[#175c4a] dark:text-[#5be9d1]',
    Icon: Fuel,
  },
  {
    key: 'packing',
    label: 'Packing',
    barClass: 'bg-[#2de2c4]',
    badgeClass: 'bg-[#e6fbf5] dark:bg-[#162c22]/50 text-[#0e7562] dark:text-[#c8ff4d]',
    Icon: Package,
  },
  {
    key: 'other',
    label: 'Other',
    barClass: 'bg-rose-500',
    badgeClass: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300',
    Icon: MoreHorizontal,
  },
];

const emptyForm = (): Omit<DetailedExpenseItem, 'id'> => ({
  d: new Date().toISOString().slice(0, 10),
  month: monthNameFromISO(new Date().toISOString().slice(0, 10)),
  person: 'Office',
  purpose: '',
  puncher: 0,
  vehicle: 0,
  loading: 0,
  diesel: 0,
  other: 0,
  packing: 0,
  amount: 0,
  paidBy: '',
  status: 'Done',
});

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  uid,
  onBack,
  onToast,
  onFatalError,
}) => {
  const { t } = useI18n();
  const [items, setItems] = useState<DetailedExpenseItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [importing, setImporting] = useState(false);

  const [catFilter, setCatFilter] = useState<CategoryKey>('All');
  const [monthFilter, setMonthFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [showLimit, setShowLimit] = useState(80);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<DetailedExpenseItem, 'id'>>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<DetailedExpenseItem | null>(null);

  useEffect(() => {
    const unsub = subscribeDetailedExpenses(
      (rows) => {
        setItems(rows);
        setLoaded(true);
      },
      (err) => onFatalError(err instanceof Error ? err : new Error(String(err)))
    );
    return unsub;
  }, [onFatalError]);

  const months = useMemo(() => {
    const set = new Set(items.map((x) => x.month).filter(Boolean));
    return MONTHS_ORDER.filter((m) => set.has(m)).concat(
      Array.from(set).filter((m) => !MONTHS_ORDER.includes(m))
    );
  }, [items]);

  const monthItems = useMemo(
    () => (monthFilter === 'All' ? items : items.filter((x) => x.month === monthFilter)),
    [items, monthFilter]
  );

  const breakdown = useMemo(() => {
    const sums = { vehicle: 0, loading: 0, diesel: 0, other: 0, packing: 0, total: 0 };
    for (const r of monthItems) {
      sums.vehicle += r.vehicle + r.puncher;
      sums.loading += r.loading;
      sums.diesel += r.diesel;
      sums.other += r.other;
      sums.packing += r.packing;
      sums.total += r.amount;
    }
    return sums;
  }, [monthItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthItems.filter((r) => {
      if (catFilter === 'vehicle' && r.vehicle + r.puncher <= 0) return false;
      if (catFilter === 'loading' && r.loading <= 0) return false;
      if (catFilter === 'diesel' && r.diesel <= 0) return false;
      if (catFilter === 'other' && r.other <= 0) return false;
      if (catFilter === 'packing' && r.packing <= 0) return false;
      if (q) {
        const hay = `${r.person} ${r.purpose} ${r.paidBy}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthItems, catFilter, search]);

  const handleImport = async () => {
    setImporting(true);
    try {
      await seedDetailedExpenses(SEED_DETAILED_EXPENSES, uid);
      onToast(`Loaded ${SEED_DETAILED_EXPENSES.length} expense records`);
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setImporting(false);
    }
  };

  const openAdd = () => {
    setEditId(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (row: DetailedExpenseItem) => {
    setEditId(row.id || null);
    setForm({
      d: row.d,
      month: row.month,
      person: row.person,
      purpose: row.purpose,
      puncher: row.puncher,
      vehicle: row.vehicle,
      loading: row.loading,
      diesel: row.diesel,
      other: row.other,
      packing: row.packing,
      amount: row.amount,
      paidBy: row.paidBy,
      status: row.status,
    });
    setModalOpen(true);
  };

  const liveFormTotal =
    (Number(form.puncher) || 0) +
    (Number(form.vehicle) || 0) +
    (Number(form.loading) || 0) +
    (Number(form.diesel) || 0) +
    (Number(form.other) || 0) +
    (Number(form.packing) || 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (liveFormTotal <= 0) {
      onToast('Enter at least one category amount');
      return;
    }
    setSaving(true);
    try {
      await saveDetailedExpense(
        { ...form, month: monthNameFromISO(form.d), amount: liveFormTotal },
        uid,
        editId || undefined
      );
      setModalOpen(false);
      onToast(editId ? 'Expense updated' : 'Expense added');
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    downloadLedgerCSV(
      `detailed_expenses_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Month', 'Person', 'Purpose', 'Puncher', 'Vehicle', 'Loading', 'Diesel', 'Other', 'Packing', 'Total', 'Paid By', 'Status'],
      filtered.map((r) => [
        r.d,
        r.month,
        r.person,
        r.purpose,
        r.puncher,
        r.vehicle,
        r.loading,
        r.diesel,
        r.other,
        r.packing,
        r.amount,
        r.paidBy,
        r.status,
      ])
    );
    onToast('CSV exported');
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Accounts Hub"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#141A17] dark:text-white truncate">
              {t('total_expenses')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('total_expenses_desc')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">CSV</span>
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs sm:text-sm font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {/* Category Breakdown Card + Stacked Bar */}
      <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {monthFilter === 'All' ? 'Total Spend (All Months)' : `${monthFilter} Spend`}
            </p>
            <div className="mt-1 font-num text-3xl font-bold text-[#141A17] dark:text-white">
              {fmtSAR(breakdown.total)}{' '}
              <span className="text-sm font-medium text-slate-400">SAR</span>
            </div>
          </div>
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label="Filter expenses by month"
            className="min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-[#141A17] dark:text-white"
          >
            <option value="All">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {/* Stacked proportional bar */}
        <div className="h-3.5 w-full rounded-full bg-[#e2ece7] dark:bg-[#1c2420] overflow-hidden flex">
          {breakdown.total > 0 &&
            CATEGORIES.map(({ key, barClass }) => {
              const val = breakdown[key];
              const pct = (val / breakdown.total) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={key}
                  className={`${barClass} h-full transition-all`}
                  style={{ width: `${pct}%` }}
                  title={`${key}: ${fmtSAR(val)} (${pct.toFixed(1)}%)`}
                />
              );
            })}
        </div>

        {/* Interactive 5-Category Filter Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <button
            type="button"
            onClick={() => setCatFilter('All')}
            className={`text-left p-2.5 rounded-xl border transition-all ${
              catFilter === 'All'
                ? 'border-slate-900 dark:border-[#cfddd6] bg-[#141A17] dark:bg-[#e2ece7] text-white dark:text-[#0a0c0a]'
                : 'border-[#cfddd6] dark:border-[#26322c] hover:bg-[#eef4f1] dark:hover:bg-[#222c27]'
            }`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
              All Types
            </div>
            <div className="mt-1 font-num text-sm font-bold">{fmtSAR(breakdown.total)}</div>
          </button>

          {CATEGORIES.map(({ key, label, barClass, Icon }) => {
            const active = catFilter === key;
            const val = breakdown[key];
            const pct = breakdown.total > 0 ? Math.round((val / breakdown.total) * 100) : 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setCatFilter(active ? 'All' : key)}
                className={`text-left p-2.5 rounded-xl border transition-all ${
                  active
                    ? 'border-[#0e7562] bg-[#e6fbf5] dark:bg-[#162c22]/50 ring-2 ring-[#c8ff4d]/35'
                    : 'border-[#cfddd6] dark:border-[#26322c] hover:bg-[#eef4f1] dark:hover:bg-[#222c27]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <span className="truncate flex items-center gap-1">
                    <span className={`w-2 h-2 rounded-full ${barClass}`} />
                    {label}
                  </span>
                  <span className="font-num">{pct}%</span>
                </div>
                <div className="mt-1 font-num text-sm font-bold text-[#141A17] dark:text-white flex items-center gap-1">
                  <Icon className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{fmtSAR(val)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* One-time Seed Banner */}
      {loaded && items.length === 0 && (
        <section className="bg-white dark:bg-[#141A17] border border-dashed border-rose-500/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-[#141A17] dark:text-white">
              Detailed Expenses sheet is empty
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Import all {SEED_DETAILED_EXPENSES.length} expense rows across Vehicle, Loading, Diesel, Packing, and Other categories.
            </p>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={() => void handleImport()}
            className="min-h-[44px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0"
          >
            <CloudUpload className="w-4 h-4" />
            <span>{importing ? 'Importing...' : 'Load Sheet Data'}</span>
          </button>
        </section>
      )}

      {/* Search Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search person, purpose, or paid by..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-sm text-[#141A17] dark:text-white"
          />
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {filtered.length} rows
        </span>
      </div>

      {/* Expense List */}
      <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl divide-y divide-[#e2ece7] dark:divide-[#26322c] overflow-hidden">
        {filtered.slice(0, showLimit).map((row) => (
          <div key={row.id} className="p-3.5 sm:px-4 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-[#141A17] dark:text-white">
                  {row.purpose || row.person}
                </span>
                {row.status === 'Pending' && (
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#e6fbf5] dark:bg-[#162c22]/70 text-[#175c4a] dark:text-[#c8ff4d]">
                    Pending
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {row.d} · {row.person}
                {row.paidBy ? ` · Paid by ${row.paidBy}` : ''}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {row.puncher > 0 && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#e6fbf5] dark:bg-[#162c22]/70 text-[#175c4a] dark:text-[#c8ff4d] font-num">
                    Puncher/Wash {fmtSAR(row.puncher)}
                  </span>
                )}
                {row.vehicle > 0 && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#e6fbf5] dark:bg-[#162c22]/70 text-[#175c4a] dark:text-[#c8ff4d] font-num">
                    Vehicle {fmtSAR(row.vehicle)}
                  </span>
                )}
                {row.loading > 0 && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#daf8f1] dark:bg-[#152820] text-[#0e7562] dark:text-[#baf53d] font-num">
                    Loading {fmtSAR(row.loading)}
                  </span>
                )}
                {row.diesel > 0 && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#e2ece7] dark:bg-[#222c27] text-[#175c4a] dark:text-[#5be9d1] font-num">
                    Diesel {fmtSAR(row.diesel)}
                  </span>
                )}
                {row.packing > 0 && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#e6fbf5] dark:bg-[#162c22]/50 text-[#0e7562] dark:text-[#c8ff4d] font-num">
                    Packing {fmtSAR(row.packing)}
                  </span>
                )}
                {row.other > 0 && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-num">
                    Other {fmtSAR(row.other)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <div className="font-num text-base font-bold text-[#141A17] dark:text-white">
                {fmtSAR(row.amount)}
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => openEdit(row)}
                  aria-label="Edit expense"
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-[#0e7562] hover:bg-[#e2ece7] dark:hover:bg-[#222c27]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(row)}
                  aria-label="Delete expense"
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
        {filtered.length > showLimit && (
          <button
            type="button"
            onClick={() => setShowLimit((n) => n + 100)}
            className="w-full min-h-[44px] text-xs font-bold text-[#0e7562] dark:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-[#222c27]"
          >
            Show more ({filtered.length - showLimit} remaining)
          </button>
        )}
      </div>

      {/* Add / Edit Multi-Category Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4">
          <div className="w-full sm:max-w-lg bg-white dark:bg-[#141A17] rounded-3xl sm:rounded-2xl shadow-xl border border-[#cfddd6] dark:border-[#26322c] max-h-[calc(100dvh-108px)] sm:max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141A17] dark:text-white">
                {editId ? 'Edit Expense' : 'Add Expense'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)} className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Date</span>
                  <input
                    type="date"
                    required
                    value={form.d}
                    onChange={(e) => setForm({ ...form, d: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Person</span>
                  <input
                    type="text"
                    required
                    value={form.person}
                    onChange={(e) => setForm({ ...form, person: e.target.value })}
                    placeholder="Office / Driver"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>Purpose / Description</span>
                <input
                  type="text"
                  value={form.purpose}
                  onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                  placeholder="e.g. Oil change, Loading, Kedman Ejar"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                />
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                {(
                  [
                    ['vehicle', 'Vehicle Work'],
                    ['puncher', 'Puncher/Wash'],
                    ['loading', 'Loading'],
                    ['diesel', 'Diesel'],
                    ['packing', 'Packing'],
                    ['other', 'Other'],
                  ] as const
                ).map(([field, label]) => (
                  <label
                    key={field}
                    className="block space-y-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    <span>{label}</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form[field] || ''}
                      onChange={(e) =>
                        setForm({ ...form, [field]: Number(e.target.value) || 0 })
                      }
                      placeholder="0"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Paid By (Optional)</span>
                  <input
                    type="text"
                    value={form.paidBy}
                    onChange={(e) => setForm({ ...form, paidBy: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Status</span>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as DetailedExpenseStatus })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  >
                    <option value="Done">Done</option>
                    <option value="Pending">Pending</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#e2ece7] dark:bg-[#1c2420] text-sm font-bold">
                <span>Total Amount</span>
                <span className="font-num text-rose-600 dark:text-rose-400">
                  {fmtSAR(liveFormTotal)} SAR
                </span>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold"
              >
                {saving ? 'Saving...' : editId ? 'Save Changes' : 'Save Expense'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        title="Delete expense?"
        description={
          confirmDelete
            ? `Delete ${confirmDelete.purpose || confirmDelete.person} (${fmtSAR(confirmDelete.amount)} SAR)?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (target?.id) {
            void deleteDetailedExpense(target.id)
              .then(() => onToast('Deleted expense'))
              .catch((err) => onFatalError(err instanceof Error ? err : new Error(String(err))));
          }
        }}
      />
    </div>
  );
};
