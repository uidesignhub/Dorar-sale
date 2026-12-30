import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Eye,
  EyeOff,
  Mail,
  Pencil,
  Phone,
  Target,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { fmt, getAllReps, getSheet, todayISO } from '../data/seed';
import { useI18n } from '../lib/i18n';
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
  UserRole,
  WarehouseState,
} from '../types/warehouse';
import { ConfirmSheet } from './ConfirmSheet';
import { MonthInputField } from './DatePickerBar';
import { ProfileAvatar } from './ProfileAvatar';

export interface StaffDetailModalProps {
  open: boolean;
  isMainAdmin?: boolean;
  email: string;
  member?: StaffMember;
  avatarMap: Record<string, string>;
  state: WarehouseState;
  salesmanTargets?: SalesmanTarget[];
  defaultMonth?: string;
  onClose: () => void;
  onUploadAvatar?: (email: string, file: File) => Promise<void>;
  onDeleteAvatar?: (email: string) => Promise<void>;
  onToggleSalesmanPage?: (
    email: string,
    pageKey: SalesmanPageKey,
    enabled: boolean
  ) => Promise<void>;
  onSaveSalesmanTarget?: (
    item: Omit<SalesmanTarget, 'id' | 'updatedAtMs'>
  ) => Promise<boolean | void>;
  onUpdateStaff?: (
    email: string,
    role: UserRole,
    name: string,
    repName?: string,
    assignedSheet?: SheetId,
    pageFlags?: Partial<Record<SalesmanPageKey, boolean>>,
    phone?: string
  ) => Promise<boolean | void>;
  onRemoveStaff?: (email: string) => Promise<void>;
  onEditOwnProfile?: () => void;
  onToast: (msg: string) => void;
}

const DEFAULT_FLAGS: Record<SalesmanPageKey, boolean> = {
  canViewSales: true,
  canViewDeliveries: true,
  canAddSale: false,
  canViewStock: true,
  canViewExpenses: true,
  canViewCustomers: true,
  canViewCollections: true,
  canViewReports: true,
  canViewUtilities: true,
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

export const StaffDetailModal: React.FC<StaffDetailModalProps> = ({
  open,
  isMainAdmin = false,
  email,
  member,
  avatarMap,
  state,
  salesmanTargets = [],
  defaultMonth,
  onClose,
  onUploadAvatar,
  onDeleteAvatar,
  onToggleSalesmanPage,
  onSaveSalesmanTarget,
  onUpdateStaff,
  onRemoveStaff,
  onEditOwnProfile,
  onToast,
}) => {
  const { t } = useI18n();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [busyAvatar, setBusyAvatar] = useState(false);
  const [confirmDeleteAvatar, setConfirmDeleteAvatar] = useState(false);
  const [togglingPageKey, setTogglingPageKey] = useState<string | null>(null);
  const [targetModal, setTargetModal] = useState<{
    email: string;
    rep: string;
    month: string;
    targetAmt: string;
    incentivePct: string;
  } | null>(null);
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetError, setTargetError] = useState('');

  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('salesman');
  const [staffSheet, setStaffSheet] = useState<SheetId>('warehouse');
  const [staffRepName, setStaffRepName] = useState('');
  const [staffPageFlags, setStaffPageFlags] = useState<Record<SalesmanPageKey, boolean>>({
    ...DEFAULT_FLAGS,
  });
  const [customStaffRep, setCustomStaffRep] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffError, setStaffError] = useState('');

  useEffect(() => {
    if (!open) {
      setEditing(false);
      setStaffError('');
      setTargetModal(null);
      setConfirmDeleteAvatar(false);
    }
  }, [open, email]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (targetModal || confirmDeleteAvatar) return;
      if (editing) {
        setEditing(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, editing, targetModal, confirmDeleteAvatar, onClose]);

  if (!open) return null;
  if (!isMainAdmin && !member) return null;

  const normEmail = normalizeEmail(email);
  const displayName = member?.name?.trim() || (isMainAdmin ? t('main_admin') : email);
  const role: UserRole = isMainAdmin ? 'admin' : member!.role;
  const memberPhoto = avatarMap[normEmail];
  const curMonth =
    defaultMonth && /^\d{4}-\d{2}$/.test(defaultMonth)
      ? defaultMonth
      : todayISO().slice(0, 7);
  const curTarget = salesmanTargets.find(
    (tg) => normalizeEmail(tg.email) === normEmail && tg.month === curMonth
  );
  const roleLabel = isMainAdmin
    ? t('main_admin')
    : role === 'admin'
    ? 'Admin'
    : role === 'salesman'
    ? 'Salesman'
    : role === 'warehouse_staff'
    ? 'Warehouse Staff'
    : 'Shop Staff';

  const staffPages: { key: SalesmanPageKey; label: string; enabled: boolean }[] =
    !isMainAdmin && member
      ? role === 'salesman'
        ? [
            { key: 'canViewSales', label: t('my_sales'), enabled: member.canViewSales !== false },
            {
              key: 'canViewDeliveries',
              label: t('deliveries'),
              enabled: member.canViewDeliveries !== false,
            },
            { key: 'canAddSale', label: t('new_sale'), enabled: member.canAddSale === true },
            { key: 'canViewStock', label: t('stock'), enabled: member.canViewStock !== false },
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
        : role === 'shop_staff' || role === 'warehouse_staff'
        ? [
            {
              key: 'canViewSales',
              label: role === 'shop_staff' ? 'Shop Register' : 'WH Register',
              enabled: member.canViewSales !== false,
            },
            {
              key: 'canAddSale',
              label: t('add_entry'),
              enabled: member.canAddSale !== false,
            },
            {
              key: 'canViewStock',
              label: role === 'shop_staff' ? t('shop_stock') : t('wh_stock'),
              enabled: member.canViewStock !== false,
            },
            ...(role === 'shop_staff'
              ? [
                  {
                    key: 'canViewExpenses' as SalesmanPageKey,
                    label: t('expenses'),
                    enabled: member.canViewExpenses !== false,
                  },
                ]
              : []),
          ]
        : []
      : [];
  const enabledCount = staffPages.filter((p) => p.enabled).length;
  const staffSheetReps = getAllReps(getSheet(state, staffSheet));

  const startEdit = () => {
    if (!member) return;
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
      canAddSale:
        member.role === 'salesman' ? member.canAddSale === true : member.canAddSale !== false,
      canViewStock: member.canViewStock !== false,
      canViewExpenses: member.canViewExpenses !== false,
      canViewCustomers: member.canViewCustomers !== false,
      canViewCollections: member.canViewCollections !== false,
      canViewReports: member.canViewReports !== false,
      canViewUtilities: member.canViewUtilities !== false,
    });
    const availableReps = getAllReps(getSheet(state, sh));
    setCustomStaffRep(Boolean(rep) && !availableReps.includes(rep));
    setEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateStaff) return;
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
      const ok = await onUpdateStaff(
        normalizeEmail(staffEmail),
        staffRole,
        staffName.trim(),
        staffRole === 'salesman' ? staffRepName.trim() : undefined,
        staffRole === 'salesman' ? staffSheet : undefined,
        staffRole === 'admin' ? undefined : staffPageFlags,
        cleanPhone
      );
      if (ok === false) {
        setStaffError('Could not save changes. Check connection or permissions and try again.');
        return;
      }
      setStaffError('');
      setEditing(false);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not save changes. Try again.');
    } finally {
      setSavingStaff(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadAvatar) return;
    setBusyAvatar(true);
    try {
      await onUploadAvatar(normEmail, file);
    } finally {
      setBusyAvatar(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-stretch sm:items-center justify-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label={editing ? 'Edit Staff' : displayName}
        onClick={onClose}
      >
        {editing ? (
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveEdit}
            className="w-full h-[100dvh] sm:h-[90vh] sm:max-h-[820px] sm:max-w-lg bg-white dark:bg-[#141A17] sm:border border-[#cfddd6] dark:border-[#26322c] sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3.5 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  aria-label="Back to details"
                  className="w-9 h-9 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] hover:bg-[#e2ece7] dark:hover:bg-[#26332d] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                </button>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#141A17] dark:text-white truncate">
                    Edit Staff
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {displayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-9 h-9 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] hover:bg-[#e2ece7] dark:hover:bg-[#26332d] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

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
                    readOnly
                    value={staffEmail}
                    placeholder={t('staff_gmail_placeholder')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#e9f0ec] dark:bg-[#1a221e] border border-[#cfddd6] dark:border-[#314139] text-sm text-slate-600 dark:text-slate-300 cursor-not-allowed"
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
                            if (
                              (id === 'shop_staff' || id === 'warehouse_staff') &&
                              staffRole !== 'shop_staff' &&
                              staffRole !== 'warehouse_staff'
                            ) {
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

            <div className="px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] border-t border-[#e2ece7] dark:border-[#26322c] bg-white dark:bg-[#141A17] shrink-0">
              <button
                type="submit"
                disabled={savingStaff}
                className="w-full min-h-[46px] px-5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{savingStaff ? t('saving') : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-[100dvh] sm:h-[90vh] sm:max-h-[820px] sm:max-w-lg bg-white dark:bg-[#141A17] sm:border border-[#cfddd6] dark:border-[#26322c] sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3.5 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#141A17] dark:text-white truncate">
                  {displayName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {roleLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-9 h-9 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] hover:bg-[#e2ece7] dark:hover:bg-[#26332d] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#f4f8f6] dark:bg-[#18201c] border border-[#dce6e0] dark:border-[#2a3630]">
                <div className="relative shrink-0">
                  <ProfileAvatar
                    src={memberPhoto}
                    name={member?.name}
                    email={email}
                    role={role}
                    sizeClass="w-16 h-16"
                    textClass="text-lg font-bold"
                  />
                  {onUploadAvatar && (
                    <button
                      type="button"
                      disabled={busyAvatar}
                      onClick={() => {
                        if (avatarInputRef.current) {
                          avatarInputRef.current.value = '';
                          avatarInputRef.current.click();
                        }
                      }}
                      aria-label={`Upload photo for ${email}`}
                      title="Upload / change photo"
                      className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] border-2 border-[#f4f8f6] dark:border-[#18201c] flex items-center justify-center shadow-sm disabled:opacity-60 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-base font-bold text-[#141A17] dark:text-white break-words">
                    {displayName}
                  </div>
                  <div className="text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                    {isMainAdmin ? `${t('main_admin')} · ${t('full_access')}` : roleLabel}
                  </div>
                  {memberPhoto && onDeleteAvatar && (
                    <button
                      type="button"
                      disabled={busyAvatar}
                      onClick={() => setConfirmDeleteAvatar(true)}
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline disabled:opacity-60 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t('delete_photo')}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-[#e2ece7] dark:divide-[#26322c] border border-[#e2ece7] dark:border-[#26322c] rounded-2xl overflow-hidden text-sm">
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 shrink-0">
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </span>
                  <span className="text-xs font-semibold text-[#141A17] dark:text-white text-end break-all">
                    {email}
                  </span>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 shrink-0">
                    <Phone className="w-3.5 h-3.5" />
                    Phone
                  </span>
                  {member?.phone ? (
                    <a
                      href={`tel:${member.phone}`}
                      dir="ltr"
                      className="text-xs font-num font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline"
                    >
                      {member.phone}
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">Not added</span>
                  )}
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Role
                  </span>
                  <span className="text-xs font-semibold text-[#141A17] dark:text-white">
                    {roleLabel}
                  </span>
                </div>

                {!isMainAdmin && role === 'salesman' && member && (
                  <>
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Assigned Sheet
                      </span>
                      <span className="text-xs font-semibold text-[#141A17] dark:text-white">
                        {member.assignedSheet === 'shop' ? t('shop') : t('warehouse')}
                      </span>
                    </div>
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Linked Rep
                      </span>
                      <span className="text-xs font-semibold text-[#141A17] dark:text-white">
                        {member.repName || 'Not linked'}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {!isMainAdmin && role === 'salesman' && member && onSaveSalesmanTarget && (
                <div className="p-4 rounded-2xl bg-[#f4f8f6] dark:bg-[#18201c] border border-[#dce6e0] dark:border-[#2a3630] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#2de2c4]" />
                      <span>Monthly Qty Target ({curMonth})</span>
                    </div>
                    <div className="mt-1 text-base font-num font-bold text-[#141A17] dark:text-white">
                      {curTarget && curTarget.targetAmt > 0
                        ? `${fmt(curTarget.targetAmt)} Qty${
                            curTarget.incentivePct ? ` · ${curTarget.incentivePct}%` : ''
                          }`
                        : 'Not set'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetError('');
                      setTargetModal({
                        email: member.email,
                        rep: member.repName || member.name || 'Salesman',
                        month: curMonth,
                        targetAmt: curTarget?.targetAmt ? String(curTarget.targetAmt) : '',
                        incentivePct: curTarget?.incentivePct
                          ? String(curTarget.incentivePct)
                          : '',
                      });
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] text-xs font-bold shrink-0 cursor-pointer"
                  >
                    {curTarget && curTarget.targetAmt > 0 ? 'Update' : 'Set Target'}
                  </button>
                </div>
              )}

              {!isMainAdmin && staffPages.length > 0 && member && onToggleSalesmanPage && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Page Access
                    </h4>
                    <span className="text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d]">
                      {enabledCount}/{staffPages.length} ON
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {staffPages.map(({ key, label, enabled }) => {
                      const busyKey = `${normEmail}:${key}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          disabled={togglingPageKey === busyKey}
                          onClick={() => {
                            setTogglingPageKey(busyKey);
                            void onToggleSalesmanPage(member.email, key, !enabled).finally(() =>
                              setTogglingPageKey(null)
                            );
                          }}
                          className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-all disabled:opacity-60 cursor-pointer ${
                            enabled
                              ? 'bg-[#e6fbf5] dark:bg-[#162c22] border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4]'
                              : 'bg-[#f4f8f6] dark:bg-[#18201c] border-[#dce6e0] dark:border-[#2a3630] text-slate-400'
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
            </div>

            <div className="px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] border-t border-[#e2ece7] dark:border-[#26322c] bg-white dark:bg-[#141A17] flex items-center gap-2.5 shrink-0">
              {isMainAdmin ? (
                <>
                  {onEditOwnProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEditOwnProfile();
                      }}
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                      <span>Edit Profile</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 min-h-[44px] px-4 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {t('close')}
                  </button>
                </>
              ) : (
                <>
                  {onRemoveStaff && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!member) return;
                        onClose();
                        void onRemoveStaff(member.email);
                      }}
                      className="min-h-[44px] px-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{t('revoke')}</span>
                    </button>
                  )}
                  {onUpdateStaff && (
                    <button
                      type="button"
                      onClick={startEdit}
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                      <span>{t('edit')}</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleAvatarChange(e)}
        className="sr-only"
      />

      <ConfirmSheet
        open={confirmDeleteAvatar}
        title="Delete profile photo?"
        description={`Remove the profile photo for ${email}? It will switch back to initials/icon.`}
        confirmLabel="Delete Photo"
        destructive
        onCancel={() => setConfirmDeleteAvatar(false)}
        onConfirm={() => {
          setConfirmDeleteAvatar(false);
          if (!onDeleteAvatar) return;
          setBusyAvatar(true);
          void onDeleteAvatar(normEmail).finally(() => setBusyAvatar(false));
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
              setTargetError('');
              setSavingTarget(true);
              try {
                const res = await onSaveSalesmanTarget({
                  email: targetModal.email,
                  rep: targetModal.rep,
                  month: targetModal.month,
                  targetAmt: Math.max(0, Number(targetModal.targetAmt) || 0),
                  incentivePct: Math.max(0, Math.min(100, Number(targetModal.incentivePct) || 0)),
                });
                if (res === false) {
                  setTargetError('Could not save target. Check connection or permissions.');
                  return;
                }
                setTargetModal(null);
              } catch (err) {
                setTargetError(
                  err instanceof Error ? err.message : 'Could not save target. Try again.'
                );
              } finally {
                setSavingTarget(false);
              }
            }}
            className="w-full max-w-sm bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                  Monthly Qty Target
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {targetModal.rep} · {targetModal.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTargetModal(null)}
                className="w-8 h-8 rounded-lg text-slate-400 flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {targetError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {targetError}
              </div>
            )}
            <div className="space-y-3">
              <div className="block space-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>Month</span>
                <MonthInputField
                  value={targetModal.month}
                  onChange={(m) => setTargetModal({ ...targetModal, month: m })}
                  ariaLabel="Target month"
                  placeholder="Select month"
                  title="Target Month"
                />
              </div>
              <label className="block space-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>Monthly Target (Qty · WH + Shop)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={targetModal.targetAmt}
                  onChange={(e) => setTargetModal({ ...targetModal, targetAmt: e.target.value })}
                  placeholder="e.g. 500"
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
                className="flex-1 min-h-[42px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTarget}
                className="flex-1 min-h-[42px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                {savingTarget ? 'Saving…' : 'Save Target'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
