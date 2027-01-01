import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Boxes,
  Briefcase,
  ChevronRight,
  ClipboardCheck,
  CloudUpload,
  FileText,
  LayoutGrid,
  LogOut,
  MapPin,
  Package,
  Plus,
  Receipt,
  Settings,
  Store,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Wrench,
  X,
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
  AppNotification,
  BillingCustomer,
  BillingInvoice,
  CollectionItem,
  DeliveryAssignment,
  Entry,
  EntryDraft,
  ExpenseItem,
  PaymentStatus,
  Product,
  SalesmanAttendance,
  SalesmanDayClose,
  SalesmanExpenseItem,
  SalesmanLocation,
  SalesmanPageKey,
  SalesmanReceipt,
  SalesmanTarget,
  SalesmanVisit,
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
import { AdminFieldReviewView } from './components/AdminFieldReviewView';
import { AdminSalesmenView } from './components/AdminSalesmenView';
import { BillingView } from './components/BillingView';
import { ClientBalanceView } from './components/ClientBalanceView';
import { CollectView } from './components/CollectView';
import { DayView } from './components/DayView';
import { EmpAdvanceView } from './components/EmpAdvanceView';
import { ExpensesView } from './components/ExpensesView';
import { GhadheerView } from './components/GhadheerView';
import { MoreView } from './components/MoreView';
import { NotificationBell } from './components/NotificationBell';
import { PWAInstallButton } from './components/PWAInstallButton';
import { BrandLogo } from './components/BrandLogo';
import { SplitLogoSplash } from './components/SplitLogoSplash';
import { DuplicateMergeModal } from './components/DuplicateMergeModal';
import { ProfileAvatar } from './components/ProfileAvatar';
import { PackingLoadingView } from './components/PackingLoadingView';
import { ReportsView } from './components/ReportsView';
import { ShopExpensesView } from './components/ShopExpensesView';
import { SalesmanCollectionsView } from './components/SalesmanCollectionsView';
import { SalesmanCustomersView } from './components/SalesmanCustomersView';
import { SalesmanDeliveriesView } from './components/SalesmanDeliveriesView';
import { SalesmanExpensesView } from './components/SalesmanExpensesView';
import { SalesmanMapView } from './components/SalesmanMapView';
import { SalesmanReportsView } from './components/SalesmanReportsView';
import { SalesmanUtilitiesView } from './components/SalesmanUtilitiesView';
import { SalesmanView } from './components/SalesmanView';
import { StockView } from './components/StockView';
import { processAvatarFile } from './lib/avatarImage';
import {
  DuplicateGroup,
  buildMergedEntry,
  findDayDuplicateGroups,
} from './lib/duplicateMerge';
import { auth, extractFirestoreError, googleProvider } from './lib/firebase';
import { useI18n } from './lib/i18n';
import { normalizeEmail } from './lib/validation';
import {
  FullCloudBackupPayload,
  addEntryToCloud,
  addExpenseInCloud,
  addProductToCloud,
  addSalesmanExpenseInCloud,
  clearStockEntriesFresh,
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
  resolvePhoneIdentity,
  resolveUserProfile,
  restoreFullCloudBackup,
  saveCollectionInCloud,
  saveSheetConfigInCloud,
  saveUserAvatar,
  setSalesmanPageAccess,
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
import {
  addBillingCustomerInCloud,
  deleteBillingInvoiceInCloud,
  saveBillingInvoiceInCloud,
  subscribeBillingCustomers,
  subscribeBillingInvoices,
  updateBillingCustomerInCloud,
} from './lib/billingStore';
import {
  ActionReminderItem,
  approveDeliveryAssignmentInCloud,
  completeDeliveryInCloud,
  deleteDeliveryAssignmentInCloud,
  deleteNotificationInCloud,
  getIncompleteDeliveryReminders,
  markAllNotificationsReadInCloud,
  markNotificationReadInCloud,
  reassignInvoiceSalesmanInCloud,
  resolveSalesmanEmail,
  setAssignmentGpsEnabledInCloud,
  settleDeliveryPendingCashInCloud,
  showBrowserNotification,
  startDeliveryInCloud,
  subscribeAppNotifications,
  subscribeDeliveryAssignments,
  subscribeSalesmanLocations,
  syncAssignmentForInvoice,
  syncInvoiceAndEntryFromAssignmentInCloud,
  syncPaymentFromEntryInCloud,
  updateDeliverySettlementInCloud,
  updateSalesmanLocationInCloud,
  uploadDeliveryInvoiceProofInCloud,
} from './lib/dispatchStore';
import {
  addSalesmanReceiptInCloud,
  addSalesmanVisitInCloud,
  checkInAttendanceInCloud,
  checkOutAttendanceInCloud,
  deleteSalesmanReceiptInCloud,
  saveSalesmanDayCloseInCloud,
  subscribeSalesmanAttendance,
  subscribeSalesmanDayCloses,
  subscribeSalesmanReceipts,
  subscribeSalesmanTargets,
  subscribeSalesmanVisits,
  upsertSalesmanTargetInCloud,
} from './lib/fieldOpsStore';
import { subscribeDetailedExpenses } from './lib/ledgersStore';
import { DetailedExpenseItem } from './types/ledgers';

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
  { id: 'billing', label: 'Billing', Icon: FileText },
  { id: 'add', label: 'Add Entry', Icon: Plus },
];

const ADMIN_LEDGERS_NAV: {
  id: TabId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'hub', label: 'Accounts Hub', Icon: Briefcase },
  { id: 'salesmen', label: 'Salesmen Daily', Icon: UserCheck },
  { id: 'field_review', label: 'Field Review', Icon: ClipboardCheck },
  { id: 'live_locations', label: 'Live Locations', Icon: MapPin },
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
  'billing',
  'collect',
  'hub',
  'salesmen',
  'field_review',
  'live_locations',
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
  { id: 'shop_expenses', label: 'Expenses', Icon: Receipt },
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
  { id: 'deliveries', label: 'Deliveries', Icon: Truck },
  { id: 'add', label: 'New Sale', Icon: Plus },
  { id: 'stock', label: 'Stock', Icon: Package },
  { id: 'my_expenses', label: 'Expenses', Icon: Receipt },
  { id: 'sm_customers', label: 'Customers', Icon: Store },
  { id: 'sm_collections', label: 'Collections', Icon: Wallet },
  { id: 'sm_reports', label: 'Reports / EOD', Icon: BarChart3 },
  { id: 'sm_utilities', label: 'Attendance & Sync', Icon: Wrench },
  { id: 'more', label: 'Account', Icon: Settings },
];

const SALESMAN_MOBILE_BOTTOM_IDS = new Set<TabId>([
  'day',
  'deliveries',
  'add',
  'stock',
  'my_expenses',
  'more',
]);

const SALESMAN_ONLY_TABS: TabId[] = [
  'my_expenses',
  'deliveries',
  'sm_customers',
  'sm_collections',
  'sm_reports',
  'sm_utilities',
];

const ADMIN_HUB_SUBPAGES = new Set<TabId>([
  'salesmen',
  'live_locations',
  'field_review',
  'clients',
  'advances',
  'expenses',
  'ghadheer',
  'packing',
  'reports',
  'collect',
]);

const PAGES_WITH_OWN_BACK = new Set<TabId>([
  'salesmen',
  'live_locations',
  'field_review',
  'clients',
  'advances',
  'expenses',
  'ghadheer',
  'packing',
  'reports',
]);

const SALESMAN_PAGE_LABEL: Record<SalesmanPageKey, string> = {
  canViewSales: 'My Sales',
  canViewDeliveries: 'Deliveries',
  canAddSale: 'New Sale',
  canViewStock: 'Stock',
  canViewExpenses: 'Expenses',
  canViewCustomers: 'Customers',
  canViewCollections: 'Collections',
  canViewReports: 'Reports / EOD',
  canViewUtilities: 'Attendance / Tools',
};

const MOBILE_GRID_COLS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
};

function isSalesmanTabAllowed(tabId: TabId, profile: StaffProfile | null): boolean {
  if (tabId === 'more') return true;
  if (ADMIN_ONLY_TABS.includes(tabId)) return false;
  switch (tabId) {
    case 'day':
      return profile?.canViewSales !== false;
    case 'deliveries':
      return profile?.canViewDeliveries !== false;
    case 'add':
      return profile?.canAddSale === true;
    case 'stock':
      return profile?.canViewStock !== false;
    case 'my_expenses':
      return profile?.canViewExpenses !== false;
    case 'sm_customers':
      return profile?.canViewCustomers !== false;
    case 'sm_collections':
      return profile?.canViewCollections !== false;
    case 'sm_reports':
      return profile?.canViewReports !== false;
    case 'sm_utilities':
      return profile?.canViewUtilities !== false;
    default:
      return false;
  }
}

function firstAllowedSalesmanTab(profile: StaffProfile | null): TabId {
  const order: TabId[] = [
    'day',
    'deliveries',
    'add',
    'stock',
    'my_expenses',
    'sm_customers',
    'sm_collections',
    'sm_reports',
    'sm_utilities',
    'more',
  ];
  return order.find((id) => isSalesmanTabAllowed(id, profile)) || 'more';
}

function isShopOrWhTabAllowed(
  tabId: TabId,
  profile: StaffProfile | null,
  role?: UserRole | null
): boolean {
  if (tabId === 'more') return true;
  if (ADMIN_ONLY_TABS.includes(tabId) || SALESMAN_ONLY_TABS.includes(tabId)) return false;
  switch (tabId) {
    case 'day':
      return profile?.canViewSales !== false;
    case 'add':
      return profile?.canAddSale !== false;
    case 'stock':
      return profile?.canViewStock !== false;
    case 'shop_expenses':
      return (role ?? profile?.role) === 'shop_staff' && profile?.canViewExpenses !== false;
    default:
      return false;
  }
}

function firstAllowedShopOrWhTab(
  profile: StaffProfile | null,
  role?: UserRole | null
): TabId {
  const order: TabId[] = ['day', 'add', 'stock', 'shop_expenses', 'more'];
  return order.find((id) => isShopOrWhTabAllowed(id, profile, role)) || 'more';
}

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
  const [roleLoading, setRoleLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [userProfile, setUserProfile] = useState<StaffProfile | null>(null);
  const [linkedPhoneEmail, setLinkedPhoneEmail] = useState<string>('');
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
  const [detailedExpenses, setDetailedExpenses] = useState<DetailedExpenseItem[]>([]);
  const [salesmanReceipts, setSalesmanReceipts] = useState<SalesmanReceipt[]>([]);
  const [salesmanVisits, setSalesmanVisits] = useState<SalesmanVisit[]>([]);
  const [salesmanAttendance, setSalesmanAttendance] = useState<SalesmanAttendance[]>([]);
  const [salesmanTargets, setSalesmanTargets] = useState<SalesmanTarget[]>([]);
  const [salesmanDayCloses, setSalesmanDayCloses] = useState<SalesmanDayClose[]>([]);
  const [utilInitialTab, setUtilInitialTab] = useState<'attendance' | 'sync'>('attendance');
  const [delivInitialView, setDelivInitialView] = useState<'deliveries' | 'beat'>('deliveries');
  const [delivInitialFilter, setDelivInitialFilter] = useState<
    'all' | 'pending' | 'cash_pending' | 'paid'
  >('all');
  const [delivNavNonce, setDelivNavNonce] = useState(0);
  const [billingNavPreset, setBillingNavPreset] = useState<{
    mode: 'form' | 'list';
    payFilter: 'all' | 'to_approve' | 'to_deliver' | 'cash_pending' | 'paid';
    nonce: number;
  }>({ mode: 'form', payFilter: 'all', nonce: 0 });
  const [salesmenNavPreset, setSalesmenNavPreset] = useState<{
    repKey: string | null;
    nonce: number;
  }>({ repKey: null, nonce: 0 });
  const [collectPrefillCustomer, setCollectPrefillCustomer] = useState<string>('');
  const [billingInvoices, setBillingInvoices] = useState<BillingInvoice[]>([]);
  const [billingCustomers, setBillingCustomers] = useState<BillingCustomer[]>([]);
  const autoSavedCustomerKeysRef = useRef<Set<string>>(new Set());
  const [deliveryAssignments, setDeliveryAssignments] = useState<DeliveryAssignment[]>([]);
  const [appNotifications, setAppNotifications] = useState<AppNotification[]>([]);
  const [salesmanLocations, setSalesmanLocations] = useState<SalesmanLocation[]>([]);
  const [liveGpsOn, setLiveGpsOn] = useState(false);
  const lastLiveSentRef = useRef<{ ms: number; lat: number; lng: number }>({
    ms: 0,
    lat: 0,
    lng: 0,
  });
  const gpsDeniedRef = useRef(false);
  const lastCloudErrRef = useRef<{ key: string; ms: number }>({ key: '', ms: 0 });
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const tabHistoryRef = useRef<TabId[]>([]);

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
  const tabRef = useRef<TabId>(tab);
  tabRef.current = tab;
  const [scope, setScope] = useState<ViewScope>('combined');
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
  const autoLoadedDatesRef = useRef<Set<string>>(new Set());
  const signingOutRef = useRef(false);
  const prevRoleRef = useRef<UserRole | null>(null);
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
      const errKey = info.isPermission
        ? `perm:${info.path || ''}`
        : info.isRateOrQuota
          ? 'rate'
          : info.isInternalOrTransient
            ? 'transient'
            : `${contextLabel}:${info.message}`;
      const now = Date.now();
      if (
        lastCloudErrRef.current.key === errKey &&
        now - lastCloudErrRef.current.ms < 8000
      ) {
        return;
      }
      lastCloudErrRef.current = { key: errKey, ms: now };
      console.error(`${contextLabel} error:`, info);
      if (info.isPermission) {
        const msg = info.path
          ? `Permission denied (${info.path}). Ask Main Admin to check your role.`
          : 'Your account does not have permission for this action.';
        setCloudNotice(msg);
        showToast('Action not permitted');
        return;
      }
      if (info.isRateOrQuota) {
        const msg =
          'Too many requests right now (rate limit). Please wait a moment and retry.';
        setCloudNotice(msg);
        showToast('Rate limit hit — please wait a moment');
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

  const handleClientBalanceErr = useCallback(
    (err: unknown) => reportCloudError(err, 'Client balance'),
    [reportCloudError]
  );
  const handleEmpAdvanceErr = useCallback(
    (err: unknown) => reportCloudError(err, 'Employee advances'),
    [reportCloudError]
  );
  const handleExpensesErr = useCallback(
    (err: unknown) => reportCloudError(err, 'Expenses'),
    [reportCloudError]
  );
  const handleGhadheerErr = useCallback(
    (err: unknown) => reportCloudError(err, 'Ghadheer ledger'),
    [reportCloudError]
  );
  const handlePackingErr = useCallback(
    (err: unknown) => reportCloudError(err, 'Packing & loading'),
    [reportCloudError]
  );

  if (fatalError) {
    throw fatalError;
  }

  const resetSessionState = useCallback(() => {
    prevRoleRef.current = null;
    setRoleLoading(false);
    setUser(null);
    setUserRole(null);
    setUserProfile(null);
    setLinkedPhoneEmail('');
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
    setDetailedExpenses([]);
    setSalesmanReceipts([]);
    setSalesmanVisits([]);
    setSalesmanAttendance([]);
    setSalesmanTargets([]);
    setSalesmanDayCloses([]);
    setBillingCustomers([]);
    setCollectPrefillCustomer('');
    setArchWhEntries([]);
    setArchShopEntries([]);
    setArchWhCollections([]);
    setArchShopCollections([]);
    setArchWhExpenses([]);
    setArchShopExpenses([]);
    setArchSalesmanExpenses([]);
    setLoadedRangeLabel(null);
    tabHistoryRef.current = [];
    setTab('day');
    setScope('combined');
    setDraft(emptyDraft('warehouse'));
  }, []);

  const applyResolvedProfile = useCallback((profile: StaffProfile | null) => {
    const prevRole = prevRoleRef.current;
    const resolved = profile?.role ?? null;
    prevRoleRef.current = resolved;

    if (prevRole !== resolved) {
      setCloudNotice(null);
      if (prevRole !== null) {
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
        if (prevRole === 'admin' || resolved === null) {
          setAvatarMap({});
        }
        setSalesmanExpenses([]);
        setDetailedExpenses([]);
        setSalesmanReceipts([]);
        setSalesmanVisits([]);
        setSalesmanAttendance([]);
        setSalesmanTargets([]);
        setSalesmanDayCloses([]);
        setBillingCustomers([]);
        setBillingInvoices([]);
        setDeliveryAssignments([]);
        setSalesmanLocations([]);
        setAppNotifications([]);
        setArchWhEntries([]);
        setArchShopEntries([]);
        setArchWhCollections([]);
        setArchShopCollections([]);
        setArchWhExpenses([]);
        setArchShopExpenses([]);
        setArchSalesmanExpenses([]);
        setLoadedRangeLabel(null);
        seenNotifIdsRef.current = null;
        tabHistoryRef.current = [];
      }
    }

    setUserProfile(profile);
    setUserRole(resolved);
    if (resolved === 'shop_staff') {
      setScope('shop');
      setDraft(emptyDraft('shop'));
      setTab((cur) =>
        isShopOrWhTabAllowed(cur, profile, resolved)
          ? cur
          : firstAllowedShopOrWhTab(profile, resolved)
      );
    } else if (resolved === 'warehouse_staff') {
      setScope('warehouse');
      setDraft(emptyDraft('warehouse'));
      setTab((cur) =>
        isShopOrWhTabAllowed(cur, profile, resolved)
          ? cur
          : firstAllowedShopOrWhTab(profile, resolved)
      );
    } else if (resolved === 'salesman' && profile) {
      setScope(profile.assignedSheet);
      setDraft({ ...emptyDraft(profile.assignedSheet), rep: profile.repName });
      setTab((cur) => (isSalesmanTabAllowed(cur, profile) ? cur : firstAllowedSalesmanTab(profile)));
    } else if (resolved === 'admin') {
      setTab((cur) => (SALESMAN_ONLY_TABS.includes(cur) ? 'day' : cur));
    }
  }, []);

  // Auth listener + redirect result recovery for standalone PWAs
  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code || '';
      if (code && code !== 'auth/no-auth-event') {
        const message = err instanceof Error ? err.message : 'Sign-in failed';
        setAuthError(
          code === 'auth/unauthorized-domain'
            ? `This domain (${window.location.hostname}) is not authorized in Firebase Auth. Add it in Firebase Console → Authentication → Authorized Domains.`
            : message
        );
      }
    });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setAuthError(null);
      if (!nextUser) {
        signingOutRef.current = false;
        setSigningIn(false);
        resetSessionState();
        setAuthReady(true);
        return;
      }
      signingOutRef.current = false;
      setSigningIn(false);
      setRoleLoading(true);
      setUser(nextUser);
      try {
        const resolvedEmail =
          nextUser.email || (await resolvePhoneIdentity(nextUser.phoneNumber)) || '';
        setLinkedPhoneEmail(!nextUser.email && resolvedEmail ? resolvedEmail : '');
        const profile = resolvedEmail ? await resolveUserProfile(resolvedEmail) : null;
        applyResolvedProfile(profile);
      } catch (err) {
        const info = extractFirestoreError(err);
        if (info.isPermission) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        } else {
          reportCloudError(err, 'Role check');
        }
      } finally {
        setRoleLoading(false);
        setAuthReady(true);
      }
    });
    return unsub;
  }, [resetSessionState, applyResolvedProfile, reportCloudError]);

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
      },
      userRole === 'shop_staff' ? (items) => setShopExpenses(items) : undefined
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
    const unsubInv = subscribeBillingInvoices(setBillingInvoices, (err) => {
      if (signingOutRef.current || !auth.currentUser) return;
      reportCloudError(err, 'Billing sync');
    });
    const unsubAssign = subscribeDeliveryAssignments(
      { isAdmin: true },
      setDeliveryAssignments,
      (err) => {
        if (signingOutRef.current || !auth.currentUser) return;
        reportCloudError(err, 'Delivery assignments sync');
      }
    );
    const unsubReceipts = subscribeSalesmanReceipts(null, setSalesmanReceipts, (err) => {
      if (signingOutRef.current || !auth.currentUser) return;
      reportCloudError(err, 'Receipts sync');
    });
    const unsubDetailedExp = subscribeDetailedExpenses(setDetailedExpenses, (err) => {
      if (signingOutRef.current || !auth.currentUser) return;
      reportCloudError(err, 'Office expenses sync');
    });
    return () => {
      unsub();
      unsubInv();
      unsubAssign();
      unsubReceipts();
      unsubDetailedExp();
    };
  }, [authReady, uid, userRole, reportCloudError]);

  // Lazy Admin live subscriptions (only subscribe when the relevant tab is open to cut initial reads & avoid rate limits)
  useEffect(() => {
    if (!authReady || !uid || userRole !== 'admin') return;
    const unsubs: (() => void)[] = [];
    if (tab === 'billing') {
      unsubs.push(
        subscribeBillingCustomers(setBillingCustomers, (err) => {
          if (signingOutRef.current || !auth.currentUser) return;
          reportCloudError(err, 'Billing customers sync');
        })
      );
    }
    if (tab === 'day' || tab === 'live_locations' || tab === 'salesmen') {
      unsubs.push(
        subscribeSalesmanLocations({ isAdmin: true }, setSalesmanLocations, (err) => {
          if (signingOutRef.current || !auth.currentUser) return;
          reportCloudError(err, 'Salesman locations sync');
        })
      );
    }
    if (tab === 'more' || tab === 'salesmen') {
      unsubs.push(
        subscribeSalesmanTargets(null, setSalesmanTargets, (err) => {
          if (signingOutRef.current || !auth.currentUser) return;
          reportCloudError(err, 'Targets sync');
        })
      );
    }
    if (tab === 'day' || tab === 'field_review' || tab === 'salesmen') {
      unsubs.push(
        subscribeSalesmanAttendance(null, setSalesmanAttendance, (err) => {
          if (signingOutRef.current || !auth.currentUser) return;
          reportCloudError(err, 'Attendance review sync');
        })
      );
    }
    if (tab === 'day' || tab === 'field_review') {
      unsubs.push(
        subscribeSalesmanVisits(null, setSalesmanVisits, (err) => {
          if (signingOutRef.current || !auth.currentUser) return;
          reportCloudError(err, 'Visits review sync');
        })
      );
      unsubs.push(
        subscribeSalesmanDayCloses(null, setSalesmanDayCloses, (err) => {
          if (signingOutRef.current || !auth.currentUser) return;
          reportCloudError(err, 'Day close review sync');
        })
      );
    }
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, userRole, tab, reportCloudError]);

  // Dual-source Salesman layer subscription (Salesman ONLY — own entries across BOTH WH & Shop + own expenses)
  const salesmanSheet = userProfile?.assignedSheet || 'warehouse';
  const salesmanRepName = (userProfile?.repName || '').trim();
  const effectiveEmail = user?.email || linkedPhoneEmail;
  const userEmailForAvatar = effectiveEmail;

  const pendingDeliveryCount = useMemo(
    () => deliveryAssignments.filter((a) => a.status !== 'completed').length,
    [deliveryAssignments]
  );

  const hasEnRouteDelivery = useMemo(
    () => deliveryAssignments.some((a) => a.status === 'en_route' && a.gpsEnabled !== false),
    [deliveryAssignments]
  );

  // Automatically start/resume Live GPS whenever an en_route delivery has GPS enabled by Admin,
  // and stop it automatically when Admin turns GPS OFF or all assigned deliveries are completed.
  useEffect(() => {
    if (userRole !== 'salesman') return;
    if (hasEnRouteDelivery && !liveGpsOn && !gpsDeniedRef.current) {
      setLiveGpsOn(true);
      return;
    }
    if (!hasEnRouteDelivery && liveGpsOn) {
      setLiveGpsOn(false);
      gpsDeniedRef.current = false;
    }
  }, [userRole, hasEnRouteDelivery, liveGpsOn]);

  const handleSalesmanShareLocation = useCallback(
    async (
      coords: { lat: number; lng: number; accuracy: number },
      opts?: { notifyAdmin?: boolean; note?: string }
    ) => {
      if (!user || !effectiveEmail) return;
      try {
        await updateSalesmanLocationInCloud({
          email: effectiveEmail,
          rep: salesmanRepName,
          name: userProfile?.name || user.displayName || salesmanRepName || 'Salesman',
          lat: coords.lat,
          lng: coords.lng,
          accuracy: coords.accuracy,
          note: opts?.note,
          status: hasEnRouteDelivery ? 'en_route' : 'active',
          uid: user.uid,
          notifyAdmin: opts?.notifyAdmin,
        });
      } catch (err) {
        reportCloudError(err, 'Share location');
      }
    },
    [user, effectiveEmail, salesmanRepName, userProfile?.name, hasEnRouteDelivery, reportCloudError]
  );

  const shareLocationRef = useRef(handleSalesmanShareLocation);
  shareLocationRef.current = handleSalesmanShareLocation;

  // Keep throttled Live GPS active across tabs while liveGpsOn is true
  useEffect(() => {
    if (!liveGpsOn || userRole !== 'salesman') return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('GPS is not supported on this device');
      gpsDeniedRef.current = true;
      setLiveGpsOn(false);
      return;
    }
    const haversineMeters = (lat1: number, lng1: number, lat2: number, lng2: number) => {
      const R = 6371000;
      const toRad = (v: number) => (v * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        gpsDeniedRef.current = false;
        const now = Date.now();
        const prev = lastLiveSentRef.current;
        const dist = prev.ms
          ? haversineMeters(prev.lat, prev.lng, pos.coords.latitude, pos.coords.longitude)
          : 9999;
        if (now - prev.ms >= 45000 || dist >= 60) {
          lastLiveSentRef.current = {
            ms: now,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          void shareLocationRef.current(
            {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: pos.coords.accuracy || 0,
            },
            {
              notifyAdmin: prev.ms === 0 && !hasEnRouteDelivery,
              note: hasEnRouteDelivery ? 'Live delivery tracking' : 'Live GPS active',
            }
          );
        }
      },
      (err) => {
        // Only stop tracking if user explicitly denied permission; keep retrying on weak signal/timeouts
        if (err.code === 1) {
          gpsDeniedRef.current = true;
          showToast('Allow location permission in browser settings for live delivery tracking');
          setLiveGpsOn(false);
        }
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
    );
    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [liveGpsOn, userRole, hasEnRouteDelivery, showToast]);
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
    const unsubAssign = subscribeDeliveryAssignments(
      { isAdmin: false, email: userEmailForAvatar },
      setDeliveryAssignments,
      (err) => {
        if (signingOutRef.current || !auth.currentUser) return;
        reportCloudError(err, 'Deliveries sync');
      }
    );
    const unsubReceipts = subscribeSalesmanReceipts(
      userEmailForAvatar,
      setSalesmanReceipts,
      (err) => {
        if (signingOutRef.current || !auth.currentUser) return;
        reportCloudError(err, 'Receipts sync');
      }
    );
    return () => {
      unsub();
      unsubAssign();
      unsubReceipts();
    };
  }, [authReady, uid, userRole, salesmanRepName, userEmailForAvatar, reportCloudError]);

  // Lazy Salesman live subscriptions (subscribe only when needed for the open tab / live GPS to cut initial reads)
  useEffect(() => {
    if (!authReady || !uid || userRole !== 'salesman' || !userEmailForAvatar) return;
    const unsubs: (() => void)[] = [];
    if (tab === 'deliveries' || tab === 'sm_customers' || tab === 'sm_collections') {
      unsubs.push(
        subscribeBillingCustomers(setBillingCustomers, (err) => {
          if (signingOutRef.current || !auth.currentUser) return;
          reportCloudError(err, 'Customers sync');
        })
      );
    }
    if (liveGpsOn || tab === 'deliveries') {
      unsubs.push(
        subscribeSalesmanLocations(
          { isAdmin: false, email: userEmailForAvatar },
          setSalesmanLocations,
          (err) => {
            if (signingOutRef.current || !auth.currentUser) return;
            reportCloudError(err, 'Location sync');
          }
        )
      );
    }
    if (tab === 'deliveries') {
      unsubs.push(
        subscribeSalesmanVisits(
          userEmailForAvatar,
          setSalesmanVisits,
          (err) => {
            if (signingOutRef.current || !auth.currentUser) return;
            reportCloudError(err, 'Visits sync');
          }
        )
      );
    }
    if (tab === 'day' || tab === 'sm_utilities') {
      unsubs.push(
        subscribeSalesmanAttendance(
          userEmailForAvatar,
          setSalesmanAttendance,
          (err) => {
            if (signingOutRef.current || !auth.currentUser) return;
            reportCloudError(err, 'Attendance sync');
          }
        )
      );
    }
    if (tab === 'day' || tab === 'sm_reports') {
      unsubs.push(
        subscribeSalesmanTargets(
          userEmailForAvatar,
          setSalesmanTargets,
          (err) => {
            if (signingOutRef.current || !auth.currentUser) return;
            reportCloudError(err, 'Targets sync');
          }
        )
      );
    }
    if (tab === 'sm_reports') {
      unsubs.push(
        subscribeSalesmanDayCloses(
          userEmailForAvatar,
          setSalesmanDayCloses,
          (err) => {
            if (signingOutRef.current || !auth.currentUser) return;
            reportCloudError(err, 'Day close sync');
          }
        )
      );
    }
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, userRole, userEmailForAvatar, tab, liveGpsOn, reportCloudError]);

  // Real-time notifications listener for Admin & Salesman
  useEffect(() => {
    if (!authReady || !uid || (userRole !== 'admin' && userRole !== 'salesman')) {
      setAppNotifications([]);
      seenNotifIdsRef.current = null;
      return;
    }
    if (userRole === 'salesman' && !userEmailForAvatar) return;

    const unsub = subscribeAppNotifications(
      { isAdmin: userRole === 'admin', email: userEmailForAvatar },
      (items) => {
        setAppNotifications(items);
        if (seenNotifIdsRef.current === null) {
          seenNotifIdsRef.current = new Set(items.map((n) => n.id || '').filter(Boolean));
          return;
        }
        const prev = seenNotifIdsRef.current;
        const freshUnread = items.filter((n) => n.id && !n.read && !prev.has(n.id));
        freshUnread.forEach((n) => {
          showToast(`${n.title}: ${n.message}`);
          showBrowserNotification(n.title, n.message);
        });
        seenNotifIdsRef.current = new Set(items.map((n) => n.id || '').filter(Boolean));
      },
      (err) => {
        if (signingOutRef.current || !auth.currentUser) return;
        reportCloudError(err, 'Notifications sync');
      }
    );
    return unsub;
  }, [authReady, uid, userRole, userEmailForAvatar, reportCloudError, showToast]);

  // Live action reminders for BOTH Admin and Salesman covering ALL 3 incomplete states:
  // 1) Delivery Pending, 2) Cash Pending, 3) Invoice Photo Missing.
  // Stops automatically only when all assigned deliveries are completed, fully paid, AND have invoice photos.
  const actionReminderSummary = useMemo(
    () =>
      userRole === 'admin' || userRole === 'salesman'
        ? getIncompleteDeliveryReminders(deliveryAssignments)
        : {
            items: [] as ActionReminderItem[],
            totalCount: 0,
            deliveryPendingCount: 0,
            cashPendingCount: 0,
            cashPendingTotal: 0,
            invoiceMissingCount: 0,
            oldestDays: 0,
          },
    [userRole, deliveryAssignments]
  );

  const [overlayClosedDay, setOverlayClosedDay] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setOverlayClosedDay(null);
      try {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const k = sessionStorage.key(i);
          if (k && k.startsWith('dorar_pending_overlay_closed_')) {
            sessionStorage.removeItem(k);
          }
        }
      } catch {
        // Ignore storage errors
      }
      return;
    }
    try {
      const saved = sessionStorage.getItem(`dorar_pending_overlay_closed_${uid}`);
      setOverlayClosedDay(saved === todayISO() ? saved : null);
    } catch {
      setOverlayClosedDay(null);
    }
  }, [uid]);

  const isBannerDismissedToday = overlayClosedDay === todayISO();

  const handleCloseReminderOverlay = () => {
    const today = todayISO();
    setOverlayClosedDay(today);
    if (uid) {
      try {
        sessionStorage.setItem(`dorar_pending_overlay_closed_${uid}`, today);
      } catch {
        // Ignore storage errors
      }
    }
  };

  // Recurring reminder notification (on open if overdue/new items, then every 30 min while open)
  useEffect(() => {
    if (!authReady || !uid || (userRole !== 'admin' && userRole !== 'salesman')) return;
    if (actionReminderSummary.totalCount === 0) return;

    const REMIND_INTERVAL_MS = 30 * 60 * 1000;
    const storageKey = `dorar_action_remind_v1_${userRole}_${uid}`;

    const fireReminder = () => {
      const {
        totalCount,
        deliveryPendingCount,
        cashPendingCount,
        cashPendingTotal,
        invoiceMissingCount,
        oldestDays,
      } = actionReminderSummary;
      if (totalCount === 0) return;

      const now = Date.now();
      const todayKey = new Date(now).toISOString().slice(0, 10);
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { day?: string; ts?: number; count?: number };
          const countIncreased = typeof parsed.count === 'number' && totalCount > parsed.count;
          if (
            !countIncreased &&
            parsed.day === todayKey &&
            typeof parsed.ts === 'number' &&
            now - parsed.ts < REMIND_INTERVAL_MS
          ) {
            return;
          }
        }
        localStorage.setItem(
          storageKey,
          JSON.stringify({ day: todayKey, ts: now, count: totalCount })
        );
      } catch {
        // Ignore storage errors and still notify
      }

      const parts: string[] = [];
      if (deliveryPendingCount > 0) parts.push(`${deliveryPendingCount} To Deliver`);
      if (cashPendingCount > 0)
        parts.push(`${cashPendingCount} Cash Pending (${fmtSAR(cashPendingTotal)})`);
      if (invoiceMissingCount > 0) parts.push(`${invoiceMissingCount} Invoice Missing`);
      const title = `Pending Action Reminder (${totalCount})`;
      const daySuffix = oldestDays > 0 ? ` · Oldest ${oldestDays}d` : '';
      const body = `${parts.join(' · ')}${daySuffix}`;
      showBrowserNotification(title, body);
    };

    const initialTimer = window.setTimeout(fireReminder, 2000);
    const intervalId = window.setInterval(fireReminder, REMIND_INTERVAL_MS);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [
    authReady,
    uid,
    userRole,
    actionReminderSummary,
    showToast,
  ]);

  // Global listener for Google Maps quota exceeded event (Demo Key protection)
  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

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

  // Live staff_access listener for all authenticated non-main-admin users (including pending access screen)
  // so adding staff, changing role/permissions, or revoking access syncs immediately without re-login.
  useEffect(() => {
    if (!authReady || !uid || !userEmailForAvatar) return;
    const unsub = subscribeOwnStaffProfile(userEmailForAvatar, (profile) => {
      applyResolvedProfile(profile);
    });
    return unsub;
  }, [authReady, uid, userEmailForAvatar, applyResolvedProfile]);

  // Auto re-check access when returning to the app or coming back online while waiting on AccessPendingScreen
  useEffect(() => {
    if (!authReady || !user || userRole !== null) return;
    let active = true;
    const recheck = () => {
      if (!active || !auth.currentUser) return;
      void (async () => {
        try {
          const resolvedEmail =
            user.email ||
            (await resolvePhoneIdentity(user.phoneNumber, { forceServer: true })) ||
            '';
          if (!active) return;
          setLinkedPhoneEmail(!user.email && resolvedEmail ? resolvedEmail : '');
          const profile = resolvedEmail
            ? await resolveUserProfile(resolvedEmail, { forceServer: true })
            : null;
          if (!active) return;
          if (profile) applyResolvedProfile(profile);
        } catch {
          // Ignore silent background recheck failures; manual Refresh Access surfaces errors.
        }
      })();
    };
    window.addEventListener('focus', recheck);
    window.addEventListener('online', recheck);
    return () => {
      active = false;
      window.removeEventListener('focus', recheck);
      window.removeEventListener('online', recheck);
    };
  }, [authReady, user, userRole, applyResolvedProfile]);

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
      userRole === 'admin' || userRole === 'shop_staff'
        ? mergeById(shopExpenses, archShopExpenses)
        : [];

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
    const inIframe = (() => {
      try {
        return typeof window !== 'undefined' && window.self !== window.top;
      } catch {
        return true;
      }
    })();

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const message = err instanceof Error ? err.message : 'Sign-in failed';

      // Safe fallback only outside embedded iframes when popups are blocked/unsupported (e.g. Android/iOS standalone PWA)
      if (
        !inIframe &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          const rMsg =
            redirectErr instanceof Error ? redirectErr.message : 'Redirect sign-in failed';
          setAuthError(rMsg);
          return;
        }
      }

      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Browser blocked the Google sign-in popup. Please allow popups for this site and tap Continue with Google again.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(
          'Google sign-in was canceled before finishing. Tap Continue with Google to try again.'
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
          'Google sign-in hit a browser error. Refresh the app or open it directly in Chrome, then try again.'
        );
      } else if (code === 'auth/web-storage-unsupported') {
        setAuthError(
          'Browser storage/cookies are blocked. Enable cookies for this site and try signing in again.'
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
    const resolvedEmail =
      user.email ||
      (await resolvePhoneIdentity(user.phoneNumber, { forceServer: true })) ||
      '';
    setLinkedPhoneEmail(!user.email && resolvedEmail ? resolvedEmail : '');
    const profile = resolvedEmail
      ? await resolveUserProfile(resolvedEmail, { forceServer: true })
      : null;
    applyResolvedProfile(profile);
  };

  const handleSignOut = async () => {
    signingOutRef.current = true;
    const timers = configDebounceRef.current;
    if (timers.warehouse) window.clearTimeout(timers.warehouse);
    if (timers.shop) window.clearTimeout(timers.shop);
    configDebounceRef.current = {};
    setSigningIn(false);
    setAuthError(null);
    if (uid) {
      try {
        sessionStorage.removeItem(`dorar_pending_overlay_closed_${uid}`);
      } catch {
        // Ignore storage errors
      }
    }
    setOverlayClosedDay(null);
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

  const pushTabHistory = useCallback((fromTab: TabId, nextTab: TabId) => {
    if (fromTab === nextTab) return;
    const stack = tabHistoryRef.current;
    if (stack[stack.length - 1] !== fromTab) {
      stack.push(fromTab);
      if (stack.length > 30) stack.shift();
    }
    try {
      window.history.pushState({ dorarTab: nextTab }, '');
    } catch {
      // Ignore history push errors inside restricted frames
    }
  }, []);

  const canRoleVisitTab = useCallback(
    (target: TabId): boolean => {
      if (!userRole) return false;
      const isRestricted =
        userRole === 'shop_staff' || userRole === 'warehouse_staff' || userRole === 'salesman';
      if (isRestricted && ADMIN_ONLY_TABS.includes(target)) return false;
      if (SALESMAN_ONLY_TABS.includes(target) && userRole !== 'salesman') return false;
      if (userRole === 'salesman' && !isSalesmanTabAllowed(target, userProfile)) return false;
      if (
        (userRole === 'shop_staff' || userRole === 'warehouse_staff') &&
        !isShopOrWhTabAllowed(target, userProfile, userRole)
      ) {
        return false;
      }
      return true;
    },
    [userRole, userProfile]
  );

  const getFallbackBackTab = useCallback(
    (current: TabId): TabId => {
      if (userRole === 'admin' && ADMIN_HUB_SUBPAGES.has(current)) return 'hub';
      if (userRole === 'salesman') return firstAllowedSalesmanTab(userProfile);
      if (userRole === 'shop_staff' || userRole === 'warehouse_staff') {
        return firstAllowedShopOrWhTab(userProfile, userRole);
      }
      return 'day';
    },
    [userRole, userProfile]
  );

  const resolveBackTarget = useCallback((): TabId => {
    const current = tabRef.current;
    const stack = tabHistoryRef.current;
    for (let i = stack.length - 1; i >= 0; i--) {
      const candidate = stack[i];
      if (candidate !== current && canRoleVisitTab(candidate)) {
        return candidate;
      }
    }
    return getFallbackBackTab(current);
  }, [canRoleVisitTab, getFallbackBackTab]);

  const goBack = useCallback(() => {
    const current = tabRef.current;
    const stack = tabHistoryRef.current;
    while (stack.length > 0) {
      const candidate = stack.pop()!;
      if (candidate !== current && canRoleVisitTab(candidate)) {
        setTab(candidate);
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
    }
    const fallback = getFallbackBackTab(current);
    if (fallback !== current) {
      setTab(fallback);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [canRoleVisitTab, getFallbackBackTab]);

  // Sync browser / Android hardware Back button with in-app tab history
  useEffect(() => {
    if (!user || !userRole) return;
    const onPopState = () => {
      const current = tabRef.current;
      const home = userRole === 'salesman' ? firstAllowedSalesmanTab(userProfile) : 'day';
      if (current !== home) {
        goBack();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user, userRole, userProfile, goBack]);

  const switchTab = (next: TabId) => {
    if (!canRoleVisitTab(next)) return;
    const isRestricted =
      userRole === 'shop_staff' || userRole === 'warehouse_staff' || userRole === 'salesman';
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
    if (next !== tab) pushTabHistory(tab, next);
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

    if ((isShopStaffRole || isWhStaffRole) && userProfile?.canAddSale === false) {
      showToast('Add Entry page is turned off by Admin');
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
      draft.amtOverride.trim() !== '' && Number.isFinite(Number(draft.amtOverride))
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
      ...(targetType === 'ret' || targetType === 'loose' ? { retUnit: draft.retUnit } : {}),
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
          : targetType === 'loose'
          ? `Loose saved (${draft.retUnit === 'tray' ? 'Tray' : 'Carton'})`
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
    if (userRole === 'salesman' && userProfile?.canAddSale !== true) {
      showToast('New Sale page is turned off by Admin');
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
    pushTabHistory(tab, 'add');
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
      const linkedInvoice =
        userRole === 'admin'
          ? billingInvoices.find((inv) => inv.entryId === targetId) || null
          : null;
      const linkedAssignment =
        userRole === 'admin' && linkedInvoice?.id
          ? deliveryAssignments.find((a) => a.invoiceId === linkedInvoice.id) || null
          : null;
      if (userRole === 'admin' && (linkedInvoice || linkedAssignment)) {
        const entryTotalAmt =
          Number(entry.amt) > 0
            ? Number(entry.amt)
            : calcEntryTotal(sheetData.P, entry.q);
        await syncPaymentFromEntryInCloud({
          payStatus: patch.payStatus,
          paidAmt: patch.paidAmt,
          entryTotalAmt,
          linkedInvoice,
          linkedAssignment,
          adminEmail: user?.email || '',
        });
      }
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
        linkedAssignment && linkedAssignment.status === 'completed'
          ? patch.payStatus === 'pending'
            ? `Approved & moved to Pending`
            : `Approved & synced as ${patch.payStatus === 'transfer' ? 'Transfer Paid' : 'Cash Paid'}`
          : patch.payStatus === 'cash'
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

  const handleSaveBillingInvoice = async (
    invoice: Omit<BillingInvoice, 'id' | 'createdAtMs'>,
    options?: {
      existingId?: string;
      prevSheet?: SheetId;
      existingEntryId?: string;
      customerLocation?: { address?: string; lat?: number; lng?: number };
    }
  ) => {
    if (!user || userRole !== 'admin') return null;
    try {
      const saved = await saveBillingInvoiceInCloud(invoice, user.uid, options);
      // Auto-save new customer (or update saved location/GPS) in billing_customers
      const rawCustName = (invoice.customer || '').trim();
      const custKey = rawCustName.toLowerCase();
      const locAddr = (options?.customerLocation?.address || '').trim();
      const locLat = options?.customerLocation?.lat;
      const locLng = options?.customerLocation?.lng;
      const hasCoords = typeof locLat === 'number' && typeof locLng === 'number';
      if (rawCustName && custKey !== 'walk-in' && custKey !== 'walk-in sale') {
        const existingCust = billingCustomers.find(
          (c) => c.name.trim().toLowerCase() === custKey
        );
        if (existingCust) {
          const nextAddr = locAddr || existingCust.address || '';
          const nextPhone = (invoice.customerPhone || '').trim() || existingCust.phone || '';
          const nextVat = (invoice.customerVatNo || '').trim() || existingCust.vatNo || '';
          const nextLat = hasCoords ? locLat : existingCust.lat;
          const nextLng = hasCoords ? locLng : existingCust.lng;
          const changed =
            nextAddr !== (existingCust.address || '') ||
            nextPhone !== (existingCust.phone || '') ||
            nextVat !== (existingCust.vatNo || '') ||
            nextLat !== existingCust.lat ||
            nextLng !== existingCust.lng;
          if (changed) {
            try {
              await updateBillingCustomerInCloud(existingCust, {
                address: nextAddr,
                phone: nextPhone,
                vatNo: nextVat,
                ...(typeof nextLat === 'number' && typeof nextLng === 'number'
                  ? { lat: nextLat, lng: nextLng }
                  : {}),
              });
            } catch {
              // Non-fatal: invoice already saved
            }
          }
        } else if (!autoSavedCustomerKeysRef.current.has(custKey)) {
          autoSavedCustomerKeysRef.current.add(custKey);
          try {
            await addBillingCustomerInCloud(
              {
                name: rawCustName,
                phone: (invoice.customerPhone || '').trim(),
                vatNo: (invoice.customerVatNo || '').trim(),
                address: locAddr,
                ...(hasCoords ? { lat: locLat, lng: locLng } : {}),
              },
              user.uid
            );
          } catch {
            autoSavedCustomerKeysRef.current.delete(custKey);
          }
        }
      }
      const assignedEmail = resolveSalesmanEmail(staffList, invoice.rep);
      const prevAssignment = options?.existingId
        ? deliveryAssignments.find((a) => a.invoiceId === options.existingId)
        : undefined;
      if (assignedEmail) {
        try {
          await syncAssignmentForInvoice({
            invoiceId: saved.id,
            invoice: { ...invoice, entryId: saved.entryId, invoiceNo: saved.invoiceNo },
            assignedEmail,
            prevEmail: prevAssignment?.assignedEmail || null,
            uid: user.uid,
            isReassign: Boolean(
              prevAssignment && prevAssignment.assignedEmail !== assignedEmail
            ),
          });
        } catch {
          // Non-fatal: invoice already saved
        }
      }
      showToast(
        options?.existingId
          ? `Invoice ${saved.invoiceNo} updated & stock synced`
          : assignedEmail
          ? `Invoice ${saved.invoiceNo} saved & ${invoice.rep} notified`
          : `Invoice ${saved.invoiceNo} saved & synced to stock`
      );
      return saved;
    } catch (err) {
      reportCloudError(err, 'Save invoice');
      return null;
    }
  };

  const handleReassignInvoice = async (invoice: BillingInvoice, nextRep: string) => {
    if (!user || userRole !== 'admin' || !invoice.id) return;
    try {
      const nextEmail = resolveSalesmanEmail(staffList, nextRep);
      const prevAssign = deliveryAssignments.find((a) => a.invoiceId === invoice.id);
      await reassignInvoiceSalesmanInCloud({
        invoice,
        nextRep,
        nextEmail,
        prevEmail: prevAssign?.assignedEmail || null,
        uid: user.uid,
      });
      showToast(
        nextEmail
          ? `Reassigned ${invoice.invoiceNo} to ${nextRep} · Notification sent`
          : `Reassigned ${invoice.invoiceNo} to ${nextRep}`
      );
    } catch (err) {
      reportCloudError(err, 'Reassign invoice');
    }
  };

  const handleToggleAssignmentGps = async (
    assignment: DeliveryAssignment,
    enabled: boolean
  ) => {
    if (!user || userRole !== 'admin') return;
    const assignId = assignment.id || assignment.invoiceId;
    if (!assignId) return;
    try {
      await setAssignmentGpsEnabledInCloud(assignId, enabled);
      showToast(
        `${assignment.invoiceNo}: GPS tracking turned ${enabled ? 'ON' : 'OFF'}`
      );
    } catch (err) {
      reportCloudError(err, 'Toggle GPS');
    }
  };

  const handleApproveAssignment = async (assignment: DeliveryAssignment) => {
    if (!user || userRole !== 'admin') return;
    try {
      await approveDeliveryAssignmentInCloud({
        assignment,
        adminEmail: user.email || '',
        uid: user.uid,
      });
      const total = Math.max(0, Number(assignment.payable) || 0);
      const cashVal = Math.max(0, Number(assignment.paidAmt) || 0);
      const transferVal = Math.max(0, Number(assignment.transferAmt) || 0);
      const received = cashVal + transferVal;
      const pending = Math.max(
        Math.max(0, Math.round((total - received) * 100) / 100),
        Number(assignment.pendingAmt) || 0
      );
      const linkedInvoice =
        billingInvoices.find((inv) => inv.id === assignment.invoiceId) || null;
      const syncedEntry = await syncInvoiceAndEntryFromAssignmentInCloud({
        assignment,
        linkedInvoice,
        paidCash: cashVal,
        paidTransfer: transferVal,
        pendingAmt: pending,
      });
      if (syncedEntry && linkedInvoice?.entryId) {
        const patchFn = (prev: Entry[]) =>
          prev.map((e) =>
            e.id === linkedInvoice.entryId
              ? { ...e, payStatus: syncedEntry.payStatus, paidAmt: syncedEntry.paidAmt }
              : e
          );
        if (linkedInvoice.sheet === 'shop') setArchShopEntries(patchFn);
        else setArchWhEntries(patchFn);
      }
      showToast(
        pending <= 0.01 && (total <= 0.01 || received >= total - 0.01)
          ? `${assignment.invoiceNo}: Approved & synced to Paid`
          : `${assignment.invoiceNo}: Approved & synced to Cash Pending`
      );
    } catch (err) {
      reportCloudError(err, 'Approve invoice');
    }
  };

  const handleSettlePendingCash = async (
    assignment: DeliveryAssignment,
    mode: 'cash' | 'transfer'
  ) => {
    if (!user || userRole !== 'admin') return;
    try {
      const pendingAmt = Math.max(
        Math.max(
          0,
          Math.round(
            ((Number(assignment.payable) || 0) -
              ((Number(assignment.paidAmt) || 0) +
                (Number(assignment.transferAmt) || 0))) *
              100
          ) / 100
        ),
        Number(assignment.pendingAmt) || 0
      );
      const nextCash =
        mode === 'cash'
          ? Math.round(((Number(assignment.paidAmt) || 0) + pendingAmt) * 100) / 100
          : Math.round((Number(assignment.paidAmt) || 0) * 100) / 100;
      const nextTransfer =
        mode === 'transfer'
          ? Math.round(((Number(assignment.transferAmt) || 0) + pendingAmt) * 100) / 100
          : Math.round((Number(assignment.transferAmt) || 0) * 100) / 100;

      await settleDeliveryPendingCashInCloud({
        assignment,
        mode,
        uid: user.uid,
        adminEmail: user.email || '',
      });
      const linkedInvoice =
        billingInvoices.find((inv) => inv.id === assignment.invoiceId) || null;
      const syncedEntry = await syncInvoiceAndEntryFromAssignmentInCloud({
        assignment,
        linkedInvoice,
        paidCash: nextCash,
        paidTransfer: nextTransfer,
        pendingAmt: 0,
      });
      if (syncedEntry && linkedInvoice?.entryId) {
        const patchFn = (prev: Entry[]) =>
          prev.map((e) =>
            e.id === linkedInvoice.entryId
              ? { ...e, payStatus: syncedEntry.payStatus, paidAmt: syncedEntry.paidAmt }
              : e
          );
        if (linkedInvoice.sheet === 'shop') setArchShopEntries(patchFn);
        else setArchWhEntries(patchFn);
      }
      showToast(
        `${assignment.invoiceNo}: Approved & synced as ${mode === 'transfer' ? 'Transfer Paid' : 'Cash Paid'}`
      );
    } catch (err) {
      reportCloudError(err, 'Clear pending cash');
    }
  };

  const handleUploadDeliveryInvoiceProof = async (
    assignment: DeliveryAssignment,
    invoiceProofData: string
  ) => {
    if (!user || userRole !== 'admin') return;
    try {
      await uploadDeliveryInvoiceProofInCloud({
        assignment,
        invoiceProofData,
        uid: user.uid,
      });
      showToast(`${assignment.invoiceNo}: Invoice photo uploaded`);
    } catch (err) {
      reportCloudError(err, 'Upload invoice photo');
    }
  };

  const navigateForActionReminder = (
    target: 'delivery' | 'cash' | 'invoice'
  ) => {
    handleCloseReminderOverlay();
    if (userRole === 'admin') {
      const payFilter =
        target === 'delivery' ? 'to_deliver' : target === 'cash' ? 'cash_pending' : 'all';
      setBillingNavPreset((p) => ({
        mode: 'list',
        payFilter,
        nonce: p.nonce + 1,
      }));
      switchTab('billing');
    } else {
      const filter =
        target === 'delivery' ? 'pending' : target === 'cash' ? 'cash_pending' : 'all';
      setDelivInitialView('deliveries');
      setDelivInitialFilter(filter);
      setDelivNavNonce((n) => n + 1);
      switchTab(
        salesmanCanViewDeliveries
          ? 'deliveries'
          : firstAllowedSalesmanTab(userProfile)
      );
    }
  };

  const handleSelectActionReminder = (item: ActionReminderItem) => {
    if (item.needsDelivery) navigateForActionReminder('delivery');
    else if (item.needsCash) navigateForActionReminder('cash');
    else navigateForActionReminder('invoice');
  };

  const handleDeleteBillingInvoice = async (invoice: BillingInvoice) => {
    if (!user || userRole !== 'admin') return;
    try {
      await deleteBillingInvoiceInCloud(invoice);
      if (invoice.id) await deleteDeliveryAssignmentInCloud(invoice.id);
      showToast(`Invoice ${invoice.invoiceNo} deleted`);
    } catch (err) {
      reportCloudError(err, 'Delete invoice');
    }
  };

  const handleAddBillingCustomer = async (
    customer: Omit<BillingCustomer, 'id' | 'createdAtMs'>
  ) => {
    if (!user || (userRole !== 'admin' && userRole !== 'salesman')) return null;
    const custName = (customer.name || '').trim();
    const custKey = custName.toLowerCase();
    if (!custName) return null;
    const existing = billingCustomers.find((c) => c.name.trim().toLowerCase() === custKey);
    if (existing) {
      if (userRole === 'admin') {
        const nextAddr = (customer.address || '').trim() || existing.address || '';
        const nextPhone = (customer.phone || '').trim() || existing.phone || '';
        const nextVat = (customer.vatNo || '').trim() || existing.vatNo || '';
        const hasCoords = typeof customer.lat === 'number' && typeof customer.lng === 'number';
        const nextLat = hasCoords ? customer.lat : existing.lat;
        const nextLng = hasCoords ? customer.lng : existing.lng;
        const changed =
          nextAddr !== (existing.address || '') ||
          nextPhone !== (existing.phone || '') ||
          nextVat !== (existing.vatNo || '') ||
          nextLat !== existing.lat ||
          nextLng !== existing.lng;
        if (changed) {
          try {
            const updated = await updateBillingCustomerInCloud(existing, {
              address: nextAddr,
              phone: nextPhone,
              vatNo: nextVat,
              ...(typeof nextLat === 'number' && typeof nextLng === 'number'
                ? { lat: nextLat, lng: nextLng }
                : {}),
            });
            showToast(`Customer "${updated.name}" updated`);
            return updated;
          } catch (err) {
            reportCloudError(err, 'Update customer');
            return existing;
          }
        }
      }
      showToast(`Customer "${existing.name}" already saved`);
      return existing;
    }
    try {
      const created = await addBillingCustomerInCloud({ ...customer, name: custName }, user.uid);
      autoSavedCustomerKeysRef.current.add(custKey);
      showToast(`Customer "${created.name}" saved`);
      return created;
    } catch (err) {
      reportCloudError(err, 'Add customer');
      return null;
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

  const handleDashboardDateChange = useCallback(
    (nextDate: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
      setDate(nextDate);
      if (!user || userRole !== 'admin') return;
      const today = todayISO();
      if (nextDate >= today) return;
      if (autoLoadedDatesRef.current.has(nextDate)) return;
      autoLoadedDatesRef.current.add(nextDate);
      setLoadingHistory(true);
      void loadHistoryByDateRange(nextDate, nextDate, true)
        .then((res) => {
          if (res.whEntries.length > 0) {
            setArchWhEntries((prev) => mergeById(res.whEntries, prev));
          }
          if (res.shopEntries.length > 0) {
            setArchShopEntries((prev) => mergeById(res.shopEntries, prev));
          }
          if (res.whCollections.length > 0) {
            setArchWhCollections((prev) => mergeById(res.whCollections, prev));
          }
          if (res.shopCollections.length > 0) {
            setArchShopCollections((prev) => mergeById(res.shopCollections, prev));
          }
          if (res.whExpenses.length > 0) {
            setArchWhExpenses((prev) => mergeById(res.whExpenses, prev));
          }
          if (res.shopExpenses.length > 0) {
            setArchShopExpenses((prev) => mergeById(res.shopExpenses, prev));
          }
          if (res.salesmanExpenses.length > 0) {
            setArchSalesmanExpenses((prev) => mergeById(res.salesmanExpenses, prev));
          }
        })
        .catch((err) => {
          autoLoadedDatesRef.current.delete(nextDate);
          reportCloudError(err, 'Load selected date');
        })
        .finally(() => {
          setLoadingHistory(false);
        });
    },
    [user, userRole, reportCloudError]
  );

  const handleClearLoadedHistory = () => {
    autoLoadedDatesRef.current.clear();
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

  const handleRenameProduct = (index: number, group: string, size: string, scheme?: string) => {
    if (userRole !== 'admin') return;
    const cleanG = group.trim().toUpperCase().slice(0, 60);
    const cleanS = size.trim().slice(0, 60);
    const cleanScheme = typeof scheme === 'string' ? scheme.trim().slice(0, 80) : undefined;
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
    const updateItem = (p: Product, i: number): Product => {
      if (i !== index) return p;
      const next: Product = { g: cleanG, s: cleanS, o: p.o, p: p.p };
      if (p.hidden) next.hidden = true;
      const finalScheme = cleanScheme !== undefined ? cleanScheme : p.scheme;
      if (finalScheme) next.scheme = finalScheme;
      return next;
    };
    if (prevWh.P[index]) {
      const nextP = prevWh.P.map(updateItem);
      const nextCfg = { ...prevWh, P: nextP };
      whConfigRef.current = nextCfg;
      setWhConfig(nextCfg);
      scheduleConfigSave('warehouse', { P: nextP, R: prevWh.R, sb: prevWh.sb });
    }
    if (prevShop.P[index]) {
      const nextP = prevShop.P.map(updateItem);
      const nextCfg = { ...prevShop, P: nextP };
      shopConfigRef.current = nextCfg;
      setShopConfig(nextCfg);
      scheduleConfigSave('shop', { P: nextP, R: prevShop.R, sb: prevShop.sb });
    }
    showToast(`Updated ${cleanG} ${cleanS} · Synced to both`);
  };

  const handleToggleHideProduct = (index: number, hide: boolean) => {
    if (userRole !== 'admin') return;
    const prevWh = whConfigRef.current;
    const prevShop = shopConfigRef.current;
    const targetName = prevWh.P[index] ? `${prevWh.P[index].g} ${prevWh.P[index].s}` : 'Item';
    const patchItem = (p: Product, i: number): Product => {
      if (i !== index) return p;
      const next: Product = { g: p.g, s: p.s, o: p.o, p: p.p };
      if (p.scheme) next.scheme = p.scheme;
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
    const canShopStaffAdd =
      userRole === 'shop_staff' && sheet === 'shop' && userProfile?.canViewExpenses !== false;
    if (!user || (userRole !== 'admin' && !canShopStaffAdd)) return;
    try {
      await addExpenseInCloud(sheet, exp, user.uid);
      showToast('Expense added');
    } catch (err) {
      reportCloudError(err, 'Add expense');
    }
  };

  const handleDeleteExpense = async (sheet: SheetId, index: number) => {
    const sheetData = sheet === 'shop' ? state.shop : state;
    const target = sheetData.X[index];
    const targetId = target?.id;
    if (!targetId) return;
    const canShopStaffDelete =
      userRole === 'shop_staff' && sheet === 'shop' && Boolean(user?.uid) && target.createdBy === user?.uid;
    if (userRole !== 'admin' && !canShopStaffDelete) return;
    try {
      await deleteExpenseInCloud(sheet, targetId);
      if (sheet === 'shop') setArchShopExpenses((prev) => prev.filter((x) => x.id !== targetId));
      else setArchWhExpenses((prev) => prev.filter((x) => x.id !== targetId));
      showToast('Expense deleted');
    } catch (err) {
      reportCloudError(err, 'Delete expense');
    }
  };

  const handleDeleteShopExpenseById = async (itemId: string) => {
    const target = state.shop.X.find((x) => x.id === itemId);
    if (!target) return;
    const canShopStaffDelete =
      userRole === 'shop_staff' && Boolean(user?.uid) && target.createdBy === user?.uid;
    if (userRole !== 'admin' && !canShopStaffDelete) return;
    try {
      await deleteExpenseInCloud('shop', itemId);
      setArchShopExpenses((prev) => prev.filter((x) => x.id !== itemId));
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
    pageFlags?: Partial<Record<SalesmanPageKey, boolean>>,
    phone?: string
  ): Promise<boolean> => {
    if (!user || userRole !== 'admin') return false;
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
      await upsertStaffAccess(email, role, name, user.uid, finalRep, assignedSheet, pageFlags, phone);
      const roleLabel =
        role === 'admin'
          ? 'Admin'
          : role === 'salesman'
          ? `Salesman (${assignedSheet === 'shop' ? 'Shop' : 'WH'} · ${finalRep || ''})`
          : role === 'warehouse_staff'
          ? 'Warehouse Staff'
          : 'Shop Staff';
      showToast(
        phone
          ? `${email} assigned ${roleLabel} · Phone ${phone}`
          : `${email} assigned ${roleLabel}`
      );
      return true;
    } catch (err) {
      reportCloudError(err, 'Staff access');
      return false;
    }
  };

  const handleToggleSalesmanPage = async (
    email: string,
    pageKey: SalesmanPageKey,
    enabled: boolean
  ) => {
    if (!user || userRole !== 'admin') return;
    try {
      await setSalesmanPageAccess(email, pageKey, enabled, user.uid);
      showToast(
        `${email}: ${SALESMAN_PAGE_LABEL[pageKey]} page ${enabled ? 'shown' : 'hidden'}`
      );
    } catch (err) {
      reportCloudError(err, 'Page access');
    }
  };

  const handleSaveSalesmanTarget = async (
    item: Omit<SalesmanTarget, 'id' | 'updatedAtMs'>
  ): Promise<boolean> => {
    if (!user || userRole !== 'admin') return false;
    try {
      await upsertSalesmanTargetInCloud(item, user.uid);
      showToast(`Target saved: ${item.targetAmt} Qty (${item.month})`);
      return true;
    } catch (err) {
      reportCloudError(err, 'Save target');
      return false;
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
      const emailKey = normalizeEmail(email);
      setAvatarMap((prev) => ({ ...prev, [emailKey]: fittedDataUrl }));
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
      const emailKey = normalizeEmail(email);
      setAvatarMap((prev) => {
        if (!(emailKey in prev)) return prev;
        const next = { ...prev };
        delete next[emailKey];
        return next;
      });
      showToast('Profile photo deleted');
    } catch (err) {
      reportCloudError(err, 'Delete photo');
    }
  };

  if (!authReady || roleLoading) {
    return (
      <div className="dark min-h-dvh bg-[#0a0c0a] text-white relative overflow-hidden flex flex-col items-center justify-center px-6 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_60%_at_30%_15%,rgba(45,226,196,0.20),transparent_65%),radial-gradient(ellipse_65%_55%_at_80%_90%,rgba(200,255,77,0.16),transparent_60%)]"
        />
        <div className="relative flex flex-col items-center gap-6 w-full">
          <SplitLogoSplash mode="emblem" size="mobile" />

          <div className="w-28 h-[3px] rounded-full bg-white/10 overflow-hidden">
            <div className="w-1/3 h-full rounded-full bg-gradient-to-r from-[#2de2c4] to-[#c8ff4d] animate-splash-bar" />
          </div>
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
  const salesmanCanViewSales = userProfile?.canViewSales !== false;
  const salesmanCanViewDeliveries = !isSalesman || userProfile?.canViewDeliveries !== false;
  const salesmanCanAddSale = isSalesman
    ? userProfile?.canAddSale === true
    : isShopOnly || isWarehouseOnly
    ? userProfile?.canAddSale !== false
    : true;
  const salesmanCanViewStock = userProfile?.canViewStock !== false;
  const salesmanCanViewExpenses = !isSalesman || userProfile?.canViewExpenses !== false;
  const salesmanCanViewCustomers = !isSalesman || userProfile?.canViewCustomers !== false;
  const salesmanCanViewCollections = !isSalesman || userProfile?.canViewCollections !== false;
  const salesmanCanViewReports = !isSalesman || userProfile?.canViewReports !== false;
  const salesmanCanViewUtilities = !isSalesman || userProfile?.canViewUtilities !== false;
  const salesmanCombinedEntries = [...state.E, ...state.shop.E].sort((a, b) =>
    b.d.localeCompare(a.d)
  );
  const salesmanTodayCollectionsTotal = Math.round(
    salesmanReceipts
      .filter((r) => r.d === date)
      .reduce((sum, r) => sum + (Number(r.amt) || 0), 0) * 100
  ) / 100;
  const salesmanMonthTarget =
    salesmanTargets.find((tg) => tg.month === date.slice(0, 7)) || null;
  const salesmanTodayAttendance =
    salesmanAttendance.find((a) => a.d === date && !a.checkOutAtMs) ||
    salesmanAttendance.find((a) => a.d === date) ||
    null;
  const salesmanDisplayName = (
    salesmanRepName ||
    userProfile?.name ||
    user.displayName ||
    ''
  ).trim();
  const currentUserAvatar = effectiveEmail ? avatarMap[normalizeEmail(effectiveEmail)] : undefined;
  const staffNavItems = isSalesman
    ? SALESMAN_NAV_ITEMS.filter((item) => isSalesmanTabAllowed(item.id, userProfile))
    : isShopOnly
    ? SHOP_NAV_ITEMS.filter((item) => isShopOrWhTabAllowed(item.id, userProfile, userRole))
    : WAREHOUSE_STAFF_NAV_ITEMS.filter((item) =>
        isShopOrWhTabAllowed(item.id, userProfile, userRole)
      );
  const mobileBottomStaffItems = isSalesman
    ? staffNavItems.filter((item) => SALESMAN_MOBILE_BOTTOM_IDS.has(item.id))
    : staffNavItems;
  const mobileRestrictedCols =
    MOBILE_GRID_COLS[mobileBottomStaffItems.length] || 'grid-cols-4';
  const tabTitle: Record<TabId, string> = isSalesman
    ? {
        day: t('my_sales'),
        billing: t('my_sales'),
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
        live_locations: t('my_sales'),
        field_review: t('my_sales'),
        deliveries: t('deliveries'),
        my_expenses: t('my_expenses'),
        sm_customers: 'Customers',
        sm_collections: 'Collections',
        sm_reports: 'Reports / EOD',
        sm_utilities: 'Attendance & Sync',
        shop_expenses: 'Shop Expenses',
        more: t('account'),
      }
    : isShopOnly
    ? {
        day: t('shop'),
        billing: t('shop'),
        stock: t('shop_stock'),
        add: t('add_entry'),
        collect: t('shop'),
        hub: t('shop'),
        salesmen: t('shop'),
        field_review: t('shop'),
        live_locations: t('shop'),
        deliveries: t('shop'),
        clients: t('shop'),
        advances: t('shop'),
        expenses: t('shop'),
        ghadheer: t('shop'),
        packing: t('shop'),
        reports: t('shop'),
        my_expenses: t('shop'),
        sm_customers: t('shop'),
        sm_collections: t('shop'),
        sm_reports: t('shop'),
        sm_utilities: t('shop'),
        shop_expenses: 'Shop Expenses',
        more: t('account'),
      }
    : isWarehouseOnly
    ? {
        day: t('warehouse'),
        billing: t('warehouse'),
        stock: t('wh_stock'),
        add: t('add_entry'),
        collect: t('warehouse'),
        hub: t('warehouse'),
        salesmen: t('warehouse'),
        field_review: t('warehouse'),
        live_locations: t('warehouse'),
        deliveries: t('warehouse'),
        clients: t('warehouse'),
        advances: t('warehouse'),
        expenses: t('warehouse'),
        ghadheer: t('warehouse'),
        packing: t('warehouse'),
        reports: t('warehouse'),
        my_expenses: t('warehouse'),
        sm_customers: t('warehouse'),
        sm_collections: t('warehouse'),
        sm_reports: t('warehouse'),
        sm_utilities: t('warehouse'),
        shop_expenses: t('warehouse'),
        more: t('account'),
      }
    : {
        day:
          user?.email
            ?.split('@')[0]
            ?.replace(/[._-]+/g, ' ')
            .trim()
            .replace(/^./, (c) => c.toUpperCase())
            .split(' ')[0] || t('dashboard'),
        billing: t('billing'),
        stock: t('stock'),
        add: t('add_entry'),
        collect: t('collection'),
        hub: t('ledgers'),
        salesmen: t('salesmen_daily'),
        field_review: 'Field Review',
        live_locations: t('live_locations'),
        deliveries: t('deliveries'),
        clients: t('client_balance'),
        advances: t('emp_advances'),
        expenses: t('expenses'),
        ghadheer: t('ghadheer'),
        packing: t('packing_loading'),
        reports: t('pending_reports'),
        my_expenses: t('expenses'),
        sm_customers: t('dashboard'),
        sm_collections: t('dashboard'),
        sm_reports: t('dashboard'),
        sm_utilities: t('dashboard'),
        shop_expenses: 'Shop Expenses',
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
    <div className="min-h-screen bg-[#eef4f1] dark:bg-[#0a0c0a] text-[#141A17] dark:text-white flex flex-col md:flex-row relative">
      {/* Subtle atmospheric Aqua Glow top aura in dark mode matching reference palette */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] hidden dark:block bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(45,226,196,0.16),rgba(28,36,32,0.28)_45%,transparent_78%)]"
        aria-hidden="true"
      />
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-56 lg:w-64 md:fixed md:inset-y-0 md:start-0 bg-white dark:bg-[#0f1512]/95 dark:backdrop-blur-md border-e border-[#cfddd6] dark:border-[#26322c] z-30">
        <div className="px-4 lg:px-5 py-4 lg:py-5 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center gap-3">
          <BrandLogo
            variant="mark"
            className="w-10 h-10 shrink-0"
            alt="Dorar Warehouse logo"
          />
          <div className="min-w-0 flex-1">
            <div className="text-base font-bold tracking-tight text-[#141A17] dark:text-white truncate">
              {isSalesman ? 'Dorar Salesman' : isShopOnly ? 'Dorar Shop' : 'Dorar Warehouse'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {isSalesman
                ? salesmanDisplayName
                : isShopOnly
                ? t('shop_entry_mode')
                : isWarehouseOnly
                ? t('wh_entry_mode')
                : t('wh_shop_ledgers')}
            </div>
          </div>
          {(userRole === 'admin' || userRole === 'salesman') && (
            <NotificationBell
              compact
              notifications={appNotifications}
              actionReminders={actionReminderSummary.items}
              onMarkRead={markNotificationReadInCloud}
              onMarkAllRead={() => markAllNotificationsReadInCloud(appNotifications)}
              onDelete={deleteNotificationInCloud}
              onSelectReminder={handleSelectActionReminder}
              onSelectNotification={(n) => {
                if (userRole === 'admin') {
                  if (n.type === 'location_updated' || n.type === 'delivery_started') {
                    switchTab('live_locations');
                  } else if (n.type === 'delivery_completed') {
                    switchTab('billing');
                  }
                } else {
                  switchTab(
                    salesmanCanViewDeliveries
                      ? 'deliveries'
                      : firstAllowedSalesmanTab(userProfile)
                  );
                }
              }}
              onToast={showToast}
            />
          )}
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
                    <span className="flex-1 text-left">
                      {isSalesman
                        ? id === 'day'
                          ? t('my_sales')
                          : id === 'deliveries'
                          ? t('deliveries')
                          : id === 'add'
                          ? t('new_sale')
                          : id === 'stock'
                          ? t('stock')
                          : id === 'my_expenses'
                          ? t('expenses')
                          : id === 'sm_customers'
                          ? 'Customers'
                          : id === 'sm_collections'
                          ? 'Collections'
                          : id === 'sm_reports'
                          ? 'Reports / EOD'
                          : id === 'sm_utilities'
                          ? 'Attendance & Sync'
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
                        : id === 'shop_expenses'
                        ? t('expenses')
                        : id === 'more'
                        ? t('account')
                        : label}
                    </span>
                    {isSalesman && id === 'deliveries' && pendingDeliveryCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-num font-bold leading-none ${
                          active
                            ? 'bg-[#0a0c0a] text-[#c8ff4d]'
                            : 'bg-amber-400 text-[#0a0c0a]'
                        }`}
                      >
                        {pendingDeliveryCount}
                      </span>
                    )}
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
                      : id === 'billing'
                      ? t('billing')
                      : id === 'add'
                      ? t('add_entry')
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
                      : id === 'field_review'
                      ? 'Field Review'
                      : id === 'live_locations'
                      ? t('live_locations')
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
              email={effectiveEmail || undefined}
              role={userRole}
              sizeClass="w-9 h-9"
              textClass="text-xs font-bold"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#141A17] dark:text-white truncate">
                {effectiveEmail || user.phoneNumber || 'Signed in'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isSalesman
                  ? salesmanDisplayName || t('pending')
                  : isShopOnly
                  ? t('shop_staff')
                  : isWarehouseOnly
                  ? t('wh_staff')
                  : t('main_admin')}
              </div>
            </div>
          </div>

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

      {/* Mobile Top App Bar (strictly mobile < md) */}
      <header className="md:hidden sticky top-0 z-30 pt-safe bg-white/95 dark:bg-[#0f1512]/90 backdrop-blur-md border-b border-[#cfddd6]/80 dark:border-[#26322c]">
        <div className="h-[48px] px-3 flex items-center justify-between gap-2">
          {tab !== (isSalesman ? firstAllowedSalesmanTab(userProfile) : 'day') ? (
            <button
              type="button"
              onClick={goBack}
              aria-label={`Back to ${tabTitle[resolveBackTarget()]}`}
              className="min-h-[44px] ps-1 pe-2.5 flex items-center gap-2 rounded-xl hover:bg-[#e2ece7] dark:hover:bg-[#222c27] transition-colors shrink-0 min-w-0"
            >
              <span className="w-9 h-9 rounded-full bg-transparent text-[#141A17] dark:text-[#c8ff4d] flex items-center justify-center shrink-0">
                <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
              </span>
              <span className="text-base font-bold tracking-tight text-[#141A17] dark:text-white truncate max-w-[200px]">
                {tabTitle[tab]}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => switchTab('more')}
              aria-label="Open menu and settings"
              className="min-h-[44px] px-1.5 flex items-center gap-2 rounded-xl hover:bg-[#e2ece7] dark:hover:bg-[#222c27] transition-colors shrink-0"
            >
              <BrandLogo
                variant="mark"
                className="w-8 h-8 shrink-0"
                alt="Dorar logo"
              />
              <span className="text-base font-bold tracking-tight text-[#141A17] dark:text-white truncate max-w-[140px]">
                {tabTitle[tab]}
              </span>
            </button>
          )}

          <div className="flex items-center gap-1 shrink-0">
            {(userRole === 'admin' || userRole === 'salesman') && (
              <NotificationBell
                compact
                notifications={appNotifications}
                actionReminders={actionReminderSummary.items}
                onMarkRead={markNotificationReadInCloud}
                onMarkAllRead={() => markAllNotificationsReadInCloud(appNotifications)}
                onDelete={deleteNotificationInCloud}
                onSelectReminder={handleSelectActionReminder}
                onSelectNotification={(n) => {
                  if (userRole === 'admin') {
                    if (n.type === 'location_updated' || n.type === 'delivery_started') {
                      switchTab('live_locations');
                    } else if (n.type === 'delivery_completed') {
                      switchTab('billing');
                    }
                  } else {
                    switchTab(
                      salesmanCanViewDeliveries
                        ? 'deliveries'
                        : firstAllowedSalesmanTab(userProfile)
                    );
                  }
                }}
                onToast={showToast}
              />
            )}
            <PWAInstallButton variant="compact" />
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
      <main className="relative flex-1 min-w-0 md:ps-56 lg:ps-64 pb-[calc(76px+env(safe-area-inset-bottom,0px))] md:pb-10">
        {/* Dedicated Desktop Top Bar (md+ only) */}
        <div className="hidden md:flex sticky top-0 z-20 h-16 px-6 lg:px-8 bg-[#eef4f1]/92 dark:bg-[#0a0c0a]/88 backdrop-blur-md border-b border-[#cfddd6]/80 dark:border-[#26322c] items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 min-w-0">
            {tab !== (isSalesman ? firstAllowedSalesmanTab(userProfile) : 'day') && (
              <button
                type="button"
                onClick={goBack}
                aria-label={`Back to ${tabTitle[resolveBackTarget()]}`}
                className="w-9 h-9 rounded-full bg-transparent hover:bg-[#e2ece7] dark:hover:bg-white/10 text-[#141A17] dark:text-[#c8ff4d] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
              </button>
            )}
            <h1 className="text-lg lg:text-xl font-bold tracking-tight text-[#141A17] dark:text-white truncate whitespace-nowrap">
              {tabTitle[tab]}
            </h1>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            {!isRestrictedStaff && (
              <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-num whitespace-nowrap">
                <span>
                  {t('wh')}: <strong className="text-[#141A17] dark:text-slate-200">{fmt(stockTotals.wh)}</strong>
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span>
                  {t('shop')}: <strong className="text-[#141A17] dark:text-slate-200">{fmt(stockTotals.shop)}</strong>
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className="text-[#0e7562] dark:text-[#c8ff4d] font-bold">
                  {t('total')} {fmt(stockTotals.total)}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2.5 shrink-0">
              <PWAInstallButton variant="compact" />
              {tab !== 'add' &&
                (!isSalesman || salesmanCanAddSale) &&
                (!isShopOnly && !isWarehouseOnly
                  ? true
                  : userProfile?.canAddSale !== false) && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetSheet: SheetId = isShopOnly
                        ? 'shop'
                        : isWarehouseOnly
                        ? 'warehouse'
                        : scope === 'shop'
                        ? 'shop'
                        : 'warehouse';
                      setDraft(emptyDraft(targetSheet));
                      pushTabHistory(tab, 'add');
                      setTab('add');
                      window.scrollTo({ top: 0, behavior: 'auto' });
                    }}
                    className="h-9 px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-[0.98] text-[#0a0c0a] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{isSalesman ? t('new_sale') : t('add_entry')}</span>
                  </button>
                )}
            </div>
          </div>
        </div>

        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-5 lg:py-6 space-y-4 lg:space-y-5">

          {gmpQuotaExceeded && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm rounded-xl">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-950 hover:text-amber-800"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}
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
            <section className="bg-[#141A17] dark:bg-[#141A17] border border-transparent dark:border-[#26322c] text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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

          {tab === 'day' && isSalesman && salesmanCanViewSales && (
            <SalesmanView
              state={state}
              defaultSheet={salesmanSheet}
              repName={salesmanRepName}
              userEmail={effectiveEmail}
              displayName={userProfile?.name || user.displayName || undefined}
              avatarSrc={currentUserAvatar}
              date={date}
              onDateChange={setDate}
              expenses={mergedSalesmanExpenses}
              pendingDeliveriesCount={pendingDeliveryCount}
              deliveryAssignments={deliveryAssignments}
              onOpenCashPendingDeliveries={
                salesmanCanViewDeliveries
                  ? () => navigateForActionReminder('cash')
                  : undefined
              }
              onOpenDailySalesDeliveries={
                salesmanCanViewDeliveries
                  ? (targetFilter) => {
                      setDelivInitialView('deliveries');
                      setDelivInitialFilter(targetFilter);
                      setDelivNavNonce((n) => n + 1);
                      switchTab('deliveries');
                    }
                  : undefined
              }
              todayCollectionsTotal={salesmanTodayCollectionsTotal}
              monthlyTarget={salesmanMonthTarget}
              todayAttendance={salesmanTodayAttendance}
              allowedPages={{
                deliveries: salesmanCanViewDeliveries,
                customers: salesmanCanViewCustomers,
                collections: salesmanCanViewCollections,
                reports: salesmanCanViewReports,
                utilities: salesmanCanViewUtilities,
                expenses: salesmanCanViewExpenses,
              }}
              onNavigate={(nextTab, utilTab, delivTab) => {
                if (utilTab) setUtilInitialTab(utilTab);
                if (delivTab) setDelivInitialView(delivTab);
                switchTab(nextTab);
              }}
              onAddNewEntry={(preferredSheet) => {
                setDraft({
                  ...emptyDraft(preferredSheet || salesmanSheet),
                  rep: salesmanRepName,
                });
                pushTabHistory(tab, 'add');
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
              onOpenExpenses={() => {
                if (salesmanCanViewExpenses) switchTab('my_expenses');
              }}
              onToast={showToast}
            />
          )}

          {tab === 'deliveries' && isSalesman && salesmanCanViewDeliveries && (
            <SalesmanDeliveriesView
              key={`${delivInitialView}-${delivInitialFilter}-${delivNavNonce}`}
              assignments={deliveryAssignments}
              customers={billingCustomers}
              visits={salesmanVisits}
              repName={salesmanRepName}
              userEmail={effectiveEmail}
              date={date}
              initialView={delivInitialView}
              initialFilter={delivInitialFilter}
              onAddVisit={async (item) => {
                if (!user) return;
                try {
                  await addSalesmanVisitInCloud(item, user.uid);
                  showToast(`Visit logged · ${item.customer}`);
                } catch (err) {
                  reportCloudError(err, 'Visit log');
                }
              }}
              onQuickCollect={(customerName) => {
                setCollectPrefillCustomer(customerName);
                switchTab('sm_collections');
              }}
              onStartDelivery={async (assignment, coords) => {
                if (!user) return;
                try {
                  gpsDeniedRef.current = false;
                  await startDeliveryInCloud({
                    assignment,
                    coords,
                    uid: user.uid,
                    salesmanName: userProfile?.name || salesmanRepName || user.displayName || 'Salesman',
                  });
                  if (assignment.gpsEnabled !== false) {
                    setLiveGpsOn(true);
                  }
                } catch (err) {
                  reportCloudError(err, 'Start delivery');
                }
              }}
              onCompleteDelivery={async (assignment, note, coords, settlement) => {
                if (!user) return;
                try {
                  await completeDeliveryInCloud({
                    assignment,
                    note,
                    coords,
                    settlement,
                    uid: user.uid,
                    salesmanName: userProfile?.name || salesmanRepName || user.displayName || 'Salesman',
                  });
                  const otherGpsEnRoute = deliveryAssignments.some(
                    (a) =>
                      a.invoiceId !== assignment.invoiceId &&
                      a.status === 'en_route' &&
                      a.gpsEnabled !== false
                  );
                  if (!otherGpsEnRoute) setLiveGpsOn(false);
                  showToast(`Delivery ${assignment.invoiceNo} saved · Editable for 10 min`);
                } catch (err) {
                  reportCloudError(err, 'Complete delivery');
                }
              }}
              onUpdateDeliverySettlement={async (assignment, note, settlement) => {
                if (!user) return;
                try {
                  await updateDeliverySettlementInCloud({
                    assignment,
                    note,
                    settlement,
                  });
                  showToast(`Updated ${assignment.invoiceNo} payment / invoice`);
                } catch (err) {
                  reportCloudError(err, 'Update delivery settlement');
                }
              }}
              onToast={showToast}
            />
          )}

          {tab === 'sm_customers' && isSalesman && salesmanCanViewCustomers && (
            <SalesmanCustomersView
              customers={billingCustomers}
              repName={salesmanRepName}
              entries={salesmanCombinedEntries}
              receipts={salesmanReceipts}
              onAddCustomer={async (item) => {
                await handleAddBillingCustomer(item);
              }}
              onLogVisit={() => {
                setDelivInitialView('beat');
                switchTab('deliveries');
              }}
              onRecordPayment={(customerName) => {
                setCollectPrefillCustomer(customerName);
                switchTab('sm_collections');
              }}
              onToast={showToast}
            />
          )}

          {tab === 'sm_collections' && isSalesman && salesmanCanViewCollections && (
            <SalesmanCollectionsView
              defaultSheet={salesmanSheet}
              repName={salesmanRepName}
              userEmail={effectiveEmail}
              date={date}
              onDateChange={setDate}
              customers={billingCustomers}
              receipts={salesmanReceipts}
              prefillCustomer={collectPrefillCustomer}
              onAddReceipt={async (item) => {
                if (!user) return;
                try {
                  const saved = await addSalesmanReceiptInCloud(item, user.uid);
                  setCollectPrefillCustomer('');
                  showToast(`Receipt saved · ${fmtSAR(saved.amt)}`);
                  return saved;
                } catch (err) {
                  reportCloudError(err, 'Save receipt');
                }
              }}
              onDeleteReceipt={async (id) => {
                try {
                  await deleteSalesmanReceiptInCloud(id);
                  showToast('Receipt deleted');
                } catch (err) {
                  reportCloudError(err, 'Delete receipt');
                }
              }}
              onToast={showToast}
            />
          )}

          {tab === 'sm_reports' && isSalesman && salesmanCanViewReports && (
            <SalesmanReportsView
              repName={salesmanRepName}
              userEmail={effectiveEmail}
              date={date}
              onDateChange={setDate}
              entries={salesmanCombinedEntries}
              receipts={salesmanReceipts}
              expenses={mergedSalesmanExpenses}
              targets={salesmanTargets}
              dayCloses={salesmanDayCloses}
              onCloseDay={async (item) => {
                if (!user) return;
                try {
                  await saveSalesmanDayCloseInCloud(item, user.uid);
                  showToast(`Day closed · ${item.d}`);
                } catch (err) {
                  reportCloudError(err, 'Close day');
                }
              }}
              onToast={showToast}
            />
          )}

          {tab === 'sm_utilities' && isSalesman && salesmanCanViewUtilities && (
            <SalesmanUtilitiesView
              key={utilInitialTab}
              repName={salesmanRepName}
              userEmail={effectiveEmail}
              date={date}
              attendance={salesmanAttendance}
              initialTab={utilInitialTab}
              onCheckIn={async (item) => {
                if (!user) return false;
                try {
                  await checkInAttendanceInCloud(item, user.uid);
                  showToast('Shift started · Checked In');
                  return true;
                } catch (err) {
                  reportCloudError(err, 'Check in');
                  return false;
                }
              }}
              onCheckOut={async (docId, coords) => {
                try {
                  await checkOutAttendanceInCloud(docId, coords);
                  showToast('Shift ended · Checked Out');
                  return true;
                } catch (err) {
                  reportCloudError(err, 'Check out');
                  return false;
                }
              }}
              onOpenAccount={() => switchTab('more')}
              onToast={showToast}
            />
          )}

          {tab === 'my_expenses' && isSalesman && salesmanCanViewExpenses && (
            <SalesmanExpensesView
              defaultSheet={salesmanSheet}
              repName={salesmanRepName}
              userEmail={effectiveEmail}
              displayName={userProfile?.name || user.displayName || undefined}
              date={date}
              onDateChange={setDate}
              expenses={mergedSalesmanExpenses}
              onAddExpense={handleAddSalesmanExpense}
              onDeleteExpense={handleDeleteSalesmanExpense}
              onToast={showToast}
            />
          )}

          {tab === 'shop_expenses' &&
            (userRole === 'admin' || (isShopOnly && userProfile?.canViewExpenses !== false)) && (
              <ShopExpensesView
                expenses={state.shop.X}
                date={date}
                onDateChange={setDate}
                userRole={userRole}
                currentUid={user?.uid}
                onAddExpense={(exp) => handleAddExpense('shop', exp)}
                onDeleteExpense={handleDeleteShopExpenseById}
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
                userEmail={effectiveEmail}
                scope={isShopOnly ? 'shop' : isWarehouseOnly ? 'warehouse' : scope}
                onScopeChange={isRestrictedStaff ? () => {} : setScope}
                date={date}
                onDateChange={handleDashboardDateChange}
                loadingDate={loadingHistory}
                onAddNew={(targetSheet) => {
                  if ((isShopOnly || isWarehouseOnly) && userProfile?.canAddSale === false) {
                    showToast('Add Entry page is turned off by Admin');
                    return;
                  }
                  const allowedSheet: SheetId = isShopOnly
                    ? 'shop'
                    : isWarehouseOnly
                    ? 'warehouse'
                    : targetSheet;
                  setDraft(emptyDraft(allowedSheet));
                  pushTabHistory(tab, 'add');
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
                deliveryAssignments={userRole === 'admin' ? deliveryAssignments : undefined}
                billingInvoices={userRole === 'admin' ? billingInvoices : undefined}
                salesmanReceipts={userRole === 'admin' ? salesmanReceipts : undefined}
                salesmanExpenses={userRole === 'admin' ? mergedSalesmanExpenses : undefined}
                detailedExpenses={userRole === 'admin' ? detailedExpenses : undefined}
                salesmanAttendance={userRole === 'admin' ? salesmanAttendance : undefined}
                salesmanVisits={userRole === 'admin' ? salesmanVisits : undefined}
                salesmanDayCloses={userRole === 'admin' ? salesmanDayCloses : undefined}
                salesmanLocations={userRole === 'admin' ? salesmanLocations : undefined}
                onOpenFieldReview={
                  userRole === 'admin' ? () => switchTab('field_review') : undefined
                }
                onOpenLiveLocations={
                  userRole === 'admin' ? () => switchTab('live_locations') : undefined
                }
                onOpenCollections={
                  userRole === 'admin' ? () => switchTab('collect') : undefined
                }
                onOpenExpenses={
                  userRole === 'admin' ? () => switchTab('expenses') : undefined
                }
                onOpenShopExpenses={
                  userRole === 'admin' || (isShopOnly && userProfile?.canViewExpenses !== false)
                    ? () => switchTab('shop_expenses')
                    : undefined
                }
                onOpenCashPendingDeliveries={
                  userRole === 'admin' ? () => navigateForActionReminder('cash') : undefined
                }
                onOpenDailySalesPage={
                  userRole === 'admin'
                    ? () => {
                        setBillingNavPreset((p) => ({
                          mode: 'list',
                          payFilter: 'all',
                          nonce: p.nonce + 1,
                        }));
                        switchTab('billing');
                      }
                    : undefined
                }
                onOpenPendingInvoices={
                  userRole === 'admin'
                    ? (filter) => {
                        setBillingNavPreset((p) => ({
                          mode: 'list',
                          payFilter: filter,
                          nonce: p.nonce + 1,
                        }));
                        switchTab('billing');
                      }
                    : undefined
                }
                onOpenSalesmanProfile={
                  userRole === 'admin'
                    ? (repName) => {
                        const clean = repName.trim().toLowerCase();
                        if (!clean) return;
                        setSalesmenNavPreset((p) => ({ repKey: clean, nonce: p.nonce + 1 }));
                        switchTab('salesmen');
                      }
                    : undefined
                }
                onToast={showToast}
              />
            </>
          )}

          {tab === 'billing' && userRole === 'admin' && (
            <BillingView
              key={`billing-${billingNavPreset.nonce}`}
              state={state}
              invoices={billingInvoices}
              customers={billingCustomers}
              date={date}
              onDateChange={setDate}
              onSaveInvoice={handleSaveBillingInvoice}
              onDeleteInvoice={handleDeleteBillingInvoice}
              onAddCustomer={handleAddBillingCustomer}
              onAddProduct={(targetSheet, product, openings) =>
                void handleAddProduct(targetSheet, product, openings)
              }
              staffList={staffList}
              assignments={deliveryAssignments}
              onReassignInvoice={handleReassignInvoice}
              onToggleGps={handleToggleAssignmentGps}
              onApproveAssignment={handleApproveAssignment}
              onSettlePendingCash={handleSettlePendingCash}
              onUploadInvoiceProof={handleUploadDeliveryInvoiceProof}
              initialViewMode={billingNavPreset.mode}
              initialPayFilter={billingNavPreset.payFilter}
              onOpenLiveMap={() => switchTab('live_locations')}
              onOpenAddEntry={() => switchTab('add')}
              onToast={showToast}
            />
          )}

          {tab === 'live_locations' && userRole === 'admin' && (
            <SalesmanMapView
              locations={salesmanLocations}
              assignments={deliveryAssignments}
              staffList={staffList}
              avatarMap={avatarMap}
              onBack={goBack}
              onOpenBilling={() => switchTab('billing')}
            />
          )}

          {tab === 'field_review' && userRole === 'admin' && (
            <AdminFieldReviewView
              date={date}
              onDateChange={setDate}
              attendance={salesmanAttendance}
              visits={salesmanVisits}
              receipts={salesmanReceipts}
              dayCloses={salesmanDayCloses}
              onCheckOutAttendance={async (docId) => {
                try {
                  await checkOutAttendanceInCloud(docId, null);
                  showToast('Shift ended');
                } catch (err) {
                  reportCloudError(err, 'End shift');
                }
              }}
              onBack={goBack}
            />
          )}

          {tab === 'add' && (!isSalesman || salesmanCanAddSale) && (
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
              key={`salesmen-${salesmenNavPreset.nonce}`}
              state={state}
              staffList={staffList}
              avatarMap={avatarMap}
              salesmanExpenses={mergedSalesmanExpenses}
              date={date}
              currentUid={user?.uid}
              initialSalesmanKey={salesmenNavPreset.repKey}
              onDateChange={setDate}
              onBack={() => {
                setSalesmenNavPreset((p) => ({ repKey: null, nonce: p.nonce + 1 }));
                goBack();
              }}
              onEditEntry={handleEditEntry}
              onUpdatePayment={(sheet, idx, patch) => void handleUpdatePayment(sheet, idx, patch)}
              onAddExpense={handleAddSalesmanExpense}
              onDeleteExpense={handleDeleteSalesmanExpense}
              onMergeGroup={handleMergeDuplicateGroup}
              onMergeAllExact={handleMergeAllExactDuplicates}
              onGoStaffSetup={() => switchTab('more')}
              locations={salesmanLocations}
              assignments={deliveryAssignments}
              attendance={salesmanAttendance}
              onStartShift={async (email, repName, shiftDate) => {
                if (!user) return;
                try {
                  await checkInAttendanceInCloud(
                    {
                      d: shiftDate,
                      rep: repName.trim() || 'Salesman',
                      email,
                      checkInAtMs: Date.now(),
                      note: 'Started by Admin',
                    },
                    user.uid
                  );
                  showToast(`Shift started for ${repName || email}`);
                } catch (err) {
                  reportCloudError(err, 'Start shift');
                }
              }}
              onEndShift={async (docId, repName) => {
                try {
                  await checkOutAttendanceInCloud(docId, null);
                  showToast(`Shift ended${repName ? ` for ${repName}` : ''}`);
                } catch (err) {
                  reportCloudError(err, 'End shift');
                }
              }}
              onToggleGps={handleToggleAssignmentGps}
              onOpenLiveMap={() => switchTab('live_locations')}
              salesmanTargets={salesmanTargets}
              onSaveSalesmanTarget={handleSaveSalesmanTarget}
              onToggleSalesmanPage={handleToggleSalesmanPage}
              onUpdateStaff={handleAddStaff}
              onRemoveStaff={handleRemoveStaff}
              onUploadAvatar={handleUploadAvatar}
              onDeleteAvatar={handleDeleteAvatar}
              onToast={showToast}
            />
          )}

          {tab === 'clients' && userRole === 'admin' && (
            <ClientBalanceView
              uid={user.uid}
              onBack={goBack}
              onToast={showToast}
              onFatalError={handleClientBalanceErr}
            />
          )}

          {tab === 'advances' && userRole === 'admin' && (
            <EmpAdvanceView
              uid={user.uid}
              onBack={goBack}
              onToast={showToast}
              onFatalError={handleEmpAdvanceErr}
            />
          )}

          {tab === 'expenses' && userRole === 'admin' && (
            <ExpensesView
              uid={user.uid}
              liveItems={detailedExpenses}
              onBack={goBack}
              onToast={showToast}
              onFatalError={handleExpensesErr}
            />
          )}

          {tab === 'ghadheer' && userRole === 'admin' && (
            <GhadheerView
              uid={user.uid}
              state={state}
              onPushToStock={async (sheet, entry) => {
                await addEntryToCloud(sheet, entry, user.uid);
              }}
              onBack={goBack}
              onToast={showToast}
              onFatalError={handleGhadheerErr}
            />
          )}

          {tab === 'packing' && userRole === 'admin' && (
            <PackingLoadingView
              uid={user.uid}
              onBack={goBack}
              onToast={showToast}
              onFatalError={handlePackingErr}
            />
          )}

          {tab === 'reports' && userRole === 'admin' && (
            <ReportsView
              state={state}
              date={date}
              onBack={goBack}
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
              userEmail={effectiveEmail}
              assignedRepName={isSalesman ? salesmanRepName : undefined}
              assignedDisplayName={
                isSalesman
                  ? salesmanDisplayName
                  : userRole === 'admin'
                  ? userProfile?.name || undefined
                  : undefined
              }
              assignedSheet={isSalesman ? salesmanSheet : undefined}
              staffList={staffList}
              avatarMap={avatarMap}
              onUploadAvatar={handleUploadAvatar}
              onDeleteAvatar={handleDeleteAvatar}
              theme={theme}
              onThemeChange={setTheme}
              onSignOut={() => void handleSignOut()}
              onAddStaff={handleAddStaff}
              onUpdateProfile={
                userRole === 'admin'
                  ? async (name, phone) => {
                      if (!user || !effectiveEmail) return false;
                      try {
                        await upsertStaffAccess(
                          effectiveEmail,
                          'admin',
                          name,
                          user.uid,
                          undefined,
                          undefined,
                          undefined,
                          phone
                        );
                        setUserProfile((prev) =>
                          prev
                            ? { ...prev, name, ...(phone ? { phone } : { phone: undefined }) }
                            : {
                                role: 'admin',
                                name,
                                repName: '',
                                assignedSheet: 'warehouse',
                                ...(phone ? { phone } : {}),
                              }
                        );
                        showToast('Profile updated');
                        return true;
                      } catch (err) {
                        reportCloudError(err, 'Update profile');
                        return false;
                      }
                    }
                  : undefined
              }
              onToggleSalesmanPage={handleToggleSalesmanPage}
              salesmanTargets={salesmanTargets}
              onSaveSalesmanTarget={handleSaveSalesmanTarget}
              onRemoveStaff={handleRemoveStaff}
              onOpenSalesmanProfile={
                userRole === 'admin'
                  ? (repName) => {
                      const clean = repName.trim().toLowerCase();
                      if (!clean) return;
                      setSalesmenNavPreset((p) => ({ repKey: clean, nonce: p.nonce + 1 }));
                      switchTab('salesmen');
                    }
                  : undefined
              }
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
              onClearStockEntries={async (options) => {
                if (!user || userRole !== 'admin') return;
                try {
                  const res = await clearStockEntriesFresh(user.uid, options);
                  setDraft(emptyDraft('warehouse'));
                  const total = res.warehouseDeleted + res.shopDeleted;
                  showToast(
                    options.zeroOpeningStock
                      ? `Cleared ${total} entries (WH ${res.warehouseDeleted}, Shop ${res.shopDeleted}) & reset opening stock to 0`
                      : `Cleared ${total} stock entries (WH ${res.warehouseDeleted}, Shop ${res.shopDeleted})`
                  );
                } catch (err) {
                  reportCloudError(err, 'Clear stock entries');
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

      {/* Mobile Bottom Navigation Bar (strictly mobile < md) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0f1512]/92 backdrop-blur-md border-t border-[#cfddd6] dark:border-[#26322c] pb-[max(env(safe-area-inset-bottom,0px),6px)]"
      >
        {isRestrictedStaff ? (
          <div className={`grid ${mobileRestrictedCols} items-center h-[56px]`}>
            {salesmanCanViewSales && (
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
                <span className="mt-0.5 text-[9.5px] leading-none tracking-tight whitespace-nowrap">
                  {isSalesman ? t('my_sales') : isShopOnly ? t('shop') : t('warehouse')}
                </span>
              </button>
            )}

            {isSalesman && salesmanCanViewDeliveries && (
              <button
                type="button"
                onClick={() => switchTab('deliveries')}
                className={`relative flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  tab === 'deliveries'
                    ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                    : 'text-slate-400 dark:text-slate-500 font-medium'
                }`}
              >
                <div className="relative">
                  <Truck className="w-5 h-5" />
                  {pendingDeliveryCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-[#0a0c0a] text-[9px] font-num font-bold flex items-center justify-center leading-none">
                      {pendingDeliveryCount}
                    </span>
                  )}
                </div>
                <span className="mt-0.5 text-[9.5px] leading-none tracking-tight whitespace-nowrap">
                  {t('deliveries')}
                </span>
              </button>
            )}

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
                <span className="mt-0.5 text-[9.5px] leading-none tracking-tight whitespace-nowrap">
                  {t('stock')}
                </span>
              </button>
            )}

            {salesmanCanAddSale && (
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => switchTab('add')}
                  aria-label={isSalesman ? t('new_sale') : t('add_entry')}
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg transition-transform active:scale-95 ${
                    tab === 'add'
                      ? 'bg-[#c8ff4d] text-[#0a0c0a] ring-4 ring-[#a8e328]/20'
                      : 'bg-[#c8ff4d] text-[#0a0c0a]'
                  }`}
                >
                  <Plus className="w-6 h-6 stroke-[2.5]" />
                </button>
              </div>
            )}

            {isSalesman && salesmanCanViewExpenses && (
              <button
                type="button"
                onClick={() => switchTab('my_expenses')}
                className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  tab === 'my_expenses'
                    ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                    : 'text-slate-400 dark:text-slate-500 font-medium'
                }`}
              >
                <Receipt className="w-5 h-5" />
                <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                  {t('expenses')}
                </span>
              </button>
            )}

            {isShopOnly && userProfile?.canViewExpenses !== false && (
              <button
                type="button"
                onClick={() => switchTab('shop_expenses')}
                className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  tab === 'shop_expenses'
                    ? 'text-[#141A17] dark:text-[#c8ff4d] font-bold'
                    : 'text-slate-400 dark:text-slate-500 font-medium'
                }`}
              >
                <Receipt className="w-5 h-5" />
                <span className="mt-0.5 text-[10px] leading-none tracking-tight whitespace-nowrap">
                  {t('expenses')}
                </span>
              </button>
            )}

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
                  email={effectiveEmail || undefined}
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
          <div className="grid grid-cols-5 items-center h-[56px]">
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
                onClick={() => switchTab('billing')}
                aria-label={t('billing')}
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg transition-transform active:scale-95 ${
                  tab === 'billing'
                    ? 'bg-[#c8ff4d] text-[#0a0c0a] ring-4 ring-[#a8e328]/20'
                    : 'bg-[#c8ff4d] text-[#0a0c0a]'
                }`}
              >
                <FileText className="w-5 h-5 stroke-[2.2]" />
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
                  email={effectiveEmail || undefined}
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

      {/* Floating Header Overlay Notification (Root Level — floats cleanly above Header & Sidebar) */}
      {actionReminderSummary.totalCount > 0 &&
        (userRole === 'admin' || (userRole === 'salesman' && salesmanCanViewDeliveries)) &&
        !isBannerDismissedToday &&
        !((userRole === 'admin' && tab === 'billing') || (userRole === 'salesman' && tab === 'deliveries')) && (() => {
          const summaryParts: string[] = [];
          if (actionReminderSummary.deliveryPendingCount > 0) {
            summaryParts.push(`${actionReminderSummary.deliveryPendingCount} To Deliver`);
          }
          if (actionReminderSummary.cashPendingCount > 0) {
            summaryParts.push(`${actionReminderSummary.cashPendingCount} Cash Pending`);
          }
          if (actionReminderSummary.invoiceMissingCount > 0) {
            summaryParts.push(`${actionReminderSummary.invoiceMissingCount} Invoice Missing`);
          }
          return (
            <div
              role="alert"
              className="fixed top-[calc(8px+env(safe-area-inset-top,0px))] sm:top-3 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-lg z-[70] pointer-events-auto"
            >
              <div className="group w-full bg-white/95 dark:bg-[#141A17]/95 backdrop-blur-md border border-[#dce6e0] dark:border-[#24302a] hover:border-rose-300 dark:hover:border-rose-800/80 rounded-2xl shadow-xl shadow-black/15 dark:shadow-black/50 transition-all flex items-center min-h-[60px] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    const first = actionReminderSummary.items[0];
                    if (first) handleSelectActionReminder(first);
                    else navigateForActionReminder('delivery');
                  }}
                  className="flex-1 min-w-0 text-left px-3.5 py-2.5 flex items-center gap-3 active:scale-[0.995] transition-transform"
                >
                  <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-[18px] h-[18px]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#141A17] dark:text-white truncate leading-snug flex items-baseline gap-1.5">
                      <span>Pending Actions</span>
                      <span className="text-xs font-num font-semibold text-rose-600 dark:text-rose-400">
                        {actionReminderSummary.totalCount}
                      </span>
                      {actionReminderSummary.oldestDays > 0 && (
                        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                          · {actionReminderSummary.oldestDays}d old
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {summaryParts.join(' · ')}
                    </div>
                  </div>
                  {actionReminderSummary.cashPendingTotal > 0 && (
                    <div className="text-right shrink-0">
                      <div className="text-sm font-num font-bold text-rose-600 dark:text-rose-400 leading-snug">
                        {fmtSAR(actionReminderSummary.cashPendingTotal)}
                      </div>
                    </div>
                  )}
                  <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-rose-500 transition-colors shrink-0 rtl:rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={handleCloseReminderOverlay}
                  aria-label="Close notification"
                  title="Hide until next login"
                  className="self-stretch px-3 bg-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-[#f4f8f6] dark:hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })()}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(80px+env(safe-area-inset-bottom,0px))] md:bottom-6 z-[110] max-w-[calc(100vw-24px)] px-4 py-2.5 rounded-2xl bg-[#c8ff4d] text-[#0a0c0a] text-xs sm:text-sm font-semibold shadow-xl text-center"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
