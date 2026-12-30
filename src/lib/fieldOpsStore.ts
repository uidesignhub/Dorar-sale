import {
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  SalesmanAttendance,
  SalesmanDayClose,
  SalesmanReceipt,
  SalesmanTarget,
  SalesmanVisit,
  SheetId,
  VisitOutcome,
} from '../types/warehouse';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  isValidEmail,
  makeDocId,
  normalizeEmail,
  sanitizeSalesmanAttendancePayload,
  sanitizeSalesmanDayClosePayload,
  sanitizeSalesmanReceiptPayload,
  sanitizeSalesmanTargetPayload,
  sanitizeSalesmanVisitPayload,
} from './validation';

const RECEIPTS_COL = 'salesman_receipts';
const VISITS_COL = 'salesman_visits';
const ATTENDANCE_COL = 'salesman_attendance';
const TARGETS_COL = 'salesman_targets';
const DAY_CLOSES_COL = 'salesman_day_closes';

function wrapErr(op: OperationType, path: string, onError?: (err: unknown) => void) {
  return (error: unknown) => {
    if (!onError) return;
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      onError(wrapped);
    }
  };
}

// ------------------------------------------------------------------
// Collections / Receipts (Cash, UPI, Cheque, Transfer)
// ------------------------------------------------------------------
export function subscribeSalesmanReceipts(
  emailRaw: string | null,
  onItems: (items: SalesmanReceipt[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = emailRaw
    ? query(
        collection(db, RECEIPTS_COL),
        where('email', '==', normalizeEmail(emailRaw)),
        limit(200)
      )
    : query(collection(db, RECEIPTS_COL), orderBy('d', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const items: SalesmanReceipt[] = snap.docs
        .map((dSnap) => {
          const d = dSnap.data();
          const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          return {
            id: dSnap.id,
            receiptNo: String(d.receiptNo || ''),
            d: String(d.d || ''),
            rep: String(d.rep || ''),
            email: String(d.email || ''),
            sheet: (d.sheet === 'shop' ? 'shop' : 'warehouse') as SheetId,
            customer: String(d.customer || ''),
            mode: (d.mode === 'upi' || d.mode === 'cheque' || d.mode === 'transfer'
              ? d.mode
              : 'cash') as SalesmanReceipt['mode'],
            amt: Number(d.amt) || 0,
            refNo: String(d.refNo || ''),
            ...(typeof d.chequeDate === 'string' && d.chequeDate
              ? { chequeDate: d.chequeDate }
              : {}),
            note: String(d.note || ''),
            createdAtMs: ts || undefined,
          };
        })
        .sort((a, b) => {
          if (b.d !== a.d) return b.d.localeCompare(a.d);
          return (b.createdAtMs || 0) - (a.createdAtMs || 0);
        });
      onItems(items);
    },
    wrapErr(OperationType.LIST, RECEIPTS_COL, onError)
  );
}

export async function addSalesmanReceiptInCloud(
  item: Omit<SalesmanReceipt, 'id' | 'createdAtMs'>,
  uid: string
): Promise<SalesmanReceipt> {
  const clean = sanitizeSalesmanReceiptPayload(item);
  if (!isValidEmail(clean.email)) throw new Error('Invalid salesman email.');
  const id = makeDocId('rcp');
  try {
    await setDoc(doc(db, RECEIPTS_COL, id), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${RECEIPTS_COL}/${id}`);
  }
}

export async function deleteSalesmanReceiptInCloud(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, RECEIPTS_COL, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${RECEIPTS_COL}/${id}`);
  }
}

// ------------------------------------------------------------------
// Visit / No-Sale Log
// ------------------------------------------------------------------
export function subscribeSalesmanVisits(
  emailRaw: string | null,
  onItems: (items: SalesmanVisit[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = emailRaw
    ? query(
        collection(db, VISITS_COL),
        where('email', '==', normalizeEmail(emailRaw)),
        limit(200)
      )
    : query(collection(db, VISITS_COL), orderBy('d', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const items: SalesmanVisit[] = snap.docs
        .map((dSnap) => {
          const d = dSnap.data();
          const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          return {
            id: dSnap.id,
            d: String(d.d || ''),
            rep: String(d.rep || ''),
            email: String(d.email || ''),
            customer: String(d.customer || ''),
            outcome: (String(d.outcome || 'other') as VisitOutcome),
            note: String(d.note || ''),
            ...(typeof d.lat === 'number' && typeof d.lng === 'number'
              ? { lat: d.lat, lng: d.lng }
              : {}),
            createdAtMs: ts || undefined,
          };
        })
        .sort((a, b) => {
          if (b.d !== a.d) return b.d.localeCompare(a.d);
          return (b.createdAtMs || 0) - (a.createdAtMs || 0);
        });
      onItems(items);
    },
    wrapErr(OperationType.LIST, VISITS_COL, onError)
  );
}

export async function addSalesmanVisitInCloud(
  item: Omit<SalesmanVisit, 'id' | 'createdAtMs'>,
  uid: string
): Promise<void> {
  const clean = sanitizeSalesmanVisitPayload(item);
  if (!isValidEmail(clean.email)) throw new Error('Invalid salesman email.');
  const id = makeDocId('vst');
  try {
    await setDoc(doc(db, VISITS_COL, id), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${VISITS_COL}/${id}`);
  }
}

// ------------------------------------------------------------------
// Attendance / Shift Check-In & Check-Out
// ------------------------------------------------------------------
export function subscribeSalesmanAttendance(
  emailRaw: string | null,
  onItems: (items: SalesmanAttendance[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = emailRaw
    ? query(
        collection(db, ATTENDANCE_COL),
        where('email', '==', normalizeEmail(emailRaw)),
        limit(100)
      )
    : query(collection(db, ATTENDANCE_COL), orderBy('d', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const items: SalesmanAttendance[] = snap.docs
        .map((dSnap) => {
          const d = dSnap.data();
          const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          return {
            id: dSnap.id,
            d: String(d.d || ''),
            rep: String(d.rep || ''),
            email: String(d.email || ''),
            checkInAtMs: Number(d.checkInAtMs) || ts || 0,
            ...(typeof d.checkInLat === 'number' && typeof d.checkInLng === 'number'
              ? { checkInLat: d.checkInLat, checkInLng: d.checkInLng }
              : {}),
            ...(typeof d.checkInSelfie === 'string' && d.checkInSelfie
              ? { checkInSelfie: d.checkInSelfie }
              : {}),
            ...(typeof d.checkOutAtMs === 'number' && d.checkOutAtMs > 0
              ? { checkOutAtMs: d.checkOutAtMs }
              : {}),
            ...(typeof d.checkOutLat === 'number' && typeof d.checkOutLng === 'number'
              ? { checkOutLat: d.checkOutLat, checkOutLng: d.checkOutLng }
              : {}),
            note: String(d.note || ''),
            createdAtMs: ts || undefined,
          };
        })
        .sort((a, b) => {
          if (b.d !== a.d) return b.d.localeCompare(a.d);
          return (b.checkInAtMs || 0) - (a.checkInAtMs || 0);
        });
      onItems(items);
    },
    wrapErr(OperationType.LIST, ATTENDANCE_COL, onError)
  );
}

export async function checkInAttendanceInCloud(
  item: Omit<SalesmanAttendance, 'id' | 'createdAtMs'>,
  uid: string
): Promise<void> {
  const clean = sanitizeSalesmanAttendancePayload(item);
  const emailKey = normalizeEmail(item.email);
  if (!isValidEmail(emailKey)) throw new Error('Invalid salesman email.');
  const docId = makeDocId(`att_${clean.d}`);
  try {
    await setDoc(doc(db, ATTENDANCE_COL, docId), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ATTENDANCE_COL}/${docId}`);
  }
}

export async function checkOutAttendanceInCloud(
  docId: string,
  coords?: { lat: number; lng: number } | null
): Promise<void> {
  const patch: Record<string, unknown> = {
    checkOutAtMs: Date.now(),
    updatedAt: serverTimestamp(),
  };
  if (
    coords &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng)
  ) {
    patch.checkOutLat = Math.max(-90, Math.min(90, Number(coords.lat.toFixed(6))));
    patch.checkOutLng = Math.max(-180, Math.min(180, Number(coords.lng.toFixed(6))));
  }
  try {
    await updateDoc(doc(db, ATTENDANCE_COL, docId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ATTENDANCE_COL}/${docId}`);
  }
}

// ------------------------------------------------------------------
// Monthly Target vs Achievement
// ------------------------------------------------------------------
export function makeTargetDocId(emailRaw: string, month: string): string {
  const safeEmail = normalizeEmail(emailRaw).replace(/[^a-z0-9]/g, '_');
  const safeMonth = /^\d{4}-\d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7);
  return `tgt_${safeEmail}_${safeMonth}`.slice(0, 128);
}

export function subscribeSalesmanTargets(
  emailRaw: string | null,
  onItems: (items: SalesmanTarget[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = emailRaw
    ? query(
        collection(db, TARGETS_COL),
        where('email', '==', normalizeEmail(emailRaw)),
        limit(36)
      )
    : query(collection(db, TARGETS_COL), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items: SalesmanTarget[] = snap.docs
        .map((dSnap) => {
          const d = dSnap.data();
          const ts = typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : 0;
          return {
            id: dSnap.id,
            email: String(d.email || ''),
            rep: String(d.rep || ''),
            month: String(d.month || ''),
            targetAmt: Number(d.targetAmt) || 0,
            incentivePct: Number(d.incentivePct) || 0,
            updatedAtMs: ts || undefined,
          };
        })
        .sort((a, b) => b.month.localeCompare(a.month));
      onItems(items);
    },
    wrapErr(OperationType.LIST, TARGETS_COL, onError)
  );
}

export async function upsertSalesmanTargetInCloud(
  item: Omit<SalesmanTarget, 'id' | 'updatedAtMs'>,
  adminUid: string
): Promise<void> {
  const clean = sanitizeSalesmanTargetPayload(item);
  if (!isValidEmail(clean.email)) throw new Error('Invalid salesman email.');
  const docId = makeTargetDocId(clean.email, clean.month);
  const ref = doc(db, TARGETS_COL, docId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        rep: clean.rep,
        targetAmt: clean.targetAmt,
        incentivePct: clean.incentivePct,
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        updatedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${TARGETS_COL}/${docId}`);
  }
}

// ------------------------------------------------------------------
// Day Summary / End-of-Day Reconciliation Close
// ------------------------------------------------------------------
export function subscribeSalesmanDayCloses(
  emailRaw: string | null,
  onItems: (items: SalesmanDayClose[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = emailRaw
    ? query(
        collection(db, DAY_CLOSES_COL),
        where('email', '==', normalizeEmail(emailRaw)),
        limit(100)
      )
    : query(collection(db, DAY_CLOSES_COL), orderBy('d', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const items: SalesmanDayClose[] = snap.docs
        .map((dSnap) => {
          const d = dSnap.data();
          return {
            id: dSnap.id,
            d: String(d.d || ''),
            rep: String(d.rep || ''),
            email: String(d.email || ''),
            totalBilled: Number(d.totalBilled) || 0,
            totalReturns: Number(d.totalReturns) || 0,
            cashCollected: Number(d.cashCollected) || 0,
            digitalCollected: Number(d.digitalCollected) || 0,
            chequeCollected: Number(d.chequeCollected) || 0,
            totalExpenses: Number(d.totalExpenses) || 0,
            expectedCash: Number(d.expectedCash) || 0,
            physicalCash: Number(d.physicalCash) || 0,
            physicalCheque: Number(d.physicalCheque) || 0,
            variance: Number(d.variance) || 0,
            note: String(d.note || ''),
            closedAtMs: Number(d.closedAtMs) || 0,
          };
        })
        .sort((a, b) => b.d.localeCompare(a.d));
      onItems(items);
    },
    wrapErr(OperationType.LIST, DAY_CLOSES_COL, onError)
  );
}

export async function saveSalesmanDayCloseInCloud(
  item: Omit<SalesmanDayClose, 'id'>,
  uid: string
): Promise<void> {
  const clean = sanitizeSalesmanDayClosePayload(item);
  if (!isValidEmail(clean.email)) throw new Error('Invalid salesman email.');
  const docId = makeDocId(`eod_${clean.d}`);
  try {
    await setDoc(doc(db, DAY_CLOSES_COL, docId), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${DAY_CLOSES_COL}/${docId}`);
  }
}

// ------------------------------------------------------------------
// Manual Server Sync Probe (for Sync Data Utility)
// ------------------------------------------------------------------
export async function probeServerSync(
  emailRaw?: string
): Promise<{ ok: boolean; latencyMs: number }> {
  const start = Date.now();
  try {
    const emailKey = emailRaw ? normalizeEmail(emailRaw) : '';
    const ref = emailKey
      ? doc(db, 'staff_access', emailKey)
      : doc(db, 'salesman_targets', 'sync_probe');
    await getDocFromServer(ref);
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'permission-denied' || code === 'not-found') {
      // Server responded, so connectivity and sync channel are alive
      return { ok: true, latencyMs: Date.now() - start };
    }
    return {
      ok: typeof navigator !== 'undefined' ? navigator.onLine : false,
      latencyMs: Date.now() - start,
    };
  }
}
