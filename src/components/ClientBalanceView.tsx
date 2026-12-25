import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../lib/i18n';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CloudUpload,
  Download,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClientBalanceItem,
  ClientBalanceStatus,
  MONTHS_ORDER,
  downloadLedgerCSV,
  fmtSAR,
  monthNameFromISO,
} from '../types/ledgers';
import { SEED_CLIENT_BALANCES } from '../data/ledgersSeed';
import {
  deleteClientBalance,
  saveClientBalance,
  seedClientBalances,
  subscribeClientBalances,
} from '../lib/ledgersStore';
import { ConfirmSheet } from './ConfirmSheet';

interface ClientBalanceViewProps {
  uid: string;
  onBack: () => void;
  onToast: (msg: string) => void;
  onFatalError: (err: Error) => void;
}

const emptyForm = (): Omit<ClientBalanceItem, 'id'> => ({
  d: new Date().toISOString().slice(0, 10),
  month: monthNameFromISO(new Date().toISOString().slice(0, 10)),
  client: '',
  location: '',
  due: 0,
  comment: '',
  status: 'Pending',
});

export const ClientBalanceView: React.FC<ClientBalanceViewProps> = ({
  uid,
  onBack,
  onToast,
  onFatalError,
}) => {
  const { t } = useI18n();
  const [items, setItems] = useState<ClientBalanceItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [importing, setImporting] = useState(false);

  const [statusTab, setStatusTab] = useState<'All' | ClientBalanceStatus>('All');
  const [monthFilter, setMonthFilter] = useState<string>('All');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<ClientBalanceItem, 'id'>>(emptyForm);
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<ClientBalanceItem | null>(null);

  useEffect(() => {
    const unsub = subscribeClientBalances(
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

  const stats = useMemo(() => {
    const pendingItems = items.filter((x) => x.status === 'Pending');
    const doneItems = items.filter((x) => x.status === 'Done');
    const totalDue = pendingItems.reduce((s, x) => s + x.due, 0);
    const byMonth: Record<string, number> = {};
    for (const row of pendingItems) {
      byMonth[row.month] = (byMonth[row.month] || 0) + row.due;
    }
    const topMonths = Object.entries(byMonth)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    return {
      totalDue,
      pendingCount: pendingItems.length,
      doneCount: doneItems.length,
      topMonths,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((x) => {
      if (statusTab !== 'All' && x.status !== statusTab) return false;
      if (monthFilter !== 'All' && x.month !== monthFilter) return false;
      if (q) {
        const hay = `${x.client} ${x.location} ${x.comment}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, statusTab, monthFilter, search]);

  const filteredSum = useMemo(() => filtered.reduce((s, x) => s + x.due, 0), [filtered]);

  const handleImport = async () => {
    setImporting(true);
    try {
      await seedClientBalances(SEED_CLIENT_BALANCES, uid);
      onToast(`Loaded ${SEED_CLIENT_BALANCES.length} client balances`);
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

  const openEdit = (item: ClientBalanceItem) => {
    setEditId(item.id || null);
    setForm({
      d: item.d,
      month: item.month,
      client: item.client,
      location: item.location,
      due: item.due,
      comment: item.comment,
      status: item.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.client.trim()) {
      onToast('Enter client name');
      return;
    }
    setSaving(true);
    try {
      await saveClientBalance(
        { ...form, month: monthNameFromISO(form.d) },
        uid,
        editId || undefined
      );
      setModalOpen(false);
      onToast(editId ? 'Client balance updated' : 'Client balance added');
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (item: ClientBalanceItem) => {
    if (!item.id) return;
    const nextStatus: ClientBalanceStatus = item.status === 'Done' ? 'Pending' : 'Done';
    try {
      await saveClientBalance(
        {
          d: item.d,
          month: item.month,
          client: item.client,
          location: item.location,
          due: nextStatus === 'Done' ? 0 : item.due,
          comment: item.comment,
          status: nextStatus,
        },
        uid,
        item.id
      );
      onToast(nextStatus === 'Done' ? `Marked ${item.client} Done` : `Reopened ${item.client}`);
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleExport = () => {
    downloadLedgerCSV(
      `client_balances_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Month', 'Client', 'Location', 'Due Amount', 'Comment', 'Status'],
      filtered.map((x) => [x.d, x.month, x.client, x.location, x.due, x.comment, x.status])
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
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#222c27] shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#141A17] dark:text-white truncate">
              {t('client_balance')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('client_balance_desc')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            aria-label="Export CSV"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1.5 text-xs font-semibold hover:bg-[#eef4f1] dark:hover:bg-[#222c27]"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">CSV</span>
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#141A17] hover:bg-[#141A17] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {/* Hero Receivables Card + Aging Bars */}
      <section className="bg-[#141A17] dark:bg-[#141A17] border border-transparent dark:border-[#26322c] text-white rounded-[24px] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c8ff4d]">
              Total Outstanding Receivables
            </p>
            <div className="mt-1 font-num text-3xl sm:text-4xl font-bold tracking-tight">
              {fmtSAR(stats.totalDue)}{' '}
              <span className="text-sm font-medium text-[#c8ff4d]">SAR</span>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div className="bg-white/10 rounded-xl px-3 py-2">
              <div className="text-[#c8ff4d]">Pending</div>
              <div className="font-num text-base font-bold">{stats.pendingCount}</div>
            </div>
            <div className="bg-white/10 rounded-xl px-3 py-2">
              <div className="text-[#c8ff4d]">Cleared</div>
              <div className="font-num text-base font-bold">{stats.doneCount}</div>
            </div>
          </div>
        </div>

        {stats.topMonths.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-white/15">
            {stats.topMonths.map(([m, amt]) => {
              const pct = stats.totalDue > 0 ? Math.min(100, (amt / stats.totalDue) * 100) : 0;
              return (
                <div key={m} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span className="truncate">{m}</span>
                    <span className="font-num font-semibold">{Math.round(pct)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#c8ff4d]"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                  <div className="font-num text-xs font-semibold text-white">{fmtSAR(amt)}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* One-time Seed Banner */}
      {loaded && items.length === 0 && (
        <section className="bg-white dark:bg-[#141A17] border border-dashed border-[#0e7562]/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-[#141A17] dark:text-white">
              Client Balance sheet is empty
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Import all {SEED_CLIENT_BALANCES.length} clients (total {fmtSAR(466567.1)} SAR) from your uploaded Client Balance HTML sheet.
            </p>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={() => void handleImport()}
            className="min-h-[44px] px-4 rounded-xl bg-[#141A17] hover:bg-[#141A17] disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0"
          >
            <CloudUpload className="w-4 h-4" />
            <span>{importing ? 'Importing...' : 'Load Sheet Data'}</span>
          </button>
        </section>
      )}

      {/* Underline Status Tabs + Filters */}
      <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl overflow-hidden">
        <div className="flex border-b border-[#e2ece7] dark:border-[#26322c]">
          {(['All', 'Pending', 'Done'] as const).map((t) => {
            const active = statusTab === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setStatusTab(t)}
                className={`flex-1 min-h-[44px] text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                  active
                    ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#175c4a] dark:text-[#c8ff4d]'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>

        <div className="p-3 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client, location, or note..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]"
            />
          </div>
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label="Filter by month"
            className="min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-medium text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]"
          >
            <option value="All">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="px-3 pb-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{filtered.length} records shown</span>
          <span className="font-num font-bold text-slate-800 dark:text-slate-200">
            Sum: {fmtSAR(filteredSum)} SAR
          </span>
        </div>
      </div>

      {/* Client Cards List */}
      <div className="space-y-2.5">
        {filtered.map((item) => {
          const isDone = item.status === 'Done';
          return (
            <div
              key={item.id}
              className={`bg-white dark:bg-[#141A17] border rounded-2xl p-4 transition-colors ${
                isDone
                  ? 'border-[#cfddd6]/70 dark:border-[#26322c] opacity-80'
                  : 'border-[#cfddd6] dark:border-[#26322c] border-l-4 border-l-amber-500'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-base font-bold text-[#141A17] dark:text-white truncate">
                      {item.client}
                    </h3>
                    {item.location && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <MapPin className="w-3 h-3" />
                        {item.location}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span>{item.d}</span>
                    <span>{item.month}</span>
                  </div>
                  {item.comment && (
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {item.comment}
                    </p>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <div
                    className={`font-num text-lg font-bold ${
                      isDone
                        ? 'text-[#0e7562] dark:text-[#c8ff4d]'
                        : 'text-[#141A17] dark:text-white'
                    }`}
                  >
                    {fmtSAR(item.due)}
                  </div>
                  <div className="text-[11px] text-slate-400">SAR</div>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void toggleStatus(item)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    isDone
                      ? 'bg-[#e6fbf5] dark:bg-[#162c22]/60 text-[#0e7562] dark:text-[#c8ff4d]'
                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-[#e6fbf5] hover:text-[#0e7562]'
                  }`}
                >
                  {isDone ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Done · Tap to Reopen</span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5" />
                      <span>Pending · Mark Done</span>
                    </>
                  )}
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    aria-label={`Edit ${item.client}`}
                    className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-500 hover:text-[#0e7562] hover:bg-[#e2ece7] dark:hover:bg-[#222c27]"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(item)}
                    aria-label={`Delete ${item.client}`}
                    className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {loaded && items.length > 0 && filtered.length === 0 && (
          <div className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
            No matching client balances found.
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#141A17] rounded-3xl sm:rounded-2xl shadow-xl border border-[#cfddd6] dark:border-[#26322c] max-h-[calc(100dvh-108px)] sm:max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141A17] dark:text-white">
                {editId ? 'Edit Client Balance' : 'Add Client Balance'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]"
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
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Status</span>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as ClientBalanceStatus })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Done">Done</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>Client Name</span>
                <input
                  type="text"
                  required
                  value={form.client}
                  onChange={(e) => setForm({ ...form, client: e.target.value })}
                  placeholder="e.g. Hajri Food"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Location</span>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="e.g. DMM / Jubail"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Due Amount (SAR)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.due || ''}
                    onChange={(e) => setForm({ ...form, due: Number(e.target.value) || 0 })}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>Comment / Note</span>
                <input
                  type="text"
                  value={form.comment}
                  onChange={(e) => setForm({ ...form, comment: e.target.value })}
                  placeholder="Optional remark"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-xl bg-[#141A17] hover:bg-[#141A17] disabled:opacity-60 text-white text-sm font-bold"
              >
                {saving ? 'Saving...' : editId ? 'Save Changes' : 'Save Client Balance'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        title="Delete client balance?"
        description={
          confirmDelete
            ? `Remove ${confirmDelete.client} (${fmtSAR(confirmDelete.due)} SAR) from Client Balance?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (target?.id) {
            void deleteClientBalance(target.id)
              .then(() => onToast('Deleted client balance'))
              .catch((err) => onFatalError(err instanceof Error ? err : new Error(String(err))));
          }
        }}
      />
    </div>
  );
};
