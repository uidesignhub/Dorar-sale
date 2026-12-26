import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckSquare,
  GitMerge,
  LayoutGrid,
  Package,
  Plus,
  Square,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  ENTRY_TYPES,
  calcEntryTotal,
  computeStock,
  fmt,
  fmtSAR,
  getAllClients,
  getAllReps,
  getProductGroups,
  getSheet,
  productName,
  sumQty,
} from '../data/seed';
import { findSaveDuplicates } from '../lib/duplicateMerge';
import {
  EntryDraft,
  EntryType,
  PaymentStatus,
  ReturnUnit,
  SheetId,
  UserRole,
  WarehouseState,
} from '../types/warehouse';
import { SheetSwitcher } from './SheetSwitcher';
import { useI18n } from '../lib/i18n';

interface AddEntryViewProps {
  state: WarehouseState;
  userRole: UserRole;
  date: string;
  draft: EntryDraft;
  onDateChange: (d: string) => void;
  onDraftChange: (draft: EntryDraft) => void;
  onSave: () => void;
  onCancelEdit: () => void;
  onUpdatePrice?: (sheet: SheetId, index: number, price: number) => void;
  /** For salesman role: locks rep name while allowing WH/Shop source toggle */
  assignedSheet?: SheetId;
  lockedRepName?: string;
  /** Optional handler to merge payment into an existing matching entry instead of creating a duplicate */
  onMergeWithExisting?: (matchSheet: SheetId, matchIdx: number) => void;
}

interface BillRow {
  rowId: string;
  productIdx: string; // '' when unselected, or String(index)
  qty: string;
}

let rowSeq = 1;
const makeRowId = () => `r_${rowSeq++}`;

function buildRowsFromDraft(q: Record<string, number>): BillRow[] {
  const entries = Object.entries(q)
    .filter(([, v]) => Number(v) > 0)
    .sort((a, b) => Number(a[0]) - Number(b[0]));
  if (entries.length === 0) {
    return [{ rowId: makeRowId(), productIdx: '', qty: '' }];
  }
  return entries.map(([k, v]) => ({
    rowId: makeRowId(),
    productIdx: k,
    qty: String(v),
  }));
}

export const AddEntryView: React.FC<AddEntryViewProps> = ({
  state,
  userRole,
  date,
  draft,
  onDateChange,
  onDraftChange,
  onSave,
  onCancelEdit,
  onUpdatePrice,
  assignedSheet: _assignedSheet,
  lockedRepName,
  onMergeWithExisting,
}) => {
  const { t } = useI18n();
  const isShopOnly = userRole === 'shop_staff';
  const isWarehouseOnly = userRole === 'warehouse_staff';
  const isSalesman = userRole === 'salesman';
  const isRestrictedStaff = isShopOnly || isWarehouseOnly || isSalesman;
  const isSheetLocked = isShopOnly || isWarehouseOnly;
  const isAdmin = userRole === 'admin';
  const canEditPrice = isAdmin && typeof onUpdatePrice === 'function';

  const effectiveSheet: SheetId = isShopOnly
    ? 'shop'
    : isWarehouseOnly
    ? 'warehouse'
    : draft.sheet;

  const activeSheet = getSheet(state, effectiveSheet);
  const reps = useMemo(() => getAllReps(activeSheet), [activeSheet]);
  const allClients = useMemo(() => getAllClients(activeSheet), [activeSheet]);
  const groups = useMemo(() => getProductGroups(activeSheet.P), [activeSheet.P]);
  const liveStock = useMemo(() => computeStock(activeSheet), [activeSheet]);

  const [rows, setRows] = useState<BillRow[]>(() => buildRowsFromDraft(draft.q));
  const [itemViewMode, setItemViewMode] = useState<'quick' | 'table'>('quick');
  const [quickGroup, setQuickGroup] = useState<string>('');
  const [quickProductIdx, setQuickProductIdx] = useState<string>('');
  const [quickQty, setQuickQty] = useState<string>('');
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});
  const [clientFocused, setClientFocused] = useState(false);
  const [customRepMode, setCustomRepMode] = useState(false);
  const isSimpleStockIn = draft.t === 'in';

  // Sync rows only when parent resets draft.q externally (e.g. after Save, Cancel, or clicking Edit on another entry)
  const lastDraftKeyRef = useRef<string>(`${draft.sheet}|${draft.editIndex}|${JSON.stringify(draft.q)}`);
  useEffect(() => {
    const incomingKey = `${draft.sheet}|${draft.editIndex}|${JSON.stringify(draft.q)}`;
    if (incomingKey !== lastDraftKeyRef.current) {
      lastDraftKeyRef.current = incomingKey;
      setRows(buildRowsFromDraft(draft.q));
      setPriceDrafts({});
      const firstKey = Object.keys(draft.q).find((k) => Number(draft.q[k]) > 0) || '';
      if (firstKey && activeSheet.P[Number(firstKey)]) {
        setQuickGroup(activeSheet.P[Number(firstKey)].g);
        setQuickProductIdx(firstKey);
        setQuickQty(String(draft.q[firstKey]));
      } else {
        setQuickQty('');
      }
    }
  }, [draft.sheet, draft.editIndex, draft.q, activeSheet.P]);

  const commitRowsToDraft = (nextRows: BillRow[], overrideDraft?: Partial<EntryDraft>) => {
    const nextQ: Record<string, number> = {};
    for (const r of nextRows) {
      if (r.productIdx === '') continue;
      const parsed = parseFloat(r.qty);
      if (Number.isFinite(parsed) && parsed > 0) {
        nextQ[r.productIdx] = (nextQ[r.productIdx] || 0) + parsed;
      }
    }
    const mergedDraft: EntryDraft = {
      ...draft,
      ...overrideDraft,
      q: nextQ,
    };
    lastDraftKeyRef.current = `${mergedDraft.sheet}|${mergedDraft.editIndex}|${JSON.stringify(mergedDraft.q)}`;
    setRows(nextRows);
    onDraftChange(mergedDraft);
  };

  const visibleEntryTypes = useMemo(
    () =>
      ENTRY_TYPES.filter((item) => {
        if (isRestrictedStaff && (item.id === 'in' || item.id === 'xfer')) return false;
        if (item.warehouseOnly && effectiveSheet !== 'warehouse') return false;
        return true;
      }),
    [effectiveSheet, isRestrictedStaff]
  );

  const groupedProducts = useMemo(() => {
    return groups
      .map((g) => ({
        group: g,
        items: activeSheet.P.map((p, idx) => ({ p, idx })).filter(
          ({ p, idx }) => p.g === g && (!p.hidden || Number(draft.q[String(idx)]) > 0)
        ),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [groups, activeSheet.P, draft.q]);

  const usedProductSet = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      if (r.productIdx !== '') s.add(r.productIdx);
    }
    return s;
  }, [rows]);

  const clientSuggestions = useMemo(() => {
    const query = draft.cl.trim().toLowerCase();
    const base =
      query.length > 0
        ? allClients.filter((c) => c.toLowerCase().includes(query))
        : allClients;
    return base.filter((c) => c.toLowerCase() !== query).slice(0, 6);
  }, [allClients, draft.cl]);

  const totalQty = sumQty(draft.q);
  const activeItemCount = Object.values(draft.q).filter((v) => Number(v) > 0).length;
  const autoAmount = useMemo(
    () => calcEntryTotal(activeSheet.P, draft.q),
    [activeSheet.P, draft.q]
  );
  const finalAmount =
    draft.amtOverride.trim() !== '' && Number.isFinite(Number(draft.amtOverride))
      ? Math.max(0, Math.round(Number(draft.amtOverride) * 100) / 100)
      : autoAmount;

  const liveDuplicates = useMemo(() => {
    const repVal = isSalesman ? lockedRepName || '' : draft.rep;
    return findSaveDuplicates(
      state,
      effectiveSheet,
      {
        t: draft.t,
        d: date,
        rep: repVal,
        cl: draft.cl,
        q: draft.q,
      },
      draft.editIndex
    );
  }, [state, effectiveSheet, draft.t, date, draft.rep, draft.cl, draft.q, draft.editIndex, isSalesman, lockedRepName]);

  const setSheet = (nextSheet: SheetId) => {
    const nextType: EntryType =
      nextSheet === 'shop' && draft.t === 'xfer' ? 'sale' : draft.t;
    setPriceDrafts({});
    setQuickGroup('');
    setQuickProductIdx('');
    setQuickQty('');
    commitRowsToDraft([{ rowId: makeRowId(), productIdx: '', qty: '' }], {
      sheet: nextSheet,
      t: nextType,
      rep: isSalesman ? lockedRepName || '' : '',
      amtOverride: '',
    });
  };

  const setType = (t: EntryType) => onDraftChange({ ...draft, t });
  const setRep = (rep: string) => onDraftChange({ ...draft, rep });
  const setClient = (cl: string) => onDraftChange({ ...draft, cl });

  const setPaymentStatus = (status: PaymentStatus) => {
    onDraftChange({
      ...draft,
      payStatus: status,
      paidAmt:
        status === 'pending'
          ? ''
          : draft.paidAmt.trim() !== ''
          ? draft.paidAmt
          : finalAmount > 0
          ? String(finalAmount)
          : '',
    });
  };

  const sanitizeDecimalInput = (raw: string): string => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const dot = cleaned.indexOf('.');
    if (dot === -1) return cleaned;
    return cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, '');
  };

  const handleRowProductChange = (rowId: string, nextProductIdx: string) => {
    const nextRows = rows.map((r) => (r.rowId === rowId ? { ...r, productIdx: nextProductIdx } : r));
    commitRowsToDraft(nextRows);
    if (nextProductIdx !== '') {
      requestAnimationFrame(() => {
        const el = document.getElementById(`row-qty-${rowId}`) as HTMLInputElement | null;
        el?.focus();
        el?.select();
      });
    }
  };

  const handleRowQtyChange = (rowId: string, raw: string) => {
    const clean = sanitizeDecimalInput(raw);
    const nextRows = rows.map((r) => (r.rowId === rowId ? { ...r, qty: clean } : r));
    commitRowsToDraft(nextRows);
  };

  const handleAddRow = () => {
    const newId = makeRowId();
    setRows((prev) => [...prev, { rowId: newId, productIdx: '', qty: '' }]);
    requestAnimationFrame(() => {
      const el = document.getElementById(`row-prod-${newId}`) as HTMLSelectElement | null;
      el?.focus();
    });
  };

  const handleRemoveRow = (rowId: string) => {
    const filtered = rows.filter((r) => r.rowId !== rowId);
    const nextRows =
      filtered.length > 0 ? filtered : [{ rowId: makeRowId(), productIdx: '', qty: '' }];
    commitRowsToDraft(nextRows);
  };

  const handlePriceChange = (idx: number, raw: string) => {
    const clean = sanitizeDecimalInput(raw);
    setPriceDrafts((prev) => ({ ...prev, [idx]: clean }));
    if (!canEditPrice || !onUpdatePrice) return;
    if (clean.trim() === '') {
      onUpdatePrice(effectiveSheet, idx, 0);
      return;
    }
    const parsed = parseFloat(clean);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onUpdatePrice(effectiveSheet, idx, parsed);
    }
  };

  const getPriceValue = (idx: number, currentPrice: number) => {
    if (Object.prototype.hasOwnProperty.call(priceDrafts, idx)) {
      return priceDrafts[idx];
    }
    return currentPrice > 0 ? String(currentPrice) : '';
  };

  const isEditing = draft.editIndex !== null;

  // Derived Quick Picker Brand / Size selection
  const quickSelectedGroup = useMemo(() => {
    if (quickGroup && groupedProducts.some((sec) => sec.group === quickGroup)) {
      return quickGroup;
    }
    return groupedProducts[0]?.group || '';
  }, [quickGroup, groupedProducts]);

  const quickGroupItems = useMemo(() => {
    return groupedProducts.find((sec) => sec.group === quickSelectedGroup)?.items || [];
  }, [groupedProducts, quickSelectedGroup]);

  const quickEffectiveProductIdx = useMemo(() => {
    if (
      quickProductIdx !== '' &&
      quickGroupItems.some(({ idx }) => String(idx) === quickProductIdx)
    ) {
      return quickProductIdx;
    }
    return quickGroupItems[0] ? String(quickGroupItems[0].idx) : '';
  }, [quickProductIdx, quickGroupItems]);

  const quickProduct =
    quickEffectiveProductIdx !== '' ? activeSheet.P[Number(quickEffectiveProductIdx)] : null;
  const quickStock =
    quickEffectiveProductIdx !== '' ? liveStock[Number(quickEffectiveProductIdx)]?.c ?? 0 : 0;
  const quickUnitPrice =
    quickProduct && Number(quickProduct.p) > 0 ? Number(quickProduct.p) : 0;

  const addedEntries = useMemo(
    () =>
      Object.entries(draft.q)
        .filter(([, v]) => Number(v) > 0)
        .sort((a, b) => Number(a[0]) - Number(b[0])),
    [draft.q]
  );

  // Commit a single product's qty live into draft.q + rows so nothing is lost on Save
  const setProductQtyDirect = (prodKey: string, nextQty: number) => {
    if (!prodKey) return;
    const cleanQty = Number.isFinite(nextQty) && nextQty > 0 ? Math.round(nextQty * 100) / 100 : 0;
    const nextQ: Record<string, number> = { ...draft.q };
    if (cleanQty > 0) {
      nextQ[prodKey] = cleanQty;
    } else {
      delete nextQ[prodKey];
    }
    const nextRows = buildRowsFromDraft(nextQ);
    const mergedDraft: EntryDraft = { ...draft, q: nextQ };
    lastDraftKeyRef.current = `${mergedDraft.sheet}|${mergedDraft.editIndex}|${JSON.stringify(mergedDraft.q)}`;
    setRows(nextRows);
    onDraftChange(mergedDraft);
  };

  const handleSelectQuickBrand = (group: string) => {
    setQuickGroup(group);
    const firstItem = groupedProducts.find((sec) => sec.group === group)?.items[0];
    const nextKey = firstItem ? String(firstItem.idx) : '';
    setQuickProductIdx(nextKey);
    const existing = nextKey ? draft.q[nextKey] : 0;
    setQuickQty(existing > 0 ? String(existing) : '');
  };

  const handleSelectQuickSize = (prodKey: string) => {
    setQuickProductIdx(prodKey);
    const existing = draft.q[prodKey];
    setQuickQty(existing > 0 ? String(existing) : '');
  };

  const handleQuickQtyChange = (raw: string) => {
    const clean = sanitizeDecimalInput(raw);
    setQuickQty(clean);
    if (!quickEffectiveProductIdx) return;
    if (clean.trim() === '') {
      setProductQtyDirect(quickEffectiveProductIdx, 0);
      return;
    }
    const parsed = parseFloat(clean);
    if (Number.isFinite(parsed) && parsed >= 0) {
      setProductQtyDirect(quickEffectiveProductIdx, parsed);
    }
  };

  const bumpQuickQty = (delta: number) => {
    if (!quickEffectiveProductIdx) return;
    const current = draft.q[quickEffectiveProductIdx] || parseFloat(quickQty) || 0;
    const next = Math.max(0, Math.round((current + delta) * 100) / 100);
    setQuickQty(next > 0 ? String(next) : '');
    setProductQtyDirect(quickEffectiveProductIdx, next);
  };

  const handleQuickNextItem = () => {
    if (!quickEffectiveProductIdx) return;
    const currentIdx = quickGroupItems.findIndex(
      ({ idx }) => String(idx) === quickEffectiveProductIdx
    );
    const nextCandidate =
      quickGroupItems
        .slice(currentIdx + 1)
        .find(({ idx }) => !(draft.q[String(idx)] > 0)) ||
      quickGroupItems.find(({ idx }) => !(draft.q[String(idx)] > 0));
    if (nextCandidate) {
      const nextKey = String(nextCandidate.idx);
      setQuickProductIdx(nextKey);
      setQuickQty('');
    } else {
      setQuickQty('');
    }
    requestAnimationFrame(() => {
      document.getElementById('quick-entry-qty')?.focus();
    });
  };

  const quickQtyValue =
    quickEffectiveProductIdx && quickQty !== ''
      ? quickQty
      : quickEffectiveProductIdx && draft.q[quickEffectiveProductIdx] > 0
      ? String(draft.q[quickEffectiveProductIdx])
      : '';

  const entryTypeMeta = visibleEntryTypes.find((item) => item.id === draft.t);

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-24 lg:pb-8">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate leading-tight">
            {isEditing
              ? isSalesman
                ? draft.t === 'sale'
                  ? t('edit_sale')
                  : `${t('edit')} ${entryTypeMeta?.shortLabel || ''}`
                : `Edit ${effectiveSheet === 'shop' ? t('shop') : t('warehouse')}`
              : isSalesman
              ? draft.t === 'sale'
                ? t('new_sale')
                : draft.t === 'ret'
                ? t('new_return')
                : `${entryTypeMeta?.shortLabel || t('new_sale')}`
              : isShopOnly
              ? 'Shop Entry'
              : isWarehouseOnly
              ? 'WH Entry'
              : t('new_entry')}
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
            {isSimpleStockIn
              ? `${effectiveSheet === 'shop' ? 'Shop' : 'WH'} Stock In · ${date}`
              : isSalesman
              ? `${effectiveSheet === 'shop' ? 'Shop' : 'WH'} · ${lockedRepName || 'No rep'}`
              : isShopOnly
              ? 'Shop bill'
              : isWarehouseOnly
              ? 'WH bill'
              : effectiveSheet === 'shop'
              ? 'Shop counter'
              : 'WH bill'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isEditing && !isSheetLocked && (
            <SheetSwitcher
              scope={effectiveSheet}
              onChange={(s) => setSheet(s === 'shop' ? 'shop' : 'warehouse')}
              includeCombined={false}
            />
          )}
          {isEditing && !isShopOnly && !isWarehouseOnly && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#eef4f1] dark:hover:bg-[#222c27] whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Section 1: Entry Details */}
      <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3.5">
        <div
          className={`grid ${
            visibleEntryTypes.length === 6
              ? 'grid-cols-3 sm:grid-cols-6'
              : visibleEntryTypes.length === 5
              ? 'grid-cols-5'
              : 'grid-cols-4'
          } gap-1 bg-[#e2ece7] dark:bg-[#1c2420] p-1 rounded-xl`}
          role="tablist"
          aria-label="Entry type"
        >
          {visibleEntryTypes.map((item) => {
            const active = draft.t === item.id;
            const lockedForSalesmanEdit = isSalesman && isEditing && !active;
            const isPrimaryType = isSalesman && (item.id === 'sale' || item.id === 'ret');
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={lockedForSalesmanEdit}
                onClick={() => setType(item.id)}
                className={`${
                  isPrimaryType ? 'min-h-[44px] font-bold text-[13px]' : 'min-h-[40px] font-semibold text-xs'
                } px-2 py-1.5 rounded-lg whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#c8ff4d] text-[#0a0c0a] shadow-xs'
                    : lockedForSalesmanEdit
                    ? 'text-slate-400/50 dark:text-slate-600 cursor-not-allowed'
                    : isPrimaryType
                    ? 'text-[#141A17] dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/5'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200'
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>

        {(draft.t === 'ret' || draft.t === 'loose') && (
          <div className="p-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <div className="text-xs font-bold text-[#141A17] dark:text-white">
                {draft.t === 'loose' ? 'Loose Unit *' : 'Return Unit *'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {draft.t === 'loose'
                  ? 'Count this loose sale by Tray or Carton'
                  : 'Count this return by Tray or Carton'}
              </div>
            </div>
            <div
              className="grid grid-cols-2 gap-1.5"
              role="radiogroup"
              aria-label={draft.t === 'loose' ? 'Loose unit' : 'Return unit'}
            >
              {(['tray', 'carton'] as ReturnUnit[]).map((unit) => {
                const active = draft.retUnit === unit;
                return (
                  <button
                    key={unit}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onDraftChange({ ...draft, retUnit: unit })}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border transition-all ${
                      active
                        ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                        : 'bg-white dark:bg-[#0d110f] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {unit === 'tray' ? 'Tray' : 'Carton'}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {draft.t === 'xfer' && (
          <div className="px-3 py-2 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22]/40 text-xs text-[#0e7562] dark:text-[#c8ff4d] flex items-start gap-2">
            <ArrowRightLeft className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              Deducts from <strong>Warehouse</strong> stock and adds to{' '}
              <strong>Shop Stock In</strong>.
            </span>
          </div>
        )}

        {isSimpleStockIn ? null : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="entry-date"
                className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
              >
                Date
              </label>
              <input
                id="entry-date"
                type="date"
                value={date}
                onChange={(e) => e.target.value && onDateChange(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-medium text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
              />
            </div>

            <div>
              <label
                htmlFor="entry-rep"
                className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
              >
                {effectiveSheet === 'shop' ? 'Sales Person' : 'Sales Rep'}
                {draft.t === 'sale' ? ' *' : ''}
              </label>
              {isSalesman ? (
                <input
                  id="entry-rep"
                  type="text"
                  readOnly
                  value={lockedRepName || ''}
                  placeholder="Ask Admin to assign Rep Name"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-bold text-[#0e7562] dark:text-[#c8ff4d]"
                />
              ) : customRepMode ? (
                <div className="flex items-center gap-1.5">
                  <input
                    id="entry-rep"
                    type="text"
                    value={draft.rep}
                    onChange={(e) => setRep(e.target.value)}
                    placeholder="Type new name"
                    className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
                  />
                  <button
                    type="button"
                    onClick={() => setCustomRepMode(false)}
                    aria-label="Choose from list"
                    className="min-h-[44px] px-3 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-[#eef4f1] dark:bg-[#1c2420] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-[#e2ece7] dark:hover:bg-[#26332d] whitespace-nowrap shrink-0"
                  >
                    List
                  </button>
                </div>
              ) : (
                <select
                  id="entry-rep"
                  value={reps.includes(draft.rep) ? draft.rep : draft.rep ? '__custom__' : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__new__') {
                      setRep('');
                      setCustomRepMode(true);
                      requestAnimationFrame(() => {
                        document.getElementById('entry-rep')?.focus();
                      });
                      return;
                    }
                    if (val === '__custom__') return;
                    setRep(val);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-medium text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328] dark:focus:border-[#c8ff4d]"
                >
                  <option value="">Select sales person...</option>
                  {reps.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                  {draft.rep && !reps.includes(draft.rep) && (
                    <option value="__custom__">{draft.rep}</option>
                  )}
                  <option value="__new__">+ Type new name...</option>
                </select>
              )}
            </div>

            <div>
              <label
                htmlFor="entry-client"
                className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
              >
                Client / Note
              </label>
              <div className="relative">
                <input
                  id="entry-client"
                  type="text"
                  value={draft.cl}
                  onFocus={() => setClientFocused(true)}
                  onBlur={() => setTimeout(() => setClientFocused(false), 160)}
                  onChange={(e) => setClient(e.target.value)}
                  placeholder="Customer or note"
                  className="w-full min-h-[44px] px-3 pr-9 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
                />
                {draft.cl && (
                  <button
                    type="button"
                    onClick={() => setClient('')}
                    aria-label="Clear client"
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {!isSimpleStockIn && clientFocused && clientSuggestions.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            {clientSuggestions.map((c) => (
              <button
                key={c}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setClient(c);
                  setClientFocused(false);
                }}
                onClick={() => {
                  setClient(c);
                  setClientFocused(false);
                }}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-[#cfddd6] dark:hover:bg-[#26332d]"
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Quick Clickable Brand/Size Picker or Classic Table */}
      <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#e2ece7] dark:border-[#26322c] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#141A17] dark:text-white flex items-center gap-1.5">
              <Package className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d]" />
              <span>Items</span>
              <span className="ml-1 text-xs font-num font-semibold text-slate-500 dark:text-slate-400">
                ({activeItemCount} · {fmt(totalQty)} qty)
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isSimpleStockIn
                ? 'Tap brand & size, enter qty — auto-adds to list'
                : itemViewMode === 'quick'
                ? 'Tap brand & size, tap qty — auto-saves to list'
                : 'Classic dropdown rows for keyboard entry'}
            </p>
          </div>

          {!isSimpleStockIn && (
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#e2ece7] dark:bg-[#1c2420]"
              role="group"
              aria-label="Item entry mode"
            >
              <button
                type="button"
                onClick={() => setItemViewMode('quick')}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                  itemViewMode === 'quick'
                    ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Quick</span>
              </button>
              <button
                type="button"
                onClick={() => setItemViewMode('table')}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                  itemViewMode === 'table'
                    ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
            </div>
          )}
        </div>

        {isSimpleStockIn || itemViewMode === 'quick' ? (
          <div className="p-4 space-y-4">
            {/* 1. Clickable Brand Chips */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Brand &amp; Size *
                </span>
                <span className="text-[11px] font-semibold text-[#0e7562] dark:text-[#2de2c4]">
                  {effectiveSheet === 'shop' ? 'Shop stock' : 'WH stock'}
                </span>
              </div>

              {groupedProducts.length === 0 ? (
                <div className="text-xs text-slate-400">No items loaded yet.</div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {groupedProducts.map(({ group, items }) => {
                      const active = quickSelectedGroup === group;
                      const brandSelectedCount = items.filter(
                        ({ idx }) => (draft.q[String(idx)] || 0) > 0
                      ).length;
                      return (
                        <button
                          key={group}
                          type="button"
                          onClick={() => handleSelectQuickBrand(group)}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
                            active
                              ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a] shadow-xs'
                              : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300 hover:border-[#c8ff4d]/60'
                          }`}
                        >
                          <span>{group}</span>
                          {brandSelectedCount > 0 && (
                            <span
                              className={`px-1.5 rounded-md font-num text-[10px] ${
                                active
                                  ? 'bg-[#0a0c0a] text-[#c8ff4d]'
                                  : 'bg-[#0e7562] text-white dark:bg-[#c8ff4d] dark:text-[#0a0c0a]'
                              }`}
                            >
                              {brandSelectedCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* 2. For Stock In: ALL sizes of selected brand editable at once; otherwise Size Chips */}
                  {quickGroupItems.length > 0 && (
                    isSimpleStockIn ? (
                      <div className="rounded-2xl border border-[#cfddd6] dark:border-[#2a3932] divide-y divide-[#e2ece7] dark:divide-[#24302a] overflow-hidden">
                        {quickGroupItems.map(({ p, idx }) => {
                          const key = String(idx);
                          const avail = liveStock[idx]?.c ?? 0;
                          const qtyNum = draft.q[key] || 0;
                          const hasQty = qtyNum > 0;
                          const isActiveRow = quickEffectiveProductIdx === key;
                          return (
                            <div
                              key={key}
                              className={`px-3.5 py-2.5 transition-colors ${
                                hasQty
                                  ? 'bg-[#f4fde0]/75 dark:bg-[#1a2b1d]/80'
                                  : 'bg-white dark:bg-[#0f1512]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                                    {p.s}
                                  </div>
                                  <div className="text-[11px] font-num text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                                    <span className={avail <= 0 ? 'text-rose-500 font-semibold' : ''}>
                                      Avail: {fmt(avail)}
                                    </span>
                                    {hasQty && !isEditing && (
                                      <span className="font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                                        → New: {fmt(Math.round((avail + qtyNum) * 100) / 100)}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setQuickProductIdx(key);
                                      setProductQtyDirect(key, Math.max(0, Math.round((qtyNum - 1) * 100) / 100));
                                    }}
                                    aria-label={`Decrease ${p.g} ${p.s}`}
                                    className="min-h-[42px] min-w-[38px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white hover:border-[#c8ff4d]/60"
                                  >
                                    −
                                  </button>
                                  <input
                                    id={`stockin-size-qty-${key}`}
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    value={hasQty ? String(qtyNum) : ''}
                                    onFocus={(e) => {
                                      setQuickProductIdx(key);
                                      e.target.select();
                                    }}
                                    onChange={(e) => {
                                      const clean = sanitizeDecimalInput(e.target.value);
                                      if (clean.trim() === '') {
                                        setProductQtyDirect(key, 0);
                                        return;
                                      }
                                      const parsed = parseFloat(clean);
                                      if (Number.isFinite(parsed) && parsed >= 0) {
                                        setProductQtyDirect(key, parsed);
                                      }
                                    }}
                                    placeholder="0"
                                    aria-label={`${p.g} ${p.s} quantity`}
                                    className={`w-20 min-h-[42px] px-2 rounded-xl border text-center text-base font-num font-bold focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/50 ${
                                      hasQty
                                        ? 'bg-white dark:bg-[#0d110f] border-[#82be1f] dark:border-[#c8ff4d] text-[#0e7562] dark:text-[#c8ff4d]'
                                        : 'bg-white dark:bg-[#0d110f] border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white'
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setQuickProductIdx(key);
                                      setProductQtyDirect(key, Math.round((qtyNum + 1) * 100) / 100);
                                    }}
                                    aria-label={`Increase ${p.g} ${p.s}`}
                                    className="min-h-[42px] min-w-[38px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white hover:border-[#c8ff4d]/60"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              {(isActiveRow || hasQty) && (
                                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                                  {[10, 25, 50, 100].map((step) => (
                                    <button
                                      key={step}
                                      type="button"
                                      onClick={() =>
                                        setProductQtyDirect(key, Math.round((qtyNum + step) * 100) / 100)
                                      }
                                      className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-num font-bold text-[#0e7562] dark:text-[#2de2c4] hover:border-[#c8ff4d]/70"
                                    >
                                      +{step}
                                    </button>
                                  ))}
                                  {hasQty && (
                                    <button
                                      type="button"
                                      onClick={() => setProductQtyDirect(key, 0)}
                                      className="ml-auto min-h-[30px] px-2 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                    >
                                      Clear
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {quickGroupItems.map(({ p, idx }) => {
                          const key = String(idx);
                          const active = quickEffectiveProductIdx === key;
                          const avail = liveStock[idx]?.c ?? 0;
                          const inDraftQty = draft.q[key] || 0;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => handleSelectQuickSize(key)}
                              className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
                                active
                                  ? 'bg-[#2de2c4] border-[#2de2c4] text-[#0a0c0a] shadow-xs'
                                  : inDraftQty > 0
                                  ? 'bg-[#e6fbf5] dark:bg-[#162c22] border-[#2de2c4]/60 text-[#0e7562] dark:text-[#c8ff4d]'
                                  : 'bg-white dark:bg-[#0d110f] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-200 hover:border-[#2de2c4]/60'
                              }`}
                            >
                              <span>{p.s}</span>
                              <span
                                className={`font-num text-[10px] ${
                                  active
                                    ? 'text-[#0a0c0a]/75'
                                    : avail <= 0
                                    ? 'text-red-500 font-bold'
                                    : 'text-slate-400'
                                }`}
                              >
                                ({fmt(avail)})
                              </span>
                              {inDraftQty > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#0a0c0a] text-[#c8ff4d] font-num text-[10px]">
                                  ×{fmt(inDraftQty)}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )
                  )}
                </>
              )}
            </div>

            {/* 3. Qty Stepper (+ Price & Next Item for non-Stock In) */}
            {!isSimpleStockIn && quickProduct && (
              <div className="rounded-2xl bg-[#eef4f1]/70 dark:bg-[#18221d] border border-[#cfddd6] dark:border-[#2a3932] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-[#141A17] dark:text-white">
                    {quickProduct.g} {quickProduct.s}
                  </div>
                  <div
                    className={`font-num font-semibold flex items-center gap-1.5 flex-wrap ${
                      quickStock <= 0
                        ? 'text-red-600 dark:text-red-400'
                        : quickStock <= 20
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-[#0e7562] dark:text-[#2de2c4]'
                    }`}
                  >
                    <span>
                      {effectiveSheet === 'shop' ? 'Shop' : 'WH'} avail: {fmt(quickStock)}
                    </span>
                    {isSimpleStockIn && !isEditing && (draft.q[quickEffectiveProductIdx] || 0) > 0 && (
                      <span className="font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                        → New: {fmt(Math.round((quickStock + (draft.q[quickEffectiveProductIdx] || 0)) * 100) / 100)}
                      </span>
                    )}
                    {!isSimpleStockIn && quickUnitPrice > 0 ? ` · ${fmtSAR(quickUnitPrice)}` : ''}
                  </div>
                </div>

                {isSimpleStockIn ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => bumpQuickQty(-1)}
                      aria-label="Decrease quantity"
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-white dark:bg-[#0d110f] border border-[#cfddd6] dark:border-[#314139] text-xl font-bold text-[#141A17] dark:text-white hover:border-[#c8ff4d]/60"
                    >
                      −
                    </button>
                    <input
                      id="quick-entry-qty"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={quickQtyValue}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => handleQuickQtyChange(e.target.value)}
                      placeholder="Enter qty"
                      aria-label="Stock in quantity"
                      className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl bg-white dark:bg-[#0d110f] border border-[#82be1f] dark:border-[#c8ff4d]/70 text-center text-lg font-num font-bold text-[#141A17] dark:text-[#c8ff4d] focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/50"
                    />
                    <button
                      type="button"
                      onClick={() => bumpQuickQty(1)}
                      aria-label="Increase quantity"
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-white dark:bg-[#0d110f] border border-[#cfddd6] dark:border-[#314139] text-xl font-bold text-[#141A17] dark:text-white hover:border-[#c8ff4d]/60"
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="quick-entry-qty"
                        className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Qty{draft.t === 'ret' || draft.t === 'loose' ? ` (${draft.retUnit === 'carton' ? 'Carton' : 'Tray'})` : ''}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => bumpQuickQty(-1)}
                          aria-label="Decrease quantity"
                          className="min-h-[44px] min-w-[42px] rounded-xl bg-white dark:bg-[#0d110f] border border-[#cfddd6] dark:border-[#314139] text-lg font-bold text-[#141A17] dark:text-white hover:border-[#c8ff4d]/60"
                        >
                          −
                        </button>
                        <input
                          id="quick-entry-qty"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={quickQtyValue}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => handleQuickQtyChange(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleQuickNextItem();
                            }
                          }}
                          placeholder="0"
                          className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-center text-base font-num font-bold text-[#141A17] dark:text-[#c8ff4d] focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
                        />
                        <button
                          type="button"
                          onClick={() => bumpQuickQty(1)}
                          aria-label="Increase quantity"
                          className="min-h-[44px] min-w-[42px] rounded-xl bg-white dark:bg-[#0d110f] border border-[#cfddd6] dark:border-[#314139] text-lg font-bold text-[#141A17] dark:text-white hover:border-[#c8ff4d]/60"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="sm:col-span-4">
                      <label
                        htmlFor="quick-entry-price"
                        className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Unit Price (SAR)
                      </label>
                      {canEditPrice ? (
                        <input
                          id="quick-entry-price"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={getPriceValue(Number(quickEffectiveProductIdx), quickUnitPrice)}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            handlePriceChange(Number(quickEffectiveProductIdx), e.target.value)
                          }
                          placeholder="Price"
                          className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-semibold text-[#141A17] dark:text-white text-center focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
                        />
                      ) : (
                        <div className="min-h-[44px] px-3 rounded-xl bg-white/70 dark:bg-[#0d110f]/60 border border-[#dce7e2] dark:border-[#26322c] flex items-center justify-center text-sm font-num font-medium text-slate-600 dark:text-slate-300">
                          {quickUnitPrice > 0 ? fmtSAR(quickUnitPrice) : 'No price'}
                        </div>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <button
                        type="button"
                        onClick={handleQuickNextItem}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-dashed border-[#0e7562] dark:border-[#2de2c4] bg-[#e6fbf5] dark:bg-[#162c22] text-xs font-bold text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center gap-1 hover:bg-[#d7f7ee] dark:hover:bg-[#1c382b]"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>Next Item</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Quick Qty Taps */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(isSimpleStockIn ? [1, 5, 10, 25, 50, 100] : [1, 5, 10, 20, 50]).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => bumpQuickQty(n)}
                      className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-num font-bold text-[#0e7562] dark:text-[#2de2c4] hover:border-[#c8ff4d]/60"
                    >
                      +{n}
                    </button>
                  ))}
                  {draft.q[quickEffectiveProductIdx] > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickQty('');
                        setProductQtyDirect(quickEffectiveProductIdx, 0);
                      }}
                      className="ml-auto min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 4. Live Added Items List */}
            {addedEntries.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>Added Items ({addedEntries.length})</span>
                  <span className="font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                    Total Qty: {fmt(totalQty)}
                  </span>
                </div>
                <div className="rounded-xl border border-[#cfddd6] dark:border-[#2a3932] divide-y divide-[#e2ece7] dark:divide-[#26322c] overflow-hidden">
                  {addedEntries.map(([k, q]) => {
                    const idx = Number(k);
                    const prod = activeSheet.P[idx];
                    const unitP = prod && Number(prod.p) > 0 ? Number(prod.p) : 0;
                    const lineTotal = Math.round(Number(q) * unitP * 100) / 100;
                    const isFocused = quickEffectiveProductIdx === k;
                    return (
                      <div
                        key={k}
                        className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                          isFocused
                            ? 'bg-[#e6fbf5]/70 dark:bg-[#162c22]/60'
                            : 'bg-white dark:bg-[#0f1512]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (prod) {
                              setQuickGroup(prod.g);
                              setQuickProductIdx(k);
                              setQuickQty(String(q));
                              if (isSimpleStockIn) {
                                requestAnimationFrame(() => {
                                  document.getElementById(`stockin-size-qty-${k}`)?.focus();
                                });
                              } else {
                                document.getElementById('quick-entry-qty')?.focus();
                              }
                            }
                          }}
                          className="min-w-0 text-left flex-1"
                        >
                          <div className="font-bold text-[#141A17] dark:text-white truncate">
                            {productName(activeSheet.P, k)}
                          </div>
                          {!isSimpleStockIn && unitP > 0 && (
                            <div className="text-[11px] font-num text-slate-500 dark:text-slate-400">
                              {fmtSAR(unitP)} × {fmt(q)} ={' '}
                              <strong className="text-[#0e7562] dark:text-[#c8ff4d]">
                                {fmtSAR(lineTotal)}
                              </strong>
                            </div>
                          )}
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-1 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                            ×{fmt(q)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setProductQtyDirect(k, 0);
                              if (quickEffectiveProductIdx === k) setQuickQty('');
                            }}
                            aria-label={`Remove ${productName(activeSheet.P, k)}`}
                            className="min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Column Headers */}
            <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-4 py-2 bg-[#eef4f1] dark:bg-[#18221d] text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-[#e2ece7] dark:border-[#26322c]">
              <div className="col-span-5">Brand &amp; Size</div>
              <div className="col-span-2">Qty</div>
              <div className="col-span-2">Price (SAR)</div>
              <div className="col-span-2 text-right">Total</div>
              <div className="col-span-1" />
            </div>

            {/* Bill Rows */}
            <div className="divide-y divide-[#e2ece7] dark:divide-[#26322c]">
              {rows.map((row, rowIndex) => {
                const pIdx = row.productIdx === '' ? null : Number(row.productIdx);
                const product = pIdx !== null ? activeSheet.P[pIdx] : null;
                const stock = pIdx !== null ? liveStock[pIdx]?.c ?? 0 : null;
                const price = product && Number(product.p) > 0 ? Number(product.p) : 0;
                const qtyNum = parseFloat(row.qty);
                const validQty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 0;
                const lineTotal = Math.round(validQty * price * 100) / 100;

                return (
                  <div
                    key={row.rowId}
                    className="p-3 sm:px-4 sm:py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-2 items-center"
                  >
                    {/* Product Dropdown (grouped by Brand) */}
                    <div className="sm:col-span-5 flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <label htmlFor={`row-prod-${row.rowId}`} className="sr-only">
                          Item {rowIndex + 1} brand and size
                        </label>
                        <select
                          id={`row-prod-${row.rowId}`}
                          value={row.productIdx}
                          onChange={(e) => handleRowProductChange(row.rowId, e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
                        >
                          <option value="">Select brand &amp; size...</option>
                          {groupedProducts.map(({ group, items }) => (
                            <optgroup key={group} label={group}>
                              {items.map(({ p, idx }) => {
                                const key = String(idx);
                                const alreadyUsed = usedProductSet.has(key) && row.productIdx !== key;
                                const avail = liveStock[idx]?.c ?? 0;
                                const unitP = Number(p.p) > 0 ? Number(p.p) : 0;
                                return (
                                  <option key={idx} value={key} disabled={alreadyUsed}>
                                    {p.g} {p.s} — {fmt(avail)} avail
                                    {unitP > 0 ? ` · SAR ${unitP}` : ''}
                                    {alreadyUsed ? ' (added)' : ''}
                                  </option>
                                );
                              })}
                            </optgroup>
                          ))}
                        </select>
                        {product && (
                          <div
                            className={`mt-1 text-[11px] font-num ${
                              stock !== null && stock <= 0
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : stock !== null && stock <= 20
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {effectiveSheet === 'shop' ? 'Shop' : 'WH'} available: {fmt(stock ?? 0)}
                          </div>
                        )}
                      </div>

                      {/* Mobile remove button */}
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.rowId)}
                        aria-label={`Remove row ${rowIndex + 1}`}
                        className="sm:hidden min-h-[44px] min-w-[44px] rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Mobile inline Qty / Price / Total row */}
                    <div className="sm:contents grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                      {/* Qty */}
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`row-qty-${row.rowId}`}
                          className="sm:hidden block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                        >
                          Qty
                        </label>
                        <input
                          id={`row-qty-${row.rowId}`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={row.qty}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => handleRowQtyChange(row.rowId, e.target.value)}
                          placeholder="Type qty"
                          aria-label={`Item ${rowIndex + 1} quantity`}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-bold text-[#141A17] dark:text-[#c8ff4d] placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 text-center focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328] dark:focus:border-[#c8ff4d]"
                        />
                      </div>

                      {/* Unit Price (Editable for Admin, Read-only for Staff) */}
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`row-price-${row.rowId}`}
                          className="sm:hidden block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                        >
                          Price
                        </label>
                        {pIdx !== null && canEditPrice ? (
                          <input
                            id={`row-price-${row.rowId}`}
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={getPriceValue(pIdx, price)}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => handlePriceChange(pIdx, e.target.value)}
                            placeholder="Price"
                            aria-label={`Item ${rowIndex + 1} unit price`}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-semibold text-[#141A17] dark:text-white placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 text-center focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328] dark:focus:border-[#c8ff4d]"
                          />
                        ) : (
                          <div className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#eef4f1]/60 dark:bg-[#1c2420]/60 border border-[#e2ece7] dark:border-[#26322c] flex items-center justify-center text-sm font-num font-medium text-slate-600 dark:text-slate-300">
                            {pIdx === null ? '—' : price > 0 ? fmtSAR(price) : 'No price'}
                          </div>
                        )}
                      </div>

                      {/* Line Total */}
                      <div className="sm:col-span-2 text-right">
                        <div className="sm:hidden text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Total
                        </div>
                        <div
                          className={`min-h-[44px] px-2 flex items-center justify-end font-num text-sm font-bold whitespace-nowrap ${
                            validQty > 0 && price > 0
                              ? 'text-[#175c4a] dark:text-[#c8ff4d]'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {validQty > 0 && price > 0 ? fmtSAR(lineTotal) : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Desktop Remove Button */}
                    <div className="hidden sm:flex sm:col-span-1 justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.rowId)}
                        aria-label={`Remove row ${rowIndex + 1}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Item Row Action */}
            <div className="p-3 sm:px-4 border-t border-[#e2ece7] dark:border-[#26322c] bg-[#f5faf8] dark:bg-[#16201b]">
              <button
                type="button"
                onClick={handleAddRow}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-[#a8e328] dark:border-[#c8ff4d]/60 bg-[#e6fbf5]/60 dark:bg-[#162b22]/40 text-sm font-bold text-[#175c4a] dark:text-[#c8ff4d] hover:bg-[#e6fbf5] dark:hover:bg-[#162b22] flex items-center justify-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Add another item</span>
              </button>
            </div>
          </>
        )}
      </section>

      {/* Section 3: Total, Payment Status & Save */}
      <section
        className={`bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-4 ${
          isSimpleStockIn
            ? 'sticky bottom-[calc(72px+env(safe-area-inset-bottom,0px))] lg:bottom-4 z-20 shadow-lg shadow-black/10 dark:shadow-black/40'
            : ''
        }`}
      >
        {draft.t !== 'sale' && !isSimpleStockIn && (
          <div className="rounded-2xl bg-gradient-to-br from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 p-4 text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#2de2c4]">
                {entryTypeMeta?.label || 'Entry'} · {effectiveSheet === 'shop' ? 'Shop' : 'Warehouse'}
              </div>
              <div className="mt-0.5 text-3xl font-bold font-num text-[#c8ff4d]">
                {fmt(totalQty)}{' '}
                <span className="text-sm font-sans font-semibold text-slate-300">
                  {draft.t === 'ret' || draft.t === 'loose'
                    ? draft.retUnit === 'carton'
                      ? 'cartons'
                      : 'trays'
                    : 'qty'}
                </span>
              </div>
              <div className="text-xs text-slate-300/80 font-num mt-0.5">
                {activeItemCount} {activeItemCount === 1 ? 'item' : 'items'} selected
              </div>
            </div>
            {(draft.t === 'ret' || draft.t === 'loose') && (
              <div className="text-right text-xs text-slate-300">
                Unit:{' '}
                <strong className="text-white">
                  {draft.retUnit === 'carton' ? 'Carton' : 'Tray'}
                </strong>
              </div>
            )}
          </div>
        )}
        {draft.t === 'sale' && (
          <>
            <div className="rounded-2xl bg-gradient-to-br from-[#133126] via-[#101b16] to-[#141A17] border border-[#1f4a3b]/60 p-4 text-white flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-[#c8ff4d]">Total Amount</div>
                <div className="mt-0.5 text-3xl font-bold font-num text-white">
                  {fmtSAR(finalAmount)}
                </div>
                <div className="text-xs text-slate-300/80 font-num mt-0.5">
                  {activeItemCount} {activeItemCount === 1 ? 'item' : 'items'} · {fmt(totalQty)} total qty
                </div>
              </div>
              {!isSheetLocked && (
                <div className="w-full sm:w-40">
                  <label
                    htmlFor="entry-amt-override"
                    className="block text-[11px] font-medium text-slate-300 mb-1"
                  >
                    {isSalesman ? t('bill_price_total') : t('custom_total')}
                  </label>
                  <input
                    id="entry-amt-override"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={draft.amtOverride}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      onDraftChange({ ...draft, amtOverride: sanitizeDecimalInput(e.target.value) })
                    }
                    placeholder={autoAmount > 0 ? String(autoAmount) : 'Auto'}
                    className={`w-full min-h-[44px] px-3 py-1.5 rounded-xl text-sm font-num font-bold focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/50 ${
                      isSalesman
                        ? 'bg-white border-2 border-[#c8ff4d]/80 text-[#0a0c0a] placeholder:text-slate-500'
                        : 'bg-[#222c27] border border-[#1e5846] text-white placeholder:text-slate-400'
                    }`}
                  />
                </div>
              )}
            </div>

            {isSalesman && isEditing ? (
              <div className="rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#141A17] dark:text-white">
                    Payment Status (Admin Only)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    You can edit items, qty &amp; price. Only Main Admin changes payment status.
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                    draft.payStatus === 'cash'
                      ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                      : draft.payStatus === 'transfer'
                      ? 'bg-[#2de2c4] text-[#0a0c0a]'
                      : 'bg-amber-400/25 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {draft.payStatus === 'cash'
                    ? 'Cash Paid'
                    : draft.payStatus === 'transfer'
                    ? 'Transfer'
                    : 'Pending'}
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Payment Status
                  </div>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    {isSalesman ? 'Admin only after save' : 'Can change later'}
                  </span>
                </div>
                <div
                  className="grid grid-cols-3 gap-2"
                  role="group"
                  aria-label="Payment status checkboxes"
                >
                  {(
                    [
                      { id: 'cash', label: 'Cash Paid' },
                      { id: 'transfer', label: 'Transfer' },
                      { id: 'pending', label: 'Pending' },
                    ] as const
                  ).map((opt) => {
                    const active = draft.payStatus === opt.id;
                    const isPending = opt.id === 'pending';
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="checkbox"
                        aria-checked={active}
                        onClick={() => setPaymentStatus(opt.id)}
                        className={`min-h-[46px] px-2.5 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                          active
                            ? isPending
                              ? 'bg-amber-400 border-amber-500 text-[#0a0c0a] shadow-xs'
                              : 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a] shadow-xs'
                            : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300 hover:border-[#c8ff4d]/60'
                        }`}
                      >
                        {active ? (
                          <CheckSquare className="w-4 h-4 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 shrink-0 opacity-60" />
                        )}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {draft.payStatus !== 'pending' && (() => {
                  const effectivePaid =
                    draft.paidAmt.trim() !== '' && Number.isFinite(Number(draft.paidAmt))
                      ? Math.max(0, Math.round(Number(draft.paidAmt) * 100) / 100)
                      : finalAmount;
                  const balanceDue = Math.max(0, Math.round((finalAmount - effectivePaid) * 100) / 100);
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div>
                        <label
                          htmlFor="entry-paid-amt"
                          className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                        >
                          Received (SAR)
                        </label>
                        <input
                          id="entry-paid-amt"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={draft.paidAmt}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            onDraftChange({ ...draft, paidAmt: sanitizeDecimalInput(e.target.value) })
                          }
                          placeholder={finalAmount > 0 ? String(finalAmount) : '0.00'}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-semibold text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="entry-balance-amt"
                          className={`block text-xs font-semibold mb-1 ${
                            balanceDue > 0.01
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          Balance Pending (SAR)
                        </label>
                        <input
                          id="entry-balance-amt"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          disabled={finalAmount <= 0}
                          value={finalAmount > 0 && balanceDue > 0 ? String(balanceDue) : ''}
                          onChange={(e) => {
                            const clean = sanitizeDecimalInput(e.target.value);
                            if (clean.trim() === '') {
                              onDraftChange({ ...draft, paidAmt: String(finalAmount) });
                              return;
                            }
                            const balNum = parseFloat(clean);
                            if (!Number.isFinite(balNum) || balNum < 0) return;
                            const nextPaid = Math.max(0, Math.round((finalAmount - balNum) * 100) / 100);
                            onDraftChange({ ...draft, paidAmt: String(nextPaid) });
                          }}
                          placeholder="0 (Full Paid)"
                          className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-sm font-num font-bold disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 ${
                            balanceDue > 0.01
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400/70 text-amber-800 dark:text-amber-300'
                              : 'bg-white dark:bg-[#0d110f] border-[#b4c9bf] dark:border-[#3a4f45] text-[#0e7562] dark:text-[#2de2c4]'
                          }`}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="entry-pay-note"
                          className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                        >
                          {draft.payStatus === 'transfer' ? 'Transfer Ref' : 'Received By / Note'}
                        </label>
                        <input
                          id="entry-pay-note"
                          type="text"
                          value={draft.payNote}
                          onChange={(e) => onDraftChange({ ...draft, payNote: e.target.value })}
                          placeholder={draft.payStatus === 'transfer' ? 'e.g. STC Pay' : 'e.g. Counter'}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </>
        )}

        {liveDuplicates.length > 0 && (
          <div
            role="alert"
            className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 p-3.5 space-y-2"
          >
            <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0">
                <div className="font-bold">
                  {liveDuplicates[0].kind === 'exact'
                    ? 'Already entered today! (Exact match)'
                    : liveDuplicates[0].kind === 'cross_sheet'
                    ? `Same qty already logged in ${liveDuplicates[0].sheet === 'shop' ? 'Shop' : 'Warehouse'}!`
                    : 'Similar entry already exists today'}
                </div>
                <div className="text-[11px] opacity-90 mt-0.5 break-words">
                  {liveDuplicates[0].sheet === 'shop' ? 'Shop' : 'WH'} ·{' '}
                  {liveDuplicates[0].entry.cl || 'No client'} ·{' '}
                  {Object.entries(liveDuplicates[0].entry.q)
                    .filter(([, q]) => Number(q) > 0)
                    .map(([k, q]) => {
                      const prodList = liveDuplicates[0].sheet === 'shop' ? state.shop.P : state.P;
                      return `${productName(prodList, k)} ×${q}`;
                    })
                    .join(', ')}
                </div>
              </div>
            </div>
            {isSalesman ? (
              <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                Edit the existing bill from My Sales, or ask Main Admin to auto-merge duplicates.
              </div>
            ) : (
              onMergeWithExisting &&
              liveDuplicates[0].entry.id && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onMergeWithExisting(liveDuplicates[0].sheet, liveDuplicates[0].idx)}
                    className="min-h-[38px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0a0c0a] text-xs font-bold flex items-center gap-1.5"
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    <span>Merge into Existing (No Double Count)</span>
                  </button>
                </div>
              )
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            if (draft.t === 'sale' && !(isSalesman ? lockedRepName || '' : draft.rep).trim()) {
              document.getElementById('entry-rep')?.focus();
              document.getElementById('entry-rep')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else if (totalQty <= 0) {
              if (isSimpleStockIn) {
                const firstInput = document.querySelector<HTMLInputElement>('input[id^="stockin-size-qty-"]');
                firstInput?.focus();
                firstInput?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              } else if (itemViewMode === 'quick') {
                const el = document.getElementById('quick-entry-qty');
                el?.focus();
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              } else {
                const firstRow = rows[0];
                if (firstRow) {
                  const targetId =
                    firstRow.productIdx === ''
                      ? `row-prod-${firstRow.rowId}`
                      : `row-qty-${firstRow.rowId}`;
                  document.getElementById(targetId)?.focus();
                  document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
              }
            }
            onSave();
          }}
          className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
        >
          <Check className="w-5 h-5 stroke-[2.5]" />
          <span>
            {isSimpleStockIn
              ? isEditing
                ? `Update ${effectiveSheet === 'shop' ? 'Shop' : 'WH'} Stock In`
                : `Save ${effectiveSheet === 'shop' ? 'Shop' : 'WH'} Stock In`
              : isEditing
              ? isSalesman && draft.t === 'sale'
                ? t('update_sale')
                : t('update_entry')
              : isSalesman
              ? draft.t === 'sale'
                ? t('save_sale')
                : `${t('save')} ${entryTypeMeta?.shortLabel || ''}`
              : `Save ${effectiveSheet === 'shop' ? t('shop') : t('wh')} Entry`}
            {totalQty > 0
              ? draft.t === 'sale' && finalAmount > 0
                ? ` · ${fmtSAR(finalAmount)}`
                : isSimpleStockIn
                ? ` · ${fmt(totalQty)} qty (${activeItemCount} ${activeItemCount === 1 ? 'item' : 'items'})`
                : draft.t === 'ret' || draft.t === 'loose'
                ? ` · ${fmt(totalQty)} ${draft.retUnit === 'carton' ? 'carton' : 'tray'}`
                : ` · ${fmt(totalQty)} qty`
              : ''}
          </span>
        </button>
      </section>
    </div>
  );
};
