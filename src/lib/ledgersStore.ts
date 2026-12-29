import {
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ClientBalanceItem,
  DetailedExpenseItem,
  EmpAdvanceItem,
  GhadheerEntry,
  MunnaLoadItem,
  PackingDayRecord,
} from '../types/ledgers';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  makeDocId,
  sanitizeClientBalancePayload,
  sanitizeDetailedExpensePayload,
  sanitizeEmpAdvancePayload,
  sanitizeGhadheerPayload,
  sanitizeMunnaLoadPayload,
  sanitizePackingDayPayload,
} from './validation';

function sortDescByDate<T extends { d: string; _ts?: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const dc = b.d.localeCompare(a.d);
    if (dc !== 0) return dc;
    return (b._ts || 0) - (a._ts || 0);
  });
}

function stripTs<T extends { _ts?: number }>(items: T[]): Omit<T, '_ts'>[] {
  return items.map(({ _ts: _, ...rest }) => rest);
}

function wrapListenerError(onError: (err: unknown) => void, op: OperationType, path: string) {
  return (error: unknown) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      onError(wrapped);
    }
  };
}

async function commitBatchedWrites(
  ops: ((batch: ReturnType<typeof writeBatch>) => void)[],
  pathHint: string
): Promise<void> {
  const CHUNK = 350;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK)) {
      op(batch);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathHint);
    }
  }
}

// ------------------------------------------------------------------
// Generic CRUD helpers for Admin-only ledger collections
// ------------------------------------------------------------------
function subscribeCollection<T extends { d: string }>(
  colName: string,
  mapDoc: (id: string, data: Record<string, any>) => T,
  onData: (items: T[]) => void,
  onError: (err: unknown) => void,
  opts?: { maxDocs?: number; orderByDate?: boolean }
): Unsubscribe {
  const maxDocs = opts?.maxDocs ?? 250;
  const q = opts?.orderByDate
    ? query(collection(db, colName), orderBy('d', 'desc'), limit(maxDocs))
    : query(collection(db, colName), limit(maxDocs));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
        return { ...mapDoc(docSnap.id, d), _ts: ts };
      });
      onData(stripTs(sortDescByDate(rows)) as unknown as T[]);
    },
    wrapListenerError(onError, OperationType.LIST, colName)
  );
}

async function createLedgerDoc(
  colName: string,
  prefix: string,
  payload: Record<string, any>,
  uid: string
): Promise<void> {
  const id = makeDocId(prefix);
  try {
    await setDoc(doc(db, colName, id), {
      ...payload,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colName}/${id}`);
  }
}

async function updateLedgerDoc(
  colName: string,
  id: string,
  payload: Record<string, any>
): Promise<void> {
  try {
    await updateDoc(doc(db, colName, id), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${id}`);
  }
}

async function deleteLedgerDoc(colName: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, colName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${id}`);
  }
}

async function batchSeedCollection(
  colName: string,
  prefix: string,
  rows: Record<string, any>[],
  uid: string
): Promise<void> {
  const stamp = Date.now();
  const ops = rows.map((row, idx) => (batch: ReturnType<typeof writeBatch>) => {
    const id = `${prefix}_${stamp}_${idx}`;
    batch.set(doc(db, colName, id), {
      ...row,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  await commitBatchedWrites(ops, `${colName}_seed`);
}

// ------------------------------------------------------------------
// 1. Client Balance
// ------------------------------------------------------------------
export const subscribeClientBalances = (
  onData: (items: ClientBalanceItem[]) => void,
  onError: (err: unknown) => void
) =>
  subscribeCollection<ClientBalanceItem>(
    'client_balances',
    (id, d) => ({
      id,
      d: d.d || '2026-12-19',
      month: d.month || 'December',
      client: d.client || '',
      location: d.location || '',
      due: Number(d.due) || 0,
      comment: d.comment || '',
      status: d.status === 'Done' ? 'Done' : 'Pending',
    }),
    onData,
    onError
  );

export const saveClientBalance = (
  item: Omit<ClientBalanceItem, 'id'>,
  uid: string,
  editId?: string
) => {
  const clean = sanitizeClientBalancePayload(item);
  return editId
    ? updateLedgerDoc('client_balances', editId, clean)
    : createLedgerDoc('client_balances', 'cb', clean, uid);
};

export const deleteClientBalance = (id: string) => deleteLedgerDoc('client_balances', id);

export const seedClientBalances = (rows: Omit<ClientBalanceItem, 'id'>[], uid: string) =>
  batchSeedCollection(
    'client_balances',
    'cb',
    rows.map(sanitizeClientBalancePayload),
    uid
  );

export async function fetchClientBalanceLocations(): Promise<
  Array<{ name: string; location: string }>
> {
  try {
    const snap = await getDocs(query(collection(db, 'client_balances'), limit(200)));
    const out: Array<{ name: string; location: string }> = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const name = String(d.client || '').trim();
      const location = String(d.location || '').trim();
      if (name && location) out.push({ name, location });
    });
    return out;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, 'client_balances');
    } catch {
      // Non-fatal fallback for location suggestions
    }
    return [];
  }
}

// ------------------------------------------------------------------
// 2. Employee Advances
// ------------------------------------------------------------------
export const subscribeEmpAdvances = (
  onData: (items: EmpAdvanceItem[]) => void,
  onError: (err: unknown) => void
) =>
  subscribeCollection<EmpAdvanceItem>(
    'emp_advances',
    (id, d) => ({
      id,
      d: d.d || '2026-12-19',
      month: d.month || 'December',
      employee: d.employee || '',
      due: Number(d.due) || 0,
      paid: Number(d.paid) || 0,
      paidDate: d.paidDate || '',
      comment: d.comment || '',
      source: d.source || '',
      status: d.status === 'Done' ? 'Done' : 'Pending',
    }),
    onData,
    onError
  );

export const saveEmpAdvance = (
  item: Omit<EmpAdvanceItem, 'id'>,
  uid: string,
  editId?: string
) => {
  const clean = sanitizeEmpAdvancePayload(item);
  return editId
    ? updateLedgerDoc('emp_advances', editId, clean)
    : createLedgerDoc('emp_advances', 'ea', clean, uid);
};

export const deleteEmpAdvance = (id: string) => deleteLedgerDoc('emp_advances', id);

export const seedEmpAdvances = (rows: Omit<EmpAdvanceItem, 'id'>[], uid: string) =>
  batchSeedCollection(
    'emp_advances',
    'ea',
    rows.map(sanitizeEmpAdvancePayload),
    uid
  );

// ------------------------------------------------------------------
// 3. Detailed Expenses
// ------------------------------------------------------------------
export const subscribeDetailedExpenses = (
  onData: (items: DetailedExpenseItem[]) => void,
  onError: (err: unknown) => void
) =>
  subscribeCollection<DetailedExpenseItem>(
    'detailed_expenses',
    (id, d) => ({
      id,
      d: d.d || '2026-12-19',
      month: d.month || 'December',
      person: d.person || 'Office',
      purpose: d.purpose || '',
      puncher: Number(d.puncher) || 0,
      vehicle: Number(d.vehicle) || 0,
      loading: Number(d.loading) || 0,
      diesel: Number(d.diesel) || 0,
      other: Number(d.other) || 0,
      packing: Number(d.packing) || 0,
      amount: Number(d.amount) || 0,
      paidBy: d.paidBy || '',
      status: d.status === 'Pending' ? 'Pending' : 'Done',
    }),
    onData,
    onError,
    { maxDocs: 150, orderByDate: true }
  );

export const saveDetailedExpense = (
  item: Omit<DetailedExpenseItem, 'id'>,
  uid: string,
  editId?: string
) => {
  const clean = sanitizeDetailedExpensePayload(item);
  return editId
    ? updateLedgerDoc('detailed_expenses', editId, clean)
    : createLedgerDoc('detailed_expenses', 'dx', clean, uid);
};

export const deleteDetailedExpense = (id: string) => deleteLedgerDoc('detailed_expenses', id);

export const seedDetailedExpenses = (rows: Omit<DetailedExpenseItem, 'id'>[], uid: string) =>
  batchSeedCollection(
    'detailed_expenses',
    'dx',
    rows.map(sanitizeDetailedExpensePayload),
    uid
  );

// ------------------------------------------------------------------
// 4. Ghadheer Payment Ledger
// ------------------------------------------------------------------
export const subscribeGhadheerEntries = (
  onData: (items: GhadheerEntry[]) => void,
  onError: (err: unknown) => void
) =>
  subscribeCollection<GhadheerEntry>(
    'ghadheer_entries',
    (id, d) => ({
      id,
      d: d.d || '2026-12-19',
      month: d.month || 'December',
      scope: d.scope === 'Shop' ? 'Shop' : 'Warehouse',
      invoiceNo: d.invoiceNo || '',
      driver: d.driver || '',
      returnQty: Number(d.returnQty) || 0,
      returnSize: d.returnSize || '',
      qty: Number(d.qty) || 0,
      invoiceAmount: Number(d.invoiceAmount) || 0,
      paidBy: d.paidBy || '',
      paidAmount: Number(d.paidAmount) || 0,
      status: d.status === 'Done' ? 'Done' : 'Open',
    }),
    onData,
    onError
  );

export const saveGhadheerEntry = (
  item: Omit<GhadheerEntry, 'id'>,
  uid: string,
  editId?: string
) => {
  const clean = sanitizeGhadheerPayload(item);
  return editId
    ? updateLedgerDoc('ghadheer_entries', editId, clean)
    : createLedgerDoc('ghadheer_entries', 'gh', clean, uid);
};

export const deleteGhadheerEntry = (id: string) => deleteLedgerDoc('ghadheer_entries', id);

export const seedGhadheerEntries = (rows: Omit<GhadheerEntry, 'id'>[], uid: string) =>
  batchSeedCollection(
    'ghadheer_entries',
    'gh',
    rows.map(sanitizeGhadheerPayload),
    uid
  );

// ------------------------------------------------------------------
// 5. Packing Days & Munna Loading
// ------------------------------------------------------------------
export const subscribePackingDays = (
  onData: (items: PackingDayRecord[]) => void,
  onError: (err: unknown) => void
) =>
  subscribeCollection<PackingDayRecord>(
    'packing_days',
    (id, d) => ({
      id,
      d: d.d || '2026-12-19',
      month: d.month || 'December',
      day: d.day || '',
      musthaq: d.musthaq || { c: 0, sp: 0, cash: 0, status: '' },
      sherKhan: d.sherKhan || { c: 0, sp: 0, cash: 0, status: '' },
      sufiyan: d.sufiyan || { c: 0, sp: 0, cash: 0, status: '' },
      naseem: d.naseem || { c: 0, sp: 0, cash: 0, status: '' },
      extra: d.extra || { c: 0, sp: 0, cash: 0, status: '' },
      totalQty: Number(d.totalQty) || 0,
      totalCash: Number(d.totalCash) || 0,
    }),
    onData,
    onError
  );

export const savePackingDay = (
  item: Omit<PackingDayRecord, 'id'>,
  uid: string,
  editId?: string
) => {
  const clean = sanitizePackingDayPayload(item);
  return editId
    ? updateLedgerDoc('packing_days', editId, clean)
    : createLedgerDoc('packing_days', 'pk', clean, uid);
};

export const deletePackingDay = (id: string) => deleteLedgerDoc('packing_days', id);

export const seedPackingDays = (rows: Omit<PackingDayRecord, 'id'>[], uid: string) =>
  batchSeedCollection(
    'packing_days',
    'pk',
    rows.map(sanitizePackingDayPayload),
    uid
  );

export const subscribeMunnaLoads = (
  onData: (items: MunnaLoadItem[]) => void,
  onError: (err: unknown) => void
) =>
  subscribeCollection<MunnaLoadItem>(
    'munna_loads',
    (id, d) => ({
      id,
      d: d.d || '2026-12-19',
      month: d.month || 'December',
      scope: d.scope === 'SH' ? 'SH' : d.scope === 'WH-SH' ? 'WH-SH' : 'WH',
      brand: d.brand || '',
      qty: Number(d.qty) || 0,
      cash: Number(d.cash) || 0,
      status: d.status === 'Paid' ? 'Paid' : 'Pending',
      batch: d.batch || '',
    }),
    onData,
    onError
  );

export const saveMunnaLoad = (
  item: Omit<MunnaLoadItem, 'id'>,
  uid: string,
  editId?: string
) => {
  const clean = sanitizeMunnaLoadPayload(item);
  return editId
    ? updateLedgerDoc('munna_loads', editId, clean)
    : createLedgerDoc('munna_loads', 'ml', clean, uid);
};

export const deleteMunnaLoad = (id: string) => deleteLedgerDoc('munna_loads', id);

export const seedMunnaLoads = (rows: Omit<MunnaLoadItem, 'id'>[], uid: string) =>
  batchSeedCollection(
    'munna_loads',
    'ml',
    rows.map(sanitizeMunnaLoadPayload),
    uid
  );
