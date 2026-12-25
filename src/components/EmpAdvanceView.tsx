import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../lib/i18n';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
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
  EmpAdvanceItem,
  EmpAdvanceStatus,
  downloadLedgerCSV,
  fmtSAR,
  monthNameFromISO,
} from '../types/ledgers';
import { DEFAULT_EMPLOYEES, SEED_EMP_ADVANCES } from '../data/ledgersSeed';
import {
  deleteEmpAdvance,
  saveEmpAdvance,
  seedEmpAdvances,
  subscribeEmpAdvances,
} from '../lib/ledgersStore';
import { ConfirmSheet } from './ConfirmSheet';

interface EmpAdvanceViewProps {
  uid: string;
  onBack: () => void;
  onToast: (msg: string) => void;
  onFatalError: (err: Error) => void;
}

const emptyForm = (defaultEmp = 'Sulaiman'): Omit<EmpAdvanceItem, 'id'> => ({
  d: new Date().toISOString().slice(0, 10),
  month: monthNameFromISO(new Date().toISOString().slice(0, 10)),
  employee: defaultEmp,
  due: 0,
  paid: 0,
  paidDate: '',
  comment: 'Salary Adv',
  source: 'Office',
  status: 'Pending',
});

export const EmpAdvanceView: React.FC<EmpAdvanceViewProps> = ({
  uid,
  onBack,
  onToast,
  onFatalError,
}) => {
  const { t } = useI18n();
  const [items, setItems] = useState<EmpAdvanceItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [importing, setImporting] = useState(false);

  const [selectedEmp, setSelectedEmp] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | EmpAdvanceStatus>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<EmpAdvanceItem, 'id'>>(() => emptyForm());
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<EmpAdvanceItem | null>(null);
  const [customEmpMode, setCustomEmpMode] = useState(false);

  useEffect(() => {
    const unsub = subscribeEmpAdvances(
      (rows) => {
        setItems(rows);
        setLoaded(true);
      },
      (err) => onFatalError(err instanceof Error ? err : new Error(String(err)))
    );
    return unsub;
  }, [onFatalError]);

  const employees = useMemo(() => {
    const map = new Map<string, { name: string; due: number; paid: number; net: number; pendingRows: number }>();
    for (const name of DEFAULT_EMPLOYEES) {
      map.set(name.toLowerCase(), { name, due: 0, paid: 0, net: 0, pendingRows: 0 });
    }
    for (const row of items) {
      const key = row.employee.trim().toLowerCase();
      const existing = map.get(key) || { name: row.employee, due: 0, paid: 0, net: 0, pendingRows: 0 };
      existing.due += row.due;
      existing.paid += row.paid;
      if (row.status === 'Pending') existing.pendingRows += 1;
      existing.net = Math.max(0, existing.due - existing.paid);
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
  }, [items]);

  const totals = useMemo(() => {
    const due = items.reduce((s, x) => s + x.due, 0);
    const paid = items.reduce((s, x) => s + x.paid, 0);
    return { due, paid, net: due - paid };
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((x) => {
      if (selectedEmp !== 'All' && x.employee.toLowerCase() !== selectedEmp.toLowerCase()) {
        return false;
      }
      if (statusFilter !== 'All' && x.status !== statusFilter) return false;
      return true;
    });
  }, [items, selectedEmp, statusFilter]);

  const handleImport = async () => {
    setImporting(true);
    try {
      await seedEmpAdvances(SEED_EMP_ADVANCES, uid);
      onToast(`Loaded ${SEED_EMP_ADVANCES.length} advance records`);
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setImporting(false);
    }
  };

  const openAdd = () => {
    setEditId(null);
    setForm(emptyForm(selectedEmp === 'All' ? 'Sulaiman' : selectedEmp));
    setModalOpen(true);
  };

  const openEdit = (row: EmpAdvanceItem) => {
    setEditId(row.id || null);
    setForm({
      d: row.d,
      month: row.month,
      employee: row.employee,
      due: row.due,
      paid: row.paid,
      paidDate: row.paidDate,
      comment: row.comment,
      source: row.source,
      status: row.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.employee.trim()) {
      onToast('Enter employee name');
      return;
    }
    setSaving(true);
    try {
      await saveEmpAdvance(
        { ...form, month: monthNameFromISO(form.d) },
        uid,
        editId || undefined
      );
      setModalOpen(false);
      onToast(editId ? 'Advance updated' : 'Advance saved');
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (row: EmpAdvanceItem) => {
    if (!row.id) return;
    const next: EmpAdvanceStatus = row.status === 'Done' ? 'Pending' : 'Done';
    try {
      await saveEmpAdvance(
        {
          d: row.d,
          month: row.month,
          employee: row.employee,
          due: row.due,
          paid: row.paid,
          paidDate: next === 'Done' && !row.paidDate ? new Date().toISOString().slice(0, 10) : row.paidDate,
          comment: row.comment,
          source: row.source,
          status: next,
        },
        uid,
        row.id
      );
      onToast(`Marked ${row.employee} ${next}`);
    } catch (err) {
      onFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleExport = () => {
    downloadLedgerCSV(
      `emp_advances_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Month', 'Employee', 'Due', 'Paid', 'Paid Date', 'Comment', 'Source', 'Status'],
      filtered.map((x) => [
        x.d,
        x.month,
        x.employee,
        x.due,
        x.paid,
        x.paidDate,
        x.comment,
        x.source,
        x.status,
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
              {t('emp_advances_title')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('emp_advances_desc')}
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

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Total Due
          </div>
          <div className="mt-1 font-num text-lg sm:text-xl font-bold text-amber-700 dark:text-amber-400">
            {fmtSAR(totals.due)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Repaid
          </div>
          <div className="mt-1 font-num text-lg sm:text-xl font-bold text-[#0e7562] dark:text-[#c8ff4d]">
            {fmtSAR(totals.paid)}
          </div>
        </div>
        <div className="bg-gradient-to-br from-[#133126] via-[#101b16] to-[#141A17] border border-[#1f4a3b]/60 text-white rounded-2xl p-3.5">
          <div className="text-[11px] font-semibold text-amber-100">Net Balance</div>
          <div className="mt-1 font-num text-lg sm:text-xl font-bold">{fmtSAR(totals.net)}</div>
        </div>
      </div>

      {/* Per-Employee Horizontal Carousel */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Staff Balances ({employees.length})
          </h2>
          {selectedEmp !== 'All' && (
            <button
              type="button"
              onClick={() => setSelectedEmp('All')}
              className="text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d]"
            >
              Show all
            </button>
          )}
        </div>
        <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x">
          <button
            type="button"
            onClick={() => setSelectedEmp('All')}
            className={`snap-start shrink-0 min-w-[100px] p-3 rounded-2xl border text-left transition-all ${
              selectedEmp === 'All'
                ? 'bg-[#c8ff4d] text-[#0a0c0a] border-slate-900 dark:border-[#c8ff4d]'
                : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] text-slate-800 dark:text-slate-200'
            }`}
          >
            <div className="text-[11px] font-semibold opacity-75">Overview</div>
            <div className="mt-2 text-sm font-bold">All Staff</div>
            <div className="mt-0.5 font-num text-xs opacity-80">{items.length} entries</div>
          </button>
          {employees.map((emp) => {
            const active = selectedEmp.toLowerCase() === emp.name.toLowerCase();
            const initials = emp.name
              .split(/\s+/)
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            return (
              <button
                key={emp.name}
                type="button"
                onClick={() => setSelectedEmp(emp.name)}
                className={`snap-start shrink-0 min-w-[126px] p-3 rounded-2xl border text-left transition-all ${
                  active
                    ? 'bg-[#e6fbf5] dark:bg-[#162c22]/60 border-[#2de2c4] dark:border-[#c8ff4d] ring-2 ring-[#c8ff4d]/25'
                    : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold ${
                      emp.net > 0
                        ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                        : 'bg-[#e2ece7] dark:bg-[#1c2420] text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {initials}
                  </span>
                  {emp.pendingRows > 0 && (
                    <span className="font-num text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      {emp.pendingRows} open
                    </span>
                  )}
                </div>
                <div className="mt-2 text-xs font-bold text-[#141A17] dark:text-white truncate">
                  {emp.name}
                </div>
                <div
                  className={`font-num text-sm font-bold ${
                    emp.net > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-[#0e7562] dark:text-[#c8ff4d]'
                  }`}
                >
                  {fmtSAR(emp.net)}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* One-time Seed Banner */}
      {loaded && items.length === 0 && (
        <section className="bg-white dark:bg-[#141A17] border border-dashed border-[#c8ff4d]/45 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-[#141A17] dark:text-white">
              Employee Advance sheet is empty
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Import all {SEED_EMP_ADVANCES.length} advance &amp; repayment rows (Due 8,900 · Paid 5,900 SAR).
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

      {/* Status Filter Switch */}
      <div className="flex items-center gap-2">
        {(['All', 'Pending', 'Done'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border transition-colors ${
              statusFilter === s
                ? 'bg-[#141A17] dark:bg-[#e2ece7] text-white dark:text-[#0a0c0a] border-slate-900 dark:border-[#e2ece7]'
                : 'bg-white dark:bg-[#141A17] text-slate-600 dark:text-slate-300 border-[#cfddd6] dark:border-[#26322c]'
            }`}
          >
            {s}
          </button>
        ))}
        <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">
          {filtered.length} entries
        </span>
      </div>

      {/* Timeline Ledger */}
      <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
        {filtered.map((row) => {
          const isDone = row.status === 'Done';
          const isPaymentOnly = row.due === 0 && row.paid > 0;
          return (
            <div key={row.id} className="relative">
              <span
                className={`absolute -left-5 top-4 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-950 ${
                  isDone ? 'bg-[#2de2c4]' : 'bg-amber-500'
                }`}
              />
              <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6]/80 dark:border-[#26322c] rounded-2xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[#141A17] dark:text-white">
                        {row.employee}
                      </span>
                      {row.source && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#e2ece7] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300">
                          {row.source}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {row.d} {row.comment ? `· ${row.comment}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-right">
                    {row.due > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 flex items-center justify-end gap-0.5">
                          <ArrowUpRight className="w-3 h-3" />
                          <span>Due</span>
                        </div>
                        <div className="font-num text-sm font-bold text-amber-700 dark:text-amber-400">
                          {fmtSAR(row.due)}
                        </div>
                      </div>
                    )}
                    {(row.paid > 0 || isPaymentOnly) && (
                      <div>
                        <div className="text-[10px] font-semibold text-[#0e7562] dark:text-[#c8ff4d] flex items-center justify-end gap-0.5">
                          <ArrowDownLeft className="w-3 h-3" />
                          <span>Paid</span>
                        </div>
                        <div className="font-num text-sm font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                          {fmtSAR(row.paid)}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleStatus(row)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 ${
                        isDone
                          ? 'bg-[#e6fbf5] dark:bg-[#162c22]/60 text-[#0e7562] dark:text-[#c8ff4d]'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      <span>{row.status}</span>
                    </button>
                    {row.paidDate && (
                      <span className="text-[11px] text-slate-400">Paid {row.paidDate}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(row)}
                      aria-label={`Edit ${row.employee}`}
                      className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(row)}
                      aria-label={`Delete ${row.employee}`}
                      className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#141A17] rounded-3xl sm:rounded-2xl shadow-xl border border-[#cfddd6] dark:border-[#26322c] max-h-[calc(100dvh-108px)] sm:max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141A17] dark:text-white">
                {editId ? 'Edit Advance Entry' : 'New Advance / Repayment'}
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
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  />
                </label>
                <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Employee</span>
                  {customEmpMode ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        required
                        type="text"
                        value={form.employee}
                        onChange={(e) => setForm({ ...form, employee: e.target.value })}
                        placeholder="Type employee name"
                        className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm text-[#141A17] dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setCustomEmpMode(false)}
                        className="min-h-[44px] px-2.5 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-[#eef4f1] dark:bg-[#1c2420] text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                      >
                        List
                      </button>
                    </div>
                  ) : (
                    <select
                      required
                      value={
                        employees.some((em) => em.name === form.employee)
                          ? form.employee
                          : form.employee
                          ? '__custom__'
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__new__') {
                          setForm({ ...form, employee: '' });
                          setCustomEmpMode(true);
                          return;
                        }
                        if (val === '__custom__') return;
                        setForm({ ...form, employee: val });
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm text-[#141A17] dark:text-white"
                    >
                      <option value="">Select employee...</option>
                      {employees.map((em) => (
                        <option key={em.name} value={em.name}>
                          {em.name}
                        </option>
                      ))}
                      {form.employee && !employees.some((em) => em.name === form.employee) && (
                        <option value="__custom__">{form.employee}</option>
                      )}
                      <option value="__new__">+ Type new name...</option>
                    </select>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Due Amount (SAR)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.due || ''}
                    onChange={(e) => setForm({ ...form, due: Number(e.target.value) || 0 })}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Advance Paid (SAR)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.paid || ''}
                    onChange={(e) => setForm({ ...form, paid: Number(e.target.value) || 0 })}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Source</span>
                  <select
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  >
                    <option value="Office">Office</option>
                    <option value="Transfer">Transfer</option>
                    <option value="">Other</option>
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Status</span>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as EmpAdvanceStatus })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Done">Done</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>Comment / Purpose</span>
                <input
                  type="text"
                  value={form.comment}
                  onChange={(e) => setForm({ ...form, comment: e.target.value })}
                  placeholder="Salary Adv / Trailer Work"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>Paid Date (Optional)</span>
                <input
                  type="date"
                  value={form.paidDate}
                  onChange={(e) => setForm({ ...form, paidDate: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold"
              >
                {saving ? 'Saving...' : editId ? 'Save Changes' : 'Save Entry'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        title="Delete employee advance?"
        description={confirmDelete ? `Remove entry for ${confirmDelete.employee}?` : ''}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (target?.id) {
            void deleteEmpAdvance(target.id)
              .then(() => onToast('Deleted advance entry'))
              .catch((err) => onFatalError(err instanceof Error ? err : new Error(String(err))));
          }
        }}
      />
    </div>
  );
};
