import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  Boxes,
  Briefcase,
  CloudUpload,
  LayoutGrid,
  LogOut,
  Moon,
  Package,
  Plus,
  Receipt,
  Settings,
  Sun,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  STORAGE_KEY,
  THEME_KEY,
  alignProducts,
  calcEntryTotal,
  computeStock,
  fmt,
  fmtSAR,
  freshState,
  getSheet,
  loadState,
  sumQty,
  todayISO,
} from './data/seed';
import {
  CollectionItem,
  Entry,
  EntryDraft,
  ExpenseItem,
  PaymentStatus,
  Product,
  SalesmanExpenseItem,
  SheetData,
  SheetId,
  StaffMember,
  StaffProfile,
  TabId,
  ThemeMode,
  UserRole,
  ViewScope,
  WarehouseState,
} from './types/warehouse';
import { AccessPendingScreen, SignInScreen } from './components/AuthGate';
import { AccountsHubView } from './components/AccountsHubView';
import { AddEntryView } from './components/AddEntryView';
import { AdminSalesmenView } from './components/AdminSalesmenView';
import { ClientBalanceView } from './components/ClientBalanceView';
import { CollectView } from './components/CollectView';
import { DayView } from './components/DayView';
import { EmpAdvanceView } from './components/EmpAdvanceView';
import { ExpensesView } from './components/ExpensesView';
import { GhadheerView } from './components/GhadheerView';
import { MoreView } from './components/MoreView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { BrandLogo } from './components/BrandLogo';
import { DuplicateMergeModal } from './components/DuplicateMergeModal';
import { ProfileAvatar } from './components/ProfileAvatar';
import { PackingLoadingView } from './components/PackingLoadingView';
import { ReportsView } from './components/ReportsView';
import { SalesmanView } from './components/SalesmanView';
import { StockView } from './components/StockView';
import { processAvatarFile } from './lib/avatarImage';
import {
  DuplicateGroup,
  buildMergedEntry,
  findDayDuplicateGroups,
} from './lib/duplicateMerge';
import { auth, extractFirestoreError, googleProvider } from './lib/firebase';
import { LanguageSwitcher, useI18n } from './lib/i18n';
import { normalizeEmail } from './lib/validation';
import {
  FullCloudBackupPayload,
  addEntryToCloud,
  addExpenseInCloud,
  addProductToCloud,
  addSalesmanExpenseInCloud,
  deleteCollectionInCloud,
  deleteEntryInCloud,
  deleteExpenseInCloud,
  deleteSalesmanExpenseInCloud,
  deleteUserAvatar,
  exportFullCloudBackup,
  loadHistoryByDateRange,
  mergeDuplicateEntriesInCloud,
  removeStaffAccess,
  replaceCloudFromState,
  resolveUserProfile,
  restoreFullCloudBackup,
  saveCollectionInCloud,
  saveSheetConfigInCloud,
  saveUserAvatar,
  setSalesmanStockVisibility,
  subscribeAdminLayer,
  subscribeOwnAvatar,
  subscribeOwnStaffProfile,
  subscribeSalesmanLayer,
  subscribeShopLayer,
  subscribeWarehouseStaffLayer,
  updateEntryBySalesmanInCloud,
  updateEntryInCloud,
  updateEntryPaymentInCloud,
  upsertStaffAccess,
} from './lib/firestoreStore';

function mergeById<T extends { id?: string; d: string }>(live: T[], archived: T[]): T[] {
  if (archived.length === 0) return live;
  const map = new Map<string, T>();
  for (const item of archived) {
    if (item.id) map.set(item.id, item);
  }
  const withoutId: T[] = [];
  for (const item of live) {
    if (item.id) map.set(item.id, item);
    else withoutId.push(item);
  }
  return [...Array.from(map.values()), ...withoutId].sort((a, b) => a.d.localeCompare(b.d));
}

const ADMIN_INVENTORY_NAV: {
  id: TabId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'day', label: 'Dashboard', Icon: LayoutGrid },
  { id: 'stock', label: 'Stock & Total', Icon: Package },
  { id: 'add', label: 'New Entry', Icon: Plus },
];

const ADMIN_LEDGERS_NAV: {
  id: TabId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'hub', label: 'Accounts Hub', Icon: Briefcase },
  { id: 'salesmen', label: 'Salesmen Daily', Icon: UserCheck },
  { id: 'collect', label: 'Collection', Icon: Wallet },
  { id: 'reports', label: 'Pending & Reports', Icon: TrendingUp },
  { id: 'clients', label: 'Client Balance', Icon: Users },
  { id: 'advances', label: 'Emp Advances', Icon: UserCheck },
  { id: 'expenses', label: 'Expenses', Icon: Receipt },
  { id: 'ghadheer', label: 'Ghadheer Ledger', Icon: Truck },
  { id: 'packing', label: 'Packing & Loading', Icon: Boxes },
];

const ADMIN_SYSTEM_NAV: {
  id: TabId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [{ id: 'more', label: 'Tools & Staff', Icon: Settings }];

const ADMIN_ONLY_TABS: TabId[] = [
  'collect',
  'hub',
  'salesmen',
  'reports',
  'clients',
  'advances',
  'expenses',
  'ghadheer',
  'packing',
];

const SHOP_NAV_ITEMS: {
  id: TabId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'day', label: 'Shop', Icon: LayoutGrid },
  { id: 'add', label: 'Add Entry', Icon: Plus },
  { id: 'stock', label: 'Shop Stock', Icon: Package },
  { id: 'more', label: 'Account', Icon: Settings },
];

const WAREHOUSE_STAFF_NAV_ITEMS: {
  id: TabId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'day', label: 'Warehouse', Icon: LayoutGrid },
  { id: 'add', label: 'Add Entry', Icon: Plus },
  { id: 'stock', label: 'WH Stock', Icon: Package },
  { id: 'more', label: 'Account', Icon: Settings },
];

const SALESMAN_NAV_ITEMS: {
  id: TabId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'day', label: 'My Sales', Icon: LayoutGrid },
  { id: 'add', label: 'New Sale', Icon: Plus },
  { id: 'stock', label: 'Stock', Icon: Package },
  { id: 'more', label: 'Account', Icon: Settings },
];

const emptyDraft = (sheet: SheetId = 'warehouse'): EntryDraft => ({
  sheet,
  t: 'sale',
  rep: '',
  cl: '',
  q: {},
  retUnit: 'carton',
  amtOverride: '',
  payStatus: 'pending',
  paidAmt: '',
  payNote: '',
  editIndex: null,
});

const emptySheetData = (): SheetData => ({
  P: [],
  E: [],
  R: [],
  C: [],
  X: [],
  sb: 0,
});

export function App() {
  const { t } = useI18n();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [userProfile, setUserProfile] = useState<StaffProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [whConfig, setWhConfig] = useState<{ P: Product[]; R: string[]; sb: number; exists: boolean }>(
    { P: [], R: [], sb: 0, exists: true }
  );
  const [whConfigLoaded, setWhConfigLoaded] = useState(false);
  const [whEntries, setWhEntries] = useState<Entry[]>([]);
  const [whCollections, setWhCollections] = useState<CollectionItem[]>([]);
  const [whExpenses, setWhExpenses] = useState<ExpenseItem[]>([]);

  const [shopConfig, setShopConfig] = useState<{ P: Product[]; R: string[]; sb: number; exists: boolean }>(
    { P: [], R: [], sb: 0, exists: true }
  );
  const [shopConfigLoaded, setShopConfigLoaded] = useState(false);
  const [shopEntries, setShopEntries] = useState<Entry[]>([]);
  const [shopCollections, setShopCollections] = useState<CollectionItem[]>([]);
  const [shopExpenses, setShopExpenses] = useState<ExpenseItem[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [avatarMap, setAvatarMap] = useState<Record<string, string>>({});
  const [salesmanExpenses, setSalesmanExpenses] = useState<SalesmanExpenseItem[]>([]);

  // On-demand loaded older history (merged with live 500-most-recent listeners)
  const [archWhEntries, setArchWhEntries] = useState<Entry[]>([]);
  const [archShopEntries, setArchShopEntries] = useState<Entry[]>([]);
  const [archWhCollections, setArchWhCollections] = useState<CollectionItem[]>([]);
  const [archShopCollections, setArchShopCollections] = useState<CollectionItem[]>([]);
  const [archWhExpenses, setArchWhExpenses] = useState<ExpenseItem[]>([]);
  const [archShopExpenses, setArchShopExpenses] = useState<ExpenseItem[]>([]);
  const [archSalesmanExpenses, setArchSalesmanExpenses] = useState<SalesmanExpenseItem[]>([]);
  const [loadedRangeLabel, setLoadedRangeLabel] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [dayMergeOpen, setDayMergeOpen] = useState(false);

  const [initializingCloud, setInitializingCloud] = useState(false);

  const [tab, setTab] = useState<TabId>('day');
  const [scope, setScope] = useState<ViewScope>('warehouse');
  const [date, setDate] = useState<string>(() => todayISO());
  const [draft, setDraft] = useState<EntryDraft>(() => emptyDraft('warehouse'));
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY) as ThemeMode | null;
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // Ignore
    }
    return 'dark';
  });

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const configDebounceRef = useRef<{ warehouse?: number; shop?: number }>({});
  const signingOutRef = useRef(false);
  const whConfigRef = useRef(whConfig);
  const shopConfigRef = useRef(shopConfig);

  useEffect(() => {
    whConfigRef.current = whConfig;
  }, [whConfig]);

  useEffect(() => {
    shopConfigRef.current = shopConfig;
  }, [shopConfig]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const reportCloudError = useCallback(
    (err: unknown, contextLabel = 'Cloud sync') => {
      const info = extractFirestoreError(err);
      console.error(`${contextLabel} error:`, info);
      if (info.isPermission) {
        const msg = info.path
          ? `Permission denied (${info.path}). Ask Main Admin to check your role.`
          : 'Your account does not have permission for this action.';
        setCloudNotice(msg);
        showToast('Action not permitted');
        return;
      }
      if (info.isInternalOrTransient) {
        const msg = `${contextLabel} hit a temporary internal/connection error. Please retry.`;
        setCloudNotice(msg);
        showToast(msg);
        return;
      }
      const msg = `${contextLabel}: ${info.message}`;
      setCloudNotice(msg);
      showToast(info.message.slice(0, 80));
    },
    [showToast]
  );

  if (fatalError) {
    throw fatalError;
  }

  const resetSessionState = useCallback(() => {
    setUser(null);
    setUserRole(null);
    setUserProfile(null);
    setWhConfig({ P: [], R: [], sb: 0, exists: true });
    setWhConfigLoaded(false);
    setWhEntries([]);
    setWhCollections([]);
    setWhExpenses([]);
    setShopConfig({ P: [], R: [], sb: 0, exists: true });
    setShopConfigLoaded(false);
    setShopEntries([]);
    setShopCollections([]);
    setShopExpenses([]);
    setStaffList([]);
    setAvatarMap({});
    setSalesmanExpenses([]);
    setArchWhEntries([]);
    setArchShopEntries([]);
    setArchWhCollections([]);
    setArchShopCollections([]);
    setArchWhExpenses([]);
    setArchShopExpenses([]);
    setArchSalesmanExpenses([]);
    setLoadedRangeLabel(null);
    setTab('day');
    setScope('warehouse');
    setDraft(emptyDraft('warehouse'));
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setAuthError(null);
      if (!nextUser) {
        signingOutRef.current = false;
        resetSessionState();
        setAuthReady(true);
        return;
      }
      signingOutRef.current = false;
      setUser(nextUser);
      try {
        const profile = await resolveUserProfile(nextUser.email);
        const resolved = profile?.role ?? null;
        setUserProfile(profile);
        setUserRole(resolved);
        if (resolved === 'shop_staff') {
          setScope('shop');
          setDraft(emptyDraft('shop'));
          setTab((cur) => (ADMIN_ONLY_TABS.includes(cur) ? 'day' : cur));
        } else if (resolved === 'warehouse_staff') {
          setScope('warehouse');
          setDraft(emptyDraft('warehouse'));
          setTab((cur) => (ADMIN_ONLY_TABS.includes(cur) ? 'day' : cur));
        } else if (resolved === 'salesman' && profile) {
          setScope(profile.assignedSheet);
          setDraft({ ...emptyDraft(profile.assignedSheet), rep: profile.repName });
          setTab((cur) => (ADMIN_ONLY_TABS.includes(cur) ? 'day' : cur));
        }
      } catch (err) {
        const info = extractFirestoreError(err);
        if (info.isPermission) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        } else {
          reportCloudError(err, 'Role check');
        }
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [resetSessionState, reportCloudError]);

  const uid = user?.uid;

  // Shop layer subscription (Admin & Shop Staff ONLY)
  useEffect(() => {
    if (!authReady || !uid || (userRole !== 'admin' && userRole !== 'shop_staff')) return;
    const unsub = subscribeShopLayer(
      (cfg) => {
        setShopConfig(cfg);
        setShopConfigLoaded(true);
      },
      (entries) => setShopEntries(entries),
      (err) => {
        if (signingOutRef.current || !auth.currentUser) return;
        reportCloudError(err, 'Shop sync');
      }
    );
    return unsub;
  }, [authReady, uid, userRole, reportCloudError]);

  // Warehouse Staff layer subscription (Warehouse Staff ONLY)
  useEffect(() => {
    if (!authReady || !uid || userRole !== 'warehouse_staff') return;
    const unsub = subscribeWarehouseStaffLayer(
      (cfg) => {
        setWhConfig(cfg);
        setWhConfigLoaded(true);
      },
      (entries) => setWhEntries(entries),
      (err) => {
        if (signingOutRef.current || !auth.currentUser) return;
        reportCloudError(err, 'Warehouse sync');
      }
    );
    return unsub;
  }, [authReady, uid, userRole, reportCloudError]);

  // Admin Warehouse + Collections + Staff subscription (Admin ONLY)
  useEffect(() => {
    if (!authReady || !uid || userRole !== 'admin') return;
    const unsub = subscribeAdminLayer({
      onWarehouseConfig: (cfg) => {
        setWhConfig(cfg);
        setWhConfigLoaded(true);
      },
      onWarehouseEntries: setWhEntries,
      onWarehouseCollections: setWhCollections,
      onWarehouseExpenses: setWhExpenses,
      onShopCollections: setShopCollections,
      onShopExpenses: setShopExpenses,
      onStaffList: setStaffList,
      onAvatars: setAvatarMap,
      onSalesmanExpenses: setSalesmanExpenses,
      onError: (err) => {
        if (signingOutRef.current || !auth.currentUser) return;
        reportCloudError(err, 'Cloud sync');
      },
    });
    return unsub;
  }, [authReady, uid, userRole, reportCloudError]);

  // Dual-source Salesman layer subscription (Salesman ONLY — own entries across BOTH WH & Shop + own expenses)
  const salesmanSheet = userProfile?.assignedSheet || 'warehouse';
  const salesmanRepName = (userProfile?.repName || '').trim();
  const userEmailForAvatar = user?.email || '';
  useEffect(() => {
    if (!authReady || !uid || userRole !== 'salesman' || !userEmailForAvatar) return;
    const unsub = subscribeSalesmanLayer(salesmanRepName, userEmailForAvatar, {
      onWarehouseConfig: (cfg) => {
        setWhConfig(cfg);
        setWhConfigLoaded(true);
      },
      onWarehouseEntries: setWhEntries,
      onShopConfig: (cfg) => {
        setShopConfig(cfg);
        setShopConfigLoaded(true);
      },
      onShopEntries: setShopEntries,
      onExpenses: setSalesmanExpenses,
      onError: (err) => {
        if (signingOutRef.current || !auth.currentUser) return;
        reportCloudError(err, 'Salesman sync');
      },
    });
    return unsub;
  }, [authReady, uid, userRole, salesmanRepName, userEmailForAvatar, reportCloudError]);

  // Own profile avatar live listener for staff/salesman accounts (Admin gets all via subscribeAdminLayer)
  useEffect(() => {
    if (!authReady || !uid || !userEmailForAvatar) return;
    if (
      userRole !== 'shop_staff' &&
      userRole !== 'warehouse_staff' &&
      userRole !== 'salesman'
    ) {
      return;
    }
    const key = normalizeEmail(userEmailForAvatar);
    const unsub = subscribeOwnAvatar(userEmailForAvatar, (photoData) => {
      setAvatarMap(photoData ? { [key]: photoData } : {});
    });
    return unsub;
  }, [authReady, uid, userRole, userEmailForAvatar]);

  // Own staff_access profile live listener for salesmen so Admin toggling Stock ON/OFF applies instantly
  useEffect(() => {
    if (!authReady || !uid || userRole !== 'salesman' || !userEmailForAvatar) return;
    const unsub = subscribeOwnStaffProfile(userEmailForAvatar, (profile) => {
      if (profile) {
        setUserProfile(profile);
        if (profile.role === 'salesman' && profile.canViewStock === false) {
          setTab((curr) => (curr === 'stock' ? 'day' : curr));
        }
      }
    });
    return unsub;
  }, [authReady, uid, userRole, userEmailForAvatar]);

  // Theme management
  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore
    }
    const root = document.documentElement;
    const apply = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
      root.classList.toggle('dark', isDark);
    };
    apply();

    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [theme]);

  // Cleanup debounce timers on unmount
  useEffect(() => {
    const timers = configDebounceRef.current;
    return () => {
      if (timers.warehouse) window.clearTimeout(timers.warehouse);
      if (timers.shop) window.clearTimeout(timers.shop);
    };
  }, []);

  const state: WarehouseState = useMemo(() => {
    const mergedWhEntries = mergeById(whEntries, archWhEntries);
    const mergedShopEntries = mergeById(shopEntries, archShopEntries);
    const mergedWhCols =
      userRole === 'admin' ? mergeById(whCollections, archWhCollections) : [];
    const mergedShopCols =
      userRole === 'admin' ? mergeById(shopCollections, archShopCollections) : [];
    const mergedWhExps =
      userRole === 'admin' ? mergeById(whExpenses, archWhExpenses) : [];
    const mergedShopExps =
      userRole === 'admin' ? mergeById(shopExpenses, archShopExpenses) : [];

    const shopSheet: SheetData = {
      P: shopConfig.P,
      E: mergedShopEntries,
      R: shopConfig.R,
      C: mergedShopCols,
      X: mergedShopExps,
      sb: shopConfig.sb,
    };

    if (userRole === 'warehouse_staff') {
      return {
        P: whConfig.P,
        E: mergedWhEntries,
        R: whConfig.R,
        C: [],
        X: [],
        sb: whConfig.sb,
        shop: emptySheetData(),
      };
    }

    if (userRole !== 'admin' && userRole !== 'salesman') {
      return {
        ...emptySheetData(),
        shop: shopSheet,
      };
    }

    const alignedShopP =
      whConfig.P.length > 0 ? alignProducts(whConfig.P, shopConfig.P) : shopConfig.P;

    return {
      P: whConfig.P,
      E: mergedWhEntries,
      R: whConfig.R,
      C: mergedWhCols,
      X: mergedWhExps,
      sb: whConfig.sb,
      shop: {
        ...shopSheet,
        P: alignedShopP,
      },
    };
  }, [
    userRole,
    whConfig,
    whEntries,
    whCollections,
    whExpenses,
    shopConfig,
    shopEntries,
    shopCollections,
    shopExpenses,
    archWhEntries,
    archShopEntries,
    archWhCollections,
    archShopCollections,
    archWhExpenses,
    archShopExpenses,
  ]);

  const stockTotals = useMemo(() => {
    const wh =
      userRole === 'admin' || userRole === 'warehouse_staff' || userRole === 'salesman'
        ? computeStock(state).reduce((acc, item) => acc + item.c, 0)
        : 0;
    const shop =
      userRole === 'admin' || userRole === 'shop_staff' || userRole === 'salesman'
        ? computeStock(state.shop).reduce((acc, item) => acc + item.c, 0)
        : 0;
    return { wh, shop, total: wh + shop };
  }, [state, userRole]);

  const dayDuplicateGroups = useMemo(
    () => (userRole === 'admin' ? findDayDuplicateGroups(state, date) : []),
    [userRole, state, date]
  );

  const mergedSalesmanExpenses = useMemo(
    () => mergeById(salesmanExpenses, archSalesmanExpenses),
    [salesmanExpenses, archSalesmanExpenses]
  );

  const hasLocalDeviceData = useMemo(() => {
    try {
      return Boolean(localStorage.getItem(STORAGE_KEY));
    } catch {
      return false;
    }
  }, []);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const message = err instanceof Error ? err.message : 'Sign-in failed';
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Browser blocked the Google sign-in popup inside the preview frame. Tap "Open in New Tab" below and sign in there.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(
          'Sign-in popup was closed before finishing. Try again, or tap "Open in New Tab" below to sign in directly.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `This domain (${window.location.hostname}) is not authorized in Firebase Auth. Add it in Firebase Console → Authentication → Authorized Domains.`
        );
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Network error during Google sign-in. Check your connection and try again.');
      } else if (
        code === 'auth/internal-error' ||
        message.toLowerCase().includes('internal error')
      ) {
        setAuthError(
          'Google sign-in hit a browser/frame internal error. Tap "Open in New Tab to Sign In" below and sign in there.'
        );
      } else if (code === 'auth/web-storage-unsupported') {
        setAuthError(
          'Browser storage is blocked in this frame. Tap "Open in New Tab to Sign In" below and allow cookies.'
        );
      } else {
        setAuthError(message);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleRefreshRole = async () => {
    if (!user) return;
    const profile = await resolveUserProfile(user.email);
    const resolved = profile?.role ?? null;
    setUserProfile(profile);
    setUserRole(resolved);
    if (resolved === 'shop_staff') {
      setScope('shop');
      setDraft(emptyDraft('shop'));
      setTab('day');
    } else if (resolved === 'warehouse_staff') {
      setScope('warehouse');
      setDraft(emptyDraft('warehouse'));
      setTab('day');
    } else if (resolved === 'salesman' && profile) {
      setScope(profile.assignedSheet);
      setDraft({ ...emptyDraft(profile.assignedSheet), rep: profile.repName });
      setTab('day');
    }
  };

  const handleSignOut = async () => {
    signingOutRef.current = true;
    const timers = configDebounceRef.current;
    if (timers.warehouse) window.clearTimeout(timers.warehouse);
    if (timers.shop) window.clearTimeout(timers.shop);
    configDebounceRef.current = {};
    setSigningIn(false);
    setAuthError(null);
    resetSessionState();
    try {
      await signOut(auth);
      showToast('Signed out');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-out failed';
      setAuthError(msg);
    } finally {
      signingOutRef.current = false;
    }
  };

  const handleInitializeCloud = async (source: 'local' | 'seed') => {
    if (!user || userRole !== 'admin') return;
    setInitializingCloud(true);
    try {
      const data = source === 'local' ? loadState() : freshState();
      await replaceCloudFromState(data, user.uid);
      showToast('Cloud register initialized');
    } catch (err) {
      reportCloudError(err, 'Cloud setup');
    } finally {
      setInitializingCloud(false);
    }
  };

  const switchTab = (next: TabId) => {
    const isRestricted =
      userRole === 'shop_staff' || userRole === 'warehouse_staff' || userRole === 'salesman';
    if (isRestricted && ADMIN_ONLY_TABS.includes(next)) return;
    if (next === 'add' && (draft.editIndex === null || isRestricted)) {
      const targetSheet: SheetId =
        userRole === 'shop_staff'
          ? 'shop'
          : userRole === 'warehouse_staff'
          ? 'warehouse'
          : userRole === 'salesman'
          ? draft.sheet === 'shop'
            ? 'shop'
            : draft.sheet === 'warehouse'
            ? 'warehouse'
            : salesmanSheet
          : scope === 'shop'
          ? 'shop'
          : 'warehouse';
      if (draft.sheet !== targetSheet || draft.editIndex !== null || userRole === 'salesman') {
        setDraft({
          ...emptyDraft(targetSheet),
          rep: userRole === 'salesman' ? salesmanRepName : '',
        });
      }
    }
    setTab(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSaveEntry = async () => {
    if (!user || !userRole) return;
    const isShopStaffRole = userRole === 'shop_staff';
    const isWhStaffRole = userRole === 'warehouse_staff';
    const isSalesmanRole = userRole === 'salesman';
    const targetSheet: SheetId = isShopStaffRole
      ? 'shop'
      : isWhStaffRole
      ? 'warehouse'
      : draft.sheet;
    const targetType = draft.t;

    if (
      (isShopStaffRole || isWhStaffRole || isSalesmanRole) &&
      (targetType === 'in' || targetType === 'xfer')
    ) {
      showToast('Stock In / Transfer is Main Admin only');
      return;
    }

    if (isSalesmanRole && !salesmanRepName.trim()) {
      showToast('Ask Main Admin to assign your Rep Name first');
      return;
    }

    const effectiveRep = isSalesmanRole ? salesmanRepName.trim() : draft.rep.trim();

    const cleanQ: Record<string, number> = {};
    for (const k in draft.q) {
      const v = Number(draft.q[k]);
      if (v > 0) cleanQ[k] = v;
    }
    if (Object.keys(cleanQ).length === 0) {
      showToast('Enter at least one quantity');
      return;
    }
    if (targetType === 'sale' && !effectiveRep) {
      showToast('Select a sales person');
      return;
    }

    const activeSheetProducts = getSheet(state, targetSheet).P;
    const autoAmt = calcEntryTotal(activeSheetProducts, cleanQ);
    const finalAmt =
      isShopStaffRole || isWhStaffRole
        ? autoAmt
        : draft.amtOverride.trim() !== '' && Number.isFinite(Number(draft.amtOverride))
        ? Math.max(0, Math.round(Number(draft.amtOverride) * 100) / 100)
        : autoAmt;
    const wasEdit = draft.editIndex !== null && (userRole === 'admin' || isSalesmanRole);
    const sheetEntries = targetSheet === 'shop' ? state.shop.E : state.E;
    const existingEntry =
      wasEdit && draft.editIndex !== null ? sheetEntries[draft.editIndex] : undefined;

    const finalPayStatus: PaymentStatus =
      isSalesmanRole && wasEdit && existingEntry
        ? existingEntry.payStatus || 'pending'
        : targetType === 'sale'
        ? draft.payStatus
        : 'pending';
    const finalPaidAmt =
      isSalesmanRole && wasEdit && existingEntry
        ? Number(existingEntry.paidAmt) || 0
        : finalPayStatus === 'pending'
        ? 0
        : draft.paidAmt.trim() !== '' && Number.isFinite(Number(draft.paidAmt))
        ? Math.max(0, Math.round(Number(draft.paidAmt) * 100) / 100)
        : finalAmt;
    const finalPayNote =
      isSalesmanRole && wasEdit && existingEntry
        ? existingEntry.payNote || ''
        : targetType === 'sale' && finalPayStatus !== 'pending'
        ? draft.payNote.trim()
        : '';

    const newEntry: Entry = {
      t: targetType,
      d: date,
      rep: effectiveRep,
      cl: draft.cl.trim() || (targetType === 'xfer' ? 'Shop transfer' : ''),
      q: cleanQ,
      ...(targetType === 'ret' ? { retUnit: draft.retUnit } : {}),
      amt: targetType === 'sale' ? finalAmt : 0,
      payStatus: finalPayStatus,
      paidAmt: finalPaidAmt,
      payNote: finalPayNote,
    };

    try {
      if (wasEdit && draft.editIndex !== null) {
        const targetId = existingEntry?.id;
        if (targetId) {
          if (isSalesmanRole) {
            await updateEntryBySalesmanInCloud(targetSheet, targetId, newEntry);
          } else {
            await updateEntryInCloud(targetSheet, targetId, newEntry);
          }
        }
      } else {
        await addEntryToCloud(targetSheet, newEntry, user.uid);
      }

      setDraft({
        ...emptyDraft(targetSheet),
        rep: isSalesmanRole ? salesmanRepName : '',
      });
      showToast(
        wasEdit
          ? 'Entry updated'
          : targetType === 'xfer'
          ? 'Transferred to Shop'
          : targetType === 'ret'
          ? `Return saved (${draft.retUnit === 'tray' ? 'Tray' : 'Carton'})`
          : `${targetSheet === 'shop' ? 'Shop' : 'Warehouse'} saved${
              targetType === 'sale' && finalAmt > 0 ? ` · ${fmtSAR(finalAmt)}` : ''
            }`
      );
      if (wasEdit) {
        switchTab('day');
      }
    } catch (err) {
      reportCloudError(err, 'Save entry');
    }
  };

  const handleEditEntry = (sheet: SheetId, index: number) => {
    if (userRole !== 'admin' && userRole !== 'salesman') return;
    const sheetData = sheet === 'shop' ? state.shop : state;
    const entry = sheetData.E[index];
    if (!entry) return;
    if (
      userRole === 'salesman' &&
      (entry.rep || '').trim() !== salesmanRepName
    ) {
      showToast('You can only edit your own bills');
      return;
    }
    setDate(entry.d);
    const autoAmt = calcEntryTotal(sheetData.P, entry.q);
    const hasCustomAmt = Number(entry.amt) > 0 && Math.abs(Number(entry.amt) - autoAmt) > 0.01;
    setDraft({
      sheet,
      t: entry.t,
      rep: entry.rep,
      cl: entry.cl,
      q: { ...entry.q },
      retUnit: entry.retUnit === 'tray' ? 'tray' : 'carton',
      amtOverride: hasCustomAmt ? String(entry.amt) : '',
      payStatus:
        entry.payStatus === 'cash' || entry.payStatus === 'transfer'
          ? entry.payStatus
          : 'pending',
      paidAmt: Number(entry.paidAmt) > 0 ? String(entry.paidAmt) : '',
      payNote: entry.payNote || '',
      editIndex: index,
    });
    setTab('add');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleUpdatePayment = async (
    sheet: SheetId,
    index: number,
    patch: { payStatus: PaymentStatus; paidAmt: number; payNote?: string }
  ) => {
    if (!userRole) return;
    if (userRole === 'salesman') {
      showToast('Payment status can only be changed by Main Admin');
      return;
    }
    if (userRole === 'shop_staff' && sheet !== 'shop') return;
    if (userRole === 'warehouse_staff' && sheet !== 'warehouse') return;
    const sheetData = sheet === 'shop' ? state.shop : state;
    const entry = sheetData.E[index];
    const targetId = entry?.id;
    if (!targetId) {
      showToast('Entry is still syncing — try again in a moment');
      return;
    }
    if (entry.t !== 'sale') {
      showToast('Payment status is only for Sale entries');
      return;
    }
    try {
      await updateEntryPaymentInCloud(sheet, targetId, patch);
      const patchFn = (prev: Entry[]) =>
        prev.map((e) =>
          e.id === targetId
            ? {
                ...e,
                payStatus: patch.payStatus,
                paidAmt: patch.payStatus === 'pending' ? 0 : patch.paidAmt,
                ...(patch.payNote !== undefined ? { payNote: patch.payNote } : {}),
              }
            : e
        );
      if (sheet === 'shop') setArchShopEntries(patchFn);
      else setArchWhEntries(patchFn);
      const label =
        patch.payStatus === 'cash'
          ? `Cash Paid · ${fmtSAR(patch.paidAmt)} received`
          : patch.payStatus === 'transfer'
          ? `Transfer · ${fmtSAR(patch.paidAmt)} received`
          : 'Marked Pending';
      showToast(label);
    } catch (err) {
      reportCloudError(err, 'Payment update');
    }
  };

  const handleDeleteEntry = async (sheet: SheetId, index: number) => {
    if (userRole !== 'admin') return;
    const sheetData = sheet === 'shop' ? state.shop : state;
    const entry = sheetData.E[index];
    const targetId = entry?.id;
    if (!targetId) {
      showToast('Entry is still syncing — try again in a moment');
      return;
    }
    try {
      await deleteEntryInCloud(sheet, targetId, entry.t);
      if (sheet === 'shop') {
        setArchShopEntries((prev) => prev.filter((e) => e.id !== targetId));
      } else {
        setArchWhEntries((prev) => prev.filter((e) => e.id !== targetId));
        if (entry.t === 'xfer') {
          setArchShopEntries((prev) => prev.filter((e) => e.id !== `${targetId}_in`));
        }
      }
      showToast(
        sheet === 'warehouse' && entry.t === 'xfer'
          ? 'Transfer deleted from Warehouse & Shop'
          : 'Entry deleted'
      );
    } catch (err) {
      reportCloudError(err, 'Delete entry');
    }
  };

  const handleMergeDuplicateGroup = async (
    keepSheet: SheetId,
    keepEntryId: string,
    mergedEntry: Entry,
    deleteTargets: { sheet: SheetId; id: string }[]
  ) => {
    if (userRole !== 'admin') return;
    try {
      await mergeDuplicateEntriesInCloud(keepSheet, keepEntryId, mergedEntry, deleteTargets);
      const delIds = new Set(deleteTargets.map((d) => `${d.sheet}__${d.id}`));
      setArchWhEntries((prev) => prev.filter((e) => !delIds.has(`warehouse__${e.id}`)));
      setArchShopEntries((prev) => prev.filter((e) => !delIds.has(`shop__${e.id}`)));
      showToast('Duplicates merged — single entry kept');
    } catch (err) {
      reportCloudError(err, 'Merge duplicates');
    }
  };

  const handleMergeAllExactDuplicates = async (groups: DuplicateGroup[]) => {
    if (userRole !== 'admin' || groups.length === 0) return;
    let mergedCount = 0;
    for (const g of groups) {
      if (g.kind !== 'exact' || g.items.length < 2) continue;
      const primary = g.items[0];
      if (!primary.entry.id) continue;
      const others = g.items.slice(1);
      const products = primary.sheet === 'shop' ? state.shop.P : state.P;
      const merged = buildMergedEntry(
        primary.entry,
        others.map((o) => o.entry),
        products,
        false
      );
      const deleteTargets = others
        .filter((o) => Boolean(o.entry.id))
        .map((o) => ({ sheet: o.sheet, id: o.entry.id! }));
      await mergeDuplicateEntriesInCloud(primary.sheet, primary.entry.id, merged, deleteTargets);
      mergedCount++;
    }
    if (mergedCount > 0) {
      showToast(`Auto-merged ${mergedCount} exact duplicate group${mergedCount === 1 ? '' : 's'}`);
    }
  };

  const handleMergeDraftWithExisting = async (matchSheet: SheetId, matchIdx: number) => {
    if (!userRole) return;
    if (userRole === 'salesman') {
      showToast('Edit the existing bill or ask Main Admin to merge');
      return;
    }
    const sheetData = matchSheet === 'shop' ? state.shop : state;
    const existing = sheetData.E[matchIdx];
    if (!existing?.id) {
      showToast('Existing entry is still syncing — try again');
      return;
    }
    if (existing.t !== 'sale') {
      setDraft(emptyDraft(draft.sheet));
      showToast('Used existing entry (duplicate avoided)');
      switchTab('day');
      return;
    }

    const total = Number(existing.amt) > 0 ? Number(existing.amt) : calcEntryTotal(sheetData.P, existing.q);
    const nextPayStatus: PaymentStatus =
      draft.payStatus !== 'pending' ? draft.payStatus : existing.payStatus || 'pending';
    const nextPaidAmt =
      nextPayStatus === 'pending'
        ? 0
        : draft.paidAmt.trim() !== '' && Number.isFinite(Number(draft.paidAmt))
        ? Math.max(0, Math.round(Number(draft.paidAmt) * 100) / 100)
        : Number(existing.paidAmt) > 0
        ? Number(existing.paidAmt)
        : total;
    const combinedNote = Array.from(
      new Set([(existing.payNote || '').trim(), draft.payNote.trim()].filter(Boolean))
    )
      .join(' · ')
      .slice(0, 200);

    try {
      if (userRole === 'admin' && draft.cl.trim() && !existing.cl.trim()) {
        await updateEntryInCloud(matchSheet, existing.id, {
          ...existing,
          cl: draft.cl.trim(),
          payStatus: nextPayStatus,
          paidAmt: nextPaidAmt,
          payNote: combinedNote,
        });
      } else {
        await updateEntryPaymentInCloud(matchSheet, existing.id, {
          payStatus: nextPayStatus,
          paidAmt: nextPaidAmt,
          payNote: combinedNote,
        });
      }
      setDraft(emptyDraft(draft.sheet));
      showToast('Merged into existing bill (no double count)');
      switchTab('day');
    } catch (err) {
      reportCloudError(err, 'Merge entry');
    }
  };

  const handleLoadDateRange = async (startDate: string, endDate: string) => {
    if (!user || userRole !== 'admin') return;
    setLoadingHistory(true);
    try {
      const res = await loadHistoryByDateRange(startDate, endDate, true);
      setArchWhEntries((prev) => mergeById(res.whEntries, prev));
      setArchShopEntries((prev) => mergeById(res.shopEntries, prev));
      setArchWhCollections((prev) => mergeById(res.whCollections, prev));
      setArchShopCollections((prev) => mergeById(res.shopCollections, prev));
      setArchWhExpenses((prev) => mergeById(res.whExpenses, prev));
      setArchShopExpenses((prev) => mergeById(res.shopExpenses, prev));
      setArchSalesmanExpenses((prev) => mergeById(res.salesmanExpenses, prev));
      const from = startDate <= endDate ? startDate : endDate;
      const to = startDate <= endDate ? endDate : startDate;
      setLoadedRangeLabel(`${from} → ${to}`);
      showToast(
        res.totalLoaded > 0
          ? `Loaded ${res.totalLoaded} records (${from} → ${to})`
          : `No records found in ${from} → ${to}`
      );
    } catch (err) {
      reportCloudError(err, 'Load history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleClearLoadedHistory = () => {
    setArchWhEntries([]);
    setArchShopEntries([]);
    setArchWhCollections([]);
    setArchShopCollections([]);
    setArchWhExpenses([]);
    setArchShopExpenses([]);
    setArchSalesmanExpenses([]);
    setLoadedRangeLabel(null);
    showToast('Cleared extra loaded history (showing latest 500 live)');
  };

  const scheduleConfigSave = (sheet: SheetId, nextData: Pick<SheetData, 'P' | 'R' | 'sb'>) => {
    if (!user || userRole !== 'admin') return;
    const existingTimer = configDebounceRef.current[sheet];
    if (existingTimer) window.clearTimeout(existingTimer);
    configDebounceRef.current[sheet] = window.setTimeout(() => {
      void saveSheetConfigInCloud(sheet, nextData, user.uid)
        .then(() => {
          setCloudNotice(null);
        })
        .catch((err) => {
          reportCloudError(err, sheet === 'shop' ? 'Shop stock save' : 'Warehouse stock save');
        });
    }, 1000);
  };

  const handleUpdateOpening = (sheet: SheetId, index: number, opening: number) => {
    if (userRole !== 'admin') return;
    if (sheet === 'shop') {
      const prev = shopConfigRef.current;
      const nextP = prev.P.map((p, i) => (i === index ? { ...p, o: opening } : p));
      const nextCfg = { ...prev, P: nextP };
      shopConfigRef.current = nextCfg;
      setShopConfig(nextCfg);
      scheduleConfigSave('shop', { P: nextP, R: prev.R, sb: prev.sb });
    } else {
      const prev = whConfigRef.current;
      const nextP = prev.P.map((p, i) => (i === index ? { ...p, o: opening } : p));
      const nextCfg = { ...prev, P: nextP };
      whConfigRef.current = nextCfg;
      setWhConfig(nextCfg);
      scheduleConfigSave('warehouse', { P: nextP, R: prev.R, sb: prev.sb });
    }
  };

  const handleUpdatePrice = (
    sheet: SheetId,
    index: number,
    price: number,
    syncBoth = false
  ) => {
    if (userRole !== 'admin') return;
    const safePrice = Number.isFinite(price) && price >= 0 ? Math.round(price * 100) / 100 : 0;
    if (syncBoth || sheet === 'shop') {
      const prev = shopConfigRef.current;
      if (prev.P[index]) {
        const nextP = prev.P.map((p, i) => (i === index ? { ...p, p: safePrice } : p));
        const nextCfg = { ...prev, P: nextP };
        shopConfigRef.current = nextCfg;
        setShopConfig(nextCfg);
        scheduleConfigSave('shop', { P: nextP, R: prev.R, sb: prev.sb });
      }
    }
    if (syncBoth || sheet === 'warehouse') {
      const prev = whConfigRef.current;
      if (prev.P[index]) {
        const nextP = prev.P.map((p, i) => (i === index ? { ...p, p: safePrice } : p));
        const nextCfg = { ...prev, P: nextP };
        whConfigRef.current = nextCfg;
        setWhConfig(nextCfg);
        scheduleConfigSave('warehouse', { P: nextP, R: prev.R, sb: prev.sb });
      }
    }
  };

  const handleRenameProduct = (index: number, group: string, size: string) => {
    if (userRole !== 'admin') return;
    const cleanG = group.trim().toUpperCase().slice(0, 60);
    const cleanS = size.trim().slice(0, 60);
    if (!cleanG || !cleanS) {
      showToast('Enter both brand and size');
      return;
    }
    const prevWh = whConfigRef.current;
    const prevShop = shopConfigRef.current;
    const dup = prevWh.P.some(
      (p, i) =>
        i !== index &&
        p.g.toLowerCase() === cleanG.toLowerCase() &&
        p.s.toLowerCase() === cleanS.toLowerCase()
    );
    if (dup) {
      showToast(`${cleanG} ${cleanS} already exists`);
      return;
    }
    if (prevWh.P[index]) {
      const nextP = prevWh.P.map((p, i) => (i === index ? { ...p, g: cleanG, s: cleanS } : p));
      const nextCfg = { ...prevWh, P: nextP };
      whConfigRef.current = nextCfg;
      setWhConfig(nextCfg);
      scheduleConfigSave('warehouse', { P: nextP, R: prevWh.R, sb: prevWh.sb });
    }
    if (prevShop.P[index]) {
      const nextP = prevShop.P.map((p, i) => (i === index ? { ...p, g: cleanG, s: cleanS } : p));
      const nextCfg = { ...prevShop, P: nextP };
      shopConfigRef.current = nextCfg;
      setShopConfig(nextCfg);
      scheduleConfigSave('shop', { P: nextP, R: prevShop.R, sb: prevShop.sb });
    }
    showToast(`Renamed to ${cleanG} ${cleanS} · Synced to both`);
  };

  const handleToggleHideProduct = (index: number, hide: boolean) => {
    if (userRole !== 'admin') return;
    const prevWh = whConfigRef.current;
    const prevShop = shopConfigRef.current;
    const targetName = prevWh.P[index] ? `${prevWh.P[index].g} ${prevWh.P[index].s}` : 'Item';
    const patchItem = (p: Product, i: number): Product => {
      if (i !== index) return p;
      const next: Product = { g: p.g, s: p.s, o: p.o, p: p.p };
      if (hide) next.hidden = true;
      return next;
    };
    if (prevWh.P[index]) {
      const nextP = prevWh.P.map(patchItem);
      const nextCfg = { ...prevWh, P: nextP };
      whConfigRef.current = nextCfg;
      setWhConfig(nextCfg);
      scheduleConfigSave('warehouse', { P: nextP, R: prevWh.R, sb: prevWh.sb });
    }
    if (prevShop.P[index]) {
      const nextP = prevShop.P.map(patchItem);
      const nextCfg = { ...prevShop, P: nextP };
      shopConfigRef.current = nextCfg;
      setShopConfig(nextCfg);
      scheduleConfigSave('shop', { P: nextP, R: prevShop.R, sb: prevShop.sb });
    }
    showToast(
      hide
        ? `Archived ${targetName} (history kept safe)`
        : `Restored ${targetName} to active stock`
    );
  };

  const handleUpdateStartBalance = (sheet: SheetId, sb: number) => {
    if (userRole !== 'admin') return;
    if (sheet === 'shop') {
      const prev = shopConfigRef.current;
      const nextCfg = { ...prev, sb };
      shopConfigRef.current = nextCfg;
      setShopConfig(nextCfg);
      scheduleConfigSave('shop', { P: prev.P, R: prev.R, sb });
    } else {
      const prev = whConfigRef.current;
      const nextCfg = { ...prev, sb };
      whConfigRef.current = nextCfg;
      setWhConfig(nextCfg);
      scheduleConfigSave('warehouse', { P: prev.P, R: prev.R, sb });
    }
  };

  const handleAddProduct = async (
    targetSheet: SheetId,
    product: Product,
    openings?: { warehouse: number; shop: number }
  ) => {
    if (!user || userRole !== 'admin') return;
    try {
      await addProductToCloud(
        targetSheet,
        product,
        whConfigRef.current,
        shopConfigRef.current,
        user.uid,
        openings
      );
      showToast(`Added ${product.g} ${product.s} · Synced to Warehouse & Shop`);
    } catch (err) {
      reportCloudError(err, 'Add item');
    }
  };

  const handleSaveCollection = async (
    sheet: SheetId,
    item: CollectionItem,
    editIdx: number | null
  ) => {
    if (!user || userRole !== 'admin') return;
    const sheetData = sheet === 'shop' ? state.shop : state;
    const editId = editIdx !== null ? sheetData.C[editIdx]?.id : undefined;
    try {
      await saveCollectionInCloud(sheet, item, user.uid, editId);
      showToast(editIdx !== null ? 'Collection updated' : 'Collection saved');
    } catch (err) {
      reportCloudError(err, 'Save collection');
    }
  };

  const handleDeleteCollection = async (sheet: SheetId, index: number) => {
    if (userRole !== 'admin') return;
    const sheetData = sheet === 'shop' ? state.shop : state;
    const targetId = sheetData.C[index]?.id;
    if (!targetId) return;
    try {
      await deleteCollectionInCloud(sheet, targetId);
      if (sheet === 'shop') setArchShopCollections((prev) => prev.filter((c) => c.id !== targetId));
      else setArchWhCollections((prev) => prev.filter((c) => c.id !== targetId));
      showToast('Collection deleted');
    } catch (err) {
      reportCloudError(err, 'Delete collection');
    }
  };

  const handleAddExpense = async (sheet: SheetId, exp: ExpenseItem) => {
    if (!user || userRole !== 'admin') return;
    try {
      await addExpenseInCloud(sheet, exp, user.uid);
      showToast('Expense added');
    } catch (err) {
      reportCloudError(err, 'Add expense');
    }
  };

  const handleDeleteExpense = async (sheet: SheetId, index: number) => {
    if (userRole !== 'admin') return;
    const sheetData = sheet === 'shop' ? state.shop : state;
    const targetId = sheetData.X[index]?.id;
    if (!targetId) return;
    try {
      await deleteExpenseInCloud(sheet, targetId);
      if (sheet === 'shop') setArchShopExpenses((prev) => prev.filter((x) => x.id !== targetId));
      else setArchWhExpenses((prev) => prev.filter((x) => x.id !== targetId));
      showToast('Expense deleted');
    } catch (err) {
      reportCloudError(err, 'Delete expense');
    }
  };

  const handleAddRep = async (sheet: SheetId, rep: string) => {
    if (!user || userRole !== 'admin') return;
    const cfg = sheet === 'shop' ? shopConfigRef.current : whConfigRef.current;
    if (cfg.R.some((r) => r.toLowerCase() === rep.toLowerCase())) {
      showToast('Name already exists');
      return;
    }
    const nextR = [...cfg.R, rep].sort();
    try {
      await saveSheetConfigInCloud(sheet, { P: cfg.P, R: nextR, sb: cfg.sb }, user.uid);
      showToast(`Added ${rep}`);
    } catch (err) {
      reportCloudError(err, 'Add sales rep');
    }
  };

  const handleRemoveRep = async (sheet: SheetId, rep: string) => {
    if (!user || userRole !== 'admin') return;
    const cfg = sheet === 'shop' ? shopConfigRef.current : whConfigRef.current;
    const nextR = cfg.R.filter((r) => r !== rep);
    try {
      await saveSheetConfigInCloud(sheet, { P: cfg.P, R: nextR, sb: cfg.sb }, user.uid);
    } catch (err) {
      reportCloudError(err, 'Remove sales rep');
    }
  };

  const handleAddStaff = async (
    email: string,
    role: UserRole,
    name: string,
    repName?: string,
    assignedSheet?: SheetId,
    canViewStock?: boolean
  ) => {
    if (!user || userRole !== 'admin') return;
    let finalRep = repName?.trim();
    if (role === 'salesman' && finalRep) {
      const allKnownReps = Array.from(
        new Set([...whConfigRef.current.R, ...shopConfigRef.current.R])
      );
      const exactMatch = allKnownReps.find(
        (r) => r.trim().toLowerCase() === finalRep!.toLowerCase()
      );
      if (exactMatch) finalRep = exactMatch.trim();
    }
    try {
      await upsertStaffAccess(email, role, name, user.uid, finalRep, assignedSheet, canViewStock);
      const roleLabel =
        role === 'admin'
          ? 'Main Admin'
          : role === 'salesman'
          ? `Salesman (${assignedSheet === 'shop' ? 'Shop' : 'WH'} · ${finalRep || ''})`
          : role === 'warehouse_staff'
          ? 'Warehouse Only'
          : 'Shop Only';
      showToast(`${email} assigned ${roleLabel}`);
    } catch (err) {
      reportCloudError(err, 'Staff access');
    }
  };

  const handleToggleSalesmanStock = async (email: string, canViewStock: boolean) => {
    if (!user || userRole !== 'admin') return;
    try {
      await setSalesmanStockVisibility(email, canViewStock, user.uid);
      showToast(
        `${email}: Stock page ${canViewStock ? 'shown' : 'hidden'}`
      );
    } catch (err) {
      reportCloudError(err, 'Stock access');
    }
  };

  const handleAddSalesmanExpense = async (
    item: Omit<SalesmanExpenseItem, 'id' | 'createdAtMs'>
  ) => {
    if (!user || (userRole !== 'admin' && userRole !== 'salesman')) return;
    try {
      await addSalesmanExpenseInCloud(item, user.uid);
      showToast(`Expense added · ${fmtSAR(item.amt)}`);
    } catch (err) {
      reportCloudError(err, 'Add expense');
    }
  };

  const handleDeleteSalesmanExpense = async (expenseId: string) => {
    if (userRole !== 'admin' && userRole !== 'salesman') return;
    try {
      await deleteSalesmanExpenseInCloud(expenseId);
      setArchSalesmanExpenses((prev) => prev.filter((x) => x.id !== expenseId));
      showToast('Expense deleted');
    } catch (err) {
      reportCloudError(err, 'Delete expense');
    }
  };

  const handleRemoveStaff = async (email: string) => {
    if (userRole !== 'admin') return;
    try {
      await removeStaffAccess(email);
      showToast(`Removed ${email}`);
    } catch (err) {
      reportCloudError(err, 'Remove staff');
    }
  };

  const handleUploadAvatar = async (email: string, file: File) => {
    if (!user || userRole !== 'admin') return;
    try {
      const fittedDataUrl = await processAvatarFile(file);
      await saveUserAvatar(email, fittedDataUrl, user.uid);
      showToast('Profile photo updated (auto-fitted)');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Photo upload failed';
      if (msg.toLowerCase().includes('permission')) {
        reportCloudError(err, 'Profile photo');
      } else {
        showToast(msg.slice(0, 80));
      }
    }
  };

  const handleDeleteAvatar = async (email: string) => {
    if (userRole !== 'admin') return;
    try {
      await deleteUserAvatar(email);
      showToast('Profile photo deleted');
    } catch (err) {
      reportCloudError(err, 'Delete photo');
    }
  };

  const quickToggleTheme = () => {
    const isDarkNow = document.documentElement.classList.contains('dark');
    setTheme(isDarkNow ? 'light' : 'dark');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#eef4f1] dark:bg-[#0a0c0a] flex flex-col items-center justify-center gap-3">
        <BrandLogo variant="badge" className="w-14 h-14 shadow-lg" alt="Dorar Warehouse logo" />
        <div className="text-sm font-semibold text-slate-500 dark:text-slate-400">
          Loading Dorar Warehouse...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        onSignIn={handleSignIn}
        signingIn={signingIn}
        errorMsg={authError}
      />
    );
  }

  if (!userRole) {
    return (
      <AccessPendingScreen
        user={user}
        onRefresh={handleRefreshRole}
        onSignOut={handleSignOut}
      />
    );
  }

  const isShopOnly = userRole === 'shop_staff';
  const isWarehouseOnly = userRole === 'warehouse_staff';
  const isSalesman = userRole === 'salesman';
  const isRestrictedStaff = isShopOnly || isWarehouseOnly || isSalesman;
  const salesmanCanViewStock = !isSalesman || userProfile?.canViewStock !== false;
  const currentUserAvatar = user.email ? avatarMap[normalizeEmail(user.email)] : undefined;
  const staffNavItems = isSalesman
    ? salesmanCanViewStock
      ? SALESMAN_NAV_ITEMS
      : SALESMAN_NAV_ITEMS.filter((item) => item.id !== 'stock')
    : isShopOnly
    ? SHOP_NAV_ITEMS
    : WAREHOUSE_STAFF_NAV_ITEMS;
  const tabTitle: Record<TabId, string> = isSalesman
    ? {
        day: t('my_sales'),
        stock: t('stock'),
        add: t('new_sale'),
        collect: t('my_sales'),
        hub: t('my_sales'),
        salesmen: t('my_sales'),
        clients: t('my_sales'),
        advances: t('my_sales'),
        expenses: t('my_sales'),
        ghadheer: t('my_sales'),
        packing: t('my_sales'),
        reports: t('my_sales'),
        more: t('account'),
      }
    : isShopOnly
    ? {
        day: t('shop'),
        stock: t('shop_stock'),
        add: t('add_entry'),
        collect: t('shop'),
        hub: t('shop'),
        salesmen: t('shop'),
        clients: t('shop'),
        advances: t('shop'),
        expenses: t('shop'),
        ghadheer: t('shop'),
        packing: t('shop'),
        reports: t('shop'),
        more: t('account'),
      }
    : isWarehouseOnly
    ? {
        day: t('warehouse'),
        stock: t('wh_stock'),
        add: t('add_entry'),
        collect: t('warehouse'),
        hub: t('warehouse'),
        salesmen: t('warehouse'),
        clients: t('warehouse'),
        advances: t('warehouse'),
        expenses: t('warehouse'),
        ghadheer: t('warehouse'),
        packing: t('warehouse'),
        reports: t('warehouse'),
        more: t('account'),
      }
    : {
        day: t('dashboard'),
        stock: t('stock'),
        add: t('new_entry'),
        collect: t('collection'),
        hub: t('ledgers'),
        salesmen: t('salesmen_daily'),
        clients: t('client_balance'),
        advances: t('emp_advances'),
        expenses: t('expenses'),
        ghadheer: t('ghadheer'),
        packing: t('packing_loading'),
        reports: t('pending_reports'),
        more: t('more'),
      };

  const needsInitialCloudSetup =
    userRole === 'admin' && whConfigLoaded && !whConfig.exists;
  const shopNotInitializedForStaff =
    isShopOnly && shopConfigLoaded && !shopConfig.exists;
  const warehouseNotInitializedForStaff =
    isWarehouseOnly && whConfigLoaded && !whConfig.exists;

  const isLedgerTabActive = ADMIN_ONLY_TABS.includes(tab);

  return (
    <div className="min-h-screen bg-[#eef4f1] dark:bg-[#0a0c0a] text-[#141A17] dark:text-white flex flex-col lg:flex-row relative">
      {/* Subtle atmospheric Aqua Glow top aura in dark mode matching reference palette */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] hidden dark:block bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(45,226,196,0.16),rgba(28,36,32,0.28)_45%,transparent_78%)]"
        aria-hidden="true"
      />
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:start-0 bg-white dark:bg-[#0f1512]/95 dark:backdrop-blur-md border-e border-[#cfddd6] dark:border-[#26322c] z-30">
        <div className="px-5 py-5 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center gap-3">
          <BrandLogo
            variant="badge"
            className="w-10 h-10 shrink-0 shadow-xs"
            alt="Dorar Warehouse logo"
          />
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight text-[#141A17] dark:text-white truncate">
              {isSalesman ? 'Dorar Salesman' : isShopOnly ? 'Dorar Shop' : 'Dorar Warehouse'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {isSalesman
                ? `${salesmanRepName || t('salesman_mode')} · ${t('wh')} & ${t('shop')}`
                : isShopOnly
                ? t('shop_entry_mode')
                : isWarehouseOnly
                ? t('wh_entry_mode')
                : t('wh_shop_ledgers')}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-4 overflow-y-auto" aria-label="Main navigation">
          {isRestrictedStaff ? (
            <div className="space-y-1">
              {staffNavItems.map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => switchTab(id)}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] hover:text-[#141A17] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>
                      {isSalesman
                        ? id === 'day'
                          ? t('my_sales')
                          : id === 'add'
                          ? t('new_sale')
                          : id === 'stock'
                          ? t('stock')
                          : t('account')
                        : id === 'day'
                        ? isShopOnly
                          ? t('shop')
                          : t('warehouse')
                        : id === 'add'
                        ? t('add_entry')
                        : id === 'stock'
                        ? isShopOnly
                          ? t('shop_stock')
                          : t('wh_stock')
                        : id === 'more'
                        ? t('account')
                        : label}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('inventory')}
                </div>
                {ADMIN_INVENTORY_NAV.map(({ id, label, Icon }) => {
                  const active = tab === id;
                  const navLabel =
                    id === 'day'
                      ? t('dashboard')
                      : id === 'stock'
                      ? t('stock_and_total')
                      : id === 'add'
                      ? t('new_entry')
                      : label;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => switchTab(id)}
                      className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] hover:text-[#141A17] dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{navLabel}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('accounts_ops')}
                </div>
                {ADMIN_LEDGERS_NAV.map(({ id, label, Icon }) => {
                  const active = tab === id;
                  const navLabel =
                    id === 'hub'
                      ? t('accounts_hub')
                      : id === 'salesmen'
                      ? t('salesmen_daily')
                      : id === 'collect'
                      ? t('collection')
                      : id === 'reports'
                      ? t('pending_reports')
                      : id === 'clients'
                      ? t('client_balance')
                      : id === 'advances'
                      ? t('emp_advances')
                      : id === 'expenses'
                      ? t('expenses')
                      : id === 'ghadheer'
                      ? t('ghadheer_ledger')
                      : id === 'packing'
                      ? t('packing_loading')
                      : label;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => switchTab(id)}
                      className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] hover:text-[#141A17] dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{navLabel}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('system')}
                </div>
                {ADMIN_SYSTEM_NAV.map(({ id, label, Icon }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => switchTab(id)}
                      className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] hover:text-[#141A17] dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{id === 'more' ? t('tools_staff') : label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </nav>

        <div className="p-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-2">
          {!isShopOnly && !isSalesman && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{t('warehouse')}</span>
              <span className="font-num font-semibold text-slate-700 dark:text-slate-300">
                {fmt(stockTotals.wh)}
              </span>
            </div>
          )}
          {!isWarehouseOnly && !isSalesman && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{t('shop')}</span>
              <span className="font-num font-semibold text-slate-700 dark:text-slate-300">
                {fmt(stockTotals.shop)}
              </span>
            </div>
          )}
          {!isRestrictedStaff && (
            <div className="flex items-center justify-between text-xs pt-1 border-t border-[#e2ece7] dark:border-[#26322c]">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{t('total_stock')}</span>
              <span className="font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                {fmt(stockTotals.total)}
              </span>
            </div>
          )}
          <div className="pt-2 mt-1 border-t border-[#e2ece7] dark:border-[#26322c] flex items-center gap-2.5">
            <ProfileAvatar
              src={currentUserAvatar}
              name={user.displayName || undefined}
              email={user.email || undefined}
              role={userRole}
              sizeClass="w-9 h-9"
              textClass="text-xs font-bold"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#141A17] dark:text-white truncate">
                {user.email || 'Signed in'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isSalesman
                  ? `${t('salesman_mode')} · ${salesmanRepName || t('pending')}`
                  : isShopOnly
                  ? t('shop_staff')
                  : isWarehouseOnly
                  ? t('wh_staff')
                  : t('main_admin')}
              </div>
            </div>
          </div>

          <LanguageSwitcher variant="sidebar" />
          <button
            type="button"
            onClick={quickToggleTheme}
            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#cfddd6] dark:border-[#26322c] text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-center gap-2 hover:bg-[#eef4f1] dark:hover:bg-[#222c27] transition-colors"
          >
            <Sun className="w-4 h-4 hidden dark:block" />
            <Moon className="w-4 h-4 block dark:hidden" />
            <span className="dark:hidden">{t('switch_dark')}</span>
            <span className="hidden dark:inline">{t('switch_light')}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center justify-center gap-2 hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('sign_out')}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top App Bar */}
      <header className="lg:hidden sticky top-0 z-30 pt-safe bg-white/95 dark:bg-[#0f1512]/90 backdrop-blur-md border-b border-[#cfddd6]/80 dark:border-[#26322c]">
        <div className="h-14 px-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => switchTab(tab === 'more' ? 'day' : 'more')}
            aria-label="Open menu and settings"
            className="min-h-[44px] px-1.5 flex items-center gap-2 rounded-xl hover:bg-[#e2ece7] dark:hover:bg-[#222c27] transition-colors shrink-0"
          >
            <BrandLogo
              variant="badge"
              className="w-8 h-8 shrink-0 shadow-xs"
              alt="Dorar logo"
            />
            <span className="text-base font-bold tracking-tight text-[#141A17] dark:text-white truncate max-w-[140px]">
              {tabTitle[tab]}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <LanguageSwitcher variant="compact" />
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={quickToggleTheme}
              aria-label="Toggle color theme"
              className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-[#e2ece7] dark:hover:bg-[#222c27] transition-colors"
            >
              <Sun className="w-5 h-5 hidden dark:block" />
              <Moon className="w-5 h-5 block dark:hidden" />
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label={t('sign_out')}
              title={t('sign_out')}
              className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 lg:ps-64 pb-[calc(80px+env(safe-area-inset-bottom,0px))] lg:pb-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-6 space-y-4">
          {cloudNotice && (
            <div
              role="alert"
              className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
            >
              <span className="break-words min-w-0">{cloudNotice}</span>
              <button
                type="button"
                onClick={() => setCloudNotice(null)}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-200/70 dark:bg-amber-900/60 text-[11px] font-bold text-amber-950 dark:text-amber-100 shrink-0"
              >
                {t('dismiss')}
              </button>
            </div>
          )}

          {needsInitialCloudSetup && (
            <section className="bg-[#141A17] dark:bg-[#141A17] border border-transparent dark:border-[#26322c] text-white rounded-[24px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold text-[#c8ff4d]">
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>{t('init_cloud_title')}</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {t('init_cloud_desc')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasLocalDeviceData && (
                  <button
                    type="button"
                    disabled={initializingCloud}
                    onClick={() => void handleInitializeCloud('local')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white text-[#141A17] text-xs sm:text-sm font-bold hover:bg-[#e6fbf5] disabled:opacity-60 whitespace-nowrap"
                  >
                    {initializingCloud ? t('syncing') : t('sync_device_data')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={initializingCloud}
                  onClick={() => void handleInitializeCloud('seed')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs sm:text-sm font-bold disabled:opacity-60 whitespace-nowrap"
                >
                  {initializingCloud ? t('loading') : t('load_original_sheet')}
                </button>
              </div>
            </section>
          )}

          {shopNotInitializedForStaff && (
            <section className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-2xl p-4 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              Shop catalog is waiting for Main Admin initialization. Ask Main Admin to sign in once and initialize the cloud sheet.
            </section>
          )}

          {warehouseNotInitializedForStaff && (
            <section className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-2xl p-4 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              Warehouse catalog is waiting for Main Admin initialization. Ask Main Admin to sign in once and initialize the cloud sheet.
            </section>
          )}

          {tab === 'day' && isSalesman && (
            <SalesmanView
              state={state}
              defaultSheet={salesmanSheet}
              repName={salesmanRepName}
              userEmail={user.email || ''}
              displayName={userProfile?.name || user.displayName || undefined}
              avatarSrc={currentUserAvatar}
              date={date}
              onDateChange={setDate}
              expenses={mergedSalesmanExpenses}
              onAddNewEntry={(preferredSheet) => {
                setDraft({
                  ...emptyDraft(preferredSheet || salesmanSheet),
                  rep: salesmanRepName,
                });
                setTab('add');
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              onSaveSale={async (targetSheet, entry, editEntryId) => {
                if (!user || !salesmanRepName.trim()) {
                  showToast('Ask Main Admin to assign your Rep Name first');
                  return;
                }
                try {
                  if (editEntryId) {
                    await updateEntryBySalesmanInCloud(targetSheet, editEntryId, entry);
                    showToast(`Sale updated · ${fmt(sumQty(entry.q))} qty`);
                  } else {
                    await addEntryToCloud(targetSheet, entry, user.uid);
                    const statusText =
                      entry.payStatus === 'cash'
                        ? 'Cash Paid'
                        : entry.payStatus === 'transfer'
                        ? 'Transfer'
                        : 'Pending';
                    showToast(`Sale saved · ${fmt(sumQty(entry.q))} qty (${statusText})`);
                  }
                } catch (err) {
                  reportCloudError(err, 'Save sale');
                }
              }}
              onSaveReturn={async (targetSheet, entry, editEntryId) => {
                if (!user || !salesmanRepName.trim()) {
                  showToast('Ask Main Admin to assign your Rep Name first');
                  return;
                }
                try {
                  if (editEntryId) {
                    await updateEntryBySalesmanInCloud(targetSheet, editEntryId, entry);
                    showToast(
                      `Return updated · ${entry.retUnit === 'tray' ? 'Tray' : 'Carton'}`
                    );
                  } else {
                    await addEntryToCloud(targetSheet, entry, user.uid);
                    showToast(
                      `Return saved · ${entry.retUnit === 'tray' ? 'Tray' : 'Carton'}`
                    );
                  }
                } catch (err) {
                  reportCloudError(err, 'Save return');
                }
              }}
              onEditEntry={handleEditEntry}
              onAddExpense={handleAddSalesmanExpense}
              onDeleteExpense={handleDeleteSalesmanExpense}
              onToast={showToast}
            />
          )}

          {tab === 'day' && !isSalesman && (
            <>
              {userRole === 'admin' && dayDuplicateGroups.length > 0 && (
                <div
                  role="alert"
                  className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
                >
                  <div>
                    <strong>
                      {dayDuplicateGroups.length} possible duplicate{' '}
                      {dayDuplicateGroups.length === 1 ? 'entry' : 'entries'} on {date}.
                    </strong>{' '}
                    Auto-merge to prevent double-counting WH/Shop stock &amp; sales.
                  </div>
                  <button
                    type="button"
                    onClick={() => setDayMergeOpen(true)}
                    className="min-h-[36px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0a0c0a] font-bold whitespace-nowrap"
                  >
                    {t('review_merge')}
                  </button>
                </div>
              )}
              <DayView
                state={state}
                userRole={userRole}
                userEmail={user.email || ''}
                scope={isShopOnly ? 'shop' : isWarehouseOnly ? 'warehouse' : scope}
                onScopeChange={isRestrictedStaff ? () => {} : setScope}
                date={date}
                onDateChange={setDate}
                onAddNew={(targetSheet) => {
                  const allowedSheet: SheetId = isShopOnly
                    ? 'shop'
                    : isWarehouseOnly
                    ? 'warehouse'
                    : targetSheet;
                  setDraft(emptyDraft(allowedSheet));
                  setTab('add');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                onEditEntry={handleEditEntry}
                onDeleteEntry={(sheet, idx) => void handleDeleteEntry(sheet, idx)}
                onUpdatePayment={(sheet, idx, patch) => void handleUpdatePayment(sheet, idx, patch)}
                onGoStockScope={(targetScope) => {
                  setScope(isShopOnly ? 'shop' : isWarehouseOnly ? 'warehouse' : targetScope);
                  switchTab('stock');
                }}
                onToast={showToast}
              />
            </>
          )}

          {tab === 'add' && (
            <AddEntryView
              state={state}
              userRole={userRole}
              date={date}
              draft={draft}
              onDateChange={setDate}
              onDraftChange={setDraft}
              onSave={() => void handleSaveEntry()}
              onUpdatePrice={userRole === 'admin' ? handleUpdatePrice : undefined}
              assignedSheet={isSalesman ? salesmanSheet : undefined}
              lockedRepName={isSalesman ? salesmanRepName : undefined}
              onMergeWithExisting={(mSheet, mIdx) => void handleMergeDraftWithExisting(mSheet, mIdx)}
              onCancelEdit={() => {
                setDraft({
                  ...emptyDraft(
                    isSalesman
                      ? draft.sheet
                      : isShopOnly
                      ? 'shop'
                      : isWarehouseOnly
                      ? 'warehouse'
                      : scope === 'shop'
                      ? 'shop'
                      : 'warehouse'
                  ),
                  rep: isSalesman ? salesmanRepName : '',
                });
                switchTab('day');
              }}
            />
          )}

          {tab === 'stock' && salesmanCanViewStock && (
            <StockView
              state={state}
              userRole={userRole}
              scope={isShopOnly ? 'shop' : isWarehouseOnly ? 'warehouse' : scope}
              onScopeChange={isShopOnly || isWarehouseOnly ? () => {} : setScope}
              date={date}
              onDateChange={setDate}
              onUpdateOpening={handleUpdateOpening}
              onUpdatePrice={handleUpdatePrice}
              onRenameProduct={handleRenameProduct}
              onToggleHideProduct={handleToggleHideProduct}
              onAddProduct={(targetSheet, product, openings) =>
                void handleAddProduct(targetSheet, product, openings)
              }
              onToast={showToast}
            />
          )}

          {tab === 'collect' && userRole === 'admin' && (
            <CollectView
              state={state}
              scope={scope}
              onScopeChange={setScope}
              date={date}
              onDateChange={setDate}
              onUpdateStartBalance={handleUpdateStartBalance}
              onSaveCollection={(sheet, item, editIdx) =>
                void handleSaveCollection(sheet, item, editIdx)
              }
              onDeleteCollection={(sheet, idx) => void handleDeleteCollection(sheet, idx)}
              onAddExpense={(sheet, exp) => void handleAddExpense(sheet, exp)}
              onDeleteExpense={(sheet, idx) => void handleDeleteExpense(sheet, idx)}
              onUpdatePayment={(sheet, idx, patch) => void handleUpdatePayment(sheet, idx, patch)}
              onToast={showToast}
            />
          )}

          {tab === 'hub' && userRole === 'admin' && (
            <AccountsHubView onNavigate={switchTab} />
          )}

          {tab === 'salesmen' && userRole === 'admin' && (
            <AdminSalesmenView
              state={state}
              staffList={staffList}
              avatarMap={avatarMap}
              salesmanExpenses={mergedSalesmanExpenses}
              date={date}
              currentUid={user?.uid}
              onDateChange={setDate}
              onBack={() => switchTab('hub')}
              onUpdatePayment={(sheet, idx, patch) => void handleUpdatePayment(sheet, idx, patch)}
              onAddExpense={handleAddSalesmanExpense}
              onDeleteExpense={handleDeleteSalesmanExpense}
              onMergeGroup={handleMergeDuplicateGroup}
              onMergeAllExact={handleMergeAllExactDuplicates}
              onGoStaffSetup={() => switchTab('more')}
              onToast={showToast}
            />
          )}

          {tab === 'clients' && userRole === 'admin' && (
            <ClientBalanceView
              uid={user.uid}
              onBack={() => switchTab('hub')}
              onToast={showToast}
              onFatalError={(err) => reportCloudError(err, 'Client balance')}
            />
          )}

          {tab === 'advances' && userRole === 'admin' && (
            <EmpAdvanceView
              uid={user.uid}
              onBack={() => switchTab('hub')}
              onToast={showToast}
              onFatalError={(err) => reportCloudError(err, 'Employee advances')}
            />
          )}

          {tab === 'expenses' && userRole === 'admin' && (
            <ExpensesView
              uid={user.uid}
              onBack={() => switchTab('hub')}
              onToast={showToast}
              onFatalError={(err) => reportCloudError(err, 'Expenses')}
            />
          )}

          {tab === 'ghadheer' && userRole === 'admin' && (
            <GhadheerView
              uid={user.uid}
              state={state}
              onPushToStock={async (sheet, entry) => {
                await addEntryToCloud(sheet, entry, user.uid);
              }}
              onBack={() => switchTab('hub')}
              onToast={showToast}
              onFatalError={(err) => reportCloudError(err, 'Ghadheer ledger')}
            />
          )}

          {tab === 'packing' && userRole === 'admin' && (
            <PackingLoadingView
              uid={user.uid}
              onBack={() => switchTab('hub')}
              onToast={showToast}
              onFatalError={(err) => reportCloudError(err, 'Packing & loading')}
            />
          )}

          {tab === 'reports' && userRole === 'admin' && (
            <ReportsView
              state={state}
              date={date}
              onBack={() => switchTab('hub')}
              onUpdatePayment={(sheet, idx, patch) => void handleUpdatePayment(sheet, idx, patch)}
              onLoadDateRange={(from, to) => handleLoadDateRange(from, to)}
              onClearLoadedHistory={handleClearLoadedHistory}
              loadingHistory={loadingHistory}
              loadedRangeLabel={loadedRangeLabel}
              onToast={showToast}
            />
          )}

          {tab === 'more' && (
            <MoreView
              state={state}
              userRole={userRole}
              userEmail={user.email || ''}
              assignedRepName={isSalesman ? salesmanRepName : undefined}
              assignedSheet={isSalesman ? salesmanSheet : undefined}
              staffList={staffList}
              avatarMap={avatarMap}
              onUploadAvatar={handleUploadAvatar}
              onDeleteAvatar={handleDeleteAvatar}
              theme={theme}
              onThemeChange={setTheme}
              onSignOut={() => void handleSignOut()}
              onAddStaff={handleAddStaff}
              onToggleSalesmanStock={handleToggleSalesmanStock}
              onRemoveStaff={handleRemoveStaff}
              onExportFullBackup={async () => {
                if (!user || userRole !== 'admin') return null;
                try {
                  return await exportFullCloudBackup(state);
                } catch (err) {
                  reportCloudError(err, 'Full backup export');
                  return null;
                }
              }}
              onRestore={(
                newState,
                extras?: Partial<FullCloudBackupPayload['extras']>
              ) => {
                if (user && userRole === 'admin') {
                  void restoreFullCloudBackup(newState, extras, user.uid)
                    .then(() =>
                      showToast(
                        extras
                          ? 'Full backup restored (all ledgers, staff & expenses)'
                          : 'Backup restored to cloud'
                      )
                    )
                    .catch((err) => reportCloudError(err, 'Backup restore'));
                }
              }}
              onReset={() => {
                if (user && userRole === 'admin') {
                  void replaceCloudFromState(freshState(), user.uid)
                    .then(() => {
                      setDraft(emptyDraft('warehouse'));
                      showToast('Reset cloud register to original sheet');
                    })
                    .catch((err) => reportCloudError(err, 'Cloud reset'));
                }
              }}
              onAddRep={(sheet, rep) => void handleAddRep(sheet, rep)}
              onRemoveRep={(sheet, rep) => void handleRemoveRep(sheet, rep)}
              onLoadDateRange={(from, to) => handleLoadDateRange(from, to)}
              onClearLoadedHistory={handleClearLoadedHistory}
              loadingHistory={loadingHistory}
              loadedRangeLabel={loadedRangeLabel}
              onToast={showToast}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0f1512]/92 backdrop-blur-md border-t border-[#cfddd6] dark:border-[#26322c] pb-safe"
      >
        {isRestrictedStaff ? (
          <div
            className={`grid ${
              salesmanCanViewStock ? 'grid-cols-4' : 'grid-cols-3'
            } items-center h-[64px]`}
          >
            <button
              type="button"
              onClick={() => switchTab('day')}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                tab === 'day'
                  ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                  : 'text-slate-400 dark:text-slate-500 font-medium'
              }`}
            >
              <LayoutGrid className="w-5 h-5" />
              <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                {isSalesman ? t('my_sales') : isShopOnly ? t('shop') : t('warehouse')}
              </span>
            </button>

            {salesmanCanViewStock && (
              <button
                type="button"
                onClick={() => switchTab('stock')}
                className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  tab === 'stock'
                    ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                    : 'text-slate-400 dark:text-slate-500 font-medium'
                }`}
              >
                <Package className="w-5 h-5" />
                <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                  {t('stock')}
                </span>
              </button>
            )}

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => switchTab('add')}
                aria-label={isSalesman ? t('new_sale') : t('add_entry')}
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg transition-transform active:scale-95 ${
                  tab === 'add'
                    ? 'bg-[#c8ff4d] text-[#0a0c0a] ring-4 ring-[#a8e328]/20'
                    : 'bg-[#c8ff4d] text-[#0a0c0a]'
                }`}
              >
                <Plus className="w-6 h-6 stroke-[2.5]" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => switchTab('more')}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                tab === 'more'
                  ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                  : 'text-slate-400 dark:text-slate-500 font-medium'
              }`}
            >
              {currentUserAvatar ? (
                <ProfileAvatar
                  src={currentUserAvatar}
                  email={user.email || undefined}
                  role={userRole}
                  sizeClass={`w-5 h-5 ${tab === 'more' ? 'ring-2 ring-[#c8ff4d]' : ''}`}
                />
              ) : (
                <Settings className="w-5 h-5" />
              )}
              <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                {t('account')}
              </span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-5 items-center h-[64px]">
            <button
              type="button"
              onClick={() => switchTab('day')}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                tab === 'day'
                  ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                  : 'text-slate-400 dark:text-slate-500 font-medium'
              }`}
            >
              <LayoutGrid className="w-5 h-5" />
              <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                {t('home')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('stock')}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                tab === 'stock'
                  ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                  : 'text-slate-400 dark:text-slate-500 font-medium'
              }`}
            >
              <Package className="w-5 h-5" />
              <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                {t('stock')}
              </span>
            </button>

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => switchTab('add')}
                aria-label={t('new_entry')}
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg transition-transform active:scale-95 ${
                  tab === 'add'
                    ? 'bg-[#c8ff4d] text-[#0a0c0a] ring-4 ring-[#a8e328]/20'
                    : 'bg-[#c8ff4d] text-[#0a0c0a]'
                }`}
              >
                <Plus className="w-6 h-6 stroke-[2.5]" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => switchTab('hub')}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                isLedgerTabActive
                  ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                  : 'text-slate-400 dark:text-slate-500 font-medium'
              }`}
            >
              <Briefcase className="w-5 h-5" />
              <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                {t('ledgers')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('more')}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                tab === 'more'
                  ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                  : 'text-slate-400 dark:text-slate-500 font-medium'
              }`}
            >
              {currentUserAvatar ? (
                <ProfileAvatar
                  src={currentUserAvatar}
                  email={user.email || undefined}
                  role={userRole}
                  sizeClass={`w-5 h-5 ${tab === 'more' ? 'ring-2 ring-[#c8ff4d]' : ''}`}
                />
              ) : (
                <Settings className="w-5 h-5" />
              )}
              <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                {t('profile')}
              </span>
            </button>
          </div>
        )}
      </nav>

      {userRole === 'admin' && (
        <DuplicateMergeModal
          open={dayMergeOpen}
          groups={dayDuplicateGroups}
          state={state}
          currentUid={user?.uid}
          onClose={() => setDayMergeOpen(false)}
          onMergeGroup={handleMergeDuplicateGroup}
          onMergeAllExact={() =>
            handleMergeAllExactDuplicates(dayDuplicateGroups.filter((g) => g.kind === 'exact'))
          }
        />
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(80px+env(safe-area-inset-bottom,0px))] lg:bottom-6 z-50 px-4 py-2.5 rounded-2xl bg-[#c8ff4d] text-[#0a0c0a] text-xs sm:text-sm font-semibold shadow-xl whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
