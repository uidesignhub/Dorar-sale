import {
  Unsubscribe,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppNotification,
  BillingInvoice,
  DeliveryAssignment,
  NotificationType,
  PaymentStatus,
  SalesmanLocation,
  SheetId,
  StaffMember,
} from '../types/warehouse';
import { OperationType, db, handleFirestoreError } from './firebase';
import { makeDocId } from './validation';

const ASSIGNMENTS_COLLECTION = 'delivery_assignments';
const NOTIFICATIONS_COLLECTION = 'app_notifications';
const LOCATIONS_COLLECTION = 'salesman_locations';
const INVOICES_COLLECTION = 'billing_invoices';
const ADMIN_ALERT_EMAIL = 'ajidorar@gmail.com';
export const DELIVERY_EDIT_LOCK_MS = 10 * 60 * 1000;

export interface DeliverySettlementInput {
  paidAmt: number;
  transferAmt: number;
  pendingAmt: number;
  invoiceProofData?: string | null;
}

export function getDeliveryEditRemainingMs(
  assignment: Pick<DeliveryAssignment, 'status' | 'settlementSavedAtMs'>,
  nowMs: number = Date.now()
): { canEdit: boolean; remainingMs: number; legacyUnstamped: boolean } {
  if (assignment.status !== 'completed') {
    return { canEdit: false, remainingMs: 0, legacyUnstamped: false };
  }
  if (!assignment.settlementSavedAtMs) {
    return { canEdit: true, remainingMs: DELIVERY_EDIT_LOCK_MS, legacyUnstamped: true };
  }
  const elapsed = Math.max(0, nowMs - assignment.settlementSavedAtMs);
  const remaining = Math.max(0, DELIVERY_EDIT_LOCK_MS - elapsed);
  return {
    canEdit: remaining > 0,
    remainingMs: remaining,
    legacyUnstamped: false,
  };
}

function roundMoney(n: number): number {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(10000000, Math.round(num * 100) / 100);
}

export interface PendingCashItem {
  assignment: DeliveryAssignment;
  pendingAmt: number;
  daysPending: number;
}

/**
 * Returns the remaining pending cash amount for a completed delivery.
 * Strict rule: an item is only paid when actual received (paidAmt + transferAmt)
 * covers the full payable amount. Unrecorded or partially paid completed
 * deliveries remain in Cash Pending until settled in full.
 */
export function getPendingCashAmount(
  a: Pick<
    DeliveryAssignment,
    'status' | 'payable' | 'paidAmt' | 'transferAmt' | 'pendingAmt'
  >
): number {
  if (a.status !== 'completed') return 0;
  const total = Math.max(0, Number(a.payable) || 0);
  const received = Math.max(0, Number(a.paidAmt) || 0) + Math.max(0, Number(a.transferAmt) || 0);
  const calcPending = Math.max(0, Math.round((total - received) * 100) / 100);
  const explicitPending =
    typeof a.pendingAmt === 'number' && a.pendingAmt > 0.01
      ? Math.round(a.pendingAmt * 100) / 100
      : 0;
  return Math.max(calcPending, explicitPending);
}

export function isDeliveryFullyPaid(
  a: Pick<
    DeliveryAssignment,
    'status' | 'payable' | 'paidAmt' | 'transferAmt' | 'pendingAmt'
  >
): boolean {
  if (a.status !== 'completed') return false;
  const total = Math.max(0, Number(a.payable) || 0);
  const received = Math.max(0, Number(a.paidAmt) || 0) + Math.max(0, Number(a.transferAmt) || 0);
  if (getPendingCashAmount(a) > 0.01) return false;
  if (total > 0.01 && received < total - 0.01) return false;
  return true;
}

export type DeliveryReminderReason = 'delivery' | 'cash' | 'invoice';

export interface ActionReminderItem {
  assignment: DeliveryAssignment;
  reasons: DeliveryReminderReason[];
  pendingAmt: number;
  daysPending: number;
  needsDelivery: boolean;
  needsCash: boolean;
  needsInvoice: boolean;
}

export interface ActionReminderSummary {
  items: ActionReminderItem[];
  totalCount: number;
  deliveryPendingCount: number;
  cashPendingCount: number;
  cashPendingTotal: number;
  invoiceMissingCount: number;
  oldestDays: number;
}

/**
 * Classifies every assigned delivery that is NOT fully closed across all 3 requirements:
 * 1) Delivery completed, 2) Full payment received, 3) Invoice photo uploaded.
 * An item remains in reminders until all three are complete.
 */
export function getIncompleteDeliveryReminders(
  assignments: DeliveryAssignment[],
  nowMs: number = Date.now()
): ActionReminderSummary {
  const items: ActionReminderItem[] = [];
  let deliveryPendingCount = 0;
  let cashPendingCount = 0;
  let cashPendingTotal = 0;
  let invoiceMissingCount = 0;
  let oldestDays = 0;

  for (const a of assignments) {
    const needsDelivery = a.status !== 'completed';
    const needsCash = a.status === 'completed' && !isDeliveryFullyPaid(a);
    const pendingAmt = needsCash ? getPendingCashAmount(a) : 0;
    const needsInvoice = a.status === 'completed' && !a.invoiceProofData;

    if (!needsDelivery && !needsCash && !needsInvoice) continue;

    const reasons: DeliveryReminderReason[] = [];
    if (needsDelivery) {
      reasons.push('delivery');
      deliveryPendingCount += 1;
    }
    if (needsCash) {
      reasons.push('cash');
      cashPendingCount += 1;
      cashPendingTotal += pendingAmt;
    }
    if (needsInvoice) {
      reasons.push('invoice');
      invoiceMissingCount += 1;
    }

    const baseMs = needsDelivery
      ? a.startedAtMs || a.assignedAtMs || nowMs
      : a.settlementSavedAtMs || a.completedAtMs || a.assignedAtMs || nowMs;
    const daysPending = Math.max(0, Math.floor((nowMs - baseMs) / (24 * 60 * 60 * 1000)));
    if (daysPending > oldestDays) oldestDays = daysPending;

    items.push({
      assignment: a,
      reasons,
      pendingAmt,
      daysPending,
      needsDelivery,
      needsCash,
      needsInvoice,
    });
  }

  items.sort((x, y) => {
    const rank = (it: ActionReminderItem) => {
      if (it.needsDelivery) return it.assignment.status === 'en_route' ? 0 : 1;
      if (it.needsCash) return 2;
      return 3;
    };
    const rd = rank(x) - rank(y);
    if (rd !== 0) return rd;
    const xm = x.needsDelivery
      ? x.assignment.startedAtMs || x.assignment.assignedAtMs || 0
      : x.assignment.settlementSavedAtMs || x.assignment.completedAtMs || 0;
    const ym = y.needsDelivery
      ? y.assignment.startedAtMs || y.assignment.assignedAtMs || 0
      : y.assignment.settlementSavedAtMs || y.assignment.completedAtMs || 0;
    return xm - ym;
  });

  return {
    items,
    totalCount: items.length,
    deliveryPendingCount,
    cashPendingCount,
    cashPendingTotal: Math.round(cashPendingTotal * 100) / 100,
    invoiceMissingCount,
    oldestDays,
  };
}

export function getPendingCashDeliveries(
  assignments: DeliveryAssignment[],
  nowMs: number = Date.now()
): PendingCashItem[] {
  const list: PendingCashItem[] = [];
  for (const a of assignments) {
    const pendingAmt = getPendingCashAmount(a);
    if (pendingAmt <= 0.01) continue;
    const baseMs = a.settlementSavedAtMs || a.completedAtMs || a.assignedAtMs || nowMs;
    const daysPending = Math.max(0, Math.floor((nowMs - baseMs) / (24 * 60 * 60 * 1000)));
    list.push({ assignment: a, pendingAmt, daysPending });
  }
  list.sort((x, y) => {
    const xm = x.assignment.settlementSavedAtMs || x.assignment.completedAtMs || 0;
    const ym = y.assignment.settlementSavedAtMs || y.assignment.completedAtMs || 0;
    return xm - ym;
  });
  return list;
}

function entryCol(sheet: SheetId): string {
  return sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
}

function normEmail(email?: string): string {
  return (email || '').trim().toLowerCase();
}

export function resolveSalesmanEmail(
  staffList: StaffMember[],
  repName: string
): string | null {
  const cleanRep = (repName || '').trim();
  if (!cleanRep) return null;
  const exact = staffList.find(
    (s) => s.role === 'salesman' && (s.repName || '').trim() === cleanRep
  );
  if (exact) return normEmail(exact.email);
  const ci = staffList.find(
    (s) =>
      s.role === 'salesman' &&
      (s.repName || '').trim().toLowerCase() === cleanRep.toLowerCase()
  );
  if (ci) return normEmail(ci.email);
  return null;
}

export function summarizeInvoiceItems(inv: Pick<BillingInvoice, 'items'>): {
  totalQty: number;
  itemsSummary: string;
} {
  const list = Array.isArray(inv.items) ? inv.items : [];
  let totalQty = 0;
  const parts: string[] = [];
  for (const line of list) {
    const qty = Number(line.qty) || 0;
    totalQty += qty;
    if (parts.length < 4) {
      parts.push(`${line.name} x${qty}`);
    }
  }
  if (list.length > 4) {
    parts.push(`+${list.length - 4} more`);
  }
  return {
    totalQty: Math.round(totalQty * 100) / 100,
    itemsSummary: (parts.join(', ') || 'Items').slice(0, 240),
  };
}

export function subscribeDeliveryAssignments(
  opts: { isAdmin: boolean; email?: string },
  onItems: (items: DeliveryAssignment[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const email = normEmail(opts.email);
  const q = opts.isAdmin
    ? query(collection(db, ASSIGNMENTS_COLLECTION), limit(150))
    : query(
        collection(db, ASSIGNMENTS_COLLECTION),
        where('assignedEmail', '==', email),
        limit(100)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: DeliveryAssignment[] = snap.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          invoiceId: String(d.invoiceId || dSnap.id),
          invoiceNo: String(d.invoiceNo || ''),
          d: String(d.d || ''),
          sheet: d.sheet === 'shop' ? 'shop' : 'warehouse',
          customer: String(d.customer || ''),
          customerPhone: d.customerPhone ? String(d.customerPhone) : undefined,
          rep: String(d.rep || ''),
          assignedEmail: normEmail(String(d.assignedEmail || '')),
          totalQty: Number(d.totalQty) || 0,
          payable: Number(d.payable) || 0,
          itemsSummary: String(d.itemsSummary || ''),
          status:
            d.status === 'completed'
              ? 'completed'
              : d.status === 'en_route'
              ? 'en_route'
              : 'assigned',
          gpsEnabled: typeof d.gpsEnabled === 'boolean' ? d.gpsEnabled : true,
          assignedAtMs: Number(d.assignedAtMs) || 0,
          startedAtMs: typeof d.startedAtMs === 'number' ? d.startedAtMs : undefined,
          completedAtMs: typeof d.completedAtMs === 'number' ? d.completedAtMs : undefined,
          completionNote: d.completionNote ? String(d.completionNote) : undefined,
          completedLat: typeof d.completedLat === 'number' ? d.completedLat : undefined,
          completedLng: typeof d.completedLng === 'number' ? d.completedLng : undefined,
          paidAmt: typeof d.paidAmt === 'number' ? d.paidAmt : undefined,
          transferAmt: typeof d.transferAmt === 'number' ? d.transferAmt : undefined,
          pendingAmt: typeof d.pendingAmt === 'number' ? d.pendingAmt : undefined,
          invoiceProofData:
            typeof d.invoiceProofData === 'string' && d.invoiceProofData.startsWith('data:image/')
              ? d.invoiceProofData
              : undefined,
          settlementSavedAtMs:
            typeof d.settlementSavedAt?.toMillis === 'function'
              ? d.settlementSavedAt.toMillis()
              : undefined,
          adminApproved: d.adminApproved === true,
          adminApprovedAtMs:
            typeof d.adminApprovedAt?.toMillis === 'function'
              ? d.adminApprovedAt.toMillis()
              : undefined,
          adminApprovedBy: d.adminApprovedBy ? normEmail(String(d.adminApprovedBy)) : undefined,
        };
      });
      const rank = (s: DeliveryAssignment['status']) =>
        s === 'en_route' ? 0 : s === 'assigned' ? 1 : 2;
      list.sort((a, b) => {
        const rd = rank(a.status) - rank(b.status);
        if (rd !== 0) return rd;
        return (b.startedAtMs || b.assignedAtMs || 0) - (a.startedAtMs || a.assignedAtMs || 0);
      });
      onItems(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, ASSIGNMENTS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeAppNotifications(
  opts: { isAdmin: boolean; email?: string },
  onItems: (items: AppNotification[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const email = normEmail(opts.email);
  const q = opts.isAdmin
    ? query(collection(db, NOTIFICATIONS_COLLECTION), limit(50))
    : query(
        collection(db, NOTIFICATIONS_COLLECTION),
        where('targetEmail', '==', email),
        limit(40)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: AppNotification[] = snap.docs
        .map((dSnap) => {
          const d = dSnap.data();
          const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          return {
            id: dSnap.id,
            targetRole: d.targetRole === 'admin' ? ('admin' as const) : ('salesman' as const),
            targetEmail: normEmail(String(d.targetEmail || '')),
            title: String(d.title || ''),
            message: String(d.message || ''),
            type: (d.type || 'invoice_assigned') as NotificationType,
            refId: String(d.refId || ''),
            read: Boolean(d.read),
            createdAtMs: ts || Date.now(),
          };
        })
        // Keep Admin inbox focused on Admin alerts (still allows Admin to inspect if needed)
        .filter((n) => (opts.isAdmin ? n.targetRole === 'admin' : true));
      list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onItems(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, NOTIFICATIONS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeSalesmanLocations(
  opts: { isAdmin: boolean; email?: string },
  onItems: (items: SalesmanLocation[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const email = normEmail(opts.email);
  const q = opts.isAdmin
    ? query(collection(db, LOCATIONS_COLLECTION), limit(100))
    : query(
        collection(db, LOCATIONS_COLLECTION),
        where('email', '==', email),
        limit(10)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: SalesmanLocation[] = snap.docs.map((dSnap) => {
        const d = dSnap.data();
        const ts = typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : 0;
        return {
          id: dSnap.id,
          email: normEmail(String(d.email || dSnap.id)),
          rep: String(d.rep || ''),
          name: String(d.name || d.rep || ''),
          lat: Number(d.lat) || 0,
          lng: Number(d.lng) || 0,
          accuracy: Number(d.accuracy) || 0,
          note: String(d.note || ''),
          status:
            d.status === 'delivery_complete'
              ? 'delivery_complete'
              : d.status === 'en_route'
              ? 'en_route'
              : 'active',
          updatedAtMs: ts || undefined,
        };
      });
      list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onItems(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, LOCATIONS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function syncAssignmentForInvoice(params: {
  invoiceId: string;
  invoice: Omit<BillingInvoice, 'id' | 'createdAtMs'>;
  assignedEmail: string;
  prevEmail?: string | null;
  uid: string;
  isReassign?: boolean;
}): Promise<void> {
  const { invoiceId, invoice, uid, isReassign } = params;
  const email = normEmail(params.assignedEmail);
  if (!email) return;

  const { totalQty, itemsSummary } = summarizeInvoiceItems(invoice);
  const assignRef = doc(db, ASSIGNMENTS_COLLECTION, invoiceId);
  const existingSnap = await getDoc(assignRef);
  const batch = writeBatch(db);
  const nowMs = Date.now();

  const payload = {
    invoiceNo: invoice.invoiceNo.slice(0, 40),
    d: invoice.d,
    sheet: invoice.sheet,
    customer: invoice.customer.slice(0, 160),
    ...(invoice.customerPhone?.trim()
      ? { customerPhone: invoice.customerPhone.trim().slice(0, 40) }
      : {}),
    rep: invoice.rep.slice(0, 80),
    assignedEmail: email,
    totalQty,
    payable: Math.max(0, Math.round(invoice.payable * 100) / 100),
    itemsSummary,
    status: 'assigned' as const,
    assignedAtMs: nowMs,
  };

  if (existingSnap.exists()) {
    const prev = existingSnap.data();
    const keepCompleted =
      !isReassign && prev.assignedEmail === email && prev.status === 'completed';
    const keepGps = typeof prev.gpsEnabled === 'boolean' ? prev.gpsEnabled : true;
    batch.update(assignRef, {
      ...payload,
      gpsEnabled: keepGps,
      status: keepCompleted ? 'completed' : 'assigned',
      assignedAtMs: keepCompleted ? prev.assignedAtMs || nowMs : nowMs,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(assignRef, {
      invoiceId,
      ...payload,
      gpsEnabled: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const prevEmailNorm = normEmail(params.prevEmail || '');
  const shouldNotifyNew = !existingSnap.exists() || isReassign || prevEmailNorm !== email;

  if (shouldNotifyNew) {
    const notifId = makeDocId('ntf');
    const notifType: NotificationType = isReassign
      ? 'invoice_reassigned'
      : 'invoice_assigned';
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      targetRole: 'salesman',
      targetEmail: email,
      title: isReassign
        ? `Invoice Reassigned: ${invoice.invoiceNo}`
        : `New Invoice Assigned: ${invoice.invoiceNo}`,
      message: `${invoice.customer} · ${totalQty} pcs · SAR ${invoice.payable.toFixed(2)}`.slice(
        0,
        260
      ),
      type: notifType,
      refId: invoiceId,
      read: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (isReassign && prevEmailNorm && prevEmailNorm !== email) {
    const prevNotifId = makeDocId('ntf');
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, prevNotifId), {
      targetRole: 'salesman',
      targetEmail: prevEmailNorm,
      title: `Invoice Moved: ${invoice.invoiceNo}`,
      message: `${invoice.customer} was reassigned to ${invoice.rep}.`.slice(0, 260),
      type: 'invoice_reassigned',
      refId: invoiceId,
      read: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${ASSIGNMENTS_COLLECTION}/${invoiceId}`);
  }
}

export async function reassignInvoiceSalesmanInCloud(params: {
  invoice: BillingInvoice;
  nextRep: string;
  nextEmail: string | null;
  prevEmail?: string | null;
  uid: string;
}): Promise<void> {
  const { invoice, nextRep, nextEmail, prevEmail, uid } = params;
  if (!invoice.id) return;
  const cleanRep = nextRep.trim().slice(0, 80);

  const batch = writeBatch(db);
  batch.update(doc(db, INVOICES_COLLECTION, invoice.id), {
    rep: cleanRep,
    updatedAt: serverTimestamp(),
  });
  if (invoice.entryId) {
    batch.update(doc(db, entryCol(invoice.sheet), invoice.entryId), {
      rep: cleanRep,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${INVOICES_COLLECTION}/${invoice.id}`);
  }

  if (nextEmail) {
    await syncAssignmentForInvoice({
      invoiceId: invoice.id,
      invoice: { ...invoice, rep: cleanRep },
      assignedEmail: nextEmail,
      prevEmail,
      uid,
      isReassign: true,
    });
  }
}

export async function setAssignmentGpsEnabledInCloud(
  assignmentId: string,
  enabled: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, ASSIGNMENTS_COLLECTION, assignmentId), {
      gpsEnabled: enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ASSIGNMENTS_COLLECTION}/${assignmentId}`);
  }
}

export async function startDeliveryInCloud(params: {
  assignment: DeliveryAssignment;
  coords?: { lat: number; lng: number; accuracy?: number } | null;
  uid: string;
  salesmanName: string;
}): Promise<void> {
  const { assignment, coords, uid, salesmanName } = params;
  const assignId = assignment.id || assignment.invoiceId;
  const nowMs = Date.now();
  const hasValidCoords =
    Boolean(coords) &&
    Number.isFinite(coords!.lat) &&
    Number.isFinite(coords!.lng) &&
    coords!.lat >= -90 &&
    coords!.lat <= 90 &&
    coords!.lng >= -180 &&
    coords!.lng <= 180;

  try {
    await updateDoc(doc(db, ASSIGNMENTS_COLLECTION, assignId), {
      status: 'en_route',
      startedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });

    const notifId = makeDocId('ntf');
    const locSuffix = hasValidCoords
      ? ` · GPS ${coords!.lat.toFixed(4)}, ${coords!.lng.toFixed(4)}`
      : '';
    await setDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      targetRole: 'admin',
      targetEmail: ADMIN_ALERT_EMAIL,
      title: `On the Way: ${assignment.invoiceNo}`,
      message: `${salesmanName || assignment.rep} started delivering to ${assignment.customer}${locSuffix}`.slice(
        0,
        260
      ),
      type: 'delivery_started',
      refId: assignId,
      read: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (hasValidCoords && assignment.assignedEmail) {
      await updateSalesmanLocationInCloud({
        email: assignment.assignedEmail,
        rep: assignment.rep,
        name: salesmanName || assignment.rep,
        lat: coords!.lat,
        lng: coords!.lng,
        accuracy: coords!.accuracy ?? 0,
        note: `On the way: ${assignment.invoiceNo} (${assignment.customer})`.slice(0, 200),
        status: 'en_route',
        uid,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ASSIGNMENTS_COLLECTION}/${assignId}`);
  }
}

export async function completeDeliveryInCloud(params: {
  assignment: DeliveryAssignment;
  note: string;
  coords?: { lat: number; lng: number; accuracy?: number } | null;
  settlement?: DeliverySettlementInput;
  uid: string;
  salesmanName: string;
}): Promise<void> {
  const { assignment, note, coords, settlement, uid, salesmanName } = params;
  const assignId = assignment.id || assignment.invoiceId;
  const cleanNote = note.trim().slice(0, 240);
  const nowMs = Date.now();
  const hasValidCoords =
    Boolean(coords) &&
    Number.isFinite(coords!.lat) &&
    Number.isFinite(coords!.lng) &&
    coords!.lat >= -90 &&
    coords!.lat <= 90 &&
    coords!.lng >= -180 &&
    coords!.lng <= 180;

  const paidAmt = settlement ? roundMoney(settlement.paidAmt) : 0;
  const transferAmt = settlement ? roundMoney(settlement.transferAmt) : 0;
  const pendingAmt = settlement
    ? roundMoney(settlement.pendingAmt)
    : roundMoney(assignment.payable);
  const proofData =
    settlement?.invoiceProofData &&
    settlement.invoiceProofData.startsWith('data:image/') &&
    settlement.invoiceProofData.length <= 45000
      ? settlement.invoiceProofData
      : '';

  const updateFields: Record<string, unknown> = {
    status: 'completed',
    completedAtMs: nowMs,
    completionNote: cleanNote,
    paidAmt,
    transferAmt,
    pendingAmt,
    settlementSavedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (proofData) {
    updateFields.invoiceProofData = proofData;
  }
  if (hasValidCoords) {
    updateFields.completedLat = Number(coords!.lat.toFixed(6));
    updateFields.completedLng = Number(coords!.lng.toFixed(6));
  }

  try {
    await updateDoc(doc(db, ASSIGNMENTS_COLLECTION, assignId), updateFields);

    const notifId = makeDocId('ntf');
    const paySummary = `Paid ${paidAmt.toFixed(2)} · Tr ${transferAmt.toFixed(2)} · Pend ${pendingAmt.toFixed(2)}`;
    const locSuffix = hasValidCoords
      ? ` · GPS ${coords!.lat.toFixed(4)}, ${coords!.lng.toFixed(4)}`
      : '';
    const noteSuffix = cleanNote ? ` · "${cleanNote}"` : '';
    await setDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      targetRole: 'admin',
      targetEmail: ADMIN_ALERT_EMAIL,
      title: `Delivery Completed: ${assignment.invoiceNo}`,
      message: `${salesmanName || assignment.rep} completed ${assignment.customer} · ${paySummary}${locSuffix}${noteSuffix}`.slice(
        0,
        260
      ),
      type: 'delivery_completed',
      refId: assignId,
      read: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (hasValidCoords && assignment.assignedEmail) {
      await updateSalesmanLocationInCloud({
        email: assignment.assignedEmail,
        rep: assignment.rep,
        name: salesmanName || assignment.rep,
        lat: coords!.lat,
        lng: coords!.lng,
        accuracy: coords!.accuracy ?? 0,
        note: `Delivered ${assignment.invoiceNo} (${assignment.customer})`.slice(0, 200),
        status: 'delivery_complete',
        uid,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ASSIGNMENTS_COLLECTION}/${assignId}`);
  }
}

export async function updateDeliverySettlementInCloud(params: {
  assignment: DeliveryAssignment;
  note: string;
  settlement: DeliverySettlementInput;
}): Promise<void> {
  const { assignment, note, settlement } = params;
  const assignId = assignment.id || assignment.invoiceId;
  const cleanNote = note.trim().slice(0, 240);
  const paidAmt = roundMoney(settlement.paidAmt);
  const transferAmt = roundMoney(settlement.transferAmt);
  const pendingAmt = roundMoney(settlement.pendingAmt);

  const updateFields: Record<string, unknown> = {
    completionNote: cleanNote,
    paidAmt,
    transferAmt,
    pendingAmt,
    updatedAt: serverTimestamp(),
  };

  if (settlement.invoiceProofData === null) {
    if (assignment.invoiceProofData) {
      updateFields.invoiceProofData = deleteField();
    }
  } else if (
    typeof settlement.invoiceProofData === 'string' &&
    settlement.invoiceProofData.startsWith('data:image/') &&
    settlement.invoiceProofData.length <= 45000
  ) {
    updateFields.invoiceProofData = settlement.invoiceProofData;
  }

  // Only stamp settlementSavedAt for legacy completed records that never had one.
  // Once stamped, Firestore rules forbid changing it so the 10-min lock cannot be reset.
  if (!assignment.settlementSavedAtMs) {
    updateFields.settlementSavedAt = serverTimestamp();
  }

  try {
    await updateDoc(doc(db, ASSIGNMENTS_COLLECTION, assignId), updateFields);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ASSIGNMENTS_COLLECTION}/${assignId}`);
  }
}

export async function approveDeliveryAssignmentInCloud(params: {
  assignment: DeliveryAssignment;
  adminEmail: string;
  uid: string;
}): Promise<void> {
  const { assignment, adminEmail, uid } = params;
  const assignId = assignment.id || assignment.invoiceId;
  const cleanAdminEmail = normEmail(adminEmail);
  const isPaid = isDeliveryFullyPaid(assignment);
  const pendingAmt = getPendingCashAmount(assignment);

  const batch = writeBatch(db);
  const updateData: Record<string, unknown> = {
    adminApproved: true,
    adminApprovedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanAdminEmail) {
    updateData.adminApprovedBy = cleanAdminEmail;
  }
  batch.update(doc(db, ASSIGNMENTS_COLLECTION, assignId), updateData);

  const salesmanEmail = normEmail(assignment.assignedEmail);
  if (salesmanEmail) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      targetRole: 'salesman',
      targetEmail: salesmanEmail,
      title: `Approved: ${assignment.invoiceNo}`,
      message: isPaid
        ? `${assignment.customer} · Approved by Admin and moved to Paid.`.slice(0, 260)
        : `${assignment.customer} · Approved by Admin (Pending SAR ${pendingAmt.toFixed(2)}).`.slice(
            0,
            260
          ),
      type: 'delivery_completed',
      refId: assignId,
      read: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ASSIGNMENTS_COLLECTION}/${assignId}`);
  }
}

export async function settleDeliveryPendingCashInCloud(params: {
  assignment: DeliveryAssignment;
  mode: 'cash' | 'transfer';
  uid: string;
  adminEmail?: string;
}): Promise<void> {
  const { assignment, mode, uid, adminEmail } = params;
  const assignId = assignment.id || assignment.invoiceId;
  const pendingAmt = getPendingCashAmount(assignment);
  if (pendingAmt <= 0.01) return;

  const prevPaid = roundMoney(assignment.paidAmt || 0);
  const prevTransfer = roundMoney(assignment.transferAmt || 0);
  const nextPaid = mode === 'cash' ? roundMoney(prevPaid + pendingAmt) : prevPaid;
  const nextTransfer = mode === 'transfer' ? roundMoney(prevTransfer + pendingAmt) : prevTransfer;
  const cleanAdminEmail = normEmail(adminEmail);

  const updateFields: Record<string, unknown> = {
    paidAmt: nextPaid,
    transferAmt: nextTransfer,
    pendingAmt: 0,
    adminApproved: true,
    adminApprovedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanAdminEmail) {
    updateFields.adminApprovedBy = cleanAdminEmail;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, ASSIGNMENTS_COLLECTION, assignId), updateFields);

  const salesmanEmail = normEmail(assignment.assignedEmail);
  if (salesmanEmail) {
    const notifId = makeDocId('ntf');
    const modeLabel = mode === 'transfer' ? 'Bank Transfer' : 'Cash Paid';
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      targetRole: 'salesman',
      targetEmail: salesmanEmail,
      title: `Cash Cleared: ${assignment.invoiceNo}`,
      message: `${assignment.customer} · SAR ${pendingAmt.toFixed(2)} marked ${modeLabel} by Admin.`.slice(
        0,
        260
      ),
      type: 'delivery_completed',
      refId: assignId,
      read: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ASSIGNMENTS_COLLECTION}/${assignId}`);
  }
}

export async function uploadDeliveryInvoiceProofInCloud(params: {
  assignment: DeliveryAssignment;
  invoiceProofData: string;
  uid: string;
}): Promise<void> {
  const { assignment, invoiceProofData, uid } = params;
  const assignId = assignment.id || assignment.invoiceId;
  if (
    !invoiceProofData ||
    !invoiceProofData.startsWith('data:image/') ||
    invoiceProofData.length > 45000
  ) {
    throw new Error('Invalid or oversized invoice image.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, ASSIGNMENTS_COLLECTION, assignId), {
    invoiceProofData,
    updatedAt: serverTimestamp(),
  });

  const salesmanEmail = normEmail(assignment.assignedEmail);
  if (salesmanEmail) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      targetRole: 'salesman',
      targetEmail: salesmanEmail,
      title: `Invoice Uploaded: ${assignment.invoiceNo}`,
      message: `${assignment.customer} · Signed invoice photo uploaded by Admin.`.slice(0, 260),
      type: 'delivery_completed',
      refId: assignId,
      read: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ASSIGNMENTS_COLLECTION}/${assignId}`);
  }
}

export async function updateSalesmanLocationInCloud(params: {
  email: string;
  rep: string;
  name: string;
  lat: number;
  lng: number;
  accuracy: number;
  note?: string;
  status?: 'active' | 'en_route' | 'delivery_complete';
  uid: string;
  notifyAdmin?: boolean;
}): Promise<void> {
  const emailKey = normEmail(params.email);
  if (!emailKey) return;
  const lat = Math.max(-90, Math.min(90, Number(params.lat.toFixed(6))));
  const lng = Math.max(-180, Math.min(180, Number(params.lng.toFixed(6))));
  const accuracy = Math.max(0, Math.min(50000, Math.round(params.accuracy || 0)));
  const locRef = doc(db, LOCATIONS_COLLECTION, emailKey);

  try {
    const snap = await getDoc(locRef);
    const payload = {
      rep: (params.rep || '').trim().slice(0, 80),
      name: (params.name || params.rep || '').trim().slice(0, 80),
      lat,
      lng,
      accuracy,
      note: (params.note || '').trim().slice(0, 200),
      status:
        params.status === 'delivery_complete'
          ? 'delivery_complete'
          : params.status === 'en_route'
          ? 'en_route'
          : 'active',
      updatedBy: params.uid,
    };

    if (snap.exists()) {
      await updateDoc(locRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(locRef, {
        email: emailKey,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (params.notifyAdmin) {
      const notifId = makeDocId('ntf');
      await setDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
        targetRole: 'admin',
        targetEmail: ADMIN_ALERT_EMAIL,
        title: `Location Updated: ${payload.name}`,
        message: `${payload.rep || payload.name} checked in at ${lat.toFixed(4)}, ${lng.toFixed(4)}`.slice(
          0,
          260
        ),
        type: 'location_updated',
        refId: emailKey,
        read: false,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${LOCATIONS_COLLECTION}/${emailKey}`);
  }
}

export async function deleteDeliveryAssignmentInCloud(invoiceId: string): Promise<void> {
  if (!invoiceId) return;
  try {
    await deleteDoc(doc(db, ASSIGNMENTS_COLLECTION, invoiceId));
  } catch {
    // Non-fatal if invoice had no assignment doc
  }
}

export async function markNotificationReadInCloud(id: string): Promise<void> {
  if (!id) return;
  try {
    await updateDoc(doc(db, NOTIFICATIONS_COLLECTION, id), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${NOTIFICATIONS_COLLECTION}/${id}`);
  }
}

export async function markAllNotificationsReadInCloud(
  items: AppNotification[]
): Promise<void> {
  const unread = items.filter((n) => !n.read && n.id).slice(0, 50);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  for (const n of unread) {
    batch.update(doc(db, NOTIFICATIONS_COLLECTION, n.id!), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, NOTIFICATIONS_COLLECTION);
  }
}

export async function deleteNotificationInCloud(id: string): Promise<void> {
  if (!id) return;
  try {
    await deleteDoc(doc(db, NOTIFICATIONS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${NOTIFICATIONS_COLLECTION}/${id}`);
  }
}

export function canUseBrowserNotifications(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!canUseBrowserNotifications()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showBrowserNotification(title: string, body: string): void {
  if (!canUseBrowserNotifications()) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
    });
  } catch {
    // Ignore in restricted iframes / browsers requiring ServiceWorkerRegistration.showNotification
  }
}

export function getCurrentCoords(
  timeoutMs = 10000
): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS location is not supported on this device.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy || 0,
        });
      },
      (err) => {
        reject(new Error(err.message || 'Location permission denied.'));
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15000 }
    );
  });
}

export function formatRelativeTime(ms?: number): string {
  if (!ms) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

/**
 * Syncs an Admin payment status change from a Sale Entry (`entries` / `shop_entries`)
 * across its linked `billing_invoices` and `delivery_assignments` documents so every
 * page (All Sales, Cash Pending, To Approve, Billing, Salesman My Invoices, Deliveries)
 * moves cleanly between Paid and Pending in real time.
 */
export async function syncPaymentFromEntryInCloud(params: {
  payStatus: PaymentStatus;
  paidAmt: number;
  entryTotalAmt: number;
  linkedInvoice?: BillingInvoice | null;
  linkedAssignment?: DeliveryAssignment | null;
  adminEmail?: string;
}): Promise<void> {
  const {
    payStatus,
    paidAmt,
    entryTotalAmt,
    linkedInvoice,
    linkedAssignment,
    adminEmail,
  } = params;
  if (!linkedInvoice?.id && !linkedAssignment) return;

  const cleanAdminEmail = normEmail(adminEmail);
  const payable = roundMoney(
    linkedInvoice?.payable || linkedAssignment?.payable || entryTotalAmt || 0
  );
  const clampedPaid =
    payStatus === 'pending'
      ? 0
      : roundMoney(
          Math.max(0, payable > 0 ? Math.min(paidAmt || payable, payable) : paidAmt)
        );
  const cashAmt = payStatus === 'cash' ? clampedPaid : 0;
  const bankAmt = payStatus === 'transfer' ? clampedPaid : 0;
  const pendingAmt =
    payStatus === 'pending'
      ? payable
      : roundMoney(Math.max(0, payable - clampedPaid));

  const batch = writeBatch(db);
  let hasWrites = false;

  if (linkedInvoice?.id) {
    batch.update(doc(db, INVOICES_COLLECTION, linkedInvoice.id), {
      cashAmt,
      bankAmt,
      creditAmt: pendingAmt,
      updatedAt: serverTimestamp(),
    });
    hasWrites = true;
  }

  if (linkedAssignment) {
    const assignId = linkedAssignment.id || linkedAssignment.invoiceId;
    if (assignId) {
      const assignUpdate: Record<string, unknown> = {
        paidAmt: cashAmt,
        transferAmt: bankAmt,
        pendingAmt,
        updatedAt: serverTimestamp(),
      };
      if (linkedAssignment.status === 'completed') {
        assignUpdate.adminApproved = true;
        assignUpdate.adminApprovedAt = serverTimestamp();
        if (cleanAdminEmail) {
          assignUpdate.adminApprovedBy = cleanAdminEmail;
        }
      }
      batch.update(doc(db, ASSIGNMENTS_COLLECTION, assignId), assignUpdate);
      hasWrites = true;
    }
  }

  if (!hasWrites) return;
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      linkedAssignment
        ? `${ASSIGNMENTS_COLLECTION}/${linkedAssignment.id || linkedAssignment.invoiceId}`
        : `${INVOICES_COLLECTION}/${linkedInvoice?.id}`
    );
  }
}

/**
 * Syncs a DeliveryAssignment payment/approval update back to its linked
 * `billing_invoices` and `entries`/`shop_entries` documents so Admin All Sales,
 * Hero Cash/Transfer totals, Cash Pending, Ledgers, and Billing stay identical.
 */
export async function syncInvoiceAndEntryFromAssignmentInCloud(params: {
  assignment: DeliveryAssignment;
  linkedInvoice?: BillingInvoice | null;
  paidCash: number;
  paidTransfer: number;
  pendingAmt: number;
}): Promise<{ payStatus: PaymentStatus; paidAmt: number } | null> {
  const { assignment, linkedInvoice, paidCash, paidTransfer, pendingAmt } = params;
  const cashVal = roundMoney(Math.max(0, paidCash));
  const transferVal = roundMoney(Math.max(0, paidTransfer));
  const pendVal = roundMoney(Math.max(0, pendingAmt));
  const totalPaid = roundMoney(cashVal + transferVal);
  const nextPayStatus: PaymentStatus =
    totalPaid <= 0.01 ? 'pending' : transferVal > cashVal ? 'transfer' : 'cash';

  const batch = writeBatch(db);
  let hasWrites = false;

  if (linkedInvoice?.id) {
    batch.update(doc(db, INVOICES_COLLECTION, linkedInvoice.id), {
      cashAmt: cashVal,
      bankAmt: transferVal,
      creditAmt: pendVal,
      updatedAt: serverTimestamp(),
    });
    hasWrites = true;
  }

  const targetEntryId = linkedInvoice?.entryId;
  const targetSheet: SheetId = linkedInvoice?.sheet || assignment.sheet;
  if (targetEntryId) {
    batch.update(doc(db, entryCol(targetSheet), targetEntryId), {
      payStatus: nextPayStatus,
      paidAmt: totalPaid,
      updatedAt: serverTimestamp(),
    });
    hasWrites = true;
  }

  if (!hasWrites) return null;
  try {
    await batch.commit();
    return { payStatus: nextPayStatus, paidAmt: totalPaid };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      targetEntryId
        ? `${entryCol(targetSheet)}/${targetEntryId}`
        : `${INVOICES_COLLECTION}/${linkedInvoice?.id}`
    );
    return null;
  }
}

