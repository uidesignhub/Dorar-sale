import React, { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ENTRY_LABEL,
  computeStock,
  downloadFile,
  fmt,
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
import { DateInputField } from './DatePickerBar';
import { StaffDetailModal } from './StaffDetailModal';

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
  ) => Promise<boolean | void>;
  onToggleSalesmanPage?: (
    email: string,
    pageKey: SalesmanPageKey,
    enabled: boolean
  ) => Promise<void>;
  salesmanTargets?: SalesmanTarget[];
  onSaveSalesmanTarget?: (
    item: Omit<SalesmanTarget, 'id' | 'updatedAtMs'>
  ) => Promise<boolean | void>;
  onRemoveStaff: (email: string) => Promise<void>;
  onUpdateProfile?: (name: string, phone: string) => Promise<boolean>;
  onOpenSalesmanProfile?: (repName: string) => void;
  assignedRepName?: string;
  assignedDisplayName?: string;
  assignedSheet?: SheetId;
  onExportFullBackup?: () => Promise<FullCloudBackupPayload | null>;
  onRestore: (
    newState: WarehouseState,
    extras?: Partial<FullCloudBackupPayload['extras']>
  ) => void;
  onReset: () => void;
  onClearStockEntries?: (options: {
    scope: 'both' | 'warehouse' | 'shop';
    zeroOpeningStock: boolean;
  }) => Promise<void>;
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
  onUpdateProfile,
  onOpenSalesmanProfile,
  onExportFullBackup,
  onRestore,
  onReset,
  onClearStockEntries,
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
  const [staffError, setStaffError] = useState('');
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [selectedStaffEmail, setSelectedStaffEmail] = useState<string | null>(null);
  const [busyAvatarEmail, setBusyAvatarEmail] = useState<string | null>(null);
  const [pendingDeleteAvatar, setPendingDeleteAvatar] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editProfileName, setEditProfileName] = useState('');
  const [editProfilePhone, setEditProfilePhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<WarehouseState | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showClearEntries, setShowClearEntries] = useState(false);
  const [clearScope, setClearScope] = useState<'both' | 'warehouse' | 'shop'>('both');
  const [zeroOpening, setZeroOpening] = useState(false);
  const [clearingEntries, setClearingEntries] = useState(false);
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
    setStaffError('');
    if (!isValidEmail(staffEmail)) {
      const msg = 'Enter a valid Gmail/email address';
      setStaffError(msg);
      onToast(msg);
      return;
    }
    const cleanPhone = staffPhone.trim() ? normalizePhoneE164(staffPhone) : '';
    if (staffPhone.trim() && !isValidE164Phone(cleanPhone)) {
      const msg = 'Enter a valid phone with country code (e.g. +966551234567)';
      setStaffError(msg);
      onToast(msg);
      return;
    }
    if (staffRole === 'salesman' && !staffRepName.trim()) {
      const msg = 'Select or type a Rep Name for the salesman';
      setStaffError(msg);
      onToast(msg);
      return;
    }
    setSavingStaff(true);
    try {
      const ok = await onAddStaff(
        normalizeEmail(staffEmail),
        staffRole,
        staffName.trim(),
        staffRole === 'salesman' ? staffRepName.trim() : undefined,
        staffRole === 'salesman' ? staffSheet : undefined,
        staffRole === 'admin' ? undefined : staffPageFlags,
        cleanPhone
      );
      if (ok === false) {
        setStaffError('Could not save staff access. Check connection or permissions and try again.');
        return;
      }
      setStaffError('');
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
      setShowStaffForm(false);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not save staff access. Try again.');
    } finally {
      setSavingStaff(false);
    }
  };

  const resetStaffForm = () => {
    setStaffEmail('');
    setStaffName('');
    setStaffPhone('');
    setStaffRole('salesman');
    setStaffSheet('warehouse');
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
    setStaffError('');
  };

  const openAddStaffModal = () => {
    resetStaffForm();
    setShowStaffForm(true);
  };

  const closeStaffFormModal = () => {
    setStaffError('');
    setShowStaffForm(false);
  };

  useEffect(() => {
    if (!showStaffForm) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowStaffForm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showStaffForm]);

  const mainAdminRecord = staffList.find((m) => normalizeEmail(m.email) === MAIN_ADMIN_EMAIL);
  const myStaffRecord = staffList.find((m) => normalizeEmail(m.email) === normalizedUserEmail);
  const adminDisplayName = myStaffRecord?.name?.trim() || assignedDisplayName?.trim() || t('main_admin');
  const adminPhone = myStaffRecord?.phone?.trim() || '';

  const openProfileEditor = () => {
    setEditProfileName(myStaffRecord?.name?.trim() || assignedDisplayName?.trim() || '');
    setEditProfilePhone(myStaffRecord?.phone?.trim() || '');
    setEditingProfile(true);
  };

  const handleSaveOwnProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateProfile) return;
    const cleanName = editProfileName.trim().slice(0, 80);
    const cleanPhoneRaw = editProfilePhone.trim();
    const cleanPhone = cleanPhoneRaw ? normalizePhoneE164(cleanPhoneRaw) : '';
    if (cleanPhoneRaw && !isValidE164Phone(cleanPhone)) {
      onToast('Enter a valid phone with country code (e.g. +966551234567)');
      return;
    }
    setSavingProfile(true);
    try {
      const ok = await onUpdateProfile(cleanName, cleanPhone);
      if (ok) {
        setEditingProfile(false);
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const activeReps = getSheet(state, repSheet).R;
  const staffSheetReps = getAllReps(getSheet(state, staffSheet));

  return (
    <div className="space-y-4">
      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
        {isSalesman
          ? assignedDisplayName || assignedRepName || ''
          : isShopOnly
          ? t('shop_staff_subtitle')
          : isWarehouseOnly
          ? t('wh_staff_subtitle')
          : t('admin_tools_subtitle')}
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Account & Role Card */}
        <section className="space-y-3">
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
                <div className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                  {isSalesman
                    ? assignedDisplayName || assignedRepName || userEmail
                    : isShopOnly
                    ? t('shop_staff')
                    : isWarehouseOnly
                    ? t('wh_staff')
                    : adminDisplayName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {userEmail}
                </div>
                {!isRestrictedStaff && (adminPhone || adminDisplayName !== t('main_admin')) && (
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap font-num">
                    {adminDisplayName !== t('main_admin') && (
                      <span className="font-sans font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                        {t('main_admin')}
                      </span>
                    )}
                    {adminPhone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3 shrink-0" />
                        {adminPhone}
                      </span>
                    )}
                  </div>
                )}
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
          {!isRestrictedStaff && (myAvatar || onUpdateProfile) && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#e2ece7] dark:border-[#26322c]">
              {onUpdateProfile && (
                <button
                  type="button"
                  onClick={() => (editingProfile ? setEditingProfile(false) : openProfileEditor())}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    editingProfile
                      ? 'bg-[#e6fbf5] dark:bg-[#162c22] border-[#0e7562]/40 dark:border-[#c8ff4d]/40 text-[#0e7562] dark:text-[#c8ff4d]'
                      : 'bg-[#eef4f1] dark:bg-[#1c2420] hover:bg-[#e2ece7] dark:hover:bg-[#26332d] border-[#cfddd6] dark:border-[#314139] text-[#0e7562] dark:text-[#c8ff4d]'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Profile</span>
                </button>
              )}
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
            </div>
          )}
          {!isRestrictedStaff && editingProfile && onUpdateProfile && (
            <form
              onSubmit={(e) => void handleSaveOwnProfile(e)}
              className="pt-3 border-t border-[#e2ece7] dark:border-[#26322c] space-y-2.5"
            >
              <div>
                <label
                  htmlFor="admin-profile-name"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  Display Name
                </label>
                <input
                  id="admin-profile-name"
                  type="text"
                  maxLength={80}
                  value={editProfileName}
                  onChange={(e) => setEditProfileName(e.target.value)}
                  placeholder="Enter your name (e.g. Aji)"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-profile-phone"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  Phone Number (optional)
                </label>
                <input
                  id="admin-profile-phone"
                  type="tel"
                  value={editProfilePhone}
                  onChange={(e) => setEditProfilePhone(e.target.value)}
                  placeholder="+966551234567"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="w-full min-h-[42px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-xs font-bold cursor-pointer"
              >
                {savingProfile ? t('saving') : 'Save Profile'}
              </button>
            </form>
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
          <section className="lg:col-span-2 pt-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  {t('staff_permissions')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {t('staff_permissions_desc')}
                </p>
              </div>
              <button
                type="button"
                onClick={openAddStaffModal}
                className="min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a]"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add User</span>
              </button>
            </div>

            <div className="divide-y divide-[#e2ece7] dark:divide-[#26322c] border-t border-[#e2ece7] dark:border-[#26322c]">
              {/* Main Admin Row */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setSelectedStaffEmail(MAIN_ADMIN_EMAIL)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedStaffEmail(MAIN_ADMIN_EMAIL);
                  }
                }}
                className="py-3 flex items-center justify-between gap-2.5 text-xs hover:opacity-85 active:opacity-75 transition-opacity cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <ProfileAvatar
                      src={avatarMap[MAIN_ADMIN_EMAIL]}
                      email={MAIN_ADMIN_EMAIL}
                      role="admin"
                      sizeClass="w-10 h-10"
                      textClass="text-xs font-bold"
                    />
                    <button
                      type="button"
                      disabled={busyAvatarEmail === MAIN_ADMIN_EMAIL}
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerAvatarUpload(MAIN_ADMIN_EMAIL);
                      }}
                      aria-label={`Upload photo for ${MAIN_ADMIN_EMAIL}`}
                      title="Upload / change photo"
                      className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] border-[1.5px] border-white dark:border-[#141A17] flex items-center justify-center disabled:opacity-60 cursor-pointer"
                    >
                      <Camera className="w-2.5 h-2.5" />
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-[#141A17] dark:text-white truncate">
                      {mainAdminRecord?.name?.trim() || t('main_admin')}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {MAIN_ADMIN_EMAIL}
                      {mainAdminRecord?.phone ? ` · ${mainAdminRecord.phone}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                    {t('full_access')}
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
              </div>

              {/* Staff & Salesmen Rows */}
              {staffList
                .filter((m) => normalizeEmail(m.email) !== MAIN_ADMIN_EMAIL)
                .map((member) => {
                  const memberKey = normalizeEmail(member.email);
                  const memberPhoto = avatarMap[memberKey];
                  const isBusy = busyAvatarEmail === memberKey;
                  const curMonth = todayISO().slice(0, 7);
                  const curTarget = salesmanTargets.find(
                    (tg) => normalizeEmail(tg.email) === memberKey && tg.month === curMonth
                  );
                  const enabledCount =
                    member.role === 'salesman'
                      ? [
                          member.canViewSales !== false,
                          member.canViewDeliveries !== false,
                          member.canAddSale === true,
                          member.canViewStock !== false,
                          member.canViewExpenses !== false,
                          member.canViewCustomers !== false,
                          member.canViewCollections !== false,
                          member.canViewReports !== false,
                          member.canViewUtilities !== false,
                        ].filter(Boolean).length
                      : member.role === 'shop_staff'
                      ? [
                          member.canViewSales !== false,
                          member.canAddSale !== false,
                          member.canViewStock !== false,
                          member.canViewExpenses !== false,
                        ].filter(Boolean).length
                      : member.role === 'warehouse_staff'
                      ? [
                          member.canViewSales !== false,
                          member.canAddSale !== false,
                          member.canViewStock !== false,
                        ].filter(Boolean).length
                      : 0;
                  const linkedRep =
                    member.role === 'salesman' ? member.repName?.trim() || '' : '';
                  const canOpenSalesProfile = Boolean(linkedRep && onOpenSalesmanProfile);
                  const handleRowClick = () => {
                    if (canOpenSalesProfile) {
                      onOpenSalesmanProfile!(linkedRep);
                    } else {
                      setSelectedStaffEmail(memberKey);
                    }
                  };
                  return (
                    <div
                      key={member.email}
                      role="button"
                      tabIndex={0}
                      onClick={handleRowClick}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleRowClick();
                        }
                      }}
                      className="py-3 flex items-center justify-between gap-2.5 text-xs hover:opacity-85 active:opacity-75 transition-opacity cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <ProfileAvatar
                            src={memberPhoto}
                            name={member.name}
                            email={member.email}
                            role={member.role}
                            sizeClass="w-10 h-10"
                            textClass="text-xs font-bold"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerAvatarUpload(member.email);
                            }}
                            aria-label={`Upload photo for ${member.email}`}
                            title="Upload / change photo"
                            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] border-[1.5px] border-white dark:border-[#141A17] flex items-center justify-center disabled:opacity-60 cursor-pointer"
                          >
                            <Camera className="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#141A17] dark:text-white truncate">
                            {member.name || member.email}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {member.role === 'admin'
                              ? 'Admin'
                              : member.role === 'salesman'
                              ? `Salesman · ${member.assignedSheet === 'shop' ? 'Shop' : 'WH'} · ${member.repName || 'No rep'}`
                              : member.role === 'warehouse_staff'
                              ? 'Warehouse'
                              : 'Shop'}
                            {member.name ? ` · ${member.email}` : ''}
                          </div>
                          {(member.phone ||
                            member.role === 'salesman' ||
                            member.role === 'shop_staff' ||
                            member.role === 'warehouse_staff' ||
                            (curTarget && curTarget.targetAmt > 0)) && (
                            <div className="mt-0.5 text-[11px] font-num text-[#0e7562] dark:text-[#2de2c4] flex flex-wrap items-center gap-x-2">
                              {member.phone && (
                                <span dir="ltr" className="inline-flex items-center gap-0.5">
                                  <Phone className="w-3 h-3 shrink-0" />
                                  {member.phone}
                                </span>
                              )}
                              {member.role === 'salesman' && (
                                <span className="font-sans text-slate-500 dark:text-slate-400">
                                  {enabledCount}/9 pages
                                </span>
                              )}
                              {(member.role === 'shop_staff' ||
                                member.role === 'warehouse_staff') && (
                                <span className="font-sans text-slate-500 dark:text-slate-400">
                                  {enabledCount}/{member.role === 'shop_staff' ? 4 : 3} pages
                                </span>
                              )}
                              {curTarget && curTarget.targetAmt > 0 && (
                                <span>Target {fmt(curTarget.targetAmt)} Qty</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  );
                })}
            </div>
          </section>
        )}

        {/* Admin-Only: CSV Export */}
        {!isRestrictedStaff && (
          <section className="pt-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  {t('export_csv_title')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('export_csv_desc')}
                </p>
              </div>
              <div
                role="tablist"
                aria-label="Export sheet"
                className="flex items-center gap-4 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a] shrink-0"
              >
                {(['warehouse', 'shop'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="tab"
                    aria-selected={exportSheet === s}
                    onClick={() => setExportSheet(s)}
                    className={`pb-1.5 pt-0.5 text-[12px] border-b-2 bg-transparent transition-colors cursor-pointer ${
                      exportSheet === s
                        ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                        : 'border-transparent text-slate-500 dark:text-slate-400 font-medium'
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
          <section className="pt-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-3">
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
          <section className="lg:col-span-2 pt-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-3">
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
                <DateInputField
                  value={rangeFrom}
                  onChange={(d) => d && setRangeFrom(d)}
                  ariaLabel={t('from_date')}
                />
              </label>
              <label className="sm:col-span-4 space-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>{t('to_date')}</span>
                <DateInputField
                  value={rangeTo}
                  onChange={(d) => d && setRangeTo(d)}
                  ariaLabel={t('to_date')}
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
          <section className="pt-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  {t('sales_rep_names')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('sales_rep_names_desc')}
                </p>
              </div>
              <div
                role="tablist"
                aria-label="Sales rep sheet"
                className="flex items-center gap-4 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a] shrink-0"
              >
                {(['warehouse', 'shop'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="tab"
                    aria-selected={repSheet === s}
                    onClick={() => setRepSheet(s)}
                    className={`pb-1.5 pt-0.5 text-[12px] border-b-2 bg-transparent transition-colors cursor-pointer ${
                      repSheet === s
                        ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                        : 'border-transparent text-slate-500 dark:text-slate-400 font-medium'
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

          <section className="pt-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-3">
            <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
              {t('appearance')}
            </h2>
            <div
              role="tablist"
              aria-label="Appearance mode"
              className="flex items-center gap-5 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
            >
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
                    role="tab"
                    aria-selected={active}
                    onClick={() => onThemeChange(id)}
                    className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {isSalesman && (
            <section className="pt-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-3.5">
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
            <section className="pt-4 border-t border-[#e2ece7] dark:border-[#26322c] space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                  {t('reset_register_data')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('reset_register_desc')}
                </p>
              </div>
              {onClearStockEntries && (
                <div className="space-y-2 pb-3 border-b border-[#e2ece7] dark:border-[#26322c]">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Delete only old stock entries (WH / Shop) to start fresh with new updates. Keeps products, prices, reps, staff, collections &amp; expenses safe.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setClearScope('both');
                      setZeroOpening(false);
                      setShowClearEntries(true);
                    }}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Clear Stock Entries (Fresh Start)</span>
                  </button>
                </div>
              )}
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

      {!isRestrictedStaff && selectedStaffEmail && (
        <StaffDetailModal
          open={Boolean(selectedStaffEmail)}
          isMainAdmin={selectedStaffEmail === MAIN_ADMIN_EMAIL}
          email={selectedStaffEmail}
          member={
            selectedStaffEmail === MAIN_ADMIN_EMAIL
              ? mainAdminRecord
              : staffList.find((m) => normalizeEmail(m.email) === selectedStaffEmail)
          }
          avatarMap={avatarMap}
          state={state}
          salesmanTargets={salesmanTargets}
          onClose={() => setSelectedStaffEmail(null)}
          onUploadAvatar={onUploadAvatar}
          onDeleteAvatar={onDeleteAvatar}
          onToggleSalesmanPage={onToggleSalesmanPage}
          onSaveSalesmanTarget={onSaveSalesmanTarget}
          onUpdateStaff={onAddStaff}
          onRemoveStaff={onRemoveStaff}
          onEditOwnProfile={
            selectedStaffEmail === MAIN_ADMIN_EMAIL &&
            normalizedUserEmail === MAIN_ADMIN_EMAIL &&
            onUpdateProfile
              ? openProfileEditor
              : undefined
          }
          onToast={onToast}
        />
      )}

      {/* Full-Height Add Staff Popup */}
      {!isRestrictedStaff && showStaffForm && (
        <div
          className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-stretch sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add User"
          onClick={closeStaffFormModal}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAddStaffSubmit}
            className="w-full h-[100dvh] sm:h-[90vh] sm:max-h-[820px] sm:max-w-lg bg-white dark:bg-[#141A17] sm:border border-[#cfddd6] dark:border-[#26322c] sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Sticky Header */}
            <div className="px-4 py-3.5 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                  Add User
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {t('staff_permissions_desc')}
                </p>
              </div>
              <button
                type="button"
                onClick={closeStaffFormModal}
                aria-label="Close"
                className="w-9 h-9 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] hover:bg-[#e2ece7] dark:hover:bg-[#26332d] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {staffError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-3 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {staffError}
                </div>
              )}
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Email
                  </span>
                  <input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder={t('staff_gmail_placeholder')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Display Name
                  </span>
                  <input
                    type="text"
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder={t('display_name_placeholder')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Phone Number (optional)
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="+9665... (for OTP login)"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Category / Role
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'salesman', label: 'Salesman' },
                        { id: 'shop_staff', label: 'Shop' },
                        { id: 'warehouse_staff', label: 'Warehouse' },
                        { id: 'admin', label: 'Admin' },
                      ] as { id: UserRole; label: string }[]
                    ).map(({ id, label }) => {
                      const active = staffRole === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setStaffRole(id);
                            if (id === 'shop_staff' || id === 'warehouse_staff') {
                              setStaffPageFlags((prev) => ({
                                ...prev,
                                canViewSales: true,
                                canAddSale: true,
                                canViewStock: true,
                              }));
                            } else if (id === 'salesman' && staffRole !== 'salesman') {
                              setStaffPageFlags((prev) => ({
                                ...prev,
                                canAddSale: false,
                              }));
                            }
                          }}
                          className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                            active
                              ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                              : 'bg-[#f4f8f6] dark:bg-[#0f1512] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {(staffRole === 'shop_staff' || staffRole === 'warehouse_staff') && (
                <div className="space-y-2.5 pt-3 border-t border-[#e2ece7] dark:border-[#26322c]">
                  <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Page Access ({staffRole === 'shop_staff' ? 'Shop' : 'Warehouse'})
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        {
                          key: 'canViewSales',
                          label: staffRole === 'shop_staff' ? 'Shop Register' : 'WH Register',
                        },
                        { key: 'canAddSale', label: t('add_entry') },
                        {
                          key: 'canViewStock',
                          label: staffRole === 'shop_staff' ? t('shop_stock') : t('wh_stock'),
                        },
                        ...(staffRole === 'shop_staff'
                          ? [{ key: 'canViewExpenses' as SalesmanPageKey, label: t('expenses') }]
                          : []),
                      ] as { key: SalesmanPageKey; label: string }[]
                    ).map(({ key, label }) => {
                      const enabled = staffPageFlags[key] !== false;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          onClick={() =>
                            setStaffPageFlags((prev) => ({ ...prev, [key]: !prev[key] }))
                          }
                          className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                            enabled
                              ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                              : 'bg-[#f4f8f6] dark:bg-[#0f1512] border-[#cfddd6] dark:border-[#314139] text-slate-400'
                          }`}
                        >
                          <span className="truncate">{label}</span>
                          {enabled ? (
                            <Eye className="w-4 h-4 shrink-0" />
                          ) : (
                            <EyeOff className="w-4 h-4 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {staffRole === 'admin' && (
                <div className="rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#dce6e0] dark:border-[#2a3630] px-3.5 py-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Full access to Warehouse, Shop, Ledgers, Salesmen, Billing, and Staff Permissions.
                </div>
              )}

              {staffRole === 'salesman' && (
                <div className="space-y-4 pt-3 border-t border-[#e2ece7] dark:border-[#26322c]">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <label className="sm:col-span-4 block space-y-1">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {t('default_sheet_label')}
                      </span>
                      <select
                        value={staffSheet}
                        onChange={(e) => setStaffSheet(e.target.value as SheetId)}
                        aria-label={t('default_sheet_label')}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-[#141A17] dark:text-white"
                      >
                        <option value="warehouse">{t('warehouse')}</option>
                        <option value="shop">{t('shop')}</option>
                      </select>
                    </label>
                    <div className="sm:col-span-8 space-y-1">
                      <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {t('linked_rep_label')}
                      </span>
                      {customStaffRep ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            required
                            value={staffRepName}
                            onChange={(e) => setStaffRepName(e.target.value)}
                            placeholder="Type exact Rep Name (e.g. RASHID)"
                            className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setCustomStaffRep(false)}
                            className="min-h-[44px] px-3 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            {t('list_label')}
                          </button>
                        </div>
                      ) : (
                        <select
                          required
                          value={staffSheetReps.includes(staffRepName) ? staffRepName : ''}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v === '__new__') {
                              setStaffRepName('');
                              setCustomStaffRep(true);
                              return;
                            }
                            setStaffRepName(v);
                          }}
                          aria-label={t('linked_rep_label')}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-[#141A17] dark:text-white"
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
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Presets
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {SALESMAN_ROLE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setStaffPageFlags({ ...preset.flags })}
                          className="min-h-[34px] px-3 rounded-lg bg-[#f4f8f6] dark:bg-[#0f1512] border border-[#cfddd6] dark:border-[#314139] hover:border-[#0e7562] dark:hover:border-[#c8ff4d] text-xs font-bold text-[#0e7562] dark:text-[#2de2c4] transition-colors cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Page Access
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                            className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                              enabled
                                ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                                : 'bg-[#f4f8f6] dark:bg-[#0f1512] border-[#cfddd6] dark:border-[#314139] text-slate-400'
                            }`}
                          >
                            <span className="truncate">{label}</span>
                            {enabled ? (
                              <Eye className="w-4 h-4 shrink-0" />
                            ) : (
                              <EyeOff className="w-4 h-4 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Submit Footer */}
            <div className="px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] border-t border-[#e2ece7] dark:border-[#26322c] bg-white dark:bg-[#141A17] shrink-0">
              <button
                type="submit"
                disabled={savingStaff}
                className="w-full min-h-[46px] px-5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {savingStaff
                    ? t('saving')
                    : staffRole === 'salesman'
                    ? t('assign')
                    : t('grant')}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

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

      {showClearEntries && onClearStockEntries && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Clear Stock Entries"
          onClick={() => {
            if (!clearingEntries) setShowClearEntries(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#141A17] border-t sm:border border-[#cfddd6] dark:border-[#26322c] rounded-t-2xl sm:rounded-2xl p-5 pb-[calc(20px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                  Clear Stock Entries (Fresh Start)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Removes old stock entry documents from the database so you can enter fresh updates. Products, prices, staff, collections &amp; expenses stay untouched.
                </p>
              </div>
              <button
                type="button"
                disabled={clearingEntries}
                onClick={() => setShowClearEntries(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Choose sheet to clear
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['both', 'WH + Shop'],
                  ['warehouse', 'Warehouse'],
                  ['shop', 'Shop Only'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    disabled={clearingEntries}
                    onClick={() => setClearScope(key)}
                    className={`min-h-[40px] px-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      clearScope === key
                        ? 'bg-[#c8ff4d] border-[#c8ff4d] text-[#0a0c0a]'
                        : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] font-num text-slate-500 dark:text-slate-400">
                Currently loaded: WH {state.E.length} · Shop {state.shop.E.length} entries
              </p>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer py-1">
              <input
                type="checkbox"
                checked={zeroOpening}
                disabled={clearingEntries}
                onChange={(e) => setZeroOpening(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#0e7562] dark:accent-[#c8ff4d] rounded"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="text-[#141A17] dark:text-white">
                  Also reset Opening Stock to 0
                </strong>
                <br />
                Leave unchecked to keep existing opening quantities.
              </span>
            </label>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={clearingEntries}
                onClick={() => setShowClearEntries(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-white text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingEntries}
                onClick={() => {
                  setClearingEntries(true);
                  void onClearStockEntries({
                    scope: clearScope,
                    zeroOpeningStock: zeroOpening,
                  })
                    .then(() => setShowClearEntries(false))
                    .finally(() => setClearingEntries(false));
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-60"
              >
                {clearingEntries ? 'Clearing…' : 'Clear Entries'}
              </button>
            </div>
          </div>
        </div>
      )}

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
    </div>
  );
};
