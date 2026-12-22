import { Entry, Product, SheetId, WarehouseState } from '../types/warehouse';
import { calcEntryTotal, sumQty } from '../data/seed';

export type DuplicateKind = 'exact' | 'cross_sheet' | 'overlap';

export interface EntryRef {
  sheet: SheetId;
  idx: number;
  entry: Entry;
}

export interface DuplicateGroup {
  id: string;
  kind: DuplicateKind;
  date: string;
  rep: string;
  type: Entry['t'];
  /** Primary sheet (for exact/overlap, both entries share this sheet) */
  sheet: SheetId;
  items: EntryRef[];
  totalQty: number;
}

export interface SaveDuplicateMatch {
  kind: DuplicateKind;
  sheet: SheetId;
  idx: number;
  entry: Entry;
}

function normalizeQtySignature(q: Record<string, number>): string {
  return Object.entries(q || {})
    .filter(([, v]) => Number(v) > 0)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([k, v]) => `${k}:${Number(v)}`)
    .join('|');
}

function hasOverlappingProduct(a: Record<string, number>, b: Record<string, number>): boolean {
  for (const [k, v] of Object.entries(a || {})) {
    if (Number(v) > 0 && Number(b?.[k] || 0) > 0) return true;
  }
  return false;
}

function normRep(rep: string | undefined): string {
  return (rep || '').trim().toLowerCase();
}

function normClient(cl: string | undefined): string {
  return (cl || '').trim().toLowerCase();
}

/**
 * Checks whether a candidate new entry matches an already saved entry
 * (same date, same rep, same type — either exact qty match on same sheet,
 * exact qty match on the opposite sheet, or overlapping qty on same sheet).
 */
export function findSaveDuplicates(
  state: WarehouseState,
  targetSheet: SheetId,
  candidate: Pick<Entry, 't' | 'd' | 'rep' | 'cl' | 'q'>,
  excludeIndex: number | null = null
): SaveDuplicateMatch[] {
  if (candidate.t === 'in' || candidate.t === 'xfer') return [];
  const repKey = normRep(candidate.rep);
  if (!repKey) return [];
  const candSig = normalizeQtySignature(candidate.q);
  if (!candSig) return [];
  const candCl = normClient(candidate.cl);

  const matches: SaveDuplicateMatch[] = [];

  const scanSheet = (sheet: SheetId) => {
    const entries = sheet === 'shop' ? state.shop.E : state.E;
    entries.forEach((entry, idx) => {
      if (sheet === targetSheet && excludeIndex === idx) return;
      if (entry.d !== candidate.d) return;
      if (entry.t !== candidate.t) return;
      if (normRep(entry.rep) !== repKey) return;
      const sig = normalizeQtySignature(entry.q);
      if (!sig) return;

      if (sheet === targetSheet) {
        if (sig === candSig) {
          matches.push({ kind: 'exact', sheet, idx, entry });
        } else if (
          (candCl && normClient(entry.cl) === candCl) ||
          hasOverlappingProduct(entry.q, candidate.q)
        ) {
          matches.push({ kind: 'overlap', sheet, idx, entry });
        }
      } else if (sig === candSig) {
        // Same exact qty logged in the OTHER sheet (WH vs Shop)
        matches.push({ kind: 'cross_sheet', sheet, idx, entry });
      }
    });
  };

  scanSheet(targetSheet);
  scanSheet(targetSheet === 'shop' ? 'warehouse' : 'shop');

  const priority: Record<DuplicateKind, number> = {
    exact: 0,
    cross_sheet: 1,
    overlap: 2,
  };
  return matches.sort((a, b) => priority[a.kind] - priority[b.kind]);
}

/**
 * Scans all entries on a given ISO date across Warehouse and Shop to find:
 * 1) Exact duplicates (same sheet + rep + type + exact qty)
 * 2) Cross-sheet exact duplicates (same rep + type + exact qty in BOTH WH & Shop)
 * 3) Overlapping bills (same sheet + rep + type + overlapping items)
 */
export function findDayDuplicateGroups(
  state: WarehouseState,
  date: string
): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const usedKeys = new Set<string>();
  const refKey = (r: EntryRef) => `${r.sheet}__${r.entry.id || r.idx}`;

  const collectRefs = (sheet: SheetId): EntryRef[] => {
    const entries = sheet === 'shop' ? state.shop.E : state.E;
    const list: EntryRef[] = [];
    entries.forEach((entry, idx) => {
      if (entry.d !== date) return;
      if (entry.t === 'in' || entry.t === 'xfer') return;
      if (!normRep(entry.rep)) return;
      if (!normalizeQtySignature(entry.q)) return;
      list.push({ sheet, idx, entry });
    });
    return list;
  };

  const whRefs = collectRefs('warehouse');
  const shopRefs = collectRefs('shop');
  const allRefs = [...whRefs, ...shopRefs];

  // 1. Exact same-sheet duplicates
  const exactBuckets = new Map<string, EntryRef[]>();
  for (const r of allRefs) {
    const sig = normalizeQtySignature(r.entry.q);
    const key = `${r.sheet}__${r.entry.t}__${normRep(r.entry.rep)}__${sig}`;
    const bucket = exactBuckets.get(key) || [];
    bucket.push(r);
    exactBuckets.set(key, bucket);
  }
  for (const [key, bucket] of exactBuckets.entries()) {
    if (bucket.length < 2) continue;
    bucket.forEach((r) => usedKeys.add(refKey(r)));
    groups.push({
      id: `exact_${key}`,
      kind: 'exact',
      date,
      rep: bucket[0].entry.rep,
      type: bucket[0].entry.t,
      sheet: bucket[0].sheet,
      items: bucket,
      totalQty: sumQty(bucket[0].entry.q),
    });
  }

  // 2. Cross-sheet exact duplicates (same rep + type + qty logged on both WH & Shop)
  const crossBuckets = new Map<string, EntryRef[]>();
  for (const r of allRefs) {
    if (usedKeys.has(refKey(r))) continue;
    const sig = normalizeQtySignature(r.entry.q);
    const key = `${r.entry.t}__${normRep(r.entry.rep)}__${sig}`;
    const bucket = crossBuckets.get(key) || [];
    bucket.push(r);
    crossBuckets.set(key, bucket);
  }
  for (const [key, bucket] of crossBuckets.entries()) {
    const hasWh = bucket.some((r) => r.sheet === 'warehouse');
    const hasShop = bucket.some((r) => r.sheet === 'shop');
    if (!hasWh || !hasShop) continue;
    bucket.forEach((r) => usedKeys.add(refKey(r)));
    groups.push({
      id: `cross_${key}`,
      kind: 'cross_sheet',
      date,
      rep: bucket[0].entry.rep,
      type: bucket[0].entry.t,
      sheet: bucket[0].sheet,
      items: bucket,
      totalQty: sumQty(bucket[0].entry.q),
    });
  }

  // 3. Same-sheet possible overlap (same rep + type + same client OR overlapping item with same qty)
  const sameSheetByRep = new Map<string, EntryRef[]>();
  for (const r of allRefs) {
    if (usedKeys.has(refKey(r))) continue;
    const key = `${r.sheet}__${r.entry.t}__${normRep(r.entry.rep)}`;
    const bucket = sameSheetByRep.get(key) || [];
    bucket.push(r);
    sameSheetByRep.set(key, bucket);
  }
  for (const [key, bucket] of sameSheetByRep.entries()) {
    if (bucket.length < 2) continue;
    // Check if any pair shares client name OR overlapping products
    let hasPotentialOverlap = false;
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const a = bucket[i].entry;
        const b = bucket[j].entry;
        const sameCl = normClient(a.cl) !== '' && normClient(a.cl) === normClient(b.cl);
        if (sameCl || hasOverlappingProduct(a.q, b.q)) {
          hasPotentialOverlap = true;
          break;
        }
      }
      if (hasPotentialOverlap) break;
    }
    if (!hasPotentialOverlap) continue;
    groups.push({
      id: `ov_${key}`,
      kind: 'overlap',
      date,
      rep: bucket[0].entry.rep,
      type: bucket[0].entry.t,
      sheet: bucket[0].sheet,
      items: bucket,
      totalQty: sumQty(bucket[0].entry.q),
    });
  }

  const order: Record<DuplicateKind, number> = { exact: 0, cross_sheet: 1, overlap: 2 };
  return groups.sort((a, b) => order[a.kind] - order[b.kind]);
}

/**
 * Builds the merged single Entry preserving the richest metadata:
 * - Non-empty client name
 * - Paid payment status ('cash' or 'transfer') over 'pending'
 * - Highest paid amount / sale total
 * - Combined payment note if both have distinct notes
 */
export function buildMergedEntry(
  primary: Entry,
  others: Entry[],
  products: Product[],
  combineQty = false
): Entry {
  const all = [primary, ...others];
  const mergedQ: Record<string, number> = { ...primary.q };
  if (combineQty) {
    for (const o of others) {
      for (const [k, v] of Object.entries(o.q || {})) {
        const num = Number(v);
        if (num > 0) mergedQ[k] = (mergedQ[k] || 0) + num;
      }
    }
  }

  const bestCl =
    all.find((e) => e.cl && e.cl.trim().length > 0)?.cl.trim() || '';
  const paidEntry = all.find((e) => e.payStatus === 'cash' || e.payStatus === 'transfer');
  const payStatus = paidEntry?.payStatus || 'pending';

  const autoAmt = calcEntryTotal(products, mergedQ);
  const maxExistingAmt = all.reduce((m, e) => Math.max(m, Number(e.amt) || 0), 0);
  const amt = primary.t === 'sale' ? Math.max(autoAmt, combineQty ? 0 : maxExistingAmt) : 0;

  const paidAmt =
    payStatus === 'pending'
      ? 0
      : Math.max(
          all.reduce((m, e) => Math.max(m, Number(e.paidAmt) || 0), 0),
          Number(paidEntry?.paidAmt) || 0,
          amt
        );

  const notes = Array.from(
    new Set(all.map((e) => (e.payNote || '').trim()).filter(Boolean))
  );
  const payNote = notes.join(' · ').slice(0, 200);

  const bestRetUnit =
    primary.t === 'ret'
      ? all.find((e) => e.retUnit === 'tray' || e.retUnit === 'carton')?.retUnit
      : undefined;

  return {
    id: primary.id,
    t: primary.t,
    d: primary.d,
    rep: primary.rep,
    cl: bestCl,
    q: mergedQ,
    ...(bestRetUnit ? { retUnit: bestRetUnit } : {}),
    amt,
    payStatus,
    paidAmt: payStatus === 'pending' ? 0 : Math.round(paidAmt * 100) / 100,
    payNote,
  };
}
