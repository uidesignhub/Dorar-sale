import {
  Unsubscribe,
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  CollectionItem,
  Entry,
  ExpenseItem,
  PaymentStatus,
  Product,
  ReturnUnit,
  SalesmanExpenseCategory,
  SalesmanExpenseItem,
  SalesmanPageKey,
  SheetData,
  SheetId,
  StaffMember,
  StaffProfile,
  UserRole,
  WarehouseState,
} from '../types/warehouse';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  AVATAR_DATA_URL_PATTERN,
  MAX_AVATAR_LENGTH,
  MIN_AVATAR_LENGTH,
  isValidE164Phone,
  isValidEmail,
  makeDocId,
  normalizeEmail,
  normalizePhoneE164,
  phoneToDocKey,
  sanitizeClientBalancePayload,
  sanitizeCollectionPayload,
  sanitizeDetailedExpensePayload,
  sanitizeEmpAdvancePayload,
  sanitizeEntryPayload,
  sanitizeExpensePayload,
  sanitizeGhadheerPayload,
  sanitizeMunnaLoadPayload,
  sanitizePackingDayPayload,
  sanitizeProducts,
  sanitizeReps,
  sanitizeSalesmanExpensePayload,
  sanitizeStaffPayload,
} from './validation';

export const MAIN_ADMIN_EMAIL = 'ajidorar@gmail.com';

export interface SheetConfigDoc {
  P: Product[];
  R: string[];
  sb: number;
  exists: boolean;
}

function sortByDateAndTime<T extends { d: string; _ts?: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const dc = a.d.localeCompare(b.d);
    if (dc !== 0) return dc;
    return (a._ts || 0) - (b._ts || 0);
  });
}

function stripTs<T extends { _ts?: number }>(items: T[]): Omit<T, '_ts'>[] {
  return items.map(({ _ts: _, ...rest }) => rest);
}

function mapEntryDocs(docs: any[]): Entry[] {
  const list = docs.map((docSnap) => {
    const d = docSnap.data();
    const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
    return {
      id: docSnap.id,
      t: d.t,
      d: d.d,
      rep: d.rep || '',
      cl: d.cl || '',
      q: d.q || {},
      ...(d.retUnit === 'tray' || d.retUnit === 'carton'
        ? { retUnit: d.retUnit as ReturnUnit }
        : {}),
      amt: Number(d.amt) || 0,
      payStatus: (d.payStatus === 'cash' || d.payStatus === 'transfer'
        ? d.payStatus
        : 'pending') as PaymentStatus,
      paidAmt: Number(d.paidAmt) || 0,
      payNote: d.payNote || '',
      createdAtMs: ts || undefined,
      createdBy: typeof d.createdBy === 'string' ? d.createdBy : undefined,
      _ts: ts,
    };
  });
  return stripTs(sortByDateAndTime(list)) as Entry[];
}

function mapCollectionDocs(docs: any[]): CollectionItem[] {
  return stripTs(
    sortByDateAndTime(
      docs.map((docSnap) => {
        const d = docSnap.data();
        const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
        return {
          id: docSnap.id,
          d: d.d,
          rep: d.rep || '',
          cl: d.cl || '',
          item: d.item || '',
          qty: Number(d.qty) || 0,
          price: Number(d.price) || 0,
          cash: Number(d.cash) || 0,
          tr: Number(d.tr) || 0,
          coin: Number(d.coin) || 0,
          rem: d.rem || '',
          _ts: ts,
        };
      })
    )
  ) as CollectionItem[];
}

function mapExpenseDocs(docs: any[]): ExpenseItem[] {
  return stripTs(
    sortByDateAndTime(
      docs.map((docSnap) => {
        const d = docSnap.data();
        const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
        return {
          id: docSnap.id,
          d: d.d,
          n: d.n || '',
          amt: Number(d.amt) || 0,
          ...(typeof d.createdBy === 'string' && d.createdBy ? { createdBy: d.createdBy } : {}),
          _ts: ts,
        };
      })
    )
  ) as ExpenseItem[];
}

function mapSalesmanExpenseDocs(docs: any[]): SalesmanExpenseItem[] {
  return stripTs(
    sortByDateAndTime(
      docs.map((docSnap) => {
        const d = docSnap.data();
        const ts = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
        return {
          id: docSnap.id,
          d: d.d,
          rep: d.rep || '',
          email: d.email || '',
          sheet: (d.sheet === 'shop' ? 'shop' : 'warehouse') as SheetId,
          category: (d.category || 'Other') as SalesmanExpenseCategory,
          note: d.note || '',
          amt: Number(d.amt) || 0,
          ...(typeof d.receiptData === 'string' && d.receiptData
            ? { receiptData: d.receiptData }
            : {}),
          createdAtMs: ts || undefined,
          _ts: ts,
        };
      })
    )
  ) as SalesmanExpenseItem[];
}

export async function resolvePhoneIdentity(
  phoneNumber: string | null | undefined,
  options?: { forceServer?: boolean }
): Promise<string | null> {
  if (!phoneNumber) return null;
  const phoneKey = phoneToDocKey(phoneNumber);
  if (!phoneKey) return null;
  const path = `phone_directory/${phoneKey}`;
  try {
    const ref = doc(db, 'phone_directory', phoneKey);
    let snap = options?.forceServer ? await getDocFromServer(ref) : await getDoc(ref);
    if (!options?.forceServer && !snap.exists() && snap.metadata.fromCache) {
      try {
        snap = await getDocFromServer(ref);
      } catch (serverErr) {
        const code = String((serverErr as { code?: string })?.code || '');
        if (!code.includes('unavailable') && !code.includes('offline')) {
          throw serverErr;
        }
      }
    }
    if (!snap.exists()) return null;
    const email = normalizeEmail(String(snap.data()?.email || ''));
    return isValidEmail(email) ? email : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function resolveUserProfile(
  email: string | null | undefined,
  options?: { forceServer?: boolean }
): Promise<StaffProfile | null> {
  if (!email) return null;
  const emailKey = normalizeEmail(email);
  if (emailKey === MAIN_ADMIN_EMAIL) {
    return { role: 'admin', name: 'Main Admin', repName: '', assignedSheet: 'warehouse' };
  }
  const path = `staff_access/${emailKey}`;
  try {
    const ref = doc(db, 'staff_access', emailKey);
    let snap = options?.forceServer ? await getDocFromServer(ref) : await getDoc(ref);
    if (!options?.forceServer && !snap.exists() && snap.metadata.fromCache) {
      try {
        snap = await getDocFromServer(ref);
      } catch (serverErr) {
        const code = String((serverErr as { code?: string })?.code || '');
        if (!code.includes('unavailable') && !code.includes('offline')) {
          throw serverErr;
        }
      }
    }
    if (!snap.exists()) return null;
    const data = snap.data();
    const role = data?.role;
    if (
      role === 'admin' ||
      role === 'shop_staff' ||
      role === 'warehouse_staff' ||
      role === 'salesman'
    ) {
      return {
        role,
        name: typeof data.name === 'string' ? data.name : '',
        repName: typeof data.repName === 'string' ? data.repName : '',
        assignedSheet: data.assignedSheet === 'shop' ? 'shop' : 'warehouse',
        ...(typeof data.phone === 'string' && data.phone ? { phone: data.phone } : {}),
        canViewSales: data.canViewSales !== false,
        canViewDeliveries: data.canViewDeliveries !== false,
        canAddSale:
          role === 'salesman' ? data.canAddSale === true : data.canAddSale !== false,
        canViewStock: data.canViewStock !== false,
        canViewExpenses: data.canViewExpenses !== false,
        canViewCustomers: data.canViewCustomers !== false,
        canViewCollections: data.canViewCollections !== false,
        canViewReports: data.canViewReports !== false,
        canViewUtilities: data.canViewUtilities !== false,
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeOwnStaffProfile(
  emailRaw: string,
  onProfile: (profile: StaffProfile | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const emailKey = normalizeEmail(emailRaw);
  if (!emailKey || emailKey === MAIN_ADMIN_EMAIL) return () => {};
  const path = `staff_access/${emailKey}`;
  return onSnapshot(
    doc(db, 'staff_access', emailKey),
    (snap) => {
      if (!snap.exists()) {
        if (!snap.metadata.fromCache) {
          onProfile(null);
        }
        return;
      }
      const data = snap.data();
      const role = data?.role;
      if (
        role === 'admin' ||
        role === 'shop_staff' ||
        role === 'warehouse_staff' ||
        role === 'salesman'
      ) {
        onProfile({
          role,
          name: typeof data.name === 'string' ? data.name : '',
          repName: typeof data.repName === 'string' ? data.repName : '',
          assignedSheet: data.assignedSheet === 'shop' ? 'shop' : 'warehouse',
          ...(typeof data.phone === 'string' && data.phone ? { phone: data.phone } : {}),
          canViewSales: data.canViewSales !== false,
          canViewDeliveries: data.canViewDeliveries !== false,
          canAddSale:
            role === 'salesman' ? data.canAddSale === true : data.canAddSale !== false,
          canViewStock: data.canViewStock !== false,
          canViewExpenses: data.canViewExpenses !== false,
          canViewCustomers: data.canViewCustomers !== false,
          canViewCollections: data.canViewCollections !== false,
          canViewReports: data.canViewReports !== false,
          canViewUtilities: data.canViewUtilities !== false,
        });
      } else {
        onProfile(null);
      }
    },
    (error) => {
      if (!onError) return;
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function resolveUserRole(email: string | null | undefined): Promise<UserRole | null> {
  const profile = await resolveUserProfile(email);
  return profile?.role ?? null;
}

export function subscribeShopLayer(
  onConfig: (config: SheetConfigDoc) => void,
  onEntries: (entries: Entry[]) => void,
  onError: (err: unknown) => void,
  onExpenses?: (items: ExpenseItem[]) => void
): Unsubscribe {
  const unsubConfig = onSnapshot(
    doc(db, 'shop_meta', 'config'),
    (snap) => {
      if (!snap.exists()) {
        onConfig({ P: [], R: [], sb: 0, exists: false });
        return;
      }
      const d = snap.data();
      onConfig({
        P: Array.isArray(d.P) ? d.P : [],
        R: Array.isArray(d.R) ? d.R : [],
        sb: Number(d.sb) || 0,
        exists: true,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'shop_meta/config');
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );

  const unsubEntries = onSnapshot(
    query(collection(db, 'shop_entries'), orderBy('d', 'desc'), limit(500)),
    (snap) => {
      onEntries(mapEntryDocs(snap.docs));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'shop_entries');
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );

  const unsubExpenses = onExpenses
    ? onSnapshot(
        query(collection(db, 'shop_expenses'), orderBy('d', 'desc'), limit(200)),
        (snap) => {
          onExpenses(mapExpenseDocs(snap.docs));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'shop_expenses');
          } catch (wrapped) {
            onError(wrapped);
          }
        }
      )
    : () => {};

  return () => {
    unsubConfig();
    unsubEntries();
    unsubExpenses();
  };
}

export function subscribeWarehouseStaffLayer(
  onConfig: (config: SheetConfigDoc) => void,
  onEntries: (entries: Entry[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const unsubConfig = onSnapshot(
    doc(db, 'warehouse_meta', 'config'),
    (snap) => {
      if (!snap.exists()) {
        onConfig({ P: [], R: [], sb: 0, exists: false });
        return;
      }
      const d = snap.data();
      onConfig({
        P: Array.isArray(d.P) ? d.P : [],
        R: Array.isArray(d.R) ? d.R : [],
        sb: Number(d.sb) || 0,
        exists: true,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'warehouse_meta/config');
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );

  const unsubEntries = onSnapshot(
    query(collection(db, 'warehouse_entries'), orderBy('d', 'desc'), limit(500)),
    (snap) => {
      onEntries(mapEntryDocs(snap.docs));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'warehouse_entries');
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );

  return () => {
    unsubConfig();
    unsubEntries();
  };
}

export function subscribeSalesmanLayer(
  repName: string,
  emailRaw: string,
  handlers: {
    onWarehouseConfig: (config: SheetConfigDoc) => void;
    onWarehouseEntries: (entries: Entry[]) => void;
    onShopConfig: (config: SheetConfigDoc) => void;
    onShopEntries: (entries: Entry[]) => void;
    onExpenses: (items: SalesmanExpenseItem[]) => void;
    onError: (err: unknown) => void;
  }
): Unsubscribe {
  const emailKey = normalizeEmail(emailRaw);
  const cleanRep = repName.trim();
  const wrapErr = (op: OperationType, path: string) => (error: unknown) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      handlers.onError(wrapped);
    }
  };

  const mapMeta = (snap: any): SheetConfigDoc => {
    if (!snap.exists()) return { P: [], R: [], sb: 0, exists: false };
    const d = snap.data();
    return {
      P: Array.isArray(d.P) ? d.P : [],
      R: Array.isArray(d.R) ? d.R : [],
      sb: Number(d.sb) || 0,
      exists: true,
    };
  };

  const unsubWhConfig = onSnapshot(
    doc(db, 'warehouse_meta', 'config'),
    (snap) => handlers.onWarehouseConfig(mapMeta(snap)),
    wrapErr(OperationType.GET, 'warehouse_meta/config')
  );

  const unsubShopConfig = onSnapshot(
    doc(db, 'shop_meta', 'config'),
    (snap) => handlers.onShopConfig(mapMeta(snap)),
    wrapErr(OperationType.GET, 'shop_meta/config')
  );

  // Single equality filters (zero composite index needed); sorted client-side
  const unsubWhEntries = cleanRep
    ? onSnapshot(
        query(collection(db, 'warehouse_entries'), where('rep', '==', cleanRep), limit(300)),
        (snap) => handlers.onWarehouseEntries(mapEntryDocs(snap.docs)),
        wrapErr(OperationType.LIST, 'warehouse_entries')
      )
    : () => {};

  const unsubShopEntries = cleanRep
    ? onSnapshot(
        query(collection(db, 'shop_entries'), where('rep', '==', cleanRep), limit(300)),
        (snap) => handlers.onShopEntries(mapEntryDocs(snap.docs)),
        wrapErr(OperationType.LIST, 'shop_entries')
      )
    : () => {};

  const unsubExpenses = onSnapshot(
    query(collection(db, 'salesman_expenses'), where('email', '==', emailKey), limit(300)),
    (snap) => handlers.onExpenses(mapSalesmanExpenseDocs(snap.docs)),
    wrapErr(OperationType.LIST, 'salesman_expenses')
  );

  return () => {
    unsubWhConfig();
    unsubShopConfig();
    unsubWhEntries();
    unsubShopEntries();
    unsubExpenses();
  };
}

export function subscribeAdminLayer(handlers: {
  onWarehouseConfig: (cfg: SheetConfigDoc) => void;
  onWarehouseEntries: (entries: Entry[]) => void;
  onWarehouseCollections: (items: CollectionItem[]) => void;
  onWarehouseExpenses: (items: ExpenseItem[]) => void;
  onShopCollections: (items: CollectionItem[]) => void;
  onShopExpenses: (items: ExpenseItem[]) => void;
  onStaffList: (staff: StaffMember[]) => void;
  onAvatars: (avatars: Record<string, string>) => void;
  onSalesmanExpenses: (items: SalesmanExpenseItem[]) => void;
  onError: (err: unknown) => void;
}): Unsubscribe {
  const wrapErr = (op: OperationType, path: string) => (error: unknown) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      handlers.onError(wrapped);
    }
  };

  const u1 = onSnapshot(
    doc(db, 'warehouse_meta', 'config'),
    (snap) => {
      if (!snap.exists()) {
        handlers.onWarehouseConfig({ P: [], R: [], sb: 0, exists: false });
        return;
      }
      const d = snap.data();
      handlers.onWarehouseConfig({
        P: Array.isArray(d.P) ? d.P : [],
        R: Array.isArray(d.R) ? d.R : [],
        sb: Number(d.sb) || 0,
        exists: true,
      });
    },
    wrapErr(OperationType.GET, 'warehouse_meta/config')
  );

  const u2 = onSnapshot(
    query(collection(db, 'warehouse_entries'), orderBy('d', 'desc'), limit(500)),
    (snap) => handlers.onWarehouseEntries(mapEntryDocs(snap.docs)),
    wrapErr(OperationType.LIST, 'warehouse_entries')
  );

  const u3 = onSnapshot(
    query(collection(db, 'warehouse_collections'), orderBy('d', 'desc'), limit(200)),
    (snap) => handlers.onWarehouseCollections(mapCollectionDocs(snap.docs)),
    wrapErr(OperationType.LIST, 'warehouse_collections')
  );

  const u4 = onSnapshot(
    query(collection(db, 'warehouse_expenses'), orderBy('d', 'desc'), limit(150)),
    (snap) => handlers.onWarehouseExpenses(mapExpenseDocs(snap.docs)),
    wrapErr(OperationType.LIST, 'warehouse_expenses')
  );

  const u5 = onSnapshot(
    query(collection(db, 'shop_collections'), orderBy('d', 'desc'), limit(200)),
    (snap) => handlers.onShopCollections(mapCollectionDocs(snap.docs)),
    wrapErr(OperationType.LIST, 'shop_collections')
  );

  const u6 = onSnapshot(
    query(collection(db, 'shop_expenses'), orderBy('d', 'desc'), limit(150)),
    (snap) => handlers.onShopExpenses(mapExpenseDocs(snap.docs)),
    wrapErr(OperationType.LIST, 'shop_expenses')
  );

  const u7 = onSnapshot(
    query(collection(db, 'staff_access'), limit(60)),
    (snap) => {
      const staff = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            email: d.email || docSnap.id,
            role: (
              d.role === 'admin'
                ? 'admin'
                : d.role === 'warehouse_staff'
                ? 'warehouse_staff'
                : d.role === 'salesman'
                ? 'salesman'
                : 'shop_staff'
            ) as UserRole,
            name: d.name || '',
            ...(typeof d.repName === 'string' && d.repName ? { repName: d.repName } : {}),
            ...(d.assignedSheet === 'shop' || d.assignedSheet === 'warehouse'
              ? { assignedSheet: d.assignedSheet as SheetId }
              : {}),
            ...(typeof d.phone === 'string' && d.phone ? { phone: d.phone } : {}),
            ...(d.role === 'salesman'
              ? {
                  canViewSales: d.canViewSales !== false,
                  canViewDeliveries: d.canViewDeliveries !== false,
                  canAddSale: d.canAddSale === true,
                  canViewStock: d.canViewStock !== false,
                  canViewExpenses: d.canViewExpenses !== false,
                  canViewCustomers: d.canViewCustomers !== false,
                  canViewCollections: d.canViewCollections !== false,
                  canViewReports: d.canViewReports !== false,
                  canViewUtilities: d.canViewUtilities !== false,
                }
              : d.role === 'shop_staff' || d.role === 'warehouse_staff'
              ? {
                  canViewSales: d.canViewSales !== false,
                  canAddSale: d.canAddSale !== false,
                  canViewStock: d.canViewStock !== false,
                  ...(d.role === 'shop_staff'
                    ? { canViewExpenses: d.canViewExpenses !== false }
                    : {}),
                }
              : {}),
          };
        })
        .sort((a, b) => a.email.localeCompare(b.email));
      handlers.onStaffList(staff);
    },
    wrapErr(OperationType.LIST, 'staff_access')
  );

  // One-time avatar fetch instead of permanent real-time listener on base64 image docs
  let cancelled = false;
  void getDocs(query(collection(db, 'user_avatars'), limit(50)))
    .then((snap) => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      snap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const key = normalizeEmail(d.email || docSnap.id);
        if (typeof d.photoData === 'string' && d.photoData.length > 0) {
          map[key] = d.photoData;
        }
      });
      handlers.onAvatars(map);
    })
    .catch(wrapErr(OperationType.LIST, 'user_avatars'));

  const u9 = onSnapshot(
    query(collection(db, 'salesman_expenses'), orderBy('d', 'desc'), limit(150)),
    (snap) => handlers.onSalesmanExpenses(mapSalesmanExpenseDocs(snap.docs)),
    wrapErr(OperationType.LIST, 'salesman_expenses')
  );

  return () => {
    cancelled = true;
    u1();
    u2();
    u3();
    u4();
    u5();
    u6();
    u7();
    u9();
  };
}

export function subscribeOwnAvatar(
  emailRaw: string,
  onAvatar: (photoData: string | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const emailKey = normalizeEmail(emailRaw);
  return onSnapshot(
    doc(db, 'user_avatars', emailKey),
    (snap) => {
      if (!snap.exists()) {
        onAvatar(null);
        return;
      }
      const d = snap.data();
      onAvatar(typeof d?.photoData === 'string' && d.photoData.length > 0 ? d.photoData : null);
    },
    (error) => {
      if (onError) {
        try {
          handleFirestoreError(error, OperationType.GET, `user_avatars/${emailKey}`);
        } catch (wrapped) {
          onError(wrapped);
        }
      }
    }
  );
}

export interface HistoryRangeResult {
  whEntries: Entry[];
  shopEntries: Entry[];
  whCollections: CollectionItem[];
  shopCollections: CollectionItem[];
  whExpenses: ExpenseItem[];
  shopExpenses: ExpenseItem[];
  salesmanExpenses: SalesmanExpenseItem[];
  totalLoaded: number;
}

/**
 * One-time read loader to fetch older entries/collections/expenses for any date range,
 * bypassing the 500-most-recent live listener cap without increasing continuous real-time reads.
 */
export async function loadHistoryByDateRange(
  startDate: string,
  endDate: string,
  includeLedgers = true
): Promise<HistoryRangeResult> {
  const from = startDate <= endDate ? startDate : endDate;
  const to = startDate <= endDate ? endDate : startDate;

  const rangeQuery = (colName: string) =>
    query(
      collection(db, colName),
      where('d', '>=', from),
      where('d', '<=', to),
      orderBy('d', 'desc'),
      limit(1000)
    );

  const safeGet = async (colName: string) => {
    try {
      return await getDocs(rangeQuery(colName));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const [whEntSnap, shEntSnap, whColSnap, shColSnap, whExpSnap, shExpSnap, smExpSnap] =
    await Promise.all([
      safeGet('warehouse_entries'),
      safeGet('shop_entries'),
      includeLedgers ? safeGet('warehouse_collections') : Promise.resolve(null),
      includeLedgers ? safeGet('shop_collections') : Promise.resolve(null),
      includeLedgers ? safeGet('warehouse_expenses') : Promise.resolve(null),
      includeLedgers ? safeGet('shop_expenses') : Promise.resolve(null),
      includeLedgers ? safeGet('salesman_expenses') : Promise.resolve(null),
    ]);

  const whEntries = whEntSnap ? mapEntryDocs(whEntSnap.docs) : [];
  const shopEntries = shEntSnap ? mapEntryDocs(shEntSnap.docs) : [];
  const whCollections = whColSnap ? mapCollectionDocs(whColSnap.docs) : [];
  const shopCollections = shColSnap ? mapCollectionDocs(shColSnap.docs) : [];
  const whExpenses = whExpSnap ? mapExpenseDocs(whExpSnap.docs) : [];
  const shopExpenses = shExpSnap ? mapExpenseDocs(shExpSnap.docs) : [];
  const salesmanExpenses = smExpSnap ? mapSalesmanExpenseDocs(smExpSnap.docs) : [];

  return {
    whEntries,
    shopEntries,
    whCollections,
    shopCollections,
    whExpenses,
    shopExpenses,
    salesmanExpenses,
    totalLoaded:
      whEntries.length +
      shopEntries.length +
      whCollections.length +
      shopCollections.length +
      whExpenses.length +
      shopExpenses.length +
      salesmanExpenses.length,
  };
}

export async function addEntryToCloud(sheet: SheetId, entry: Entry, uid: string): Promise<void> {
  const clean = sanitizeEntryPayload(entry);
  const id = makeDocId('ent');
  const colName = sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';

  if (sheet === 'warehouse' && clean.t === 'xfer') {
    const batch = writeBatch(db);
    batch.set(doc(db, 'warehouse_entries', id), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const shopCl = clean.cl ? `From Warehouse (${clean.cl})`.slice(0, 160) : 'From Warehouse';
    batch.set(doc(db, 'shop_entries', `${id}_in`), {
      t: 'in',
      d: clean.d,
      rep: clean.rep,
      cl: shopCl,
      q: clean.q,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `warehouse_entries/${id}`);
    }
    return;
  }

  try {
    await setDoc(doc(db, colName, id), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colName}/${id}`);
  }
}

export async function updateEntryInCloud(sheet: SheetId, entryId: string, entry: Entry): Promise<void> {
  const clean = sanitizeEntryPayload(entry);
  const colName = sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
  const patch: Record<string, unknown> = {
    ...clean,
    updatedAt: serverTimestamp(),
  };
  if (clean.t !== 'ret' && clean.t !== 'loose') {
    patch.retUnit = deleteField();
  }
  try {
    await updateDoc(doc(db, colName, entryId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${entryId}`);
  }
}

/**
 * Salesman-scoped update: touches ONLY item/qty/price/client/date/retUnit fields
 * so payment status, paidAmt, and payNote stay strictly Admin-controlled.
 */
export async function updateEntryBySalesmanInCloud(
  sheet: SheetId,
  entryId: string,
  entry: Entry
): Promise<void> {
  const clean = sanitizeEntryPayload(entry);
  const colName = sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
  const patch: Record<string, unknown> = {
    d: clean.d,
    cl: clean.cl,
    q: clean.q,
    amt: clean.amt,
    updatedAt: serverTimestamp(),
  };
  if ((clean.t === 'ret' || clean.t === 'loose') && clean.retUnit) {
    patch.retUnit = clean.retUnit;
  }
  try {
    await updateDoc(doc(db, colName, entryId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${entryId}`);
  }
}

export async function updateEntryPaymentInCloud(
  sheet: SheetId,
  entryId: string,
  patch: { payStatus: PaymentStatus; paidAmt: number; payNote?: string }
): Promise<void> {
  const colName = sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
  const rawPaid = Number(patch.paidAmt);
  const safePaid =
    Number.isFinite(rawPaid) && rawPaid >= 0 ? Math.round(rawPaid * 100) / 100 : 0;
  const updateData: Record<string, unknown> = {
    payStatus: patch.payStatus,
    paidAmt: patch.payStatus === 'pending' ? 0 : safePaid,
    updatedAt: serverTimestamp(),
  };
  if (patch.payNote !== undefined) {
    updateData.payNote = patch.payNote.trim().slice(0, 200);
  }
  try {
    await updateDoc(doc(db, colName, entryId), updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${entryId}`);
  }
}

export async function deleteEntryInCloud(
  sheet: SheetId,
  entryId: string,
  entryType?: Entry['t']
): Promise<void> {
  const colName = sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
  if (sheet === 'warehouse' && entryType === 'xfer') {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'warehouse_entries', entryId));
    batch.delete(doc(db, 'shop_entries', `${entryId}_in`));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `warehouse_entries/${entryId}`);
    }
    return;
  }
  try {
    await deleteDoc(doc(db, colName, entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${entryId}`);
  }
}

/**
 * Admin-only atomic merge: updates the kept entry with merged metadata/payment
 * and deletes duplicate entries (supports same-sheet and cross-sheet WH/Shop merges).
 */
export async function mergeDuplicateEntriesInCloud(
  keepSheet: SheetId,
  keepEntryId: string,
  mergedEntry: Entry,
  deleteTargets: { sheet: SheetId; id: string }[]
): Promise<void> {
  const keepCol = keepSheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
  const clean = sanitizeEntryPayload(mergedEntry);
  const batch = writeBatch(db);
  batch.update(doc(db, keepCol, keepEntryId), {
    ...clean,
    updatedAt: serverTimestamp(),
  });
  for (const target of deleteTargets) {
    if (!target.id) continue;
    if (target.sheet === keepSheet && target.id === keepEntryId) continue;
    const delCol = target.sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
    batch.delete(doc(db, delCol, target.id));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${keepCol}/${keepEntryId}`);
  }
}

export async function saveSheetConfigInCloud(
  sheet: SheetId,
  data: Pick<SheetData, 'P' | 'R' | 'sb'>,
  uid: string
): Promise<void> {
  const colName = sheet === 'shop' ? 'shop_meta' : 'warehouse_meta';
  const ref = doc(db, colName, 'config');
  const payload = {
    P: sanitizeProducts(data.P),
    R: sanitizeReps(data.R),
    sb: Number.isFinite(Number(data.sb)) ? Number(data.sb) : 0,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(ref, payload);
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    if (code === 'not-found') {
      try {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        return;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, `${colName}/config`);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/config`);
  }
}

export async function addProductToCloud(
  targetSheet: SheetId,
  product: Product,
  currentWarehouse: Pick<SheetData, 'P' | 'R' | 'sb'>,
  currentShop: Pick<SheetData, 'P' | 'R' | 'sb'>,
  uid: string,
  openings?: { warehouse: number; shop: number }
): Promise<void> {
  const [cleanProd] = sanitizeProducts([product]);
  const whOpen = openings
    ? Number.isFinite(Number(openings.warehouse))
      ? Number(openings.warehouse)
      : 0
    : targetSheet === 'warehouse'
    ? cleanProd.o
    : 0;
  const shopOpen = openings
    ? Number.isFinite(Number(openings.shop))
      ? Number(openings.shop)
      : 0
    : targetSheet === 'shop'
    ? cleanProd.o
    : 0;

  const baseWh = Array.isArray(currentWarehouse.P) ? currentWarehouse.P : [];
  const rawShop = Array.isArray(currentShop.P) ? currentShop.P : [];
  const alignedShop = baseWh.map((p, idx) => {
    const sec = rawShop[idx];
    const hasSecPrice = sec && sec.p !== undefined && Number.isFinite(Number(sec.p));
    return {
      g: p.g,
      s: p.s,
      o: Number(sec?.o) || 0,
      p: hasSecPrice ? Math.max(0, Number(sec.p)) : Math.max(0, Number(p.p) || 0),
    };
  });

  const normKey = `${cleanProd.g.toLowerCase()}__${cleanProd.s.toLowerCase()}`;
  if (baseWh.some((p) => `${p.g.toLowerCase()}__${p.s.toLowerCase()}` === normKey)) {
    throw new Error(`${cleanProd.g} ${cleanProd.s} already exists in stock.`);
  }

  const nextWhP = [...baseWh, { ...cleanProd, o: whOpen }];
  const nextShopP = [...alignedShop, { ...cleanProd, o: shopOpen }];

  const whPayload = {
    P: sanitizeProducts(nextWhP),
    R: sanitizeReps(currentWarehouse.R),
    sb: Number.isFinite(Number(currentWarehouse.sb)) ? Number(currentWarehouse.sb) : 0,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
  const shopPayload = {
    P: sanitizeProducts(nextShopP),
    R: sanitizeReps(currentShop.R),
    sb: Number.isFinite(Number(currentShop.sb)) ? Number(currentShop.sb) : 0,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'warehouse_meta', 'config'), whPayload);
  batch.update(doc(db, 'shop_meta', 'config'), shopPayload);
  try {
    await batch.commit();
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    if (code === 'not-found') {
      try {
        const [whSnap, shSnap] = await Promise.all([
          getDoc(doc(db, 'warehouse_meta', 'config')),
          getDoc(doc(db, 'shop_meta', 'config')),
        ]);
        const fallbackBatch = writeBatch(db);
        if (whSnap.exists()) {
          fallbackBatch.update(doc(db, 'warehouse_meta', 'config'), whPayload);
        } else {
          fallbackBatch.set(doc(db, 'warehouse_meta', 'config'), {
            ...whPayload,
            createdAt: serverTimestamp(),
          });
        }
        if (shSnap.exists()) {
          fallbackBatch.update(doc(db, 'shop_meta', 'config'), shopPayload);
        } else {
          fallbackBatch.set(doc(db, 'shop_meta', 'config'), {
            ...shopPayload,
            createdAt: serverTimestamp(),
          });
        }
        await fallbackBatch.commit();
        return;
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.WRITE, 'warehouse_meta/config');
      }
    }
    handleFirestoreError(error, OperationType.WRITE, 'warehouse_meta/config');
  }
}

export async function saveCollectionInCloud(
  sheet: SheetId,
  item: CollectionItem,
  uid: string,
  editId?: string
): Promise<void> {
  const colName = sheet === 'shop' ? 'shop_collections' : 'warehouse_collections';
  const clean = sanitizeCollectionPayload(item);
  if (editId) {
    try {
      await updateDoc(doc(db, colName, editId), {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${colName}/${editId}`);
    }
    return;
  }
  const id = makeDocId('col');
  try {
    await setDoc(doc(db, colName, id), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colName}/${id}`);
  }
}

export async function deleteCollectionInCloud(sheet: SheetId, itemId: string): Promise<void> {
  const colName = sheet === 'shop' ? 'shop_collections' : 'warehouse_collections';
  try {
    await deleteDoc(doc(db, colName, itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${itemId}`);
  }
}

export async function addExpenseInCloud(sheet: SheetId, exp: ExpenseItem, uid: string): Promise<void> {
  const colName = sheet === 'shop' ? 'shop_expenses' : 'warehouse_expenses';
  const clean = sanitizeExpensePayload(exp);
  const id = makeDocId('exp');
  try {
    await setDoc(doc(db, colName, id), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colName}/${id}`);
  }
}

export async function deleteExpenseInCloud(sheet: SheetId, itemId: string): Promise<void> {
  const colName = sheet === 'shop' ? 'shop_expenses' : 'warehouse_expenses';
  try {
    await deleteDoc(doc(db, colName, itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${itemId}`);
  }
}

const ALLOWED_SALESMAN_PAGE_KEYS: readonly SalesmanPageKey[] = [
  'canViewSales',
  'canViewDeliveries',
  'canAddSale',
  'canViewStock',
  'canViewExpenses',
  'canViewCustomers',
  'canViewCollections',
  'canViewReports',
  'canViewUtilities',
];

export async function upsertStaffAccess(
  emailRaw: string,
  role: UserRole,
  nameRaw: string,
  adminUid: string,
  repName?: string,
  assignedSheet?: SheetId,
  pageFlags?: Partial<Record<SalesmanPageKey, boolean>>,
  phoneRaw?: string
): Promise<void> {
  if (!isValidEmail(emailRaw)) {
    throw new Error('Please enter a valid email address.');
  }
  const hasPhoneArg = phoneRaw !== undefined;
  const trimmedPhone = (phoneRaw || '').trim();
  const newPhoneE164 = hasPhoneArg && trimmedPhone ? normalizePhoneE164(trimmedPhone) : '';
  if (hasPhoneArg && trimmedPhone && !isValidE164Phone(newPhoneE164)) {
    throw new Error('Enter a valid phone number with country code (e.g. +966551234567).');
  }
  const newPhoneKey = newPhoneE164 ? phoneToDocKey(newPhoneE164) : '';

  const clean = sanitizeStaffPayload(
    emailRaw,
    role,
    nameRaw,
    repName,
    assignedSheet,
    pageFlags,
    hasPhoneArg ? newPhoneE164 : undefined
  );
  if (role === 'salesman' && !clean.repName) {
    throw new Error('Please enter or select a Rep Name for the salesman.');
  }
  const ref = doc(db, 'staff_access', clean.email);
  let newDirExistsForSameEmail = false;
  if (newPhoneKey) {
    let dirSnap;
    try {
      const dirRef = doc(db, 'phone_directory', newPhoneKey);
      dirSnap = await getDoc(dirRef);
      if (dirSnap.metadata.fromCache) {
        try {
          dirSnap = await getDocFromServer(dirRef);
        } catch (serverErr) {
          const code = String((serverErr as { code?: string })?.code || '');
          if (!code.includes('unavailable') && !code.includes('offline')) {
            throw serverErr;
          }
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `phone_directory/${newPhoneKey}`);
    }
    if (dirSnap.exists()) {
      const linkedEmail = normalizeEmail(String(dirSnap.data()?.email || ''));
      if (linkedEmail && linkedEmail !== clean.email) {
        throw new Error(`This phone number is already linked to ${linkedEmail}. Remove it there first.`);
      }
      newDirExistsForSameEmail = linkedEmail === clean.email;
    }
  }
  try {
    let existing = await getDoc(ref);
    if (existing.metadata.fromCache) {
      try {
        existing = await getDocFromServer(ref);
      } catch (serverErr) {
        const code = String((serverErr as { code?: string })?.code || '');
        if (!code.includes('unavailable') && !code.includes('offline')) {
          throw serverErr;
        }
      }
    }
    const oldPhoneE164 =
      existing.exists() && typeof existing.data()?.phone === 'string'
        ? String(existing.data()?.phone)
        : '';
    const oldPhoneKey = oldPhoneE164 ? phoneToDocKey(oldPhoneE164) : '';

    const batch = writeBatch(db);
    if (existing.exists()) {
      const patch: Record<string, unknown> = {
        role: clean.role,
        name: clean.name,
        addedBy: adminUid,
        updatedAt: serverTimestamp(),
      };
      if (hasPhoneArg) {
        patch.phone = newPhoneE164 ? newPhoneE164 : deleteField();
      }
      if (clean.role === 'salesman') {
        patch.repName = clean.repName;
        patch.assignedSheet = clean.assignedSheet;
        patch.canViewSales = clean.canViewSales !== false;
        patch.canViewDeliveries = clean.canViewDeliveries !== false;
        patch.canAddSale = clean.canAddSale === true;
        patch.canViewStock = clean.canViewStock !== false;
        patch.canViewExpenses = clean.canViewExpenses !== false;
        patch.canViewCustomers = clean.canViewCustomers !== false;
        patch.canViewCollections = clean.canViewCollections !== false;
        patch.canViewReports = clean.canViewReports !== false;
        patch.canViewUtilities = clean.canViewUtilities !== false;
      } else if (clean.role === 'shop_staff' || clean.role === 'warehouse_staff') {
        patch.repName = deleteField();
        patch.assignedSheet = deleteField();
        patch.canViewSales = clean.canViewSales !== false;
        patch.canAddSale = clean.canAddSale !== false;
        patch.canViewStock = clean.canViewStock !== false;
        patch.canViewExpenses =
          clean.role === 'shop_staff' ? clean.canViewExpenses !== false : deleteField();
        patch.canViewDeliveries = deleteField();
        patch.canViewCustomers = deleteField();
        patch.canViewCollections = deleteField();
        patch.canViewReports = deleteField();
        patch.canViewUtilities = deleteField();
      } else {
        patch.repName = deleteField();
        patch.assignedSheet = deleteField();
        patch.canViewSales = deleteField();
        patch.canViewDeliveries = deleteField();
        patch.canAddSale = deleteField();
        patch.canViewStock = deleteField();
        patch.canViewExpenses = deleteField();
        patch.canViewCustomers = deleteField();
        patch.canViewCollections = deleteField();
        patch.canViewReports = deleteField();
        patch.canViewUtilities = deleteField();
      }
      batch.update(ref, patch);
    } else {
      batch.set(ref, {
        ...clean,
        addedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (hasPhoneArg) {
      if (oldPhoneKey && oldPhoneKey !== newPhoneKey) {
        batch.delete(doc(db, 'phone_directory', oldPhoneKey));
      }
      if (newPhoneKey) {
        const dirRef = doc(db, 'phone_directory', newPhoneKey);
        if (newDirExistsForSameEmail) {
          batch.update(dirRef, {
            email: clean.email,
            role: clean.role,
            addedBy: adminUid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(dirRef, {
            phone: newPhoneE164,
            email: clean.email,
            role: clean.role,
            addedBy: adminUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } else if (oldPhoneKey) {
      const oldDirRef = doc(db, 'phone_directory', oldPhoneKey);
      const oldDirSnap = await getDoc(oldDirRef);
      if (oldDirSnap.exists()) {
        batch.update(oldDirRef, {
          email: clean.email,
          role: clean.role,
          addedBy: adminUid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(oldDirRef, {
          phone: oldPhoneE164,
          email: clean.email,
          role: clean.role,
          addedBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staff_access/${clean.email}`);
  }
}

export async function setSalesmanPageAccess(
  emailRaw: string,
  pageKey: SalesmanPageKey,
  enabled: boolean,
  adminUid: string
): Promise<void> {
  if (!ALLOWED_SALESMAN_PAGE_KEYS.includes(pageKey)) {
    throw new Error('Invalid salesman page permission.');
  }
  const emailKey = normalizeEmail(emailRaw);
  if (!isValidEmail(emailKey)) {
    throw new Error('Invalid staff email.');
  }
  const ref = doc(db, 'staff_access', emailKey);
  try {
    await updateDoc(ref, {
      [pageKey]: Boolean(enabled),
      addedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staff_access/${emailKey}`);
  }
}

export async function setSalesmanStockVisibility(
  emailRaw: string,
  canViewStock: boolean,
  adminUid: string
): Promise<void> {
  return setSalesmanPageAccess(emailRaw, 'canViewStock', canViewStock, adminUid);
}

export async function addSalesmanExpenseInCloud(
  item: Omit<SalesmanExpenseItem, 'id' | 'createdAtMs'>,
  uid: string
): Promise<void> {
  const clean = sanitizeSalesmanExpensePayload(item);
  if (!isValidEmail(clean.email)) {
    throw new Error('Invalid salesman email for expense.');
  }
  const id = makeDocId('smx');
  try {
    await setDoc(doc(db, 'salesman_expenses', id), {
      ...clean,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `salesman_expenses/${id}`);
  }
}

export async function deleteSalesmanExpenseInCloud(expenseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'salesman_expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `salesman_expenses/${expenseId}`);
  }
}

export async function removeStaffAccess(emailRaw: string): Promise<void> {
  const emailKey = normalizeEmail(emailRaw);
  const staffRef = doc(db, 'staff_access', emailKey);
  try {
    const snap = await getDoc(staffRef);
    const oldPhoneE164 =
      snap.exists() && typeof snap.data()?.phone === 'string'
        ? String(snap.data()?.phone)
        : '';
    const oldPhoneKey = oldPhoneE164 ? phoneToDocKey(oldPhoneE164) : '';
    const batch = writeBatch(db);
    batch.delete(staffRef);
    if (oldPhoneKey) {
      batch.delete(doc(db, 'phone_directory', oldPhoneKey));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staff_access/${emailKey}`);
  }
}

export async function saveUserAvatar(
  emailRaw: string,
  photoData: string,
  adminUid: string
): Promise<void> {
  if (!isValidEmail(emailRaw)) {
    throw new Error('Invalid email address.');
  }
  if (
    photoData.length < MIN_AVATAR_LENGTH ||
    photoData.length > MAX_AVATAR_LENGTH ||
    !AVATAR_DATA_URL_PATTERN.test(photoData)
  ) {
    throw new Error('Photo could not be validated. Please choose a JPG, PNG, or WebP image.');
  }
  const emailKey = normalizeEmail(emailRaw);
  const ref = doc(db, 'user_avatars', emailKey);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        photoData,
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email: emailKey,
        photoData,
        updatedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `user_avatars/${emailKey}`);
  }
}

export async function deleteUserAvatar(emailRaw: string): Promise<void> {
  const emailKey = normalizeEmail(emailRaw);
  try {
    await deleteDoc(doc(db, 'user_avatars', emailKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `user_avatars/${emailKey}`);
  }
}

async function commitBatchedOps(
  ops: ((batch: ReturnType<typeof writeBatch>) => void)[],
  pathHint: string
): Promise<void> {
  const CHUNK = 400;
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

export interface FullCloudBackupPayload {
  version: 2;
  exportedAt: string;
  P: Product[];
  R: string[];
  sb: number;
  E: Entry[];
  C: CollectionItem[];
  X: ExpenseItem[];
  shop: SheetData;
  extras: {
    salesman_expenses: Record<string, unknown>[];
    client_balances: Record<string, unknown>[];
    emp_advances: Record<string, unknown>[];
    detailed_expenses: Record<string, unknown>[];
    ghadheer_entries: Record<string, unknown>[];
    packing_days: Record<string, unknown>[];
    munna_loads: Record<string, unknown>[];
    staff_access: Record<string, unknown>[];
    user_avatars: Record<string, unknown>[];
  };
}

const BACKUP_EXTRA_COLLECTIONS = [
  'salesman_expenses',
  'client_balances',
  'emp_advances',
  'detailed_expenses',
  'ghadheer_entries',
  'packing_days',
  'munna_loads',
  'staff_access',
  'user_avatars',
] as const;

async function fetchAllDocsPaginated(
  colName: string,
  maxDocs = 5000
): Promise<{ id: string; data: Record<string, unknown>; ref: ReturnType<typeof doc> }[]> {
  const results: { id: string; data: Record<string, unknown>; ref: ReturnType<typeof doc> }[] = [];
  const PAGE = 500;
  let lastSnap: any = null;
  while (results.length < maxDocs) {
    const q = lastSnap
      ? query(collection(db, colName), orderBy(documentId()), startAfter(lastSnap), limit(PAGE))
      : query(collection(db, colName), orderBy(documentId()), limit(PAGE));
    let snap;
    try {
      snap = await getDocs(q);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
    if (snap.empty) break;
    snap.docs.forEach((d) => {
      results.push({ id: d.id, data: d.data() as Record<string, unknown>, ref: d.ref });
    });
    if (snap.docs.length < PAGE) break;
    lastSnap = snap.docs[snap.docs.length - 1];
  }
  return results;
}

async function clearCollectionPaginated(colName: string, keepDocId?: string): Promise<number> {
  const docs = await fetchAllDocsPaginated(colName, 10000);
  const deleteOps: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const d of docs) {
    if (keepDocId && d.id === keepDocId) continue;
    deleteOps.push((batch) => batch.delete(d.ref));
  }
  await commitBatchedOps(deleteOps, `${colName}_clear`);
  return deleteOps.length;
}

function stripFirestoreMeta(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'createdAt' || k === 'updatedAt' || k === 'createdBy' || k === 'updatedBy' || k === 'addedBy') {
      continue;
    }
    out[k] = v;
  }
  return out;
}

export async function exportFullCloudBackup(fallbackState: WarehouseState): Promise<FullCloudBackupPayload> {
  const readMeta = async (colName: string, fallback: Pick<SheetData, 'P' | 'R' | 'sb'>) => {
    try {
      const snap = await getDoc(doc(db, colName, 'config'));
      if (!snap.exists()) return fallback;
      const d = snap.data();
      return {
        P: Array.isArray(d.P) ? (d.P as Product[]) : fallback.P,
        R: Array.isArray(d.R) ? (d.R as string[]) : fallback.R,
        sb: Number(d.sb) || 0,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `${colName}/config`);
    }
  };

  const [whMeta, shopMeta, whEntries, whCols, whExps, shopEntries, shopCols, shopExps] =
    await Promise.all([
      readMeta('warehouse_meta', fallbackState),
      readMeta('shop_meta', fallbackState.shop),
      fetchAllDocsPaginated('warehouse_entries'),
      fetchAllDocsPaginated('warehouse_collections'),
      fetchAllDocsPaginated('warehouse_expenses'),
      fetchAllDocsPaginated('shop_entries'),
      fetchAllDocsPaginated('shop_collections'),
      fetchAllDocsPaginated('shop_expenses'),
    ]);

  const extrasEntries = await Promise.all(
    BACKUP_EXTRA_COLLECTIONS.map(async (colName) => {
      const docs = await fetchAllDocsPaginated(colName);
      const rows: Record<string, unknown>[] = docs.map((d) => ({
        id: d.id,
        ...stripFirestoreMeta(d.data),
      }));
      return [colName, rows] as const;
    })
  );

  const extras = Object.fromEntries(extrasEntries) as unknown as FullCloudBackupPayload['extras'];

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    P: whMeta.P,
    R: whMeta.R,
    sb: whMeta.sb,
    E: mapEntryDocs(whEntries.map((d) => ({ id: d.id, data: () => d.data }))),
    C: mapCollectionDocs(whCols.map((d) => ({ id: d.id, data: () => d.data }))),
    X: mapExpenseDocs(whExps.map((d) => ({ id: d.id, data: () => d.data }))),
    shop: {
      P: shopMeta.P,
      R: shopMeta.R,
      sb: shopMeta.sb,
      E: mapEntryDocs(shopEntries.map((d) => ({ id: d.id, data: () => d.data }))),
      C: mapCollectionDocs(shopCols.map((d) => ({ id: d.id, data: () => d.data }))),
      X: mapExpenseDocs(shopExps.map((d) => ({ id: d.id, data: () => d.data }))),
    },
    extras,
  };
}

export async function replaceCloudFromState(state: WarehouseState, uid: string): Promise<void> {
  const collectionsToClear = [
    'warehouse_entries',
    'warehouse_collections',
    'warehouse_expenses',
    'shop_entries',
    'shop_collections',
    'shop_expenses',
  ] as const;

  for (const colName of collectionsToClear) {
    await clearCollectionPaginated(colName);
  }

  const writeOps: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

  writeOps.push((batch) =>
    batch.set(doc(db, 'warehouse_meta', 'config'), {
      P: sanitizeProducts(state.P),
      R: sanitizeReps(state.R),
      sb: Number(state.sb) || 0,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  writeOps.push((batch) =>
    batch.set(doc(db, 'shop_meta', 'config'), {
      P: sanitizeProducts(state.shop.P),
      R: sanitizeReps(state.shop.R),
      sb: Number(state.shop.sb) || 0,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  const pushSheetDocs = (sheetName: 'warehouse' | 'shop', sheet: SheetData) => {
    sheet.E.forEach((entry, idx) => {
      const clean = sanitizeEntryPayload(entry);
      if (Object.keys(clean.q).length === 0) return;
      const docId = `${sheetName === 'shop' ? 'se' : 'we'}_${idx}_${Date.now()}`;
      writeOps.push((batch) =>
        batch.set(doc(db, `${sheetName}_entries`, docId), {
          ...clean,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });
    sheet.C.forEach((col, idx) => {
      const clean = sanitizeCollectionPayload(col);
      const docId = `${sheetName === 'shop' ? 'sc' : 'wc'}_${idx}_${Date.now()}`;
      writeOps.push((batch) =>
        batch.set(doc(db, `${sheetName}_collections`, docId), {
          ...clean,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });
    sheet.X.forEach((exp, idx) => {
      const clean = sanitizeExpensePayload(exp);
      const docId = `${sheetName === 'shop' ? 'sx' : 'wx'}_${idx}_${Date.now()}`;
      writeOps.push((batch) =>
        batch.set(doc(db, `${sheetName}_expenses`, docId), {
          ...clean,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });
  };

  pushSheetDocs('warehouse', state);
  pushSheetDocs('shop', state.shop);

  await commitBatchedOps(writeOps, 'cloud_restore');
}

export async function clearStockEntriesFresh(
  uid: string,
  options: { scope: 'both' | 'warehouse' | 'shop'; zeroOpeningStock?: boolean }
): Promise<{ warehouseDeleted: number; shopDeleted: number }> {
  const targetSheets: ('warehouse' | 'shop')[] =
    options.scope === 'both' ? ['warehouse', 'shop'] : [options.scope];

  let warehouseDeleted = 0;
  let shopDeleted = 0;

  for (const sheet of targetSheets) {
    const colName = sheet === 'shop' ? 'shop_entries' : 'warehouse_entries';
    const deleted = await clearCollectionPaginated(colName);
    if (sheet === 'shop') shopDeleted = deleted;
    else warehouseDeleted = deleted;

    if (options.zeroOpeningStock) {
      const metaCol = sheet === 'shop' ? 'shop_meta' : 'warehouse_meta';
      const metaRef = doc(db, metaCol, 'config');
      try {
        const snap = await getDoc(metaRef);
        if (snap.exists()) {
          const data = snap.data();
          const currentProducts = Array.isArray(data.P) ? (data.P as Product[]) : [];
          const zeroed = sanitizeProducts(
            currentProducts.map((p) => ({ ...p, o: 0 }))
          );
          await updateDoc(metaRef, {
            P: zeroed,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `${metaCol}/config`);
      }
    }
  }

  return { warehouseDeleted, shopDeleted };
}

function safeDocIdFromBackup(rawId: unknown, prefix: string, idx: number): string {
  if (typeof rawId === 'string' && /^[a-zA-Z0-9_\-]{1,128}$/.test(rawId)) {
    return rawId;
  }
  return `${prefix}_${idx}_${Date.now()}`.slice(0, 128);
}

export async function restoreFullCloudBackup(
  state: WarehouseState,
  extras: Partial<FullCloudBackupPayload['extras']> | undefined,
  uid: string
): Promise<void> {
  await replaceCloudFromState(state, uid);
  if (!extras || typeof extras !== 'object') return;

  const restoreSimpleCollection = async <T,>(
    colName: keyof FullCloudBackupPayload['extras'],
    prefix: string,
    sanitize: (raw: Record<string, unknown>) => T | null
  ) => {
    const rawList = extras[colName];
    if (!Array.isArray(rawList)) return;
    await clearCollectionPaginated(colName, colName === 'staff_access' ? MAIN_ADMIN_EMAIL : undefined);
    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
    rawList.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const raw = item as Record<string, unknown>;
      const clean = sanitize(raw);
      if (!clean) return;
      const docId =
        colName === 'staff_access' || colName === 'user_avatars'
          ? normalizeEmail(String(raw.email || raw.id || ''))
          : safeDocIdFromBackup(raw.id, prefix, idx);
      if (!docId) return;
      if (colName === 'staff_access' && docId === MAIN_ADMIN_EMAIL) return;
      if (colName === 'staff_access') {
        ops.push((batch) =>
          batch.set(doc(db, colName, docId), {
            ...clean,
            addedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } else if (colName === 'user_avatars') {
        ops.push((batch) =>
          batch.set(doc(db, colName, docId), {
            ...clean,
            updatedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        ops.push((batch) =>
          batch.set(doc(db, colName, docId), {
            ...clean,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    await commitBatchedOps(ops, `${colName}_restore`);
  };

  await restoreSimpleCollection('salesman_expenses', 'smx', (raw) => {
    const email = normalizeEmail(String(raw.email || ''));
    if (!isValidEmail(email)) return null;
    return sanitizeSalesmanExpensePayload({
      d: String(raw.d || ''),
      rep: String(raw.rep || 'Salesman'),
      email,
      sheet: raw.sheet === 'shop' ? 'shop' : 'warehouse',
      category: String(raw.category || 'Other') as SalesmanExpenseCategory,
      note: String(raw.note || ''),
      amt: Number(raw.amt) || 0,
    });
  });

  await restoreSimpleCollection('client_balances', 'cb', (raw) =>
    sanitizeClientBalancePayload(raw as any)
  );
  await restoreSimpleCollection('emp_advances', 'ea', (raw) =>
    sanitizeEmpAdvancePayload(raw as any)
  );
  await restoreSimpleCollection('detailed_expenses', 'dx', (raw) =>
    sanitizeDetailedExpensePayload(raw as any)
  );
  await restoreSimpleCollection('ghadheer_entries', 'gh', (raw) =>
    sanitizeGhadheerPayload(raw as any)
  );
  await restoreSimpleCollection('packing_days', 'pk', (raw) =>
    sanitizePackingDayPayload(raw as any)
  );
  await restoreSimpleCollection('munna_loads', 'ml', (raw) =>
    sanitizeMunnaLoadPayload(raw as any)
  );
  await restoreSimpleCollection('staff_access', 'st', (raw) => {
    const email = normalizeEmail(String(raw.email || raw.id || ''));
    const role = raw.role;
    if (
      !isValidEmail(email) ||
      (role !== 'admin' && role !== 'shop_staff' && role !== 'warehouse_staff' && role !== 'salesman')
    ) {
      return null;
    }
    return sanitizeStaffPayload(
      email,
      role,
      String(raw.name || ''),
      raw.repName ? String(raw.repName) : undefined,
      raw.assignedSheet === 'shop' ? 'shop' : 'warehouse',
      {
        canViewSales: raw.canViewSales !== false,
        canViewDeliveries: raw.canViewDeliveries !== false,
        canAddSale: raw.canAddSale === true,
        canViewStock: raw.canViewStock !== false,
        canViewExpenses: raw.canViewExpenses !== false,
        canViewCustomers: raw.canViewCustomers !== false,
        canViewCollections: raw.canViewCollections !== false,
        canViewReports: raw.canViewReports !== false,
        canViewUtilities: raw.canViewUtilities !== false,
      },
      raw.phone ? String(raw.phone) : undefined
    );
  });
  await restoreSimpleCollection('user_avatars', 'av', (raw) => {
    const email = normalizeEmail(String(raw.email || raw.id || ''));
    const photoData = typeof raw.photoData === 'string' ? raw.photoData : '';
    if (
      !isValidEmail(email) ||
      photoData.length < MIN_AVATAR_LENGTH ||
      photoData.length > MAX_AVATAR_LENGTH ||
      !AVATAR_DATA_URL_PATTERN.test(photoData)
    ) {
      return null;
    }
    return { email, photoData };
  });
}
