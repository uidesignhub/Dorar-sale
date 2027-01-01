import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../lib/i18n';
import {
  ArrowLeft,
  Banknote,
  CloudUpload,
  Download,
  FileText,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  GhadheerEntry,
  GhadheerScope,
  GhadheerStatus,
  MONTHS_ORDER,
  downloadLedgerCSV,
  fmtSAR,
  monthNameFromISO,
} from '../types/ledgers';
import { SEED_GHADHEER_ENTRIES } from '../data/ledgersSeed';
import {
  deleteGhadheerEntry,
  saveGhadheerEntry,
  seedGhadheerEntries,
  subscribeGhadheerEntries,
} from '../lib/ledgersStore';
import { getProductGroups, getSheet } from '../data/seed';
import { Entry, SheetId, WarehouseState } from '../types/warehouse';
import { ConfirmSheet } from './ConfirmSheet';
import { DateInputField, MonthInputField } from './DatePickerBar';

interface GhadheerViewProps {
  uid: string;
  state: WarehouseState;
  onPushToStock: (sheet: SheetId, entry: Entry) => Promise<void>;
  onBack: () => void;
  onToast: (msg: string) => void;
  onFatalError: (err: Error) => void;
}

type TypeFilter = 'All' | 'Invoices' | 'Payments' | 'Returns';

const emptyForm = (): Omit<GhadheerEntry, 'id'> => ({
  d: new Date().toISOString().slice(0, 10),
  month: monthNameFromISO(new Date().toISOString().slice(0, 10)),
  scope: 'Warehouse',
  invoiceNo: '',
  driver: '',
  returnQty: 0,
  returnSize: '',
  qty: 0,
  invoiceAmount: 0,
  paidBy: '',
  paidAmount: 0,
  status: 'Done',
});

export const GhadheerView: React.FC<GhadheerViewProps> = ({
  uid,
  state,
  onPushToStock,
  onBack,
  onToast,
  onFatalError,
}) => {
  const { t } = useI18n();
  const [items, setItems] = useState<GhadheerEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [importing, setImporting] = useState(false);

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All');
  const [monthFilter, setMonthFilter] = useState<string>('All');
  const [driverFilter, setDriverFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [showLimit, setShowLimit] = useState(80);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'invoice' | 'payment'>('invoice');
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<GhadheerEntry, 'id'>>(emptyForm);
  const [alsoStockIn, setAlsoStockIn] = useState(false);
  const [stockRows, setStockRows] = useState<{ productIdx: string; qty: string }[]>([
    { productIdx: '', qty: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<GhadheerEntry | null>(null);

  const targetSheetId: SheetId = form.scope === 'Shop' ? 'shop' : 'warehouse';
  const stockProducts = useMemo(() => getSheet(state, targetSheetId).P, [state, targetSheetId]);
  const groupedStockProducts = useMemo(() => {
    const groups = getProductGroups(stockProducts);
    return groups
      .map((g) => ({
        group: g,
        items: stockProducts
          .map((p, idx) => ({ p, idx }))
          .filter(({ p }) => p.g === g && !p.hidden),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [stockProducts]);

  const onFatalErrorRef = useRef(onFatalError);
  onFatalErrorRef.current = onFatalError;

  useEffect(() => {
    const unsub = subscribeGhadheerEntries(
      (rows) => {
        setItems(rows);
        setLoaded(true);
      },
      (err) => onFatalErrorRef.current(err instanceof Error ? err : new Error(String(err)))
    );
    return unsub;
  }, []);

  const months = useMemo(() => {
    const set = new Set(items.map((x) => x.month).filter(Boolean));
    return MONTHS_ORDER.filter((m) => set.has(m)).concat(
      Array.from(set).filter((m) => !MONTHS_ORDER.includes(m))
    );
  }, [items]);

  const drivers = useMemo(() => {
    const set = new Set(items.map((x) => x.driver.trim()).filter(Boolean));
    return Array.from(set).sort();
  }, [items]);

  const summary = useMemo(() => {
    const scoped = monthFilter === 'All' ? items : items.filter((x) => x.month === monthFilter);
    const invoiced = scoped.reduce((s, x) => s + x.invoiceAmount, 0);
    const paid = scoped.reduce((s, x) => s + x.paidAmount, 0);
    const qty = scoped.reduce((s, x) => s + x.qty, 0);
    const returns = scoped.reduce((s, x) => s + x.returnQty, 0);
    return { invoiced, paid, balance: invoiced - paid, qty, returns };
  }, [items, monthFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (monthFilter !== 'All' && r.month !== monthFilter) return false;
      if (driverFilter !== 'All' && r.driver.trim() !== driverFilter) return false;
      if (typeFilter === 'Invoices' && !(r.invoiceNo || r.invoiceAmount > 0)) return false;
      if (typeFilter === 'Payments' && r.paidAmount <= 0) return false;
      if (typeFilter === 'Returns' && r.returnQty <= 0) return false;
      if (q) {
        const hay = `${r.invoiceNo} ${r.driver} ${r.paidBy} ${r.returnSize}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, monthFilter, driverFilter, typeFilter, search]);

  const handleImport = async () => {
    setImporting(true);
    try {
      await seedGhadheerEntries(SEED_GHADHEER_ENTRIES, uid);
      onToast(`Loaded ${SEED_GHADHEER_ENTRIES.length} Ghadheer records`);
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setImporting(false);
    }
  };

  const openAdd = (mode: 'invoice' | 'payment') => {
    setEditId(null);
    setModalMode(mode);
    setForm(emptyForm());
    setAlsoStockIn(false);
    setStockRows([{ productIdx: '', qty: '' }]);
    setModalOpen(true);
  };

  const openEdit = (row: GhadheerEntry) => {
    setEditId(row.id || null);
    setModalMode(row.invoiceAmount > 0 || row.invoiceNo ? 'invoice' : 'payment');
    setAlsoStockIn(false);
    setStockRows([{ productIdx: '', qty: '' }]);
    setForm({
      d: row.d,
      month: row.month,
      scope: row.scope,
      invoiceNo: row.invoiceNo,
      driver: row.driver,
      returnQty: row.returnQty,
      returnSize: row.returnSize,
      qty: row.qty,
      invoiceAmount: row.invoiceAmount,
      paidBy: row.paidBy,
      paidAmount: row.paidAmount,
      status: row.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const stockQ: Record<string, number> = {};
    if (!editId && modalMode === 'invoice' && alsoStockIn) {
      for (const r of stockRows) {
        const qNum = Number(r.qty);
        if (r.productIdx !== '' && Number.isFinite(qNum) && qNum > 0) {
          stockQ[r.productIdx] = (stockQ[r.productIdx] || 0) + qNum;
        }
      }
      if (Object.keys(stockQ).length === 0) {
        onToast('Select at least one stock item & qty (or uncheck Stock In)');
        return;
      }
    }
    setSaving(true);
    try {
      await saveGhadheerEntry(
        { ...form, month: monthNameFromISO(form.d) },
        uid,
        editId || undefined
      );
      if (!editId && modalMode === 'invoice' && alsoStockIn && Object.keys(stockQ).length > 0) {
        const dest: SheetId = form.scope === 'Shop' ? 'shop' : 'warehouse';
        await onPushToStock(dest, {
          t: 'in',
          d: form.d,
          rep: form.driver.trim() || 'Ghadheer',
          cl: `Ghadheer${form.invoiceNo.trim() ? ` · ${form.invoiceNo.trim()}` : ''}`,
          q: stockQ,
        });
      }
      setModalOpen(false);
      onToast(
        editId
          ? 'Record updated'
          : modalMode === 'invoice'
          ? alsoStockIn
            ? `Invoice saved & added to ${form.scope} Stock In`
            : 'Invoice added'
          : 'Payment added'
      );
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    downloadLedgerCSV(
      `ghadheer_statement_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Month', 'Scope', 'Invoice No', 'Driver', 'Return Qty', 'Return Size', 'QTY', 'Invoice Amount', 'Paid By', 'Paid Amount', 'Status'],
      filtered.map((r) => [
        r.d,
        r.month,
        r.scope,
        r.invoiceNo,
        r.driver,
        r.returnQty,
        r.returnSize,
        r.qty,
        r.invoiceAmount,
        r.paidBy,
        r.paidAmount,
        r.status,
      ])
    );
    onToast('CSV exported');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
          {t('ghadheer_desc')}
        </p>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            aria-label="Export CSV"
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-full bg-transparent hover:bg-[#e2ece7]/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => openAdd('payment')}
            className="min-h-[44px] px-3 rounded-xl border border-[#2de2c4] dark:border-[#c8ff4d]/50 text-[#175c4a] dark:text-[#c8ff4d] bg-[#e6fbf5] dark:bg-[#162c22]/60 text-xs font-bold flex items-center gap-1"
          >
            <Banknote className="w-4 h-4" />
            <span className="hidden sm:inline">Pay</span>
          </button>
          <button
            type="button"
            onClick={() => openAdd('invoice')}
            className="min-h-[44px] px-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs sm:text-sm font-bold flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            <span>Invoice</span>
          </button>
        </div>
      </div>

      {/* Supplier Statement KPI Header */}
      <section className="bg-[#141A17] dark:bg-[#141A17] border border-slate-800 text-white rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Total Invoiced
            </div>
            <div className="mt-1 font-num text-xl sm:text-2xl font-bold text-white">
              {fmtSAR(summary.invoiced)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Total Paid
            </div>
            <div className="mt-1 font-num text-xl sm:text-2xl font-bold text-[#c8ff4d]">
              {fmtSAR(summary.paid)}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-white/10 rounded-xl px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#c8ff4d]">
              Net Difference
            </div>
            <div className="mt-0.5 font-num text-xl font-bold text-white">
              {fmtSAR(summary.balance)} SAR
            </div>
          </div>
        </div>
        <div className="pt-2.5 border-t border-white/10 flex items-center gap-5 text-xs text-slate-300">
          <span>
            QTY: <strong className="font-num text-white">{fmtSAR(summary.qty)}</strong>
          </span>
          <span>
            Returns: <strong className="font-num text-amber-300">{fmtSAR(summary.returns)}</strong>
          </span>
          <span className="ml-auto text-slate-400">
            {monthFilter === 'All' ? 'All Months' : monthFilter}
          </span>
        </div>
      </section>

      {/* One-time Seed Banner */}
      {loaded && items.length === 0 && (
        <section className="bg-white dark:bg-[#141A17] border border-dashed border-[#c8ff4d]/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-[#141A17] dark:text-white">
              Ghadheer Payment ledger is empty
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Import all {SEED_GHADHEER_ENTRIES.length} invoice &amp; payment rows (Invoiced 9,938,250 · Paid 9,937,062 SAR).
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

      {/* Statement Tabs */}
      <div
        role="tablist"
        aria-label="Statement filter"
        className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
      >
        {(['All', 'Invoices', 'Payments', 'Returns'] as TypeFilter[]).map((t) => {
          const active = typeFilter === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTypeFilter(t)}
              className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
              }`}
            >
              {t}
            </button>
          );
        })}
      </div>

      {/* Statement Controls */}
      <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3 space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice SI #, driver, payment..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
            />
          </div>
          <MonthInputField
            value={monthFilter === 'All' ? '' : monthFilter}
            onChange={(m) => setMonthFilter(m || 'All')}
            valueType="name"
            allowClear
            placeholder="All Months"
            ariaLabel="Filter month"
            activeMonths={new Set(months)}
            compact
            className="w-40 shrink-0"
          />
          <select
            value={driverFilter}
            onChange={(e) => setDriverFilter(e.target.value)}
            aria-label="Filter driver"
            className="min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold"
          >
            <option value="All">All Drivers</option>
            {drivers.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Dual-Sided Statement List */}
      <div className="space-y-2">
        {filtered.slice(0, showLimit).map((r) => {
          const hasInv = r.invoiceAmount > 0 || Boolean(r.invoiceNo);
          const hasPay = r.paidAmount > 0;
          return (
            <div
              key={r.id}
              className={`bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3.5 border-l-4 ${
                hasInv && hasPay
                  ? 'border-l-violet-500'
                  : hasPay
                  ? 'border-l-emerald-600'
                  : 'border-l-sky-600'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {r.invoiceNo && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold font-num text-[#175c4a] dark:text-[#c8ff4d]">
                        <FileText className="w-3.5 h-3.5" />
                        {r.invoiceNo}
                      </span>
                    )}
                    {r.scope === 'Shop' && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#e2ece7] dark:bg-[#222c27] text-[#175c4a] dark:text-[#c8ff4d]">
                        Shop
                      </span>
                    )}
                    {r.paidBy && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#e6fbf5] dark:bg-[#162c22]/50 text-[#0e7562] dark:text-[#c8ff4d]">
                        <Banknote className="w-3 h-3" />
                        {r.paidBy}
                      </span>
                    )}
                    {r.returnQty > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-num">
                        <RotateCcw className="w-3 h-3" />
                        Ret {r.returnQty} {r.returnSize}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {r.d}
                    {r.driver ? ` · Driver: ${r.driver}` : ''}
                    {r.qty > 0 ? ` · QTY ${fmtSAR(r.qty)}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-right">
                  {hasInv && (
                    <div>
                      <div className="text-[10px] font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                        Invoice
                      </div>
                      <div className="font-num text-sm font-bold text-[#141A17] dark:text-white">
                        {fmtSAR(r.invoiceAmount)}
                      </div>
                    </div>
                  )}
                  {hasPay && (
                    <div>
                      <div className="text-[10px] font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                        Paid
                      </div>
                      <div className="font-num text-sm font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                        {fmtSAR(r.paidAmount)}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      aria-label="Edit Ghadheer row"
                      className="min-h-[30px] min-w-[30px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(r)}
                      aria-label="Delete Ghadheer row"
                      className="min-h-[30px] min-w-[30px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {filtered.length > showLimit && (
          <button
            type="button"
            onClick={() => setShowLimit((n) => n + 100)}
            className="w-full min-h-[44px] rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-xs font-bold text-[#0e7562] dark:text-[#c8ff4d]"
          >
            Load more ({filtered.length - showLimit} remaining)
          </button>
        )}
      </div>

      {/* Dual-Mode Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#141A17] rounded-2xl shadow-xl border border-[#cfddd6] dark:border-[#26322c] max-h-[calc(100dvh-108px)] sm:max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141A17] dark:text-white">
                {editId
                  ? 'Edit Statement Entry'
                  : modalMode === 'invoice'
                  ? 'New Supplier Invoice'
                  : 'New Supplier Payment'}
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
              <div
                role="tablist"
                aria-label="Entry mode"
                className="flex items-center gap-5 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={modalMode === 'invoice'}
                  onClick={() => setModalMode('invoice')}
                  className={`pb-2 pt-0.5 text-[13px] border-b-2 bg-transparent transition-colors cursor-pointer ${
                    modalMode === 'invoice'
                      ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 font-medium'
                  }`}
                >
                  Invoice
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={modalMode === 'payment'}
                  onClick={() => setModalMode('payment')}
                  className={`pb-2 pt-0.5 text-[13px] border-b-2 bg-transparent transition-colors cursor-pointer ${
                    modalMode === 'payment'
                      ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 font-medium'
                  }`}
                >
                  Payment
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Date</span>
                  <DateInputField
                    value={form.d}
                    onChange={(d) => setForm({ ...form, d })}
                    ariaLabel="Entry date"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Scope</span>
                  <select
                    value={form.scope}
                    onChange={(e) =>
                      setForm({ ...form, scope: e.target.value as GhadheerScope })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  >
                    <option value="Warehouse">Warehouse</option>
                    <option value="Shop">Shop</option>
                  </select>
                </label>
              </div>

              {modalMode === 'invoice' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>Invoice No</span>
                      <input
                        type="text"
                        value={form.invoiceNo}
                        onChange={(e) => setForm({ ...form, invoiceNo: e.target.value })}
                        placeholder="SI 2603605"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>Driver</span>
                      <input
                        type="text"
                        value={form.driver}
                        onChange={(e) => setForm({ ...form, driver: e.target.value })}
                        placeholder="Tikka / Nabin"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>QTY</span>
                      <input
                        type="number"
                        min="0"
                        value={form.qty || ''}
                        onChange={(e) => setForm({ ...form, qty: Number(e.target.value) || 0 })}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>Invoice Amount (SAR)</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={form.invoiceAmount || ''}
                        onChange={(e) =>
                          setForm({ ...form, invoiceAmount: Number(e.target.value) || 0 })
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>Return Qty</span>
                      <input
                        type="number"
                        min="0"
                        value={form.returnQty || ''}
                        onChange={(e) =>
                          setForm({ ...form, returnQty: Number(e.target.value) || 0 })
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>Return Size</span>
                      <input
                        type="text"
                        value={form.returnSize}
                        onChange={(e) => setForm({ ...form, returnSize: e.target.value })}
                        placeholder="L / ML / XL"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                      />
                    </label>
                  </div>

                  {!editId && (
                    <div className="rounded-xl border border-[#8be8d5]/70 dark:border-[#1e5846] bg-[#e6fbf5]/50 dark:bg-[#162c22]/50 p-3 space-y-2.5">
                      <label className="flex items-center gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={alsoStockIn}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setAlsoStockIn(checked);
                            if (checked && stockRows.length === 1 && !stockRows[0].qty && form.qty > 0) {
                              setStockRows([{ productIdx: stockRows[0].productIdx, qty: String(form.qty) }]);
                            }
                          }}
                          className="w-4 h-4 accent-[#c8ff4d]"
                        />
                        <span className="text-xs font-bold text-[#0e7562] dark:text-[#2de2c4]">
                          Also add to {form.scope} Stock In automatically
                        </span>
                      </label>
                      {alsoStockIn && (
                        <div className="space-y-2">
                          {stockRows.map((sr, i) => (
                            <div key={i} className="flex items-center gap-2">
                              <select
                                value={sr.productIdx}
                                onChange={(e) =>
                                  setStockRows((prev) =>
                                    prev.map((row, idx) =>
                                      idx === i ? { ...row, productIdx: e.target.value } : row
                                    )
                                  )
                                }
                                className="flex-1 min-w-0 min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-[#0d110f] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold"
                              >
                                <option value="">Select item...</option>
                                {groupedStockProducts.map((sec) => (
                                  <optgroup key={sec.group} label={sec.group}>
                                    {sec.items.map(({ p, idx }) => (
                                      <option key={idx} value={String(idx)}>
                                        {p.g} {p.s}
                                      </option>
                                    ))}
                                  </optgroup>
                                ))}
                              </select>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={sr.qty}
                                onChange={(e) =>
                                  setStockRows((prev) =>
                                    prev.map((row, idx) =>
                                      idx === i ? { ...row, qty: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="Qty"
                                className="w-20 min-h-[40px] px-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#cfddd6] dark:border-[#314139] text-xs font-num font-bold text-center"
                              />
                              {stockRows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStockRows((prev) => prev.filter((_, idx) => idx !== i))
                                  }
                                  aria-label="Remove stock row"
                                  className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-rose-500"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setStockRows((prev) => [...prev, { productIdx: '', qty: '' }])
                            }
                            className="text-[11px] font-bold text-[#0e7562] dark:text-[#c8ff4d] hover:underline"
                          >
                            + Add another size
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Paid By / Method</span>
                  <input
                    type="text"
                    value={form.paidBy}
                    onChange={(e) => setForm({ ...form, paidBy: e.target.value })}
                    placeholder="Transfer / Tikka"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Paid Amount (SAR)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.paidAmount || ''}
                    onChange={(e) =>
                      setForm({ ...form, paidAmount: Number(e.target.value) || 0 })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>Status</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as GhadheerStatus })}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                >
                  <option value="Done">Done</option>
                  <option value="Open">Open</option>
                </select>
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold"
              >
                {saving ? 'Saving...' : 'Save Statement Row'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        title="Delete statement row?"
        description={
          confirmDelete
            ? `Delete ${confirmDelete.invoiceNo || confirmDelete.paidBy || confirmDelete.d}?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (target?.id) {
            void deleteGhadheerEntry(target.id)
              .then(() => onToast('Deleted statement row'))
              .catch((err) => onFatalError(err instanceof Error ? err : new Error(String(err))));
          }
        }}
      />
    </div>
  );
};
