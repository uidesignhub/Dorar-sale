import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../lib/i18n';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CloudUpload,
  Download,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  MONTHS_ORDER,
  MunnaLoadItem,
  MunnaScope,
  MunnaStatus,
  PACKER_META,
  PackerCell,
  PackingDayRecord,
  downloadLedgerCSV,
  fmtSAR,
  monthNameFromISO,
} from '../types/ledgers';
import { SEED_MUNNA_LOADS, SEED_PACKING_DAYS } from '../data/ledgersSeed';
import {
  deleteMunnaLoad,
  deletePackingDay,
  saveMunnaLoad,
  savePackingDay,
  seedMunnaLoads,
  seedPackingDays,
  subscribeMunnaLoads,
  subscribePackingDays,
} from '../lib/ledgersStore';
import { ConfirmSheet } from './ConfirmSheet';

interface PackingLoadingViewProps {
  uid: string;
  onBack: () => void;
  onToast: (msg: string) => void;
  onFatalError: (err: Error) => void;
}

const emptyCell = (): PackerCell => ({ c: 0, sp: 0, cash: 0, status: '' });

const emptyPackingForm = (): Omit<PackingDayRecord, 'id'> => {
  const iso = new Date().toISOString().slice(0, 10);
  return {
    d: iso,
    month: monthNameFromISO(iso),
    day: new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long' }),
    musthaq: emptyCell(),
    sherKhan: emptyCell(),
    sufiyan: emptyCell(),
    naseem: emptyCell(),
    extra: emptyCell(),
    totalQty: 0,
    totalCash: 0,
  };
};

const emptyMunnaForm = (): Omit<MunnaLoadItem, 'id'> => {
  const iso = new Date().toISOString().slice(0, 10);
  return {
    d: iso,
    month: monthNameFromISO(iso),
    scope: 'WH',
    brand: '',
    qty: 0,
    cash: 0,
    status: 'Pending',
    batch: '',
  };
};

export const PackingLoadingView: React.FC<PackingLoadingViewProps> = ({
  uid,
  onBack,
  onToast,
  onFatalError,
}) => {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'packing' | 'munna'>('packing');

  const [packingRows, setPackingRows] = useState<PackingDayRecord[]>([]);
  const [packingLoaded, setPackingLoaded] = useState(false);
  const [importingPacking, setImportingPacking] = useState(false);

  const [munnaRows, setMunnaRows] = useState<MunnaLoadItem[]>([]);
  const [munnaLoaded, setMunnaLoaded] = useState(false);
  const [importingMunna, setImportingMunna] = useState(false);

  const [monthFilter, setMonthFilter] = useState<string>('All');
  const [munnaScope, setMunnaScope] = useState<'All' | MunnaScope>('All');
  const [munnaStatus, setMunnaStatus] = useState<'All' | MunnaStatus>('All');
  const [showLimit, setShowLimit] = useState(60);

  const [pkModal, setPkModal] = useState(false);
  const [pkEditId, setPkEditId] = useState<string | null>(null);
  const [pkForm, setPkForm] = useState<Omit<PackingDayRecord, 'id'>>(emptyPackingForm);

  const [mlModal, setMlModal] = useState(false);
  const [mlEditId, setMlEditId] = useState<string | null>(null);
  const [mlForm, setMlForm] = useState<Omit<MunnaLoadItem, 'id'>>(emptyMunnaForm);

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<
    { kind: 'packing'; row: PackingDayRecord } | { kind: 'munna'; row: MunnaLoadItem } | null
  >(null);

  useEffect(() => {
    const u1 = subscribePackingDays(
      (rows) => {
        setPackingRows(rows);
        setPackingLoaded(true);
      },
      (err) => onFatalError(err instanceof Error ? err : new Error(String(err)))
    );
    const u2 = subscribeMunnaLoads(
      (rows) => {
        setMunnaRows(rows);
        setMunnaLoaded(true);
      },
      (err) => onFatalError(err instanceof Error ? err : new Error(String(err)))
    );
    return () => {
      u1();
      u2();
    };
  }, [onFatalError]);

  const months = useMemo(() => {
    const src = subTab === 'packing' ? packingRows : munnaRows;
    const set = new Set(src.map((r) => r.month).filter(Boolean));
    return MONTHS_ORDER.filter((m) => set.has(m)).concat(
      Array.from(set).filter((m) => !MONTHS_ORDER.includes(m))
    );
  }, [subTab, packingRows, munnaRows]);

  const filteredPacking = useMemo(
    () =>
      monthFilter === 'All' ? packingRows : packingRows.filter((r) => r.month === monthFilter),
    [packingRows, monthFilter]
  );

  const packerTotals = useMemo(() => {
    const totals: Record<string, { qty: number; cash: number }> = {};
    for (const p of PACKER_META) totals[p.key] = { qty: 0, cash: 0 };
    let coreTotal = 0;
    for (const r of filteredPacking) {
      for (const p of PACKER_META) {
        const cell = r[p.key];
        const q = (cell?.c || 0) + (cell?.sp || 0);
        totals[p.key].qty += q;
        totals[p.key].cash += cell?.cash || 0;
        if (p.key !== 'extra') coreTotal += q;
      }
    }
    return { totals, coreTotal };
  }, [filteredPacking]);

  const filteredMunna = useMemo(() => {
    return munnaRows.filter((r) => {
      if (monthFilter !== 'All' && r.month !== monthFilter) return false;
      if (munnaScope !== 'All' && r.scope !== munnaScope) return false;
      if (munnaStatus !== 'All' && r.status !== munnaStatus) return false;
      return true;
    });
  }, [munnaRows, monthFilter, munnaScope, munnaStatus]);

  const munnaTotals = useMemo(() => {
    const totalCash = filteredMunna.reduce((s, r) => s + r.cash, 0);
    const pendingCash = filteredMunna
      .filter((r) => r.status === 'Pending')
      .reduce((s, r) => s + r.cash, 0);
    const totalQty = filteredMunna.reduce((s, r) => s + r.qty, 0);
    return { totalCash, pendingCash, paidCash: totalCash - pendingCash, totalQty };
  }, [filteredMunna]);

  const handleImportPacking = async () => {
    setImportingPacking(true);
    try {
      await seedPackingDays(SEED_PACKING_DAYS, uid);
      onToast(`Loaded ${SEED_PACKING_DAYS.length} daily packing rows`);
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setImportingPacking(false);
    }
  };

  const handleImportMunna = async () => {
    setImportingMunna(true);
    try {
      await seedMunnaLoads(SEED_MUNNA_LOADS, uid);
      onToast(`Loaded ${SEED_MUNNA_LOADS.length} Munna loading jobs`);
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setImportingMunna(false);
    }
  };

  const handleSavePacking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const dayLabel = new Date(pkForm.d + 'T00:00:00').toLocaleDateString('en-US', {
        weekday: 'long',
      });
      await savePackingDay(
        { ...pkForm, month: monthNameFromISO(pkForm.d), day: dayLabel },
        uid,
        pkEditId || undefined
      );
      setPkModal(false);
      onToast(pkEditId ? 'Packing day updated' : 'Packing day saved');
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMunna = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveMunnaLoad(
        { ...mlForm, month: monthNameFromISO(mlForm.d) },
        uid,
        mlEditId || undefined
      );
      setMlModal(false);
      onToast(mlEditId ? 'Loading job updated' : 'Loading job saved');
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const toggleMunnaPaid = async (row: MunnaLoadItem) => {
    if (!row.id) return;
    const next: MunnaStatus = row.status === 'Paid' ? 'Pending' : 'Paid';
    try {
      await saveMunnaLoad(
        {
          d: row.d,
          month: row.month,
          scope: row.scope,
          brand: row.brand,
          qty: row.qty,
          cash: row.cash,
          status: next,
          batch: row.batch,
        },
        uid,
        row.id
      );
      onToast(`Marked ${next}`);
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleExport = () => {
    if (subTab === 'packing') {
      downloadLedgerCSV(
        `daily_packing_${new Date().toISOString().slice(0, 10)}.csv`,
        ['Date', 'Day', 'Musthaq C', 'Musthaq Cash', 'SherKhan C', 'SherKhan Cash', 'Sufiyan C', 'Sufiyan Cash', 'Naseem C', 'Naseem Cash', 'Extra C', 'Extra Cash', 'Total Qty'],
        filteredPacking.map((r) => [
          r.d,
          r.day,
          r.musthaq.c,
          r.musthaq.cash,
          r.sherKhan.c,
          r.sherKhan.cash,
          r.sufiyan.c,
          r.sufiyan.cash,
          r.naseem.c,
          r.naseem.cash,
          r.extra.c,
          r.extra.cash,
          r.totalQty,
        ])
      );
    } else {
      downloadLedgerCSV(
        `munna_loading_${new Date().toISOString().slice(0, 10)}.csv`,
        ['Date', 'Month', 'Scope', 'Brand', 'QTY', 'Cash', 'Status', 'Batch'],
        filteredMunna.map((r) => [r.d, r.month, r.scope, r.brand, r.qty, r.cash, r.status, r.batch])
      );
    }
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
              {t('packing_loading')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('packing_desc')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            aria-label="Export CSV"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (subTab === 'packing') {
                setPkEditId(null);
                setPkForm(emptyPackingForm());
                setPkModal(true);
              } else {
                setMlEditId(null);
                setMlForm(emptyMunnaForm());
                setMlModal(true);
              }
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs sm:text-sm font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>{subTab === 'packing' ? 'Day' : 'Load'}</span>
          </button>
        </div>
      </div>

      {/* Top Two-Tab Switcher */}
      <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl overflow-hidden">
        <div className="flex border-b border-[#e2ece7] dark:border-[#26322c]">
          <button
            type="button"
            onClick={() => {
              setSubTab('packing');
              setShowLimit(60);
            }}
            className={`flex-1 min-h-[46px] text-sm font-bold border-b-2 transition-colors ${
              subTab === 'packing'
                ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#175c4a] dark:text-[#c8ff4d]'
                : 'border-transparent text-slate-500 dark:text-slate-400'
            }`}
          >
            Daily Packing
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('munna');
              setShowLimit(60);
            }}
            className={`flex-1 min-h-[46px] text-sm font-bold border-b-2 transition-colors ${
              subTab === 'munna'
                ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#175c4a] dark:text-[#c8ff4d]'
                : 'border-transparent text-slate-500 dark:text-slate-400'
            }`}
          >
            Munna Loading
          </button>
        </div>

        <div className="p-3 flex flex-wrap items-center gap-2">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label="Filter month"
            className="min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold"
          >
            <option value="All">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {subTab === 'munna' && (
            <>
              <select
                value={munnaScope}
                onChange={(e) => setMunnaScope(e.target.value as 'All' | MunnaScope)}
                aria-label="Filter scope"
                className="min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold"
              >
                <option value="All">All Scopes</option>
                <option value="WH">WH</option>
                <option value="SH">SH</option>
                <option value="WH-SH">WH-SH</option>
              </select>
              <select
                value={munnaStatus}
                onChange={(e) => setMunnaStatus(e.target.value as 'All' | MunnaStatus)}
                aria-label="Filter status"
                className="min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold"
              >
                <option value="All">All Status</option>
                <option value="Pending">Pending</option>
                <option value="Paid">Paid</option>
              </select>
            </>
          )}
        </div>
      </div>

      {/* ---------- DAILY PACKING TAB ---------- */}
      {subTab === 'packing' && (
        <div className="space-y-4">
          {/* Packer Leaderboard Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="bg-gradient-to-br from-[#133126] via-[#101b16] to-[#141A17] border border-[#1f4a3b]/60 text-white rounded-2xl p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#c8ff4d]">
                4 Active Packers
              </div>
              <div className="mt-1 font-num text-xl font-bold">
                {fmtSAR(packerTotals.coreTotal)}
              </div>
              <div className="text-[10px] text-[#c8ff4d]">cartons</div>
            </div>

            {PACKER_META.map((p) => (
              <div
                key={p.key}
                className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#141A17] dark:text-white truncate">
                    {p.label}
                  </span>
                  <span className="text-[10px] font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                    {p.short}
                  </span>
                </div>
                <div className="mt-1 font-num text-lg font-bold text-[#141A17] dark:text-white">
                  {fmtSAR(packerTotals.totals[p.key].qty)}
                </div>
                <div className="font-num text-[11px] text-slate-500 dark:text-slate-400">
                  Cash {fmtSAR(packerTotals.totals[p.key].cash)}
                </div>
              </div>
            ))}
          </div>

          {packingLoaded && packingRows.length === 0 && (
            <section className="bg-white dark:bg-[#141A17] border border-dashed border-[#c8ff4d]/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold">Daily Packing sheet is empty</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Import {SEED_PACKING_DAYS.length} daily packing rows (Musthaq, Sher Khan, Sufiyan, Naseem &amp; past packers).
                </p>
              </div>
              <button
                type="button"
                disabled={importingPacking}
                onClick={() => void handleImportPacking()}
                className="min-h-[44px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold flex items-center gap-2 shrink-0"
              >
                <CloudUpload className="w-4 h-4" />
                <span>{importingPacking ? 'Importing...' : 'Load Packing Data'}</span>
              </button>
            </section>
          )}

          {/* Daily Packing Matrix Cards */}
          <div className="space-y-2.5">
            {filteredPacking.slice(0, showLimit).map((row) => (
              <div
                key={row.id}
                className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-[#141A17] dark:text-white">
                      {row.d}
                    </span>
                    <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                      {row.day}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-num text-xs font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                      {fmtSAR(row.totalQty)} ctn
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPkEditId(row.id || null);
                        setPkForm({
                          d: row.d,
                          month: row.month,
                          day: row.day,
                          musthaq: { ...row.musthaq },
                          sherKhan: { ...row.sherKhan },
                          sufiyan: { ...row.sufiyan },
                          naseem: { ...row.naseem },
                          extra: { ...row.extra },
                          totalQty: row.totalQty,
                          totalCash: row.totalCash,
                        });
                        setPkModal(true);
                      }}
                      className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ kind: 'packing', row })}
                      className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {PACKER_META.map((p) => {
                    const cell = row[p.key];
                    if (!cell || (!cell.c && !cell.sp && !cell.cash)) {
                      return (
                        <div
                          key={p.key}
                          className="rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]/50 px-2.5 py-2 text-[11px] text-slate-400"
                        >
                          <div className="font-semibold">{p.label.split(' ')[0]}</div>
                          <div>—</div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={p.key}
                        className="rounded-xl bg-[#e6fbf5]/70 dark:bg-[#162c22]/45 border border-[#8be8d5] dark:border-[#1e5846] px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                            {p.label.split(' ')[0]}
                          </span>
                          {cell.status === 'Paid' && (
                            <CheckCircle2 className="w-3 h-3 text-[#0e7562] dark:text-[#c8ff4d] shrink-0" />
                          )}
                        </div>
                        <div className="mt-0.5 font-num font-bold text-[#175c4a] dark:text-[#c8ff4d]">
                          C:{fmtSAR(cell.c)}
                          {cell.sp > 0 ? ` · SP:${fmtSAR(cell.sp)}` : ''}
                        </div>
                        {cell.cash > 0 && (
                          <div className="font-num text-[10px] text-slate-500 dark:text-slate-400">
                            Cash {fmtSAR(cell.cash)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {filteredPacking.length > showLimit && (
              <button
                type="button"
                onClick={() => setShowLimit((n) => n + 60)}
                className="w-full min-h-[44px] rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-xs font-bold text-[#0e7562] dark:text-[#c8ff4d]"
              >
                Show more ({filteredPacking.length - showLimit} remaining)
              </button>
            )}
          </div>
        </div>
      )}

      {/* ---------- MUNNA LOADING TAB ---------- */}
      {subTab === 'munna' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-gradient-to-br from-[#133126] via-[#101b16] to-[#141A17] border border-[#1f4a3b]/60 text-white rounded-2xl p-3.5">
              <div className="text-[11px] font-semibold text-[#c8ff4d]">Total Cash</div>
              <div className="mt-1 font-num text-lg sm:text-xl font-bold">
                {fmtSAR(munnaTotals.totalCash)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3.5">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                Pending
              </div>
              <div className="mt-1 font-num text-lg sm:text-xl font-bold text-amber-700 dark:text-amber-400">
                {fmtSAR(munnaTotals.pendingCash)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3.5">
              <div className="text-[11px] font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                Total QTY
              </div>
              <div className="mt-1 font-num text-lg sm:text-xl font-bold text-[#141A17] dark:text-white">
                {fmtSAR(munnaTotals.totalQty)}
              </div>
            </div>
          </div>

          {munnaLoaded && munnaRows.length === 0 && (
            <section className="bg-white dark:bg-[#141A17] border border-dashed border-[#c8ff4d]/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold">Munna Loading sheet is empty</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Import all {SEED_MUNNA_LOADS.length} loading jobs (total {fmtSAR(99324.5)} SAR).
                </p>
              </div>
              <button
                type="button"
                disabled={importingMunna}
                onClick={() => void handleImportMunna()}
                className="min-h-[44px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold flex items-center gap-2 shrink-0"
              >
                <CloudUpload className="w-4 h-4" />
                <span>{importingMunna ? 'Importing...' : 'Load Munna Data'}</span>
              </button>
            </section>
          )}

          <div className="space-y-2">
            {filteredMunna.slice(0, showLimit).map((row) => {
              const isPaid = row.status === 'Paid';
              return (
                <div
                  key={row.id}
                  className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#e2ece7] dark:bg-[#1c2420] text-slate-700 dark:text-slate-300">
                          {row.scope}
                        </span>
                        <span className="text-sm font-bold text-[#141A17] dark:text-white">
                          {row.brand || 'Loading Job'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {row.d} · QTY <strong className="font-num">{fmtSAR(row.qty)}</strong>
                        {row.batch ? ` · Batch: ${row.batch}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-num text-base font-bold text-[#141A17] dark:text-white">
                      {fmtSAR(row.cash)}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => void toggleMunnaPaid(row)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 ${
                        isPaid
                          ? 'bg-[#e6fbf5] dark:bg-[#162c22]/60 text-[#0e7562] dark:text-[#c8ff4d]'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isPaid ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      <span>{row.status}</span>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMlEditId(row.id || null);
                          setMlForm({
                            d: row.d,
                            month: row.month,
                            scope: row.scope,
                            brand: row.brand,
                            qty: row.qty,
                            cash: row.cash,
                            status: row.status,
                            batch: row.batch,
                          });
                          setMlModal(true);
                        }}
                        className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'munna', row })}
                        className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredMunna.length > showLimit && (
              <button
                type="button"
                onClick={() => setShowLimit((n) => n + 60)}
                className="w-full min-h-[44px] rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-xs font-bold text-[#0e7562] dark:text-[#c8ff4d]"
              >
                Show more ({filteredMunna.length - showLimit} remaining)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Daily Packing Modal */}
      {pkModal && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4">
          <div className="w-full sm:max-w-lg bg-white dark:bg-[#141A17] rounded-3xl sm:rounded-2xl shadow-xl border border-[#cfddd6] dark:border-[#26322c] max-h-[calc(100dvh-108px)] sm:max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between">
              <h2 className="text-base font-bold">
                {pkEditId ? 'Edit Packing Day' : 'Add Packing Day'}
              </h2>
              <button type="button" onClick={() => setPkModal(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSavePacking(e)} className="p-5 space-y-3">
              <label className="block space-y-1 text-xs font-semibold">
                <span>Date</span>
                <input
                  type="date"
                  required
                  value={pkForm.d}
                  onChange={(e) => setPkForm({ ...pkForm, d: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                />
              </label>
              {PACKER_META.map((p) => {
                const cell = pkForm[p.key];
                return (
                  <div
                    key={p.key}
                    className="p-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]/60 space-y-2"
                  >
                    <div className="text-xs font-bold">{p.label}</div>
                    <div className="grid grid-cols-4 gap-2">
                      <input
                        type="number"
                        min="0"
                        placeholder="C"
                        value={cell.c || ''}
                        onChange={(e) =>
                          setPkForm({
                            ...pkForm,
                            [p.key]: { ...cell, c: Number(e.target.value) || 0 },
                          })
                        }
                        className="min-h-[38px] px-2 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-xs font-num"
                      />
                      <input
                        type="number"
                        min="0"
                        placeholder="SP"
                        value={cell.sp || ''}
                        onChange={(e) =>
                          setPkForm({
                            ...pkForm,
                            [p.key]: { ...cell, sp: Number(e.target.value) || 0 },
                          })
                        }
                        className="min-h-[38px] px-2 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-xs font-num"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Cash"
                        value={cell.cash || ''}
                        onChange={(e) =>
                          setPkForm({
                            ...pkForm,
                            [p.key]: { ...cell, cash: Number(e.target.value) || 0 },
                          })
                        }
                        className="min-h-[38px] px-2 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-xs font-num"
                      />
                      <select
                        value={cell.status}
                        onChange={(e) =>
                          setPkForm({
                            ...pkForm,
                            [p.key]: {
                              ...cell,
                              status: e.target.value as '' | 'Paid' | 'Pending',
                            },
                          })
                        }
                        className="min-h-[38px] px-1 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-[11px]"
                      >
                        <option value="">-</option>
                        <option value="Pending">Pending</option>
                        <option value="Paid">Paid</option>
                      </select>
                    </div>
                  </div>
                );
              })}
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold"
              >
                {saving ? 'Saving...' : 'Save Packing Day'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Munna Load Modal */}
      {mlModal && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4">
          <div className="w-full sm:max-w-md max-h-[calc(100dvh-108px)] sm:max-h-[88vh] overflow-y-auto bg-white dark:bg-[#141A17] rounded-3xl sm:rounded-2xl shadow-xl border border-[#cfddd6] dark:border-[#26322c]">
            <div className="px-5 py-4 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between">
              <h2 className="text-base font-bold">
                {mlEditId ? 'Edit Munna Load' : 'New Munna Load'}
              </h2>
              <button type="button" onClick={() => setMlModal(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveMunna(e)} className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Date</span>
                  <input
                    type="date"
                    required
                    value={mlForm.d}
                    onChange={(e) => setMlForm({ ...mlForm, d: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Scope</span>
                  <select
                    value={mlForm.scope}
                    onChange={(e) => setMlForm({ ...mlForm, scope: e.target.value as MunnaScope })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  >
                    <option value="WH">WH</option>
                    <option value="SH">SH</option>
                    <option value="WH-SH">WH-SH</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1 text-xs font-semibold">
                <span>Brand / Load Details</span>
                <input
                  type="text"
                  required
                  value={mlForm.brand}
                  onChange={(e) => setMlForm({ ...mlForm, brand: e.target.value })}
                  placeholder="e.g. Failaq Dorar 1000 · Kedman 1000"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold">
                  <span>QTY</span>
                  <input
                    type="number"
                    min="0"
                    value={mlForm.qty || ''}
                    onChange={(e) => setMlForm({ ...mlForm, qty: Number(e.target.value) || 0 })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Cash (SAR)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={mlForm.cash || ''}
                    onChange={(e) => setMlForm({ ...mlForm, cash: Number(e.target.value) || 0 })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Status</span>
                  <select
                    value={mlForm.status}
                    onChange={(e) => setMlForm({ ...mlForm, status: e.target.value as MunnaStatus })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Paid">Paid</option>
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Batch / Paid Note</span>
                  <input
                    type="text"
                    value={mlForm.batch}
                    onChange={(e) => setMlForm({ ...mlForm, batch: e.target.value })}
                    placeholder="e.g. 3000"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold"
              >
                {saving ? 'Saving...' : 'Save Loading Job'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        title={confirmDelete?.kind === 'packing' ? 'Delete packing day?' : 'Delete loading job?'}
        description={
          confirmDelete
            ? confirmDelete.kind === 'packing'
              ? `Remove packing record for ${confirmDelete.row.d}?`
              : `Remove Munna load (${confirmDelete.row.brand})?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (!target) return;
          const p =
            target.kind === 'packing' && target.row.id
              ? deletePackingDay(target.row.id)
              : target.kind === 'munna' && target.row.id
              ? deleteMunnaLoad(target.row.id)
              : null;
          if (p) {
            void p
              .then(() => onToast('Deleted record'))
              .catch((err) => onFatalError(err instanceof Error ? err : new Error(String(err))));
          }
        }}
      />
    </div>
  );
};
