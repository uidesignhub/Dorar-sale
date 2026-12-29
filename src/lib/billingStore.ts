import {
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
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
  BillingCustomer,
  BillingInvoice,
  PaymentStatus,
  SheetId,
} from '../types/warehouse';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  makeDocId,
  sanitizeBillingCustomerPayload,
  sanitizeBillingInvoicePayload,
  sanitizeEntryPayload,
} from './validation';

const INVOICES_COLLECTION = 'billing_invoices';
const CUSTOMERS_COLLECTION = 'billing_customers';

function entryCol(sheet: SheetId): string {
  return sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
}

export function subscribeBillingInvoices(
  onInvoices: (items: BillingInvoice[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, INVOICES_COLLECTION),
    orderBy('d', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: BillingInvoice[] = snap.docs.map((dSnap) => {
        const d = dSnap.data();
        const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
        return {
          id: dSnap.id,
          invoiceNo: String(d.invoiceNo || ''),
          d: String(d.d || ''),
          company: String(d.company || 'DORAR DAMMAM TRADING EST'),
          sheet: d.sheet === 'shop' ? 'shop' : 'warehouse',
          customer: String(d.customer || ''),
          customerPhone: String(d.customerPhone || ''),
          customerVatNo: String(d.customerVatNo || ''),
          rep: String(d.rep || ''),
          reference: String(d.reference || ''),
          bankDetails: String(d.bankDetails || ''),
          ourRefNo: String(d.ourRefNo || ''),
          poRefNo: String(d.poRefNo || ''),
          poDate: String(d.poDate || ''),
          deliveryNoteNo: String(d.deliveryNoteNo || ''),
          deliveryNoteDate: String(d.deliveryNoteDate || ''),
          items: Array.isArray(d.items) ? d.items : [],
          totalAmount: Number(d.totalAmount) || 0,
          offer: Number(d.offer) || 0,
          discountIncVat: Number(d.discountIncVat) || 0,
          vatPercent: Number(d.vatPercent) ?? 15,
          vatAmount: Number(d.vatAmount) || 0,
          netAmount: Number(d.netAmount) || 0,
          roundOff: Number(d.roundOff) || 0,
          payable: Number(d.payable) || 0,
          cashAmt: Number(d.cashAmt) || 0,
          bankAmt: Number(d.bankAmt) || 0,
          creditAmt: Number(d.creditAmt) || 0,
          tenderedCash: Number(d.tenderedCash) || 0,
          changeAmt: Number(d.changeAmt) || 0,
          notes: String(d.notes || ''),
          entryId: String(d.entryId || dSnap.id),
          createdAtMs: ts || undefined,
        };
      });
      list.sort((a, b) => {
        const dc = b.d.localeCompare(a.d);
        if (dc !== 0) return dc;
        return (b.createdAtMs || 0) - (a.createdAtMs || 0);
      });
      onInvoices(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, INVOICES_COLLECTION);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeBillingCustomers(
  onCustomers: (items: BillingCustomer[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, CUSTOMERS_COLLECTION),
    orderBy('name', 'asc'),
    limit(250)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: BillingCustomer[] = snap.docs.map((dSnap) => {
        const d = dSnap.data();
        const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
        return {
          id: dSnap.id,
          name: String(d.name || ''),
          phone: String(d.phone || ''),
          vatNo: String(d.vatNo || ''),
          address: String(d.address || ''),
          ...(typeof d.area === 'string' && d.area ? { area: d.area } : {}),
          ...(typeof d.beatDay === 'string' && d.beatDay ? { beatDay: d.beatDay } : {}),
          ...(typeof d.beatOrder === 'number' ? { beatOrder: d.beatOrder } : {}),
          ...(typeof d.creditLimit === 'number' ? { creditLimit: d.creditLimit } : {}),
          ...(typeof d.lat === 'number' && typeof d.lng === 'number'
            ? { lat: d.lat, lng: d.lng }
            : {}),
          ...(typeof d.assignedRep === 'string' && d.assignedRep
            ? { assignedRep: d.assignedRep }
            : {}),
          createdAtMs: ts || undefined,
        };
      });
      onCustomers(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, CUSTOMERS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function addBillingCustomerInCloud(
  customer: Omit<BillingCustomer, 'id' | 'createdAtMs'>,
  uid: string
): Promise<BillingCustomer> {
  const id = makeDocId('cust');
  const clean = sanitizeBillingCustomerPayload(customer);
  const path = `${CUSTOMERS_COLLECTION}/${id}`;
  try {
    await setDoc(doc(db, CUSTOMERS_COLLECTION, id), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBillingCustomerInCloud(
  existing: BillingCustomer,
  patch: Partial<Omit<BillingCustomer, 'id' | 'createdAtMs'>>
): Promise<BillingCustomer> {
  if (!existing.id) {
    throw new Error('Cannot update customer without id');
  }
  const customerId = existing.id;
  const merged: Omit<BillingCustomer, 'id' | 'createdAtMs'> = {
    name: patch.name ?? existing.name,
    phone: patch.phone ?? existing.phone,
    vatNo: patch.vatNo ?? existing.vatNo,
    address: patch.address ?? existing.address,
    ...(patch.area !== undefined ? { area: patch.area } : existing.area ? { area: existing.area } : {}),
    ...(patch.beatDay !== undefined
      ? { beatDay: patch.beatDay }
      : existing.beatDay
      ? { beatDay: existing.beatDay }
      : {}),
    ...(patch.beatOrder !== undefined
      ? { beatOrder: patch.beatOrder }
      : typeof existing.beatOrder === 'number'
      ? { beatOrder: existing.beatOrder }
      : {}),
    ...(patch.creditLimit !== undefined
      ? { creditLimit: patch.creditLimit }
      : typeof existing.creditLimit === 'number'
      ? { creditLimit: existing.creditLimit }
      : {}),
    ...(typeof patch.lat === 'number' && typeof patch.lng === 'number'
      ? { lat: patch.lat, lng: patch.lng }
      : typeof existing.lat === 'number' && typeof existing.lng === 'number'
      ? { lat: existing.lat, lng: existing.lng }
      : {}),
    ...(patch.assignedRep !== undefined
      ? { assignedRep: patch.assignedRep }
      : existing.assignedRep
      ? { assignedRep: existing.assignedRep }
      : {}),
  };
  const clean = sanitizeBillingCustomerPayload(merged);
  const path = `${CUSTOMERS_COLLECTION}/${customerId}`;
  try {
    await updateDoc(doc(db, CUSTOMERS_COLLECTION, customerId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: customerId, createdAtMs: existing.createdAtMs, ...clean };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBillingCustomerInCloud(id: string): Promise<void> {
  const path = `${CUSTOMERS_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, CUSTOMERS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function buildLinkedEntryFromInvoice(inv: ReturnType<typeof sanitizeBillingInvoicePayload>) {
  const q: Record<string, number> = {};
  for (const line of inv.items) {
    const k = String(line.productIdx);
    const stockQty = Math.round(line.qty * (line.unitFactor || 1) * 100) / 100;
    if (stockQty > 0) {
      q[k] = Math.round(((q[k] || 0) + stockQty) * 100) / 100;
    }
  }
  const received = Math.round((inv.cashAmt + inv.bankAmt) * 100) / 100;
  let payStatus: PaymentStatus = 'pending';
  if (received > 0) {
    payStatus = inv.bankAmt > inv.cashAmt ? 'transfer' : 'cash';
  }
  const parts = [inv.invoiceNo];
  if (inv.cashAmt > 0) parts.push(`Cash ${inv.cashAmt.toFixed(2)}`);
  if (inv.bankAmt > 0) parts.push(`Bank ${inv.bankAmt.toFixed(2)}`);
  if (inv.creditAmt > 0) parts.push(`Credit ${inv.creditAmt.toFixed(2)}`);
  const payNote = parts.join(' · ').slice(0, 200);

  return sanitizeEntryPayload({
    t: 'sale',
    d: inv.d,
    rep: inv.rep,
    cl: inv.customer,
    q,
    amt: inv.payable,
    payStatus,
    paidAmt: payStatus === 'pending' ? 0 : Math.min(inv.payable, received),
    payNote,
  });
}

/**
 * Atomically saves a Billing Invoice AND syncs its linked Stock Sale Entry
 * into warehouse_entries or shop_entries so Stock, Dashboard, and Salesmen Daily stay in sync.
 */
export async function saveBillingInvoiceInCloud(
  raw: Omit<BillingInvoice, 'id' | 'createdAtMs'>,
  uid: string,
  options?: { existingId?: string; prevSheet?: SheetId; existingEntryId?: string }
): Promise<{ id: string; entryId: string; invoiceNo: string }> {
  const isEdit = Boolean(options?.existingId);
  const invId = options?.existingId || makeDocId('inv');
  const entryId = options?.existingEntryId || invId;
  const clean = sanitizeBillingInvoicePayload({ ...raw, entryId });
  const entryPayload = buildLinkedEntryFromInvoice(clean);

  const batch = writeBatch(db);
  const invRef = doc(db, INVOICES_COLLECTION, invId);

  if (isEdit) {
    batch.update(invRef, {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(invRef, {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const targetCol = entryCol(clean.sheet);
  const entryRef = doc(db, targetCol, entryId);
  if (isEdit && options?.prevSheet && options.prevSheet !== clean.sheet) {
    batch.delete(doc(db, entryCol(options.prevSheet), entryId));
    batch.set(entryRef, {
      ...entryPayload,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else if (isEdit) {
    batch.update(entryRef, {
      ...entryPayload,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(entryRef, {
      ...entryPayload,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { id: invId, entryId, invoiceNo: clean.invoiceNo };
  } catch (error) {
    handleFirestoreError(
      error,
      isEdit ? OperationType.UPDATE : OperationType.CREATE,
      `${INVOICES_COLLECTION}/${invId}`
    );
  }
}

export async function deleteBillingInvoiceInCloud(
  invoice: Pick<BillingInvoice, 'id' | 'sheet' | 'entryId'>
): Promise<void> {
  if (!invoice.id) return;
  const batch = writeBatch(db);
  batch.delete(doc(db, INVOICES_COLLECTION, invoice.id));
  if (invoice.entryId) {
    batch.delete(doc(db, entryCol(invoice.sheet), invoice.entryId));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${INVOICES_COLLECTION}/${invoice.id}`
    );
  }
}
