import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Landmark,
  Lock,
  Package,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  ENTRY_LABEL,
  calcEntryTotal,
  fmt,
  fmtSAR,
  getAllClients,
  getProductGroups,
  productName,
  sumQty,
  todayISO,
} from '../data/seed';
import { findDayDuplicateGroups } from '../lib/duplicateMerge';
import { useI18n } from '../lib/i18n';
import { shareTextSummary } from '../lib/shareSummary';
import { SALESMAN_EXPENSE_CATEGORIES } from '../lib/validation';
import {
  Entry,
  Product,
  ReturnUnit,
  SalesmanExpenseCategory,
  SalesmanExpenseItem,
  SheetId,
  WarehouseState,
} from '../types/warehouse';
import { ProfileAvatar } from './ProfileAvatar';

interface SalesmanViewProps {
  state: WarehouseState;
  defaultSheet: SheetId;
  repName: string;
  userEmail: string;
  displayName?: string;
  avatarSrc?: string;
  date: string;
  onDateChange: (d: string) => void;
  expenses: SalesmanExpenseItem[];
  onAddNewEntry: (preferredSheet?: SheetId) => void;
  onSaveSale?: (sheet: SheetId, entry: Entry, editEntryId?: string) => Promise<void>;
  onSaveReturn: (sheet: SheetId, entry: Entry, editEntryId?: string) => Promise<void>;
  onEditEntry: (sheet: SheetId, index: number) => void;
  onAddExpense: (item: Omit<SalesmanExpenseItem, 'id' | 'createdAtMs'>) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onToast: (msg: string) => void;
}

interface CombinedBill {
  sheet: SheetId;
  idx: number;
  entry: Entry;
  products: Product[];
  total: number;
  qty: number;
  isDuplicate: boolean;
}

function shiftISO(iso: string, days: number): string {
  const dt = new Date(`${iso}T12:00:00`);
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

function billItemsText(entry: Entry, products: Product[]): string {
  return Object.entries(entry.q)
    .filter(([, q]) => Number(q) > 0)
    .map(([k, q]) => `${productName(products, k)} ×${q}`)
    .join(', ');
}

function retUnitLabel(unit?: ReturnUnit): string {
  if (unit === 'tray') return 'Tray';
  if (unit === 'carton') return 'Carton';
  return 'Qty';
}

export const SalesmanView: React.FC<SalesmanViewProps> = ({
  state,
  defaultSheet,
  repName,
  userEmail,
  displayName,
  avatarSrc,
  date,
  onDateChange,
  expenses,
  onAddNewEntry,
  onSaveReturn,
  onEditEntry,
  onAddExpense,
  onDeleteExpense,
  onToast,
}) => {
  const { t } = useI18n();
  const [sourceFilter, setSourceFilter] = useState<'all' | SheetId>('all');
  const [billFilter, setBillFilter] = useState<'all' | 'cash' | 'transfer' | 'pending'>('all');
  const [billSearch, setBillSearch] = useState('');
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expCategory, setExpCategory] = useState<SalesmanExpenseCategory>('Vehicle Work');
  const [expSheet, setExpSheet] = useState<SheetId>(defaultSheet);
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // Simple inline Return form state
  const [retSheet, setRetSheet] = useState<SheetId>(defaultSheet);
  const [retDate, setRetDate] = useState<string>(date);
  const [retClient, setRetClient] = useState('');
  const [retClientFocused, setRetClientFocused] = useState(false);
  const [retGroup, setRetGroup] = useState('');
  const [retProductIdx, setRetProductIdx] = useState('');
  const [retUnit, setRetUnit] = useState<ReturnUnit>('tray');
  const [retQty, setRetQty] = useState('');
  const [retPrice, setRetPrice] = useState('');
  const [retEditId, setRetEditId] = useState<string | null>(null);
  const [savingRet, setSavingRet] = useState(false);

  // Keep inline return form date in sync when top global date changes and user is not editing
  useEffect(() => {
    if (!retEditId) setRetDate(date);
  }, [date, retEditId]);

  const duplicateGroups = useMemo(
    () => findDayDuplicateGroups(state, date),
    [state, date]
  );

  const dupEntryKeys = useMemo(() => {
    const s = new Set<string>();
    for (const g of duplicateGroups) {
      for (const r of g.items) {
        s.add(`${r.sheet}__${r.entry.id || r.idx}`);
      }
    }
    return s;
  }, [duplicateGroups]);

  const allDayBills: CombinedBill[] = useMemo(() => {
    const list: CombinedBill[] = [];
    const collect = (sh: SheetId) => {
      const sheetData = sh === 'shop' ? state.shop : state;
      sheetData.E.forEach((entry, idx) => {
        if (entry.d !== date) return;
        const qty = sumQty(entry.q);
        const total =
          entry.t === 'sale'
            ? Number(entry.amt) > 0
              ? Number(entry.amt)
              : calcEntryTotal(sheetData.P, entry.q)
            : entry.t === 'ret' && Number(entry.amt) > 0
            ? Number(entry.amt)
            : 0;
        list.push({
          sheet: sh,
          idx,
          entry,
          products: sheetData.P,
          total,
          qty,
          isDuplicate: dupEntryKeys.has(`${sh}__${entry.id || idx}`),
        });
      });
    };
    collect('warehouse');
    collect('shop');
    return list.sort((a, b) => (b.entry.createdAtMs || 0) - (a.entry.createdAtMs || 0));
  }, [state, date, dupEntryKeys]);

  const visibleBills = useMemo(
    () =>
      sourceFilter === 'all'
        ? allDayBills
        : allDayBills.filter((b) => b.sheet === sourceFilter),
    [allDayBills, sourceFilter]
  );

  const nonReturnBills = useMemo(
    () => visibleBills.filter((b) => b.entry.t !== 'ret'),
    [visibleBills]
  );

  const filteredNonReturnBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return nonReturnBills.filter((b) => {
      if (q && !(b.entry.cl || '').toLowerCase().includes(q)) return false;
      if (billFilter === 'all') return true;
      if (b.entry.t !== 'sale') return false;
      const ps = b.entry.payStatus || 'pending';
      if (billFilter === 'cash') return ps === 'cash';
      if (billFilter === 'transfer') return ps === 'transfer';
      if (billFilter === 'pending') {
        if (ps === 'pending') return true;
        const paid = Number(b.entry.paidAmt) > 0 ? Number(b.entry.paidAmt) : b.total;
        return b.total - paid > 0.01;
      }
      return true;
    });
  }, [nonReturnBills, billFilter, billSearch]);

  const returnBills = useMemo(
    () => visibleBills.filter((b) => b.entry.t === 'ret'),
    [visibleBills]
  );

  const dayExpenses = useMemo(
    () =>
      expenses.filter(
        (x) => x.d === date && (sourceFilter === 'all' || x.sheet === sourceFilter)
      ),
    [expenses, date, sourceFilter]
  );

  const metrics = useMemo(() => {
    let saleCount = 0;
    let qtySold = 0;
    let whQty = 0;
    let shopQty = 0;
    let cashPaid = 0;
    let cashCount = 0;
    let transferPaid = 0;
    let transferCount = 0;
    let pendingAmt = 0;
    let pendingCount = 0;
    let retTray = 0;
    let retCarton = 0;
    let retOther = 0;

    for (const bill of visibleBills) {
      const { entry, qty, total, sheet } = bill;
      if (entry.t === 'ret') {
        if (entry.retUnit === 'tray') retTray += qty;
        else if (entry.retUnit === 'carton') retCarton += qty;
        else retOther += qty;
        continue;
      }
      if (entry.t !== 'sale') continue;
      saleCount++;
      qtySold += qty;
      if (sheet === 'shop') {
        shopQty += qty;
      } else {
        whQty += qty;
      }
      const status = entry.payStatus || 'pending';
      if (status === 'cash') {
        const paid = Number(entry.paidAmt) > 0 ? Number(entry.paidAmt) : total;
        cashPaid += paid;
        cashCount++;
        if (total - paid > 0.01) {
          pendingAmt += total - paid;
          pendingCount++;
        }
      } else if (status === 'transfer') {
        const paid = Number(entry.paidAmt) > 0 ? Number(entry.paidAmt) : total;
        transferPaid += paid;
        transferCount++;
        if (total - paid > 0.01) {
          pendingAmt += total - paid;
          pendingCount++;
        }
      } else {
        pendingAmt += total;
        pendingCount++;
      }
    }

    const expTotal = dayExpenses.reduce((acc, x) => acc + (Number(x.amt) || 0), 0);

    return {
      saleCount,
      qtySold,
      whQty,
      shopQty,
      cashPaid: Math.round(cashPaid * 100) / 100,
      cashCount,
      transferPaid: Math.round(transferPaid * 100) / 100,
      transferCount,
      pendingAmt: Math.round(pendingAmt * 100) / 100,
      pendingCount,
      retTray,
      retCarton,
      retOther,
      expTotal: Math.round(expTotal * 100) / 100,
    };
  }, [visibleBills, dayExpenses]);

  const handleShareDayReport = () => {
    const scopeLabel =
      sourceFilter === 'all'
        ? 'Warehouse + Shop'
        : sourceFilter === 'shop'
        ? 'Shop'
        : 'Warehouse';
    const retParts = [
      metrics.retTray > 0 ? `${fmt(metrics.retTray)} Tray` : '',
      metrics.retCarton > 0 ? `${fmt(metrics.retCarton)} Carton` : '',
      metrics.retOther > 0 ? `${fmt(metrics.retOther)} Qty` : '',
    ].filter(Boolean);
    const lines = [
      `📋 Dorar Salesman Daily Report`,
      `Name: ${repName || displayName || userEmail}`,
      `Source: ${scopeLabel}`,
      `Date: ${date}`,
      `────────────────`,
      `Qty Sold: ${fmt(metrics.qtySold)}${
        sourceFilter === 'all' && (metrics.whQty > 0 || metrics.shopQty > 0)
          ? ` (WH: ${fmt(metrics.whQty)} · Shop: ${fmt(metrics.shopQty)})`
          : ''
      }`,
      `Cash Paid: ${fmtSAR(metrics.cashPaid)} (${metrics.cashCount})`,
      `Transfer: ${fmtSAR(metrics.transferPaid)} (${metrics.transferCount})`,
      `Pending: ${fmtSAR(metrics.pendingAmt)} (${metrics.pendingCount})`,
      `Returns: ${retParts.length > 0 ? retParts.join(' · ') : '0'}`,
      `Expenses: ${fmtSAR(metrics.expTotal)} (${dayExpenses.length})`,
    ].filter(Boolean);
    if (dayExpenses.length > 0) {
      lines.push('', 'Expenses:');
      dayExpenses.forEach((x) => {
        lines.push(
          `• ${x.category} (${x.sheet === 'shop' ? 'Shop' : 'WH'}): ${fmtSAR(x.amt)}${x.note ? ` (${x.note})` : ''}`
        );
      });
    }
    void shareTextSummary('Salesman Daily Report', lines.join('\n'), onToast);
  };

  const handleShareBill = (bill: CombinedBill) => {
    const { entry, products, sheet, total } = bill;
    const items = billItemsText(entry, products);
    const paidAmtForShare =
      entry.payStatus === 'cash' || entry.payStatus === 'transfer'
        ? Number(entry.paidAmt) > 0
          ? Number(entry.paidAmt)
          : total
        : 0;
    const balanceDue = Math.max(0, Math.round((total - paidAmtForShare) * 100) / 100);
    const statusLabel =
      entry.payStatus === 'cash'
        ? balanceDue > 0.01
          ? `Cash Paid ${fmtSAR(paidAmtForShare)} · Balance Pending ${fmtSAR(balanceDue)}`
          : `Cash Paid (${fmtSAR(paidAmtForShare)})`
        : entry.payStatus === 'transfer'
        ? balanceDue > 0.01
          ? `Transfer ${fmtSAR(paidAmtForShare)} · Balance Pending ${fmtSAR(balanceDue)}`
          : `Transfer (${fmtSAR(paidAmtForShare)})`
        : 'Pending';
    const text = [
      `🧾 Dorar ${sheet === 'shop' ? 'Shop' : 'Warehouse'} Bill`,
      `Date: ${entry.d}`,
      `Source: ${sheet === 'shop' ? 'Shop Stock' : 'Warehouse Stock'}`,
      `Salesman: ${entry.rep || repName}`,
      entry.cl ? `Client: ${entry.cl}` : '',
      `Type: ${ENTRY_LABEL[entry.t]}`,
      `Items: ${items}`,
      entry.t === 'ret'
        ? `Return Qty: ${fmt(sumQty(entry.q))} ${retUnitLabel(entry.retUnit)}`
        : `Qty: ${fmt(sumQty(entry.q))}`,
      entry.t === 'sale' ? `Total: ${fmtSAR(total)}` : '',
      entry.t === 'ret' && total > 0 ? `Price: ${fmtSAR(total)}` : '',
      entry.t === 'sale' ? `Payment: ${statusLabel}` : '',
      entry.payNote ? `Note: ${entry.payNote}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    void shareTextSummary('Bill Details', text, onToast);
  };

  const activeRetSheet: SheetId =
    retEditId ? retSheet : sourceFilter === 'all' ? retSheet : sourceFilter;
  const retSheetData = activeRetSheet === 'shop' ? state.shop : state;
  const retGroups = useMemo(() => getProductGroups(retSheetData.P), [retSheetData.P]);
  const retSelectedGroup =
    retGroup && retGroups.includes(retGroup) ? retGroup : retGroups[0] || '';
  const retGroupItems = useMemo(
    () =>
      retSheetData.P.map((p, idx) => ({ p, idx })).filter(
        ({ p, idx }) =>
          p.g === retSelectedGroup && (!p.hidden || String(idx) === retProductIdx)
      ),
    [retSheetData.P, retSelectedGroup, retProductIdx]
  );
  const retClients = useMemo(() => getAllClients(retSheetData), [retSheetData]);
  const retClientSuggestions = useMemo(() => {
    const q = retClient.trim().toLowerCase();
    const list = q ? retClients.filter((c) => c.toLowerCase().includes(q)) : retClients;
    return list.filter((c) => c.toLowerCase() !== q).slice(0, 6);
  }, [retClients, retClient]);

  const retEffectiveProductIdx =
    retProductIdx !== '' && retSheetData.P[Number(retProductIdx)]
      ? retProductIdx
      : retGroupItems[0]
      ? String(retGroupItems[0].idx)
      : '';

  const resetReturnForm = () => {
    setRetDate(date);
    setRetClient('');
    setRetQty('');
    setRetPrice('');
    setRetEditId(null);
    setShowReturnForm(false);
  };

  const handleQuickReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repName.trim()) {
      onToast('Ask Admin to assign your Rep Name first');
      return;
    }
    const qtyNum = Number(retQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      onToast('Enter return qty (more than 0)');
      return;
    }
    if (!retEffectiveProductIdx) {
      onToast('Select a brand & size');
      return;
    }
    const priceNum = retPrice.trim() !== '' ? Number(retPrice) : 0;
    if (retPrice.trim() !== '' && (!Number.isFinite(priceNum) || priceNum < 0)) {
      onToast('Enter a valid optional price');
      return;
    }
    setSavingRet(true);
    try {
      const nextEntry: Entry = {
        t: 'ret',
        d: retDate || date,
        rep: repName.trim(),
        cl: retClient.trim(),
        q: { [retEffectiveProductIdx]: qtyNum },
        retUnit,
        amt: Number.isFinite(priceNum) && priceNum > 0 ? Math.round(priceNum * 100) / 100 : 0,
        payStatus: 'pending',
        paidAmt: 0,
        payNote: '',
      };
      await onSaveReturn(activeRetSheet, nextEntry, retEditId || undefined);
      if (nextEntry.d !== date) {
        onDateChange(nextEntry.d);
      }
      resetReturnForm();
    } finally {
      setSavingRet(false);
    }
  };

  const bumpRetQty = (delta: number) => {
    const cur = Number(retQty) || 0;
    const next = Math.max(0, Math.round((cur + delta) * 100) / 100);
    setRetQty(next > 0 ? String(next) : '');
  };

  const handleExpenseSubmit = async (e: React.FormEvent) => {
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
      await onAddExpense({
        d: date,
        rep: repName.trim(),
        email: userEmail,
        sheet: sourceFilter === 'all' ? expSheet : sourceFilter,
        category: expCategory,
        note: expNote.trim(),
        amt: Math.round(num * 100) / 100,
      });
      setExpAmt('');
      setExpNote('');
      setShowExpenseModal(false);
    } finally {
      setSavingExp(false);
    }
  };

  const scrollToSection = (id: string) => {
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const needsRepSetup = !repName.trim();
  const retTotalPrice = useMemo(
    () => Math.round(returnBills.reduce((s, b) => s + (b.total > 0 ? b.total : 0), 0) * 100) / 100,
    [returnBills]
  );

  const renderBillCard = (bill: CombinedBill) => {
    const { sheet, idx, entry, products, total, qty, isDuplicate } = bill;
    const status = entry.payStatus || 'pending';
    const billKey = `${sheet}__${entry.id || idx}`;
    const isReturn = entry.t === 'ret';

    return (
      <div
        key={billKey}
        className={`bg-white dark:bg-[#141A17] border rounded-2xl p-4 space-y-2.5 ${
          isDuplicate
            ? 'border-amber-300 dark:border-amber-700/80'
            : 'border-[#cfddd6] dark:border-[#26322c]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  sheet === 'shop'
                    ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4]'
                }`}
              >
                {sheet === 'shop' ? 'Shop' : 'WH'}
              </span>
              <span className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                {entry.cl || ENTRY_LABEL[entry.t]}
              </span>
              {entry.t !== 'sale' && !isReturn && (
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {ENTRY_LABEL[entry.t]}
                </span>
              )}
              {isReturn && (
                <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300 text-[10px] font-bold">
                  {retUnitLabel(entry.retUnit)}
                </span>
              )}
              {isDuplicate && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                  Duplicate?
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">
              {billItemsText(entry, products)}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-base font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
              {fmt(qty)} {isReturn ? retUnitLabel(entry.retUnit) : 'qty'}
            </div>
            {entry.t === 'sale' && (
              <div className="text-xs font-num font-semibold text-slate-600 dark:text-slate-300">
                {fmtSAR(total)}
              </div>
            )}
            {isReturn && total > 0 && (
              <div className="text-xs font-num font-semibold text-violet-700 dark:text-violet-300">
                {fmtSAR(total)}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e2ece7] dark:border-[#26322c]">
          {entry.t === 'sale' ? (
            (() => {
              const paidVal =
                status === 'cash' || status === 'transfer'
                  ? Number(entry.paidAmt) > 0
                    ? Number(entry.paidAmt)
                    : total
                  : 0;
              const balVal =
                status === 'cash' || status === 'transfer'
                  ? Math.max(0, Math.round((total - paidVal) * 100) / 100)
                  : 0;
              return (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                      status === 'cash'
                        ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                        : status === 'transfer'
                        ? 'bg-[#2de2c4] text-[#0a0c0a]'
                        : 'bg-amber-400/20 border border-amber-400/60 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {status === 'pending' && <Clock className="w-3 h-3" />}
                    <span>
                      {status === 'cash'
                        ? balVal > 0.01
                          ? `${t('cash_label')} ${fmtSAR(paidVal)}`
                          : t('cash_paid')
                        : status === 'transfer'
                        ? balVal > 0.01
                          ? `${t('transfer')} ${fmtSAR(paidVal)}`
                          : t('transfer')
                        : t('pending')}
                    </span>
                  </span>
                  {balVal > 0.01 && (
                    <span className="min-h-[30px] px-2 py-1 rounded-lg bg-amber-400/20 border border-amber-400/60 text-[11px] font-num font-bold text-amber-800 dark:text-amber-300 inline-flex items-center">
                      {t('bal')}: {fmtSAR(balVal)}
                    </span>
                  )}
                  <span
                    title={t('admin_only')}
                    aria-label={t('admin_only')}
                    className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 dark:text-slate-500"
                  >
                    <Lock className="w-3 h-3" />
                    <span className="hidden sm:inline">{t('admin_only')}</span>
                  </span>
                </div>
              );
            })()
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {isReturn ? `${entry.d} · ${entry.retUnit === 'tray' ? t('tray') : t('carton')}` : ENTRY_LABEL[entry.t]}
            </span>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEditEntry(sheet, idx)}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-[#141A17] dark:text-white flex items-center gap-1 hover:border-[#c8ff4d]/60"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{t('edit')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleShareBill(bill)}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#e6fbf5] dark:bg-[#162c22] text-[11px] font-bold text-[#0e7562] dark:text-[#2de2c4] flex items-center gap-1"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('share')}</span>
            </button>
          </div>
        </div>

        {entry.t === 'sale' && entry.payNote && (
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {t('note')}: {entry.payNote}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header with Avatar + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <ProfileAvatar
            src={avatarSrc}
            name={displayName || repName}
            email={userEmail}
            role="salesman"
            sizeClass="w-12 h-12"
            textClass="text-base font-bold"
          />
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate">
              {repName || displayName || 'Salesman'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t('daily_sales_route')} ·{' '}
              {sourceFilter === 'all'
                ? t('wh_and_shop')
                : sourceFilter === 'shop'
                ? t('shop_only')
                : t('wh_only')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowExpenseModal(true)}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-100 hover:bg-rose-200/80 dark:bg-rose-950/70 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-900/60 text-xs font-bold text-rose-800 dark:text-rose-200 flex items-center gap-1 transition-colors"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>{t('expense')}</span>
          </button>
          <button
            type="button"
            onClick={handleShareDayReport}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-white dark:bg-[#141A17] text-xs font-bold text-[#0e7562] dark:text-[#2de2c4] flex items-center gap-1.5 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]"
          >
            <Share2 className="w-4 h-4" />
            <span>{t('share')}</span>
          </button>
        </div>
      </div>

      {needsRepSetup && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
        >
          Your Salesman account is waiting for Main Admin to assign your <strong>Rep Name</strong> in <strong>Staff Permissions</strong>.
        </div>
      )}

      {duplicateGroups.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <strong>
              {duplicateGroups.length} possible duplicate{' '}
              {duplicateGroups.length === 1 ? 'entry' : 'entries'} found today.
            </strong>{' '}
            This can happen if both staff and you added the same bill. Ask Main Admin to auto-merge in{' '}
            <strong>Salesmen Daily</strong> so stock is not counted twice.
          </div>
        </div>
      )}

      {/* Date & Source Filter Strip — clean mobile layout */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-1 flex items-center gap-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onDateChange(shiftISO(date, -1))}
            aria-label="Previous day"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            aria-label="Report date"
            className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-center text-sm font-num font-bold text-[#141A17] dark:text-white"
          />
          <button
            type="button"
            onClick={() => onDateChange(shiftISO(date, 1))}
            aria-label="Next day"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {date !== todayISO() && (
            <button
              type="button"
              onClick={() => onDateChange(todayISO())}
              className="min-h-[38px] px-2.5 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-xs font-bold text-[#0e7562] dark:text-[#2de2c4] shrink-0"
            >
              {t('today')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#e2ece7] dark:bg-[#1c2420] w-full sm:w-auto">
          {(['all', 'warehouse', 'shop'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSourceFilter(s)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold transition-all ${
                sourceFilter === s
                  ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {s === 'all' ? t('all') : s === 'warehouse' ? t('wh') : t('shop')}
            </button>
          ))}
        </div>
      </div>

      {/* Hero Summary Card — Qty Sold Highlighted (Collection is Admin Only) */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white rounded-[28px] p-5 space-y-4 shadow-lg shadow-black/25">
        <div
          className="pointer-events-none absolute -top-20 left-1/3 w-64 h-40 rounded-full bg-[#2de2c4]/18 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#2de2c4] flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              <span>{t('total_qty_sold_today')}</span>
            </p>
            <div className="mt-1 text-4xl sm:text-5xl font-num font-bold tracking-tight text-[#c8ff4d]">
              {fmt(metrics.qtySold)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-300 font-num flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              {sourceFilter === 'all' && (metrics.whQty > 0 || metrics.shopQty > 0) ? (
                <>
                  <span>
                    {t('wh')}: <strong className="text-[#2de2c4]">{fmt(metrics.whQty)} {t('qty')}</strong>
                  </span>
                  <span className="opacity-40">·</span>
                  <span>
                    {t('shop')}: <strong className="text-sky-300">{fmt(metrics.shopQty)} {t('qty')}</strong>
                  </span>
                </>
              ) : (
                <span>
                  {metrics.saleCount} {t('sales')}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => scrollToSection('returns-section')}
            className="text-right rounded-xl px-2.5 py-1.5 -mr-2.5 hover:bg-white/10 transition-colors"
          >
            <div className="text-[11px] text-violet-200 flex items-center justify-end gap-1">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('returns_brought_back')}</span>
            </div>
            <div className="mt-0.5 text-sm sm:text-base font-num font-bold text-violet-200">
              {fmt(metrics.retTray)} {t('tray')} · {fmt(metrics.retCarton)} {t('carton')}
            </div>
            {metrics.retOther > 0 && (
              <div className="text-[11px] font-num text-slate-400">
                + {fmt(metrics.retOther)} {t('qty')}
              </div>
            )}
          </button>
        </div>

        {/* Clickable Counts & Breakdown Cards (Sales Total is Admin Only) */}
        <div className="relative grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              setBillFilter((prev) => (prev === 'cash' ? 'all' : 'cash'));
              scrollToSection('sales-section');
            }}
            className={`text-left rounded-2xl p-3 border transition-all flex flex-col justify-between h-full ${
              billFilter === 'cash'
                ? 'bg-[#c8ff4d]/15 border-[#c8ff4d]'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <div className="text-[11px] text-slate-300 flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 text-[#c8ff4d]" />
              <span>{t('cash_paid')}</span>
            </div>
            <div className="mt-1.5 text-lg font-num font-bold text-[#c8ff4d] leading-tight">
              {metrics.cashCount}{' '}
              <span className="text-xs font-semibold text-slate-300">{t('paid')}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setBillFilter((prev) => (prev === 'transfer' ? 'all' : 'transfer'));
              scrollToSection('sales-section');
            }}
            className={`text-left rounded-2xl p-3 border transition-all flex flex-col justify-between h-full ${
              billFilter === 'transfer'
                ? 'bg-[#2de2c4]/15 border-[#2de2c4]'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <div className="text-[11px] text-slate-300 flex items-center gap-1">
              <Landmark className="w-3.5 h-3.5 text-[#2de2c4]" />
              <span>{t('transfer')}</span>
            </div>
            <div className="mt-1.5 text-lg font-num font-bold text-[#2de2c4] leading-tight">
              {metrics.transferCount}{' '}
              <span className="text-xs font-semibold text-slate-300">{t('paid')}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setBillFilter((prev) => (prev === 'pending' ? 'all' : 'pending'));
              scrollToSection('sales-section');
            }}
            className={`text-left rounded-2xl p-3 border transition-all flex flex-col justify-between h-full ${
              billFilter === 'pending'
                ? 'bg-amber-500/25 border-amber-300'
                : 'bg-amber-500/10 border-amber-400/25 hover:bg-amber-500/15'
            }`}
          >
            <div className="text-[11px] text-amber-200 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              <span>{t('pending')}</span>
            </div>
            <div>
              <div className="mt-1 text-base font-num font-bold text-amber-300 leading-tight">
                {metrics.pendingCount} {t('pending')}
              </div>
              <div className="text-[10px] text-amber-100/80 font-num mt-0.5">
                {fmtSAR(metrics.pendingAmt)}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('expenses-section')}
            className="text-left rounded-2xl p-3 border transition-all flex flex-col justify-between h-full bg-rose-500/10 border-rose-400/20 hover:bg-rose-500/15"
          >
            <div className="text-[11px] text-rose-200 flex items-center gap-1">
              <Receipt className="w-3.5 h-3.5 text-rose-300" />
              <span>{t('expenses')}</span>
            </div>
            <div>
              <div className="mt-1 text-base font-num font-bold text-rose-300 leading-tight">
                {fmtSAR(metrics.expTotal)}
              </div>
              <div className="text-[10px] text-rose-200/80 font-num mt-0.5">
                {dayExpenses.length} {dayExpenses.length === 1 ? t('item') : t('items')}
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Section 1: Sales List */}
      <section id="sales-section" className="scroll-mt-4 space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d] flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </span>
            <h2 className="text-base font-bold text-[#141A17] dark:text-white tracking-tight">
              {t('sales')}
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-[#e2ece7] dark:bg-[#1c2420] text-[11px] font-num font-bold text-slate-700 dark:text-slate-300">
              {nonReturnBills.length}
            </span>
          </div>
          {metrics.qtySold > 0 && (
            <span className="text-xs font-num font-bold text-[#0e7562] dark:text-[#c8ff4d] shrink-0">
              {fmt(metrics.qtySold)} {t('qty')}
            </span>
          )}
        </div>

        {/* Status Filter Tabs (All / Pending / Paid / Transfer) + Client Search */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#e2ece7] dark:bg-[#1c2420]">
            {(
              [
                {
                  id: 'all',
                  label: t('all'),
                  count: nonReturnBills.length,
                  activeClass:
                    'bg-[#0a0c0a] text-white dark:bg-white dark:text-[#0a0c0a] shadow-xs',
                  badgeClass:
                    'bg-white/20 text-white dark:bg-[#0a0c0a]/15 dark:text-[#0a0c0a]',
                },
                {
                  id: 'pending',
                  label: t('pending'),
                  count: metrics.pendingCount,
                  activeClass: 'bg-amber-400 text-[#0a0c0a] shadow-xs',
                  badgeClass: 'bg-[#0a0c0a]/15 text-[#0a0c0a]',
                },
                {
                  id: 'cash',
                  label: t('paid'),
                  count: metrics.cashCount,
                  activeClass: 'bg-[#c8ff4d] text-[#0a0c0a] shadow-xs',
                  badgeClass: 'bg-[#0a0c0a]/15 text-[#0a0c0a]',
                },
                {
                  id: 'transfer',
                  label: t('transfer'),
                  count: metrics.transferCount,
                  activeClass: 'bg-[#2de2c4] text-[#0a0c0a] shadow-xs',
                  badgeClass: 'bg-[#0a0c0a]/15 text-[#0a0c0a]',
                },
              ] as const
            ).map((f) => {
              const active = billFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setBillFilter(f.id)}
                  className={`min-h-[42px] px-1.5 rounded-xl text-[11px] font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 ${
                    active
                      ? f.activeClass
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/5'
                  }`}
                >
                  <span className="truncate">{f.label}</span>
                  <span
                    className={`font-num text-[10px] leading-none px-1.5 py-0.5 rounded-md ${
                      active
                        ? f.badgeClass
                        : 'bg-black/5 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>

          {(nonReturnBills.length >= 2 || billSearch.trim() !== '') && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                placeholder={t('search_client')}
                aria-label={t('search_client')}
                className="w-full min-h-[42px] pl-9 pr-8 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-xs font-medium text-[#141A17] dark:text-white placeholder:text-slate-400"
              />
              {billSearch && (
                <button
                  type="button"
                  onClick={() => setBillSearch('')}
                  aria-label={t('clear')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {nonReturnBills.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('no_sales_today')} {date}.
          </div>
        ) : filteredNonReturnBills.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 text-center space-y-2.5">
            <div className="text-sm text-slate-500 dark:text-slate-400">
              {t('no_matching_bills')}
            </div>
            <button
              type="button"
              onClick={() => {
                setBillFilter('all');
                setBillSearch('');
              }}
              className="min-h-[36px] px-3.5 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-xs font-bold text-[#0e7562] dark:text-[#2de2c4]"
            >
              {t('show_all_bills')} ({nonReturnBills.length})
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">{filteredNonReturnBills.map(renderBillCard)}</div>
        )}
      </section>

      {/* Section 2: Returns List (with collapsible Quick Add Return form) */}
      <section id="returns-section" className="scroll-mt-4 space-y-3 pt-1">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
              <RotateCcw className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#141A17] dark:text-white tracking-tight">
                  {t('returns')}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-violet-100/80 dark:bg-violet-950/60 text-[11px] font-num font-bold text-violet-700 dark:text-violet-300">
                  {returnBills.length}
                </span>
              </div>
              <div className="text-[11px] font-num font-semibold text-slate-500 dark:text-slate-400 truncate">
                {fmt(metrics.retTray)} {t('tray')} · {fmt(metrics.retCarton)} {t('carton')}
                {metrics.retOther > 0 ? ` · ${fmt(metrics.retOther)} ${t('other')}` : ''}
                {retTotalPrice > 0 ? ` · ${fmtSAR(retTotalPrice)}` : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (showReturnForm || retEditId) {
                resetReturnForm();
              } else {
                setShowReturnForm(true);
              }
            }}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 transition-colors ${
              showReturnForm || retEditId
                ? 'border border-[#cfddd6] dark:border-[#314139] bg-white dark:bg-[#141A17] text-slate-600 dark:text-slate-300'
                : 'bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-200 hover:bg-violet-200/80 dark:hover:bg-violet-900/60'
            }`}
          >
            {showReturnForm || retEditId ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>{t('close')}</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{t('add')}</span>
              </>
            )}
          </button>
        </div>

        {(showReturnForm || retEditId) && (
          <form
            id="quick-return-form"
            onSubmit={(e) => void handleQuickReturnSubmit(e)}
            className={`bg-white dark:bg-[#141A17] border rounded-2xl p-4 space-y-3.5 transition-colors ${
              retEditId
                ? 'border-violet-500 ring-2 ring-violet-400/30'
                : 'border-violet-200 dark:border-violet-900/60'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span className="text-sm font-bold text-[#141A17] dark:text-white">
                  {retEditId ? t('edit_return') : t('quick_add_return')}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {!retEditId && sourceFilter === 'all' && (
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[#e2ece7] dark:bg-[#1c2420]">
                    {(['warehouse', 'shop'] as SheetId[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setRetSheet(s);
                          setRetProductIdx('');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                          activeRetSheet === s
                            ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d]'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {s === 'shop' ? t('shop') : t('wh')}
                      </button>
                    ))}
                  </div>
                )}
                {retEditId && (
                  <button
                    type="button"
                    onClick={resetReturnForm}
                    className="min-h-[32px] px-2.5 rounded-lg border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-slate-600 dark:text-slate-300"
                  >
                    {t('cancel')}
                  </button>
                )}
              </div>
            </div>

            {/* 1. Date & Client Name */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-4">
                <label
                  htmlFor="ret-date"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {t('entry_date')}
                </label>
                <input
                  id="ret-date"
                  type="date"
                  required
                  value={retDate}
                  onChange={(e) => e.target.value && setRetDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-semibold text-[#141A17] dark:text-white"
                />
              </div>
              <div className="sm:col-span-8">
                <label
                  htmlFor="ret-client"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {t('client_name')}
                </label>
                <input
                  id="ret-client"
                  type="text"
                  value={retClient}
                  onFocus={() => setRetClientFocused(true)}
                  onBlur={() => setTimeout(() => setRetClientFocused(false), 160)}
                  onChange={(e) => setRetClient(e.target.value)}
                  placeholder={t('type_or_tap_client')}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
                {retClientFocused && retClientSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1.5">
                    {retClientSuggestions.map((cl) => (
                      <button
                        key={cl}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setRetClient(cl);
                          setRetClientFocused(false);
                        }}
                        onClick={() => {
                          setRetClient(cl);
                          setRetClientFocused(false);
                        }}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {cl}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Clickable Brand & Size */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t('brand')} *
              </div>
              {retGroups.length === 0 ? (
                <div className="text-xs text-slate-400">{t('no_items_loaded')}</div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {retGroups.map((g) => {
                      const active = retSelectedGroup === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            setRetGroup(g);
                            const firstItem = retSheetData.P.findIndex((p) => p.g === g && !p.hidden);
                            setRetProductIdx(firstItem >= 0 ? String(firstItem) : '');
                          }}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-all ${
                            active
                              ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                              : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                  {retGroupItems.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {retGroupItems.map(({ p, idx }) => {
                        const key = String(idx);
                        const active = retEffectiveProductIdx === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setRetProductIdx(key)}
                            className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold border transition-all ${
                              active
                                ? 'bg-[#2de2c4] border-[#2de2c4] text-[#0a0c0a]'
                                : 'bg-white dark:bg-[#0d110f] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {p.s}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 3. Tray / Carton + Qty + Quick Taps */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {t('return_type')} *
                </div>
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={t('return_unit')}>
                  {(['tray', 'carton'] as ReturnUnit[]).map((u) => {
                    const active = retUnit === u;
                    return (
                      <button
                        key={u}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setRetUnit(u)}
                        className={`min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-bold border transition-all ${
                          active
                            ? 'bg-violet-500 border-violet-500 text-white'
                            : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {u === 'tray' ? t('tray') : t('carton')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="ret-qty"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {t('qty')} ({retUnit === 'tray' ? t('tray') : t('carton')}) *
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => bumpRetQty(-1)}
                    aria-label="Decrease qty"
                    className="min-h-[44px] min-w-[40px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white"
                  >
                    −
                  </button>
                  <input
                    id="ret-qty"
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    required
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    placeholder="0"
                    className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-center text-base font-num font-bold text-[#141A17] dark:text-[#c8ff4d]"
                  />
                  <button
                    type="button"
                    onClick={() => bumpRetQty(1)}
                    aria-label="Increase qty"
                    className="min-h-[44px] min-w-[40px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="ret-price"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {t('price_optional')}
                </label>
                <input
                  id="ret-price"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={retPrice}
                  onChange={(e) => setRetPrice(e.target.value)}
                  placeholder="SAR"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[1, 5, 10, 20].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => bumpRetQty(n)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] text-xs font-num font-bold text-[#0e7562] dark:text-[#2de2c4]"
                  >
                    +{n}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={savingRet || needsRepSetup}
                className="w-full sm:w-auto min-h-[46px] px-5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>
                  {savingRet
                    ? t('saving')
                    : retEditId
                    ? t('update_return')
                    : `${t('save_return')}${Number(retQty) > 0 ? ` · ${fmt(Number(retQty))} ${retUnit === 'tray' ? t('tray') : t('carton')}` : ''}`}
                </span>
              </button>
            </div>
          </form>
        )}

        {returnBills.length === 0 ? (
          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl px-4 py-5 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('no_returns_today')} {date}.
          </div>
        ) : (
          <div className="space-y-2.5">{returnBills.map(renderBillCard)}</div>
        )}
      </section>

      {/* Section 3: Expenses List (with collapsible Add Expense form) */}
      <section id="expenses-section" className="scroll-mt-4 space-y-3 pt-1">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#141A17] dark:text-white tracking-tight">
                  {t('expenses')}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-rose-100/80 dark:bg-rose-950/60 text-[11px] font-num font-bold text-rose-700 dark:text-rose-300">
                  {dayExpenses.length}
                </span>
              </div>
              <div className="text-[11px] font-num font-semibold text-rose-600 dark:text-rose-400">
                {fmtSAR(metrics.expTotal)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowExpenseModal(true)}
            className="min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 transition-colors bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 hover:bg-rose-200/80 dark:hover:bg-rose-900/60"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>{t('add')}</span>
          </button>
        </div>

        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl divide-y divide-[#e2ece7] dark:divide-[#26322c]">
          {dayExpenses.length === 0 ? (
            <div className="px-4 py-5 text-center text-sm text-slate-500 dark:text-slate-400">
              {t('no_expenses_today')} {date}.
            </div>
          ) : (
            dayExpenses.map((item) => (
              <div
                key={item.id || `${item.d}-${item.category}-${item.amt}`}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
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
                  </div>
                  {item.note && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.note}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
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

      {/* Instant Quick Expense Popup Modal */}
      {showExpenseModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={t('add_expense')}
          onClick={() => setShowExpenseModal(false)}
        >
          <form
            onSubmit={(e) => void handleExpenseSubmit(e)}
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
                    {date}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                aria-label={t('close')}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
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
            </div>

            <button
              type="submit"
              disabled={savingExp || needsRepSetup}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{savingExp ? t('saving') : t('save_expense')}</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
