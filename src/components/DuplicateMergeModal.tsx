import React, { useState } from 'react';
import { AlertTriangle, Check, GitMerge, X } from 'lucide-react';
import { ENTRY_LABEL, calcEntryTotal, fmt, fmtSAR, productName, sumQty } from '../data/seed';
import { DuplicateGroup, buildMergedEntry } from '../lib/duplicateMerge';
import { Entry, SheetId, WarehouseState } from '../types/warehouse';

interface DuplicateMergeModalProps {
  open: boolean;
  groups: DuplicateGroup[];
  state: WarehouseState;
  currentUid?: string;
  onClose: () => void;
  onMergeGroup: (
    keepSheet: SheetId,
    keepEntryId: string,
    mergedEntry: Entry,
    deleteTargets: { sheet: SheetId; id: string }[]
  ) => Promise<void>;
  onMergeAllExact: () => Promise<void>;
}

export const DuplicateMergeModal: React.FC<DuplicateMergeModalProps> = ({
  open,
  groups,
  state,
  currentUid,
  onClose,
  onMergeGroup,
  onMergeAllExact,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [keepChoice, setKeepChoice] = useState<Record<string, string>>({});

  if (!open) return null;

  const exactGroups = groups.filter((g) => g.kind === 'exact');

  const getItemKey = (sheet: SheetId, entry: Entry, idx: number) =>
    `${sheet}__${entry.id || idx}`;

  const renderItemsText = (sheet: SheetId, entry: Entry) => {
    const products = sheet === 'shop' ? state.shop.P : state.P;
    return Object.entries(entry.q)
      .filter(([, q]) => Number(q) > 0)
      .map(([k, q]) => `${productName(products, k)} ×${q}`)
      .join(', ');
  };

  const handleMergeOne = async (group: DuplicateGroup) => {
    const chosenKey =
      keepChoice[group.id] || getItemKey(group.items[0].sheet, group.items[0].entry, group.items[0].idx);
    const primaryRef =
      group.items.find((r) => getItemKey(r.sheet, r.entry, r.idx) === chosenKey) || group.items[0];
    if (!primaryRef.entry.id) return;

    const others = group.items.filter(
      (r) => !(r.sheet === primaryRef.sheet && r.entry.id === primaryRef.entry.id)
    );
    const products = primaryRef.sheet === 'shop' ? state.shop.P : state.P;
    const merged = buildMergedEntry(
      primaryRef.entry,
      others.map((o) => o.entry),
      products,
      false
    );
    const deleteTargets = others
      .filter((o) => Boolean(o.entry.id))
      .map((o) => ({ sheet: o.sheet, id: o.entry.id! }));

    setBusyId(group.id);
    try {
      await onMergeGroup(primaryRef.sheet, primaryRef.entry.id, merged, deleteTargets);
    } finally {
      setBusyId(null);
    }
  };

  const handleMergeAll = async () => {
    setBusyId('__all__');
    try {
      await onMergeAllExact();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Review and merge duplicate entries"
    >
      <div className="w-full sm:max-w-2xl max-h-[calc(100dvh-108px)] sm:max-h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <GitMerge className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#141A17] dark:text-white truncate">
                Duplicate Check &amp; Auto-Merge
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Keep 1 combined entry so stock &amp; sales are not counted twice
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {groups.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d] flex items-center justify-center mx-auto">
                <Check className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[#141A17] dark:text-white">
                No duplicate entries found
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All Warehouse &amp; Shop records look clean for this date.
              </p>
            </div>
          ) : (
            <>
              {exactGroups.length > 1 && (
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3.5 py-2.5">
                  <div className="text-xs text-amber-900 dark:text-amber-200">
                    <strong>{exactGroups.length} exact duplicate groups</strong> ready to merge safely.
                  </div>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void handleMergeAll()}
                    className="min-h-[36px] px-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold whitespace-nowrap disabled:opacity-60"
                  >
                    {busyId === '__all__' ? 'Merging...' : `Merge All (${exactGroups.length})`}
                  </button>
                </div>
              )}

              {groups.map((group) => {
                const defaultKey = getItemKey(
                  group.items[0].sheet,
                  group.items[0].entry,
                  group.items[0].idx
                );
                const selectedKey = keepChoice[group.id] || defaultKey;
                const badgeLabel =
                  group.kind === 'exact'
                    ? 'Exact Duplicate'
                    : group.kind === 'cross_sheet'
                    ? 'Same Qty in WH & Shop'
                    : 'Possible Overlap';
                const badgeTone =
                  group.kind === 'exact'
                    ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : group.kind === 'cross_sheet'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-slate-200 text-slate-700 dark:bg-[#26322c] dark:text-slate-300';

                return (
                  <div
                    key={group.id}
                    className="rounded-2xl border border-[#cfddd6] dark:border-[#26322c] bg-[#f6faf8] dark:bg-[#0f1512] p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="text-sm font-bold text-[#141A17] dark:text-white">
                          {group.rep}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {ENTRY_LABEL[group.type]} · {group.date}
                        </span>
                      </div>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${badgeTone}`}>
                        {badgeLabel}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {group.kind === 'cross_sheet'
                        ? 'Select the real source sheet to keep. The duplicate on the other sheet will be removed and payment info merged.'
                        : 'Select which entry to keep. Payment status, client name & notes will be preserved; duplicates will be removed.'}
                    </p>

                    <div className="space-y-1.5">
                      {group.items.map((ref) => {
                        const itemKey = getItemKey(ref.sheet, ref.entry, ref.idx);
                        const isSelected = selectedKey === itemKey;
                        const products = ref.sheet === 'shop' ? state.shop.P : state.P;
                        const total =
                          ref.entry.t === 'sale'
                            ? Number(ref.entry.amt) > 0
                              ? Number(ref.entry.amt)
                              : calcEntryTotal(products, ref.entry.q)
                            : 0;
                        const isMine = currentUid && ref.entry.createdBy === currentUid;
                        return (
                          <button
                            key={itemKey}
                            type="button"
                            onClick={() =>
                              setKeepChoice((prev) => ({ ...prev, [group.id]: itemKey }))
                            }
                            className={`w-full text-left rounded-xl p-2.5 border transition-colors ${
                              isSelected
                                ? 'bg-white dark:bg-[#141A17] border-[#a8e328] ring-2 ring-[#c8ff4d]/30'
                                : 'bg-white/60 dark:bg-[#141A17]/60 border-[#e2ece7] dark:border-[#26322c]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      ref.sheet === 'shop'
                                        ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                                        : 'bg-[#e6fbf5] text-[#0e7562] dark:bg-[#162c22] dark:text-[#2de2c4]'
                                    }`}
                                  >
                                    {ref.sheet === 'shop' ? 'Shop' : 'WH'}
                                  </span>
                                  <span className="font-bold text-[#141A17] dark:text-white">
                                    {ref.entry.cl || ENTRY_LABEL[ref.entry.t]}
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    {isMine ? 'Added by you' : 'Staff / Salesman entry'}
                                  </span>
                                </div>
                                <div className="text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                                  {renderItemsText(ref.sheet, ref.entry)}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                {ref.entry.t === 'sale' && (
                                  <div className="font-num font-bold text-[#141A17] dark:text-white">
                                    {fmtSAR(total)}
                                  </div>
                                )}
                                <div className="text-[10px] font-num text-slate-500 dark:text-slate-400">
                                  Qty {fmt(sumQty(ref.entry.q))} ·{' '}
                                  {ref.entry.payStatus === 'cash'
                                    ? 'Cash'
                                    : ref.entry.payStatus === 'transfer'
                                    ? 'Transfer'
                                    : 'Pending'}
                                </div>
                                {isSelected && (
                                  <div className="text-[10px] font-bold text-[#0e7562] dark:text-[#c8ff4d] mt-0.5">
                                    Keep this
                                  </div>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => void handleMergeOne(group)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                        <span>
                          {busyId === group.id
                            ? 'Merging...'
                            : group.kind === 'cross_sheet'
                            ? 'Keep Selected & Delete Other'
                            : 'Auto-Merge (Keep 1)'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[#e2ece7] dark:border-[#26322c] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
