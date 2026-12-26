import React, { useRef, useState } from 'react';
import {
  Bluetooth,
  CalendarClock,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  LogOut,
  Monitor,
  Moon,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Sun,
  Target,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ENTRY_LABEL,
  computeStock,
  downloadFile,
  getAllReps,
  getSheet,
  normalizeState,
  productName,
  toCSV,
  todayISO,
} from '../data/seed';
import { FullCloudBackupPayload, MAIN_ADMIN_EMAIL } from '../lib/firestoreStore';
import {
  PrinterPaperWidth,
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  formatEscPosReceipt,
  getConnectedPrinterName,
  isWebBluetoothSupported,
  loadPrinterSettings,
  openPrintableReceiptWindow,
  savePrinterSettings,
  sendEscPosText,
} from '../lib/thermalPrinter';
import {
  isValidE164Phone,
  isValidEmail,
  normalizeEmail,
  normalizePhoneE164,
} from '../lib/validation';
import {
  SalesmanPageKey,
  SalesmanTarget,
  SheetId,
  StaffMember,
  ThemeMode,
  UserRole,
  WarehouseState,
} from '../types/warehouse';
import { ConfirmSheet } from './ConfirmSheet';
import { PWAInstallButton } from './PWAInstallButton';
import { ProfileAvatar } from './ProfileAvatar';
import { LanguageSwitcher, useI18n } from '../lib/i18n';

interface MoreViewProps {
  state: WarehouseState;
  userRole: UserRole;
  userEmail: string;
  staffList: StaffMember[];
  avatarMap: Record<string, string>;
  onUploadAvatar: (email: string, file: File) => Promise<void>;
  onDeleteAvatar: (email: string) => Promise<void>;
  theme: ThemeMode;
  onThemeChange: (t: ThemeMode) => void;
  onSignOut: () => void;
  onAddStaff: (
    email: string,
    role: UserRole,
    name: string,
    repName?: string,
    assignedSheet?: SheetId,
    pageFlags?: Partial<Record<SalesmanPageKey, boolean>>,
    phone?: string
  ) => Promise<void>;
  onToggleSalesmanPage?: (
    email: string,
    pageKey: SalesmanPageKey,
    enabled: boolean
  ) => Promise<void>;
  salesmanTargets?: SalesmanTarget[];
  onSaveSalesmanTarget?: (
    item: Omit<SalesmanTarget, 'id' | 'updatedAtMs'>
  ) => Promise<void>;
  onRemoveStaff: (email: string) => Promise<void>;
  assignedRepName?: string;
  assignedDisplayName?: string;
  assignedSheet?: SheetId;
  onExportFullBackup?: () => Promise<FullCloudBackupPayload | null>;
  onRestore: (
    newState: WarehouseState,
    extras?: Partial<FullCloudBackupPayload['extras']>
  ) => void;
  onReset: () => void;
  onAddRep: (sheet: SheetId, rep: string) => void;
  onRemoveRep: (sheet: SheetId, rep: string) => void;
  onLoadDateRange: (from: string, to: string) => Promise<void>;
  onClearLoadedHistory: () => void;
  loadingHistory: boolean;
  loadedRangeLabel: string | null;
  onToast: (msg: string) => void;
}

export const MoreView: React.FC<MoreViewProps> = ({
  state,
  userRole,
  userEmail,
  staffList,
  avatarMap,
  onUploadAvatar,
  onDeleteAvatar,
  theme,
  onThemeChange,
  onSignOut,
  onAddStaff,
  onToggleSalesmanPage,
  salesmanTargets = [],
  onSaveSalesmanTarget,
  onRemoveStaff,
  onExportFullBackup,
  onRestore,
  onReset,
  onAddRep,
  onRemoveRep,
  onLoadDateRange,
  onClearLoadedHistory,
  loadingHistory,
  loadedRangeLabel,
  onToast,
  assignedRepName,
  assignedDisplayName,
  assignedSheet,
}) => {
  const isShopOnly = userRole === 'shop_staff';
  const isWarehouseOnly = userRole === 'warehouse_staff';
  const { t } = useI18n();
  const isSalesman = userRole === 'salesman';
  const isRestrictedStaff = isShopOnly || isWarehouseOnly || isSalesman;
  const fileRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const avatarTargetRef = useRef<string>('');
  const [exportSheet, setExportSheet] = useState<SheetId>('warehouse');
  const [repSheet, setRepSheet] = useState<SheetId>('warehouse');
  const [newRep, setNewRep] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('shop_staff');
  const [staffSheet, setStaffSheet] = useState<SheetId>('warehouse');
  const [staffRepName, setStaffRepName] = useState('');
  const [staffPageFlags, setStaffPageFlags] = useState<Record<SalesmanPageKey, boolean>>({
    canViewSales: true,
    canViewDeliveries: true,
    canAddSale: false,
    canViewStock: true,
    canViewExpenses: true,
    canViewCustomers: true,
    canViewCollections: true,
    canViewReports: true,
    canViewUtilities: true,
  });
  const [customStaffRep, setCustomStaffRep] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [togglingPageKey, setTogglingPageKey] = useState<string | null>(null);
  const [targetModal, setTargetModal] = useState<{
    email: string;
    rep: string;
    month: string;
    targetAmt: string;
    incentivePct: string;
  } | null>(null);
  const [savingTarget, setSavingTarget] = useState(false);
  const [busyAvatarEmail, setBusyAvatarEmail] = useState<string | null>(null);
  const [pendingDeleteAvatar, setPendingDeleteAvatar] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<WarehouseState | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [rangeFrom, setRangeFrom] = useState(() => `${todayISO().slice(0, 7)}-01`);
  const [rangeTo, setRangeTo] = useState(() => todayISO());

  // Bluetooth Thermal Printer settings (single home inside Account for salesmen)
  const [printerSettings, setPrinterSettings] = useState(() => loadPrinterSettings());
  const [connectedPrinter, setConnectedPrinter] = useState(() => getConnectedPrinterName());
  const [busyPrinter, setBusyPrinter] = useState(false);

  const handleConnectPrinter = async () => {
    setBusyPrinter(true);
    try {
      const name = await connectBluetoothPrinter();
      setConnectedPrinter(name);
      setPrinterSettings(loadPrinterSettings());
      onToast(`Connected to ${name}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Printer connection failed');
    } finally {
      setBusyPrinter(false);
    }
  };

  const handleDisconnectPrinter = () => {
    disconnectBluetoothPrinter();
    setConnectedPrinter('');
    onToast('Printer disconnected');
  };

  const handleTestPrint = async () => {
    const text = formatEscPosReceipt({
      title: printerSettings.headerTitle,
      subtitle: printerSettings.headerSub,
      paperWidth: printerSettings.paperWidth,
      lines: [
        { left: 'TEST PRINT', right: 'OK' },
        { left: 'Rep', right: assignedRepName || userEmail },
        { left: 'Date', right: todayISO() },
        { left: 'Paper', right: `${printerSettings.paperWidth}mm` },
      ],
      footer: 'Printer ready for van sales!',
    });
    if (connectedPrinter) {
      try {
        await sendEscPosText(text);
        onToast(`Test sent to ${connectedPrinter}`);
        return;
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Print failed');
        return;
      }
    }
    openPrintableReceiptWindow('Test Print', text);
  };

  const updatePrinterSetting = (patch: Partial<typeof printerSettings>) => {
    const next = { ...printerSettings, ...patch };
    setPrinterSettings(next);
    savePrinterSettings(next);
  };

  const SALESMAN_ROLE_PRESETS: {
    label: string;
    flags: Record<SalesmanPageKey, boolean>;
  }[] = [
    {
      label: 'Assigned Field Sales (8)',
      flags: {
        canViewSales: true,
        canViewDeliveries: true,
        canAddSale: false,
        canViewStock: true,
        canViewExpenses: true,
        canViewCustomers: true,
        canViewCollections: true,
        canViewReports: true,
        canViewUtilities: true,
      },
    },
    {
      label: 'Delivery Only (3)',
      flags: {
        canViewSales: false,
        canViewDeliveries: true,
        canAddSale: false,
        canViewStock: false,
        canViewExpenses: false,
        canViewCustomers: false,
        canViewCollections: true,
        canViewReports: false,
        canViewUtilities: true,
      },
    },
    {
      label: 'Spot / Van Sales (9)',
      flags: {
        canViewSales: true,
        canViewDeliveries: true,
        canAddSale: true,
        canViewStock: true,
        canViewExpenses: true,
        canViewCustomers: true,
        canViewCollections: true,
        canViewReports: true,
        canViewUtilities: true,
      },
    },
  ];

  const triggerAvatarUpload = (email: string) => {
    avatarTargetRef.current = normalizeEmail(email);
    if (avatarInputRef.current) {
      avatarInputRef.current.value = '';
      avatarInputRef.current.click();
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetEmail = avatarTargetRef.current;
    e.target.value = '';
    if (!file || !targetEmail) return;
    setBusyAvatarEmail(targetEmail);
    try {
      await onUploadAvatar(targetEmail, file);
    } finally {
      setBusyAvatarEmail(null);
    }
  };

  const normalizedUserEmail = normalizeEmail(userEmail);
  const myAvatar = avatarMap[normalizedUserEmail];

  const exportEntriesCSV = () => {
    const sheet = getSheet(state, exportSheet);
    const rows: (string | number)[][] = [['Sheet', 'Date', 'Type', 'Rep', 'Client', 'Item', 'Qty']];
    sheet.E.forEach((e) => {
      for (const k in e.q) {
        rows.push([
          exportSheet === 'shop' ? 'Shop' : 'Warehouse',
          e.d,
          ENTRY_LABEL[e.t],
          e.rep,
          e.cl,
          productName(sheet.P, k),
          e.q[k],
        ]);
      }
    });
    downloadFile(`${exportSheet}-entries-${todayISO()}.csv`, toCSV(rows));
    onToast(`${exportSheet === 'shop' ? 'Shop' : 'Warehouse'} entries CSV downloaded`);
  };

  const exportStockCSV = () => {
    const sheet = getSheet(state, exportSheet);
    const st = computeStock(sheet);
    const rows: (string | number)[][] = [['Item', 'Open', 'In', 'Return', 'Out', 'Closing']];
    sheet.P.forEach((p, k) => {
      rows.push([`${p.g} ${p.s}`, p.o, st[k].i, st[k].r, st[k].o, st[k].c]);
    });
    downloadFile(`${exportSheet}-stock-${todayISO()}.csv`, toCSV(rows));
    onToast(`${exportSheet === 'shop' ? 'Shop' : 'Warehouse'} stock CSV downloaded`);
  };

  const exportTotalStockCSV = () => {
    const whSt = computeStock(state);
    const shSt = computeStock(state.shop);
    const rows: (string | number)[][] = [['Item', 'Warehouse Closing', 'Shop Closing', 'Total Combined']];
    state.P.forEach((p, k) => {
      const wh = whSt[k]?.c ?? 0;
      const sh = shSt[k]?.c ?? 0;
      rows.push([`${p.g} ${p.s}`, wh, sh, wh + sh]);
    });
    downloadFile(`dorar-total-inventory-${todayISO()}.csv`, toCSV(rows));
    onToast('Total combined inventory CSV downloaded');
  };

  const exportCollectionCSV = () => {
    const sheet = getSheet(state, exportSheet);
    const rows: (string | number)[][] = [
      ['Sheet', 'Date', 'Rep', 'Client', 'Item', 'Qty', 'Price', 'Amount', 'Cash', 'Transfer', 'Coins', 'Balance', 'Remarks'],
    ];
    const label = exportSheet === 'shop' ? 'Shop' : 'Warehouse';
    sheet.C.forEach((c) => {
      const amt = c.qty * c.price;
      const bal = amt - c.cash - c.tr - c.coin;
      rows.push([label, c.d, c.rep, c.cl, c.item, c.qty, c.price, amt, c.cash, c.tr, c.coin, bal, c.rem]);
    });
    sheet.X.forEach((x) => {
      rows.push([label, x.d, '', 'EXPENSE', x.n, '', '', x.amt, '', '', '', '', '']);
    });
    downloadFile(`${exportSheet}-collection-${todayISO()}.csv`, toCSV(rows));
    onToast(`${label} collection CSV downloaded`);
  };

  const [exportingBackup, setExportingBackup] = useState(false);
  const [pendingRestoreExtras, setPendingRestoreExtras] = useState<
    Partial<FullCloudBackupPayload['extras']> | undefined
  >(undefined);

  const exportBackupJSON = async () => {
    setExportingBackup(true);
    try {
      const fullPayload = onExportFullBackup ? await onExportFullBackup() : null;
      const dataToSave = fullPayload || state;
      downloadFile(
        `dorar-full-backup-${todayISO()}.json`,
        JSON.stringify(dataToSave, null, 2),
        'application/json;charset=utf-8'
      );
      onToast(
        fullPayload
          ? 'Full cloud backup saved (all ledgers, staff & expenses)'
          : 'Warehouse & Shop backup JSON saved'
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.P) || !Array.isArray(parsed.E)) {
        throw new Error('Invalid structure');
      }
      setPendingRestore(normalizeState(parsed));
      setPendingRestoreExtras(
        parsed.extras && typeof parsed.extras === 'object' ? parsed.extras : undefined
      );
    } catch {
      onToast('Invalid backup file');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleAddRepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRep.trim();
    if (!trimmed) return;
    onAddRep(repSheet, trimmed);
    setNewRep('');
  };

  const handleAddStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidEmail(staffEmail)) {
      onToast('Enter a valid Gmail/email address');
      return;
    }
    const cleanPhone = staffPhone.trim() ? normalizePhoneE164(staffPhone) : '';
    if (staffPhone.trim() && !isValidE164Phone(cleanPhone)) {
      onToast('Enter a valid phone with country code (e.g. +966551234567)');
      return;
    }
    if (staffRole === 'salesman' && !staffRepName.trim()) {
      onToast('Select or type a Rep Name for the salesman');
      return;
    }
    setSavingStaff(true);
    try {
      await onAddStaff(
        normalizeEmail(staffEmail),
        staffRole,
        staffName.trim(),
        staffRole === 'salesman' ? staffRepName.trim() : undefined,
        staffRole === 'salesman' ? staffSheet : undefined,
        staffRole === 'salesman' ? staffPageFlags : undefined,
        cleanPhone
      );
      setStaffEmail('');
      setStaffName('');
      setStaffPhone('');
      setStaffRole('shop_staff');
      setStaffRepName('');
      setStaffPageFlags({
        canViewSales: true,
        canViewDeliveries: true,
        canAddSale: false,
        canViewStock: true,
        canViewExpenses: true,
        canViewCustomers: true,
        canViewCollections: true,
        canViewReports: true,
        canViewUtilities: true,
      });
      setCustomStaffRep(false);
    } finally {
      setSavingStaff(false);
    }
  };

  const handleEditStaffRow = (member: StaffMember) => {
    setStaffEmail(member.email);
    setStaffName(member.name || '');
    setStaffPhone(member.phone || '');
    setStaffRole(member.role);
    const sh: SheetId = member.assignedSheet === 'shop' ? 'shop' : 'warehouse';
    setStaffSheet(sh);
    const rep = member.repName || '';
    setStaffRepName(rep);
    setStaffPageFlags({
      canViewSales: member.canViewSales !== false,
      canViewDeliveries: member.canViewDeliveries !== false,
      canAddSale: member.canAddSale === true,
      canViewStock: member.canViewStock !== false,
      canViewExpenses: member.canViewExpenses !== false,
      canViewCustomers: member.canViewCustomers !== false,
      canViewCollections: member.canViewCollections !== false,
      canViewReports: member.canViewReports !== false,
      canViewUtilities: member.canViewUtilities !== false,
    });
    const availableReps = getAllReps(getSheet(state, sh));
    setCustomStaffRep(Boolean(rep) && !availableReps.includes(rep));
  };

  const mainAdminRecord = staffList.find((m) => normalizeEmail(m.email) === MAIN_ADMIN_EMAIL);

  const activeReps = getSheet(state, repSheet).R;
  const staffSheetReps = getAllReps(getSheet(state, staffSheet));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white">
          {isRestrictedStaff ? t('account_settings') : t('tools_permissions')}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {isSalesman
            ? assignedDisplayName || assignedRepName || ''
            : isShopOnly
            ? t('shop_staff_subtitle')
            : isWarehouseOnly
            ? t('wh_staff_subtitle')
            : t('admin_tools_subtitle')}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Account & Role Card */}
        <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                <ProfileAvatar
                  src={myAvatar}
                  email={userEmail}
                  role={userRole}
                  sizeClass="w-14 h-14"
                  textClass="text-lg font-bold"
                  iconMode={!myAvatar}
                  alt="Your profile photo"
                />
                {!isRestrictedStaff && (
                  <button
                    type="button"
                    disabled={busyAvatarEmail === normalizedUserEmail}
                    onClick={() => triggerAvatarUpload(userEmail)}
                    aria-label="Upload profile photo"
                    title="Upload profile photo"
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] border-2 border-white dark:border-[#141A17] flex items-center justify-center shadow-sm disabled:opacity-60"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#141A17] dark:text-white">
                  {isSalesman
                    ? assignedDisplayName || assignedRepName || userEmail
                    : isShopOnly
                    ? t('shop_staff')
                    : isWarehouseOnly
                    ? t('wh_staff')
                    : t('main_admin')}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {userEmail}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#eef4f1] dark:hover:bg-[#222c27] flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('sign_out')}</span>
            </button>
          </div>
          {!isRestrictedStaff && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#e2ece7] dark:border-[#26322c]">
              <button
                type="button"
                disabled={busyAvatarEmail === normalizedUserEmail}
                onClick={() => triggerAvatarUpload(userEmail)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] hover:bg-[#e2ece7] dark:hover:bg-[#26332d] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-[#141A17] dark:text-white flex items-center gap-1.5 disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d]" />
                <span>
                  {busyAvatarEmail === normalizedUserEmail
                    ? t('fitting')
                    : myAvatar
                    ? t('change_photo')
                    : t('upload_photo')}
                </span>
              </button>
              {myAvatar && (
                <button
                  type="button"
                  disabled={busyAvatarEmail === normalizedUserEmail}
                  onClick={() => setPendingDeleteAvatar(normalizedUserEmail)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/50 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('delete_photo')}</span>
                </button>
              )}
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                {t('auto_fits_circle')}
              </span>
            </div>
          )}
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleAvatarFileChange(e)}
            className="sr-only"
          />
        </section>

        <div>
          <PWAInstallButton variant="card" />
        </div>

        {/* Admin-Only: Staff Permissions Management */}
        {!isRestrictedStaff && (
          <section className="lg:col-span-2 bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                {t('staff_permissions')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('staff_permissions_desc')}
              </p>
            </div>

            <form onSubmit={handleAddStaffSubmit} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder={t('staff_gmail_placeholder')}
                  className="sm:col-span-4 min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
                <input
                  type="text"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder={t('display_name_placeholder')}
                  className="sm:col-span-3 min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
                <input
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="Phone for OTP (+9665...)"
                  className="sm:col-span-3 min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                />
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as UserRole)}
                  aria-label="Role"
                  className="sm:col-span-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-medium text-[#141A17] dark:text-white"
                >
                  <option value="salesman">{t('role_salesman_opt')}</option>
                  <option value="shop_staff">{t('role_shop_opt')}</option>
                  <option value="warehouse_staff">{t('role_wh_opt')}</option>
                  <option value="admin">{t('role_admin_opt')}</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Add a phone number (e.g. <span className="font-num" dir="ltr">+966551234567</span>) to let that staff member sign in with Phone OTP.
                </p>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{staffRole === 'salesman' ? t('assign') : t('grant')}</span>
                </button>
              </div>

              {staffRole === 'salesman' && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-xl bg-[#eef4f1]/80 dark:bg-[#1c2420]/70 border border-[#cfddd6] dark:border-[#314139]">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                      {t('default_sheet_label')}
                    </label>
                    <select
                      value={staffSheet}
                      onChange={(e) => setStaffSheet(e.target.value as SheetId)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-[#141A17] dark:text-white"
                    >
                      <option value="warehouse">{t('warehouse')}</option>
                      <option value="shop">{t('shop')}</option>
                    </select>
                  </div>
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                      {t('linked_rep_label')}
                    </label>
                    {customStaffRep ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          required
                          value={staffRepName}
                          onChange={(e) => setStaffRepName(e.target.value)}
                          placeholder="Type exact Rep Name (e.g. RASHID)"
                          className="flex-1 min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => setCustomStaffRep(false)}
                          className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          {t('list_label')}
                        </button>
                      </div>
                    ) : (
                      <select
                        required
                        value={
                          staffSheetReps.includes(staffRepName)
                            ? staffRepName
                            : ''
                        }
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === '__new__') {
                            setStaffRepName('');
                            setCustomStaffRep(true);
                            return;
                          }
                          setStaffRepName(v);
                        }}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-[#141A17] dark:text-white"
                      >
                        <option value="">{t('select_sales_rep')}</option>
                        {staffSheetReps.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                        <option value="__new__">{t('type_new_rep')}</option>
                      </select>
                    )}
                  </div>
                  <div className="sm:col-span-12 pt-2 space-y-2 border-t border-[#cfddd6] dark:border-[#314139]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#141A17] dark:text-white">
                        Allowed Pages for this Salesman
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Account stays always visible
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 me-0.5">
                        Presets:
                      </span>
                      {SALESMAN_ROLE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setStaffPageFlags({ ...preset.flags })}
                          className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] hover:border-[#0e7562] dark:hover:border-[#c8ff4d] text-[11px] font-bold text-[#0e7562] dark:text-[#2de2c4] transition-colors"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { key: 'canViewSales', label: t('my_sales') },
                          { key: 'canViewDeliveries', label: t('deliveries') },
                          { key: 'canAddSale', label: t('new_sale') },
                          { key: 'canViewStock', label: t('stock') },
                          { key: 'canViewExpenses', label: t('expenses') },
                          { key: 'canViewCustomers', label: 'Customers' },
                          { key: 'canViewCollections', label: 'Collections' },
                          { key: 'canViewReports', label: 'Reports / EOD' },
                          { key: 'canViewUtilities', label: 'Attendance / Tools' },
                        ] as { key: SalesmanPageKey; label: string }[]
                      ).map(({ key, label }) => {
                        const enabled = staffPageFlags[key];
                        return (
                          <button
                            key={key}
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            onClick={() =>
                              setStaffPageFlags((prev) => ({ ...prev, [key]: !prev[key] }))
                            }
                            className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                              enabled
                                ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                                : 'bg-white dark:bg-[#0f1512] border-[#cfddd6] dark:border-[#314139] text-slate-500 dark:text-slate-400 line-through decoration-slate-400'
                            }`}
                          >
                            {enabled ? (
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </form>

            <div className="divide-y divide-[#e2ece7] dark:divide-[#26322c] border border-[#e2ece7] dark:border-[#26322c] rounded-xl">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ProfileAvatar
                    src={avatarMap[MAIN_ADMIN_EMAIL]}
                    email={MAIN_ADMIN_EMAIL}
                    role="admin"
                    sizeClass="w-10 h-10"
                    textClass="text-xs font-bold"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-[#141A17] dark:text-white truncate">
                      {MAIN_ADMIN_EMAIL}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{t('primary_owner')}</span>
                      {mainAdminRecord?.phone && (
                        <span
                          dir="ltr"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold font-num text-[#0e7562] dark:text-[#2de2c4]"
                        >
                          <Phone className="w-3 h-3 shrink-0" />
                          {mainAdminRecord.phone}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleEditStaffRow({
                        email: MAIN_ADMIN_EMAIL,
                        role: 'admin',
                        name: mainAdminRecord?.name || 'Main Admin',
                        phone: mainAdminRecord?.phone,
                      })
                    }
                    aria-label={`Link phone for ${MAIN_ADMIN_EMAIL}`}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white hover:bg-[#e2ece7] dark:hover:bg-[#26332d] font-semibold inline-flex items-center gap-1"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d]" />
                    <span className="hidden sm:inline">
                      {mainAdminRecord?.phone ? t('edit') : 'Phone'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAvatarEmail === MAIN_ADMIN_EMAIL}
                    onClick={() => triggerAvatarUpload(MAIN_ADMIN_EMAIL)}
                    aria-label={`Upload photo for ${MAIN_ADMIN_EMAIL}`}
                    title="Upload / change photo"
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white hover:bg-[#e2ece7] dark:hover:bg-[#26332d] font-semibold flex items-center gap-1 disabled:opacity-60"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d]" />
                    <span className="hidden sm:inline">
                      {busyAvatarEmail === MAIN_ADMIN_EMAIL ? '...' : t('photo')}
                    </span>
                  </button>
                  {avatarMap[MAIN_ADMIN_EMAIL] && (
                    <button
                      type="button"
                      disabled={busyAvatarEmail === MAIN_ADMIN_EMAIL}
                      onClick={() => setPendingDeleteAvatar(MAIN_ADMIN_EMAIL)}
                      aria-label={`Delete photo for ${MAIN_ADMIN_EMAIL}`}
                      title="Delete photo"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <span className="hidden md:inline text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] ps-1">
                    {t('full_access')}
                  </span>
                </div>
              </div>
              {staffList
                .filter((m) => normalizeEmail(m.email) !== MAIN_ADMIN_EMAIL)
                .map((member) => {
                  const memberKey = normalizeEmail(member.email);
                  const memberPhoto = avatarMap[memberKey];
                  const isBusy = busyAvatarEmail === memberKey;
                  const salesmanPages: { key: SalesmanPageKey; label: string; enabled: boolean }[] =
                    member.role === 'salesman'
                      ? [
                          {
                            key: 'canViewSales',
                            label: t('my_sales'),
                            enabled: member.canViewSales !== false,
                          },
                          {
                            key: 'canViewDeliveries',
                            label: t('deliveries'),
                            enabled: member.canViewDeliveries !== false,
                          },
                          {
                            key: 'canAddSale',
                            label: t('new_sale'),
                            enabled: member.canAddSale === true,
                          },
                          {
                            key: 'canViewStock',
                            label: t('stock'),
                            enabled: member.canViewStock !== false,
                          },
                          {
                            key: 'canViewExpenses',
                            label: t('expenses'),
                            enabled: member.canViewExpenses !== false,
                          },
                          {
                            key: 'canViewCustomers',
                            label: 'Customers',
                            enabled: member.canViewCustomers !== false,
                          },
                          {
                            key: 'canViewCollections',
                            label: 'Collections',
                            enabled: member.canViewCollections !== false,
                          },
                          {
                            key: 'canViewReports',
                            label: 'Reports / EOD',
                            enabled: member.canViewReports !== false,
                          },
                          {
                            key: 'canViewUtilities',
                            label: 'Attendance / Tools',
                            enabled: member.canViewUtilities !== false,
                          },
                        ]
                      : [];
                  const enabledCount = salesmanPages.filter((p) => p.enabled).length;
                  const curMonth = todayISO().slice(0, 7);
                  const curTarget = salesmanTargets.find(
                    (tg) => normalizeEmail(tg.email) === memberKey && tg.month === curMonth
                  );
                  return (
                    <div
                      key={member.email}
                      className="px-3.5 py-2.5 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ProfileAvatar
                            src={memberPhoto}
                            name={member.name}
                            email={member.email}
                            role={member.role}
                            sizeClass="w-10 h-10"
                            textClass="text-xs font-bold"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[#141A17] dark:text-white truncate">
                              {member.name ? `${member.name} · ${member.email}` : member.email}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                {member.role === 'admin'
                                  ? 'Main Admin (Full Warehouse + Shop + Ledgers)'
                                  : member.role === 'salesman'
                                  ? `Salesman · ${member.assignedSheet === 'shop' ? 'Shop' : 'WH'} · Rep: ${member.repName || 'Not set'} · ${enabledCount}/9 pages ON${curTarget && curTarget.targetAmt > 0 ? ` · Target ${curTarget.targetAmt}` : ''}`
                                  : member.role === 'warehouse_staff'
                                  ? 'Warehouse Only (Add Warehouse Entry only · No Stock In)'
                                  : 'Shop Only (Add Shop Entry only · No Stock In)'}
                              </span>
                              {member.phone && (
                                <span
                                  dir="ltr"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold font-num text-[#0e7562] dark:text-[#2de2c4]"
                                >
                                  <Phone className="w-3 h-3 shrink-0" />
                                  {member.phone}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                          {member.role === 'salesman' && onSaveSalesmanTarget && (
                            <button
                              type="button"
                              onClick={() =>
                                setTargetModal({
                                  email: member.email,
                                  rep: member.repName || member.name || 'Salesman',
                                  month: curMonth,
                                  targetAmt: curTarget?.targetAmt ? String(curTarget.targetAmt) : '',
                                  incentivePct: curTarget?.incentivePct ? String(curTarget.incentivePct) : '',
                                })
                              }
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] font-semibold inline-flex items-center gap-1"
                            >
                              <Target className="w-3.5 h-3.5" />
                              <span>Target</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEditStaffRow(member)}
                            aria-label={`Edit role for ${member.email}`}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white hover:bg-[#e2ece7] dark:hover:bg-[#26332d] font-semibold"
                          >
                            {t('edit')}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => triggerAvatarUpload(member.email)}
                            aria-label={`Upload photo for ${member.email}`}
                            title="Upload / change photo"
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white hover:bg-[#e2ece7] dark:hover:bg-[#26332d] font-semibold flex items-center gap-1 disabled:opacity-60"
                          >
                            <Camera className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d]" />
                            <span className="hidden sm:inline">{isBusy ? '...' : t('photo')}</span>
                          </button>
                          {memberPhoto && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setPendingDeleteAvatar(memberKey)}
                              aria-label={`Delete photo for ${member.email}`}
                              title="Delete photo"
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-60"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onRemoveStaff(member.email)}
                            aria-label={`Remove access for ${member.email}`}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold shrink-0"
                          >
                            {t('revoke')}
                          </button>
                        </div>
                      </div>
                      {member.role === 'salesman' && onToggleSalesmanPage && (
                        <div className="ps-0 sm:ps-[50px] flex flex-wrap items-center gap-1.5">
                          <span className="text-[10.5px] font-semibold text-slate-400 dark:text-slate-500 me-0.5">
                            Pages:
                          </span>
                          {salesmanPages.map(({ key, label, enabled }) => {
                            const busyKey = `${memberKey}:${key}`;
                            return (
                              <button
                                key={key}
                                type="button"
                                role="switch"
                                aria-checked={enabled}
                                disabled={togglingPageKey === busyKey}
                                onClick={() => {
                                  setTogglingPageKey(busyKey);
                                  void onToggleSalesmanPage(member.email, key, !enabled).finally(
                                    () => setTogglingPageKey(null)
                                  );
                                }}
                                title={
                                  enabled
                                    ? `Hide ${label} page from ${member.name || member.email}`
                                    : `Show ${label} page to ${member.name || member.email}`
                                }
                                className={`min-h-[30px] px-2 py-0.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-all disabled:opacity-60 ${
                                  enabled
                                    ? 'bg-[#e6fbf5] dark:bg-[#162c22] border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4]'
                                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {enabled ? (
                                  <Eye className="w-3 h-3 shrink-0" />
                                ) : (
                                  <EyeOff className="w-3 h-3 shrink-0" />
                                )}
                                <span>{label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </section>
        )}

        {/* Admin-Only: CSV Export */}
        {!isRestrictedStaff && (
          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  {t('export_csv_title')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('export_csv_desc')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#e2ece7] dark:bg-[#1c2420] shrink-0">
                {(['warehouse', 'shop'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setExportSheet(s)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      exportSheet === s
                        ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {s === 'shop' ? t('shop') : t('wh')}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={exportEntriesCSV}
                className="min-h-[46px] px-3 py-2 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-[#eef4f1] dark:bg-[#1c2420]/70 hover:bg-[#e2ece7] dark:hover:bg-[#222c27] text-xs sm:text-sm font-semibold text-slate-800 dark:text-white flex items-center justify-center gap-2 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d] shrink-0" />
                <span>{t('entries')}</span>
              </button>
              <button
                type="button"
                onClick={exportStockCSV}
                className="min-h-[46px] px-3 py-2 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-[#eef4f1] dark:bg-[#1c2420]/70 hover:bg-[#e2ece7] dark:hover:bg-[#222c27] text-xs sm:text-sm font-semibold text-slate-800 dark:text-white flex items-center justify-center gap-2 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d] shrink-0" />
                <span>{t('stock')}</span>
              </button>
              <button
                type="button"
                onClick={exportCollectionCSV}
                className="min-h-[46px] px-3 py-2 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-[#eef4f1] dark:bg-[#1c2420]/70 hover:bg-[#e2ece7] dark:hover:bg-[#222c27] text-xs sm:text-sm font-semibold text-slate-800 dark:text-white flex items-center justify-center gap-2 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d] shrink-0" />
                <span>{t('collection')}</span>
              </button>
              <button
                type="button"
                onClick={exportTotalStockCSV}
                className="min-h-[46px] px-3 py-2 rounded-xl border border-[#a4efe0] dark:border-[#1f5947] bg-[#e6fbf5]/70 dark:bg-[#162c22]/30 hover:bg-[#d2f7ee] dark:hover:bg-[#17382b]/50 text-xs sm:text-sm font-semibold text-[#0e7562] dark:text-[#c8ff4d] flex items-center justify-center gap-2 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>{t('total_stock')}</span>
              </button>
            </div>
          </section>
        )}

        {/* Admin-Only: Backup & Restore */}
        {!isRestrictedStaff && (
          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                {t('backup_restore')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('wh')}: {state.E.length} {t('entries_count')} · {t('shop')}: {state.shop.E.length} {t('entries_count')}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={exportingBackup}
                onClick={() => void exportBackupJSON()}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] dark:bg-[#c8ff4d] dark:hover:bg-[#b6f035] text-[#0a0c0a] dark:text-[#0a0c0a] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{exportingBackup ? t('loading') : t('save_backup_json')}</span>
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="min-h-[48px] px-4 py-2.5 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-white dark:bg-[#1c2420] hover:bg-[#eef4f1] dark:hover:bg-[#26332d] text-sm font-semibold text-slate-800 dark:text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>{t('restore_backup')}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFilePick}
                className="sr-only"
              />
            </div>
          </section>
        )}

        {/* Admin-Only: Load Older History (Date Range) */}
        {!isRestrictedStaff && (
          <section className="lg:col-span-2 bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#0e7562] dark:text-[#2de2c4]" />
                  <span>{t('load_older_history')}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('load_older_history_desc')}
                </p>
              </div>
              {loadedRangeLabel && (
                <button
                  type="button"
                  onClick={onClearLoadedHistory}
                  className="text-xs font-bold text-[#0e7562] dark:text-[#2de2c4] underline whitespace-nowrap"
                >
                  {t('clear_loaded')} ({loadedRangeLabel})
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <label className="sm:col-span-4 space-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>{t('from_date')}</span>
                <input
                  type="date"
                  value={rangeFrom}
                  onChange={(e) => e.target.value && setRangeFrom(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                />
              </label>
              <label className="sm:col-span-4 space-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>{t('to_date')}</span>
                <input
                  type="date"
                  value={rangeTo}
                  onChange={(e) => e.target.value && setRangeTo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                />
              </label>
              <button
                type="button"
                disabled={loadingHistory}
                onClick={() => void onLoadDateRange(rangeFrom, rangeTo)}
                className="sm:col-span-4 min-h-[44px] px-4 py-2 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <CalendarClock className="w-4 h-4 shrink-0" />
                <span>{loadingHistory ? t('loading') : t('load_history_range')}</span>
              </button>
            </div>
          </section>
        )}

        {/* Admin-Only: Sales Reps Management */}
        {!isRestrictedStaff && (
          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  {t('sales_rep_names')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('sales_rep_names_desc')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#e2ece7] dark:bg-[#1c2420] shrink-0">
                {(['warehouse', 'shop'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setRepSheet(s)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      repSheet === s
                        ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {s === 'shop' ? t('shop') : t('wh')}
                  </button>
                ))}
              </div>
            </div>
            <form onSubmit={handleAddRepSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={newRep}
                onChange={(e) => setNewRep(e.target.value)}
                placeholder={t('sales_rep')}
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#141A17] dark:bg-[#e2ece7] text-white dark:text-[#0a0c0a] text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t('add')}</span>
              </button>
            </form>
            <div className="flex flex-wrap gap-2">
              {activeReps.map((rep) => (
                <div
                  key={rep}
                  className="inline-flex items-center gap-1 ps-3 pe-1 py-1 rounded-xl bg-[#e2ece7] dark:bg-[#1c2420] text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <span>{rep}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveRep(repSheet, rep)}
                    aria-label={`Remove ${rep}`}
                    className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Language, Appearance & Admin Reset */}
        <div className="space-y-4">
          <LanguageSwitcher variant="card" />

          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
              {t('appearance')}
            </h2>
            <div className="grid grid-cols-3 gap-1.5 bg-[#e2ece7] dark:bg-[#1c2420] p-1 rounded-xl">
              {(
                [
                  { id: 'system', label: t('auto'), Icon: Monitor },
                  { id: 'light', label: t('light'), Icon: Sun },
                  { id: 'dark', label: t('dark'), Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onThemeChange(id)}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      active
                        ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {isSalesman && (
            <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#141A17] dark:text-white flex items-center gap-2">
                    <Bluetooth className="w-4 h-4 text-[#0e7562] dark:text-[#2de2c4]" />
                    <span>Bluetooth Thermal Printer</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {connectedPrinter
                      ? `Connected: ${connectedPrinter}`
                      : isWebBluetoothSupported()
                      ? 'Pair a 58mm or 80mm ESC/POS printer (Android Chrome)'
                      : 'Web Bluetooth unavailable here — Browser Print fallback active'}
                  </p>
                </div>
                {connectedPrinter && (
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-3 h-3" /> Ready
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {([58, 80] as PrinterPaperWidth[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => updatePrinterSetting({ paperWidth: w })}
                    className={`min-h-[38px] rounded-xl border text-xs font-bold ${
                      printerSettings.paperWidth === w
                        ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                        : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {w}mm Roll
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={printerSettings.headerTitle}
                onChange={(e) => updatePrinterSetting({ headerTitle: e.target.value })}
                placeholder="Receipt Header Title"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-[#141A17] dark:text-white"
              />

              <div className="flex flex-wrap gap-2">
                {!connectedPrinter ? (
                  <button
                    type="button"
                    disabled={busyPrinter || !isWebBluetoothSupported()}
                    onClick={() => void handleConnectPrinter()}
                    className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Bluetooth className="w-4 h-4" />
                    <span>{busyPrinter ? 'Scanning…' : 'Pair Printer'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleDisconnectPrinter}
                    className="flex-1 min-h-[42px] px-4 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-bold"
                  >
                    Disconnect
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleTestPrint()}
                  className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Test Print</span>
                </button>
              </div>
            </section>
          )}

          {!isRestrictedStaff && (
            <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  {t('reset_register_data')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('reset_register_desc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-400 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-red-100 dark:hover:bg-red-950/50 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t('reset_original_btn')}</span>
              </button>
            </section>
          )}
        </div>
      </div>

      <ConfirmSheet
        open={Boolean(pendingRestore)}
        title="Restore backup to cloud?"
        description={
          pendingRestore
            ? `Replace cloud data with ${pendingRestore.P.length} products, ${pendingRestore.E.length} Warehouse entries, and ${pendingRestore.shop.E.length} Shop entries${
                pendingRestoreExtras
                  ? ' plus all Accounts ledgers, salesman expenses, staff & avatars'
                  : ''
              }?`
            : ''
        }
        confirmLabel="Restore Backup"
        onCancel={() => {
          setPendingRestore(null);
          setPendingRestoreExtras(undefined);
        }}
        onConfirm={() => {
          if (pendingRestore) {
            onRestore(pendingRestore, pendingRestoreExtras);
            setPendingRestore(null);
            setPendingRestoreExtras(undefined);
          }
        }}
      />

      <ConfirmSheet
        open={confirmReset}
        title="Reset all warehouse & shop data?"
        description="Any added Warehouse or Shop entries, opening edits, collections, and expenses in the cloud register will be reset."
        confirmLabel="Reset Data"
        destructive
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          onReset();
          setConfirmReset(false);
        }}
      />

      <ConfirmSheet
        open={Boolean(pendingDeleteAvatar)}
        title="Delete profile photo?"
        description={
          pendingDeleteAvatar
            ? `Remove the profile photo for ${pendingDeleteAvatar}? It will switch back to initials/icon.`
            : ''
        }
        confirmLabel="Delete Photo"
        destructive
        onCancel={() => setPendingDeleteAvatar(null)}
        onConfirm={() => {
          const target = pendingDeleteAvatar;
          setPendingDeleteAvatar(null);
          if (target) {
            setBusyAvatarEmail(target);
            void onDeleteAvatar(target).finally(() => setBusyAvatarEmail(null));
          }
        }}
      />

      {targetModal && onSaveSalesmanTarget && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-4"
          onClick={() => setTargetModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingTarget(true);
              try {
                await onSaveSalesmanTarget({
                  email: targetModal.email,
                  rep: targetModal.rep,
                  month: targetModal.month,
                  targetAmt: Math.max(0, Number(targetModal.targetAmt) || 0),
                  incentivePct: Math.max(0, Math.min(100, Number(targetModal.incentivePct) || 0)),
                });
                setTargetModal(null);
              } finally {
                setSavingTarget(false);
              }
            }}
            className="w-full max-w-sm bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                  Monthly Target
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {targetModal.rep} · {targetModal.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTargetModal(null)}
                className="w-8 h-8 rounded-lg text-slate-400 flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block space-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>Month</span>
                <input
                  type="month"
                  required
                  value={targetModal.month}
                  onChange={(e) => setTargetModal({ ...targetModal, month: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>Sales Target (SAR)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={targetModal.targetAmt}
                  onChange={(e) => setTargetModal({ ...targetModal, targetAmt: e.target.value })}
                  placeholder="e.g. 50000"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-bold text-[#141A17] dark:text-white"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>Incentive % (optional)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={targetModal.incentivePct}
                  onChange={(e) => setTargetModal({ ...targetModal, incentivePct: e.target.value })}
                  placeholder="e.g. 2.5"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                />
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTargetModal(null)}
                className="flex-1 min-h-[42px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTarget}
                className="flex-1 min-h-[42px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold disabled:opacity-60"
              >
                {savingTarget ? 'Saving…' : 'Save Target'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
