import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  ImagePlus,
  Landmark,
  LayoutGrid,
  MapPin,
  MapPinOff,
  Package,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Share2,
  Square,
  Store,
  Table2,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Warehouse,
  X,
} from 'lucide-react';
import {
  computeStock,
  fmt,
  fmtSAR,
  getAllClients,
  getAllReps,
  getProductGroups,
  getSheet,
  productName,
} from '../data/seed';
import {
  BillingCustomer,
  BillingInvoice,
  BillingLineItem,
  DeliveryAssignment,
  Product,
  SheetId,
  StaffMember,
  WarehouseState,
} from '../types/warehouse';
import {
  formatRelativeTime,
  getCurrentCoords,
  getPendingCashAmount,
  isDeliveryFullyPaid,
} from '../lib/dispatchStore';
import { ConfirmSheet } from './ConfirmSheet';
import { useI18n } from '../lib/i18n';
import { processProofPhoto } from '../lib/photoImage';
import { DateInputField, DatePickerBar, MonthPickerBar } from './DatePickerBar';
import { fetchClientBalanceLocations } from '../lib/ledgersStore';

interface BillingViewProps {
  state: WarehouseState;
  invoices: BillingInvoice[];
  customers: BillingCustomer[];
  date: string;
  onDateChange: (d: string) => void;
  onSaveInvoice: (
    invoice: Omit<BillingInvoice, 'id' | 'createdAtMs'>,
    options?: {
      existingId?: string;
      prevSheet?: SheetId;
      existingEntryId?: string;
      customerLocation?: { address?: string; lat?: number; lng?: number };
    }
  ) => Promise<{ id: string; entryId: string; invoiceNo: string } | null>;
  onDeleteInvoice: (invoice: BillingInvoice) => Promise<void>;
  onAddCustomer: (
    customer: Omit<BillingCustomer, 'id' | 'createdAtMs'>
  ) => Promise<BillingCustomer | null>;
  onAddProduct: (
    sheet: SheetId,
    product: Product,
    openings: { warehouse: number; shop: number }
  ) => void;
  staffList?: StaffMember[];
  assignments?: DeliveryAssignment[];
  onReassignInvoice?: (invoice: BillingInvoice, nextRep: string) => Promise<void>;
  onToggleGps?: (assignment: DeliveryAssignment, enabled: boolean) => Promise<void>;
  onApproveAssignment?: (assignment: DeliveryAssignment) => Promise<void>;
  onSettlePendingCash?: (assignment: DeliveryAssignment, mode: 'cash' | 'transfer') => Promise<void>;
  onUploadInvoiceProof?: (assignment: DeliveryAssignment, invoiceProofData: string) => Promise<void>;
  initialViewMode?: 'form' | 'list';
  initialPayFilter?: 'all' | 'to_approve' | 'to_deliver' | 'cash_pending' | 'paid';
  onOpenLiveMap?: () => void;
  onOpenAddEntry: () => void;
  onToast: (msg: string) => void;
}

const DEFAULT_COMPANIES = [
  'DORAR DAMMAM TRADING EST',
  'DORAR WAREHOUSE - DAMMAM',
  'DORAR SHOP - DAMMAM',
];

const DEFAULT_BANKS = [
  'Al Rajhi Bank',
  'SNB (AlAhli Bank)',
  'Riyad Bank',
  'Alinma Bank',
  'Saudi Fransi Bank (BSF)',
  'SAB (Saudi Awwal Bank)',
];

const UNIT_PRESETS: { label: string; factor: number }[] = [
  { label: 'Carton', factor: 1 },
  { label: 'Tray', factor: 1 },
  { label: 'Half (0.5)', factor: 0.5 },
  { label: 'Pack x2', factor: 2 },
  { label: 'Pack x6', factor: 6 },
  { label: 'Pack x12', factor: 12 },
];

type PayMode = 'cash' | 'bank' | 'credit';

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const dot = cleaned.indexOf('.');
  if (dot === -1) return cleaned;
  return cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, '');
}

function nextInvoiceNumber(invoices: BillingInvoice[], dateISO: string): string {
  const year = (dateISO || new Date().toISOString().slice(0, 10)).slice(0, 4);
  let maxSeq = 0;
  const re = /INV-\d{4}-(\d+)/i;
  for (const inv of invoices) {
    const m = (inv.invoiceNo || '').match(re);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const seq = String(Math.max(maxSeq, invoices.length) + 1).padStart(4, '0');
  return `INV-${year}-${seq}`;
}

export const BillingView: React.FC<BillingViewProps> = ({
  state,
  invoices,
  customers,
  date,
  onDateChange,
  onSaveInvoice,
  onDeleteInvoice,
  onAddCustomer,
  onAddProduct,
  staffList = [],
  assignments = [],
  onReassignInvoice,
  onToggleGps,
  onApproveAssignment,
  onSettlePendingCash,
  onUploadInvoiceProof,
  initialViewMode = 'form',
  initialPayFilter = 'all',
  onOpenLiveMap,
  onOpenAddEntry,
  onToast,
}) => {
  const { t } = useI18n();
  const [viewMode, setViewMode] = useState<'form' | 'list'>(initialViewMode);
  const [listPayFilter, setListPayFilter] = useState<
    'all' | 'to_approve' | 'to_deliver' | 'cash_pending' | 'paid'
  >(initialPayFilter);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [itemViewMode, setItemViewMode] = useState<'quick' | 'table'>('quick');
  const [saving, setSaving] = useState(false);

  // Invoice header state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingPrevSheet, setEditingPrevSheet] = useState<SheetId | undefined>(undefined);
  const [editingEntryId, setEditingEntryId] = useState<string | undefined>(undefined);
  const [invoiceNo, setInvoiceNo] = useState<string>(() => nextInvoiceNumber(invoices, date));
  const [company, setCompany] = useState<string>(DEFAULT_COMPANIES[0]);
  const [sheet, setSheet] = useState<SheetId>('warehouse');
  const [rep, setRep] = useState<string>('');
  const [customRepMode, setCustomRepMode] = useState(false);
  const [customer, setCustomer] = useState<string>('');
  const [customerFocused, setCustomerFocused] = useState(false);
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerVatNo, setCustomerVatNo] = useState<string>('');
  const [customerLocation, setCustomerLocation] = useState<string>('');
  const [customerLat, setCustomerLat] = useState<number | undefined>(undefined);
  const [customerLng, setCustomerLng] = useState<number | undefined>(undefined);
  const [locatingCustomer, setLocatingCustomer] = useState(false);
  const [locationAutoFilled, setLocationAutoFilled] = useState(false);
  const [clientBalLocs, setClientBalLocs] = useState<Array<{ name: string; location: string }>>([]);
  const autoFilledCustKeyRef = useRef<string>('');
  const [reference, setReference] = useState<string>('');
  const [bankDetails, setBankDetails] = useState<string>('');
  const [customBankMode, setCustomBankMode] = useState(false);
  const [ourRefNo, setOurRefNo] = useState<string>('');
  const [poRefNo, setPoRefNo] = useState<string>('');
  const [poDate, setPoDate] = useState<string>('');
  const [deliveryNoteNo, setDeliveryNoteNo] = useState<string>('');
  const [deliveryNoteDate, setDeliveryNoteDate] = useState<string>('');
  const [showRefsDrawer, setShowRefsDrawer] = useState(false);
  const [notes, setNotes] = useState<string>('');

  // Quick Brand/Size Picker state (matching AddEntryView)
  const [quickGroup, setQuickGroup] = useState<string>('');
  const [quickProductIdx, setQuickProductIdx] = useState<string>('');
  const [quickQty, setQuickQty] = useState<string>('');
  const [quickRate, setQuickRate] = useState<string>('');
  const [quickBarcode, setQuickBarcode] = useState<string>('');
  const [quickUnit, setQuickUnit] = useState<string>('Carton');
  const [quickUnitFactor, setQuickUnitFactor] = useState<number>(1);
  const [showUnitConvert, setShowUnitConvert] = useState(false);

  // Added invoice lines (shared by Quick & Table modes)
  const [lines, setLines] = useState<BillingLineItem[]>([]);

  // Totals, VAT & Payment state
  const [offer, setOffer] = useState<string>('0');
  const [discountIncVat, setDiscountIncVat] = useState<string>('0');
  const [vatPercent, setVatPercent] = useState<string>('15');
  const [roundOff, setRoundOff] = useState<string>('0');
  const [payMode, setPayMode] = useState<PayMode>('cash');
  const [cashAmt, setCashAmt] = useState<string>('');
  const [bankAmt, setBankAmt] = useState<string>('');
  const [tenderedCash, setTenderedCash] = useState<string>('');

  // Modals & list filter state
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustVat, setNewCustVat] = useState('');
  const [newCustAddr, setNewCustAddr] = useState('');
  const [newCustLat, setNewCustLat] = useState<number | undefined>(undefined);
  const [newCustLng, setNewCustLng] = useState<number | undefined>(undefined);
  const [locatingNewCust, setLocatingNewCust] = useState(false);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [newItemGroup, setNewItemGroup] = useState('');
  const [newItemSize, setNewItemSize] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemOpening, setNewItemOpening] = useState('0');

  const [printInvoice, setPrintInvoice] = useState<BillingInvoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BillingInvoice | null>(null);
  const [listSearch, setListSearch] = useState('');
  const [listMonth, setListMonth] = useState(() => date.slice(0, 7));
  const [listDate, setListDate] = useState(() => date);
  const [listFilterMode, setListFilterMode] = useState<'month' | 'day'>(() =>
    initialPayFilter === 'all' ? 'day' : 'month'
  );

  useEffect(() => {
    setListDate(date);
    setListMonth(date.slice(0, 7));
  }, [date]);

  const quickQtyRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingId) {
      setInvoiceNo(nextInvoiceNumber(invoices, date));
    }
  }, [invoices.length, date, editingId]);

  const activeSheet = getSheet(state, sheet);
  const groups = useMemo(() => getProductGroups(activeSheet.P), [activeSheet.P]);
  const liveStock = useMemo(() => computeStock(activeSheet), [activeSheet]);
  const [reassigningId, setReassigningId] = useState<string | null>(null);
  const [togglingGpsId, setTogglingGpsId] = useState<string | null>(null);
  const [proofPreview, setProofPreview] = useState<{ src: string; label: string } | null>(null);
  const [settleTarget, setSettleTarget] = useState<DeliveryAssignment | null>(null);
  const [settlingPending, setSettlingPending] = useState(false);
  const [uploadingProofId, setUploadingProofId] = useState<string | null>(null);
  const adminProofTargetRef = useRef<DeliveryAssignment | null>(null);
  const adminProofFileRef = useRef<HTMLInputElement>(null);
  const assignmentByInvoiceId = useMemo(() => {
    const rec: Record<string, DeliveryAssignment> = {};
    for (const a of assignments) {
      rec[a.invoiceId] = a;
    }
    return rec;
  }, [assignments]);
  const reps = useMemo(() => {
    const base = new Set<string>(getAllReps(activeSheet));
    for (const s of staffList) {
      if (s.role === 'salesman' && s.repName?.trim()) {
        base.add(s.repName.trim());
      }
    }
    return Array.from(base).sort((a, b) => a.localeCompare(b));
  }, [activeSheet, staffList]);

  const groupedProducts = useMemo(() => {
    return groups
      .map((g) => ({
        group: g,
        items: activeSheet.P.map((p, idx) => ({ p, idx })).filter(
          ({ p, idx }) => !p.hidden && p.g === g || lines.some((l) => l.productIdx === idx && p.g === g)
        ),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [groups, activeSheet.P, lines]);

  // Quick picker derived selections
  const quickSelectedGroup = useMemo(() => {
    if (quickGroup && groupedProducts.some((sec) => sec.group === quickGroup)) {
      return quickGroup;
    }
    return groupedProducts[0]?.group || '';
  }, [quickGroup, groupedProducts]);

  const quickGroupItems = useMemo(
    () => groupedProducts.find((sec) => sec.group === quickSelectedGroup)?.items || [],
    [groupedProducts, quickSelectedGroup]
  );

  const quickEffectiveIdx = useMemo(() => {
    if (
      quickProductIdx !== '' &&
      quickGroupItems.some(({ idx }) => String(idx) === quickProductIdx)
    ) {
      return quickProductIdx;
    }
    return quickGroupItems[0] ? String(quickGroupItems[0].idx) : '';
  }, [quickProductIdx, quickGroupItems]);

  const quickProduct =
    quickEffectiveIdx !== '' ? activeSheet.P[Number(quickEffectiveIdx)] : null;
  const quickStock =
    quickEffectiveIdx !== '' ? liveStock.find((s) => s.i === Number(quickEffectiveIdx))?.c ?? 0 : 0;
  const quickDefaultPrice =
    quickProduct && Number(quickProduct.p) > 0 ? Number(quickProduct.p) : 0;

  const currentLineForQuick = useMemo(() => {
    if (quickEffectiveIdx === '') return null;
    const pIdx = Number(quickEffectiveIdx);
    return lines.find((l) => l.productIdx === pIdx) || null;
  }, [lines, quickEffectiveIdx]);

  // Load existing client locations from Client Balance ledger once (bounded read)
  useEffect(() => {
    let active = true;
    void fetchClientBalanceLocations().then((rows) => {
      if (active && rows.length > 0) setClientBalLocs(rows);
    });
    return () => {
      active = false;
    };
  }, []);

  // Customer suggestions (saved customers + client balances + past invoices + entry clients)
  const mergedCustomers = useMemo(() => {
    const map = new Map<
      string,
      { name: string; phone: string; vatNo: string; address: string; lat?: number; lng?: number }
    >();
    for (const c of customers) {
      const name = (c.name || '').trim();
      if (!name) continue;
      map.set(name.toLowerCase(), {
        name,
        phone: c.phone || '',
        vatNo: c.vatNo || '',
        address: (c.address || c.area || '').trim(),
        lat: typeof c.lat === 'number' ? c.lat : undefined,
        lng: typeof c.lng === 'number' ? c.lng : undefined,
      });
    }
    for (const row of clientBalLocs) {
      const key = row.name.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { name: row.name, phone: '', vatNo: '', address: row.location });
      } else if (!existing.address && row.location) {
        existing.address = row.location;
      }
    }
    for (const inv of invoices) {
      const name = (inv.customer || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          name,
          phone: inv.customerPhone || '',
          vatNo: inv.customerVatNo || '',
          address: '',
        });
      } else {
        if (!existing.phone && inv.customerPhone) existing.phone = inv.customerPhone;
        if (!existing.vatNo && inv.customerVatNo) existing.vatNo = inv.customerVatNo;
      }
    }
    for (const n of [...getAllClients(state), ...getAllClients(state.shop)]) {
      const name = (n || '').trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { name, phone: '', vatNo: '', address: '' });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [customers, clientBalLocs, invoices, state]);

  const applySavedCustomerDetails = (nameVal: string) => {
    const key = nameVal.trim().toLowerCase();
    const match = key ? mergedCustomers.find((c) => c.name.toLowerCase() === key) : undefined;
    if (!match) {
      // Clear stale auto-filled data when switching away from a matched customer
      if (autoFilledCustKeyRef.current && autoFilledCustKeyRef.current !== key) {
        autoFilledCustKeyRef.current = '';
        setCustomerPhone('');
        setCustomerVatNo('');
        setCustomerLocation('');
        setCustomerLat(undefined);
        setCustomerLng(undefined);
        setLocationAutoFilled(false);
      }
      return;
    }
    autoFilledCustKeyRef.current = key;
    setCustomerPhone(match.phone);
    setCustomerVatNo(match.vatNo);
    setCustomerLocation(match.address);
    setCustomerLat(match.lat);
    setCustomerLng(match.lng);
    setLocationAutoFilled(
      Boolean(match.address || (typeof match.lat === 'number' && typeof match.lng === 'number'))
    );
  };

  // Reactively auto-fill saved location/GPS when customer data finishes loading from cloud
  useEffect(() => {
    const key = customer.trim().toLowerCase();
    if (!key) return;
    const match = mergedCustomers.find((c) => c.name.toLowerCase() === key);
    if (!match) return;
    const hasSavedLoc = Boolean(match.address);
    const hasSavedCoords = typeof match.lat === 'number' && typeof match.lng === 'number';
    if (!hasSavedLoc && !hasSavedCoords && !match.phone && !match.vatNo) return;
    if (autoFilledCustKeyRef.current === key) return;
    autoFilledCustKeyRef.current = key;
    if (!customerPhone && match.phone) setCustomerPhone(match.phone);
    if (!customerVatNo && match.vatNo) setCustomerVatNo(match.vatNo);
    if (!customerLocation && hasSavedLoc) {
      setCustomerLocation(match.address);
      setLocationAutoFilled(true);
    }
    if (customerLat === undefined && customerLng === undefined && hasSavedCoords) {
      setCustomerLat(match.lat);
      setCustomerLng(match.lng);
      setLocationAutoFilled(true);
    }
  }, [customer, mergedCustomers, customerLocation, customerLat, customerLng, customerPhone, customerVatNo]);

  const handleCaptureCustomerGps = async (target: 'form' | 'modal') => {
    if (target === 'form') setLocatingCustomer(true);
    else setLocatingNewCust(true);
    try {
      const coords = await getCurrentCoords(8000);
      const lat = Number(coords.lat.toFixed(6));
      const lng = Number(coords.lng.toFixed(6));
      if (target === 'form') {
        setCustomerLat(lat);
        setCustomerLng(lng);
      } else {
        setNewCustLat(lat);
        setNewCustLng(lng);
      }
      onToast(`GPS pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    } catch {
      onToast('Could not capture GPS. Allow location permission.');
    } finally {
      if (target === 'form') setLocatingCustomer(false);
      else setLocatingNewCust(false);
    }
  };

  const customerSuggestions = useMemo(() => {
    const q = customer.trim().toLowerCase();
    const base = q
      ? mergedCustomers.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            c.address.toLowerCase().includes(q)
        )
      : mergedCustomers;
    return base.filter((c) => c.name.toLowerCase() !== q).slice(0, 8);
  }, [mergedCustomers, customer]);

  // Total qty & Financial calculations
  const totalQty = useMemo(
    () => round2(lines.reduce((s, l) => s + l.qty, 0)),
    [lines]
  );

  const calc = useMemo(() => {
    const totalAmount = round2(lines.reduce((s, l) => s + l.amount, 0));
    const offerNum = Math.max(0, round2(parseFloat(offer || '0')));
    const discIncVatNum = Math.max(0, round2(parseFloat(discountIncVat || '0')));
    const vatPctNum = Math.max(0, Math.min(100, round2(parseFloat(vatPercent || '0'))));
    const roundOffNum = round2(parseFloat(roundOff || '0'));

    const discExVat =
      vatPctNum > 0 ? round2(discIncVatNum / (1 + vatPctNum / 100)) : discIncVatNum;
    const taxable = Math.max(0, round2(totalAmount - offerNum - discExVat));
    const vatAmount = round2((taxable * vatPctNum) / 100);
    const netAmount = round2(taxable + vatAmount);
    const payable = Math.max(0, round2(netAmount + roundOffNum));

    let cashNum = 0;
    let bankNum = 0;
    if (payMode === 'credit') {
      cashNum = 0;
      bankNum = 0;
    } else {
      cashNum =
        cashAmt.trim() !== ''
          ? Math.max(0, round2(parseFloat(cashAmt)))
          : payMode === 'cash'
          ? payable
          : 0;
      bankNum =
        bankAmt.trim() !== ''
          ? Math.max(0, round2(parseFloat(bankAmt)))
          : payMode === 'bank'
          ? payable
          : 0;
    }
    const creditNum = Math.max(0, round2(payable - cashNum - bankNum));
    const tenderedNum = Math.max(0, round2(parseFloat(tenderedCash || '0')));
    const changeNum = tenderedNum > 0 ? Math.max(0, round2(tenderedNum - cashNum)) : 0;

    return {
      totalAmount,
      offerNum,
      discIncVatNum,
      vatPctNum,
      vatAmount,
      netAmount,
      roundOffNum,
      payable,
      cashNum,
      bankNum,
      creditNum,
      tenderedNum,
      changeNum,
    };
  }, [lines, offer, discountIncVat, vatPercent, roundOff, payMode, cashAmt, bankAmt, tenderedCash]);

  // Direct line upsert from Quick Picker (instant sync just like AddEntryView)
  const upsertQuickLine = (
    pIdxStr: string,
    qtyVal: number,
    rateOverride?: number,
    extra?: { barcode?: string; unit?: string; unitFactor?: number }
  ) => {
    if (!pIdxStr) return;
    const pIdx = Number(pIdxStr);
    const prod = activeSheet.P[pIdx];
    if (!prod) return;
    const cleanQty = round2(Math.max(0, qtyVal));

    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.productIdx === pIdx);
      if (cleanQty <= 0) {
        return existingIdx >= 0 ? prev.filter((_, i) => i !== existingIdx) : prev;
      }
      const rate =
        rateOverride !== undefined
          ? Math.max(0, round2(rateOverride))
          : existingIdx >= 0
          ? prev[existingIdx].rate
          : Number(prod.p) > 0
          ? round2(Number(prod.p))
          : 0;
      const unit = extra?.unit ?? (existingIdx >= 0 ? prev[existingIdx].unit : quickUnit || 'Carton');
      const unitFactor =
        extra?.unitFactor ?? (existingIdx >= 0 ? prev[existingIdx].unitFactor : quickUnitFactor || 1);
      const barcode =
        extra?.barcode !== undefined
          ? extra.barcode.trim()
          : existingIdx >= 0
          ? prev[existingIdx].barcode || ''
          : quickBarcode.trim();

      const nextLine: BillingLineItem = {
        productIdx: pIdx,
        name: productName(activeSheet.P, pIdx),
        qty: cleanQty,
        rate,
        amount: round2(cleanQty * rate),
        unit,
        unitFactor,
        ...(barcode ? { barcode } : {}),
      };

      if (existingIdx >= 0) {
        return prev.map((l, i) => (i === existingIdx ? nextLine : l));
      }
      return [...prev, nextLine];
    });
  };

  const handleSelectQuickBrand = (group: string) => {
    setQuickGroup(group);
    const first = groupedProducts.find((sec) => sec.group === group)?.items[0];
    const nextKey = first ? String(first.idx) : '';
    setQuickProductIdx(nextKey);
    const existing = first ? lines.find((l) => l.productIdx === first.idx) : null;
    setQuickQty(existing ? String(existing.qty) : '');
    setQuickRate(
      existing ? String(existing.rate) : first?.p.p && first.p.p > 0 ? String(first.p.p) : ''
    );
    setQuickBarcode(existing?.barcode || '');
    setQuickUnit(existing?.unit || 'Carton');
    setQuickUnitFactor(existing?.unitFactor || 1);
  };

  const handleSelectQuickSize = (prodKey: string) => {
    setQuickProductIdx(prodKey);
    const pIdx = Number(prodKey);
    const prod = activeSheet.P[pIdx];
    const existing = lines.find((l) => l.productIdx === pIdx);
    setQuickQty(existing ? String(existing.qty) : '');
    setQuickRate(
      existing ? String(existing.rate) : prod?.p && prod.p > 0 ? String(prod.p) : ''
    );
    setQuickBarcode(existing?.barcode || '');
    setQuickUnit(existing?.unit || 'Carton');
    setQuickUnitFactor(existing?.unitFactor || 1);
  };

  const handleQuickQtyChange = (raw: string) => {
    const clean = sanitizeDecimalInput(raw);
    setQuickQty(clean);
    if (!quickEffectiveIdx) return;
    if (clean.trim() === '') {
      upsertQuickLine(quickEffectiveIdx, 0);
      return;
    }
    const parsed = parseFloat(clean);
    if (Number.isFinite(parsed) && parsed >= 0) {
      const rateNum =
        quickRate.trim() !== '' ? parseFloat(quickRate) || 0 : quickDefaultPrice;
      upsertQuickLine(quickEffectiveIdx, parsed, rateNum);
    }
  };

  const bumpQuickQty = (delta: number) => {
    if (!quickEffectiveIdx) return;
    const current = currentLineForQuick?.qty ?? (parseFloat(quickQty) || 0);
    const next = Math.max(0, round2(current + delta));
    setQuickQty(next > 0 ? String(next) : '');
    const rateNum = quickRate.trim() !== '' ? parseFloat(quickRate) || 0 : quickDefaultPrice;
    upsertQuickLine(quickEffectiveIdx, next, rateNum);
  };

  const handleQuickRateChange = (raw: string) => {
    const clean = sanitizeDecimalInput(raw);
    setQuickRate(clean);
    if (!quickEffectiveIdx || !currentLineForQuick) return;
    const rateNum = clean.trim() === '' ? 0 : parseFloat(clean) || 0;
    upsertQuickLine(quickEffectiveIdx, currentLineForQuick.qty, rateNum);
  };

  const handleQuickNextItem = () => {
    if (!quickEffectiveIdx) return;
    const idxInGroup = quickGroupItems.findIndex(
      ({ idx }) => String(idx) === quickEffectiveIdx
    );
    const nextCandidate =
      quickGroupItems
        .slice(idxInGroup + 1)
        .find(({ idx }) => !lines.some((l) => l.productIdx === idx)) ||
      quickGroupItems.find(({ idx }) => !lines.some((l) => l.productIdx === idx));
    if (nextCandidate) {
      handleSelectQuickSize(String(nextCandidate.idx));
    } else {
      setQuickQty('');
    }
    requestAnimationFrame(() => quickQtyRef.current?.focus());
  };

  // Real Alt+A shortcut (advances / adds active item just like ERP Billing!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (viewMode !== 'form') return;
      if (e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        if (itemViewMode === 'quick') {
          if (quickEffectiveIdx && !currentLineForQuick) {
            bumpQuickQty(1);
          } else {
            handleQuickNextItem();
          }
        } else {
          handleAddTableRow();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Table mode handlers
  const handleAddTableRow = () => {
    const firstUnused = activeSheet.P.map((p, idx) => ({ p, idx })).find(
      ({ p, idx }) => !p.hidden && !lines.some((l) => l.productIdx === idx)
    );
    if (!firstUnused) {
      onToast('All catalog items are already added');
      return;
    }
    const rate = Number(firstUnused.p.p) > 0 ? round2(Number(firstUnused.p.p)) : 0;
    setLines((prev) => [
      ...prev,
      {
        productIdx: firstUnused.idx,
        name: productName(activeSheet.P, firstUnused.idx),
        qty: 1,
        rate,
        amount: rate,
        unit: 'Carton',
        unitFactor: 1,
      },
    ]);
  };

  const handleUpdateLine = (lineIndex: number, patch: Partial<BillingLineItem>) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== lineIndex) return l;
        const nextProductIdx = patch.productIdx ?? l.productIdx;
        const prod = activeSheet.P[nextProductIdx];
        const nextName =
          patch.productIdx !== undefined ? productName(activeSheet.P, nextProductIdx) : l.name;
        const nextQty =
          patch.qty !== undefined ? Math.max(0.01, round2(patch.qty)) : l.qty;
        const nextRate =
          patch.rate !== undefined
            ? Math.max(0, round2(patch.rate))
            : patch.productIdx !== undefined && prod?.p && prod.p > 0
            ? round2(prod.p)
            : l.rate;
        return {
          ...l,
          ...patch,
          productIdx: nextProductIdx,
          name: nextName,
          qty: nextQty,
          rate: nextRate,
          amount: round2(nextQty * nextRate),
        };
      })
    );
  };

  const handleRemoveLine = (lineIndex: number) => {
    const removed = lines[lineIndex];
    setLines((prev) => prev.filter((_, i) => i !== lineIndex));
    if (removed && String(removed.productIdx) === quickEffectiveIdx) {
      setQuickQty('');
    }
  };

  const handleSelectPayMode = (mode: PayMode) => {
    setPayMode(mode);
    if (mode === 'cash') {
      setCashAmt(calc.payable > 0 ? calc.payable.toFixed(2) : '');
      setBankAmt('0');
    } else if (mode === 'bank') {
      setCashAmt('0');
      setBankAmt(calc.payable > 0 ? calc.payable.toFixed(2) : '');
    } else {
      setCashAmt('0');
      setBankAmt('0');
    }
  };

  const handleSheetSwitch = (next: SheetId) => {
    if (next === sheet) return;
    setSheet(next);
    setLines([]);
    setQuickGroup('');
    setQuickProductIdx('');
    setQuickQty('');
    setQuickRate('');
    setQuickBarcode('');
  };

  const resetForm = () => {
    setEditingId(null);
    setEditingPrevSheet(undefined);
    setEditingEntryId(undefined);
    setInvoiceNo(nextInvoiceNumber(invoices, date));
    setCustomer('');
    setCustomerPhone('');
    setCustomerVatNo('');
    setCustomerLocation('');
    setCustomerLat(undefined);
    setCustomerLng(undefined);
    setLocationAutoFilled(false);
    autoFilledCustKeyRef.current = '';
    setReference('');
    setBankDetails('');
    setCustomBankMode(false);
    setOurRefNo('');
    setPoRefNo('');
    setPoDate('');
    setDeliveryNoteNo('');
    setDeliveryNoteDate('');
    setNotes('');
    setLines([]);
    setQuickQty('');
    setQuickRate('');
    setQuickBarcode('');
    setQuickUnit('Carton');
    setQuickUnitFactor(1);
    setOffer('0');
    setDiscountIncVat('0');
    setVatPercent('15');
    setRoundOff('0');
    setPayMode('cash');
    setCashAmt('');
    setBankAmt('');
    setTenderedCash('');
  };

  const handleLoadInvoiceForEdit = (inv: BillingInvoice) => {
    setEditingId(inv.id || null);
    setEditingPrevSheet(inv.sheet);
    setEditingEntryId(inv.entryId);
    setInvoiceNo(inv.invoiceNo);
    onDateChange(inv.d);
    setCompany(inv.company || DEFAULT_COMPANIES[0]);
    setSheet(inv.sheet);
    setRep(inv.rep || '');
    setCustomer(inv.customer || '');
    setCustomerPhone(inv.customerPhone || '');
    setCustomerVatNo(inv.customerVatNo || '');
    const savedCust = mergedCustomers.find(
      (c) => c.name.toLowerCase() === (inv.customer || '').trim().toLowerCase()
    );
    setCustomerLocation(savedCust?.address || '');
    setCustomerLat(savedCust?.lat);
    setCustomerLng(savedCust?.lng);
    setReference(inv.reference || '');
    setBankDetails(inv.bankDetails || '');
    setCustomBankMode(Boolean(inv.bankDetails && !DEFAULT_BANKS.includes(inv.bankDetails)));
    setOurRefNo(inv.ourRefNo || '');
    setPoRefNo(inv.poRefNo || '');
    setPoDate(inv.poDate || '');
    setDeliveryNoteNo(inv.deliveryNoteNo || '');
    setDeliveryNoteDate(inv.deliveryNoteDate || '');
    setShowRefsDrawer(Boolean(inv.poRefNo || inv.deliveryNoteNo || inv.reference));
    setLines(inv.items || []);
    setOffer(String(inv.offer || 0));
    setDiscountIncVat(String(inv.discountIncVat || 0));
    setVatPercent(String(inv.vatPercent ?? 15));
    setRoundOff(String(inv.roundOff || 0));
    const derivedMode: PayMode =
      inv.cashAmt <= 0 && inv.bankAmt <= 0
        ? 'credit'
        : inv.bankAmt > inv.cashAmt
        ? 'bank'
        : 'cash';
    setPayMode(derivedMode);
    setCashAmt(String(inv.cashAmt || 0));
    setBankAmt(String(inv.bankAmt || 0));
    setTenderedCash(inv.tenderedCash > 0 ? String(inv.tenderedCash) : '');
    setNotes(inv.notes || '');
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (openPrintAfter = false) => {
    if (lines.length === 0) {
      onToast('Add at least one item to save invoice');
      quickQtyRef.current?.focus();
      return;
    }
    if (!customer.trim()) {
      onToast('Select or enter a Customer name');
      document.getElementById('bill-customer')?.focus();
      return;
    }
    setSaving(true);
    const payload: Omit<BillingInvoice, 'id' | 'createdAtMs'> = {
      invoiceNo: invoiceNo.trim() || nextInvoiceNumber(invoices, date),
      d: date,
      company,
      sheet,
      customer: customer.trim(),
      customerPhone: customerPhone.trim(),
      customerVatNo: customerVatNo.trim(),
      rep: rep.trim(),
      reference: reference.trim(),
      bankDetails: bankDetails.trim(),
      ourRefNo: ourRefNo.trim() || invoiceNo.trim(),
      poRefNo: poRefNo.trim(),
      poDate,
      deliveryNoteNo: deliveryNoteNo.trim(),
      deliveryNoteDate,
      items: lines,
      totalAmount: calc.totalAmount,
      offer: calc.offerNum,
      discountIncVat: calc.discIncVatNum,
      vatPercent: calc.vatPctNum,
      vatAmount: calc.vatAmount,
      netAmount: calc.netAmount,
      roundOff: calc.roundOffNum,
      payable: calc.payable,
      cashAmt: calc.cashNum,
      bankAmt: calc.bankNum,
      creditAmt: calc.creditNum,
      tenderedCash: calc.tenderedNum,
      changeAmt: calc.changeNum,
      notes: notes.trim(),
      entryId: editingEntryId || '',
    };
    try {
      const locInfo =
        customerLocation.trim() ||
        (typeof customerLat === 'number' && typeof customerLng === 'number')
          ? {
              address: customerLocation.trim(),
              ...(typeof customerLat === 'number' && typeof customerLng === 'number'
                ? { lat: customerLat, lng: customerLng }
                : {}),
            }
          : undefined;
      const saved = await onSaveInvoice(payload, {
        ...(editingId
          ? { existingId: editingId, prevSheet: editingPrevSheet, existingEntryId: editingEntryId }
          : {}),
        ...(locInfo ? { customerLocation: locInfo } : {}),
      });
      if (saved) {
        if (openPrintAfter) {
          setPrintInvoice({ ...payload, id: saved.id, entryId: saved.entryId });
        }
        resetForm();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNewCustomer = async () => {
    if (!newCustName.trim()) {
      onToast('Enter customer name');
      return;
    }
    const created = await onAddCustomer({
      name: newCustName.trim(),
      phone: newCustPhone.trim(),
      vatNo: newCustVat.trim(),
      address: newCustAddr.trim(),
      ...(typeof newCustLat === 'number' && typeof newCustLng === 'number'
        ? { lat: newCustLat, lng: newCustLng }
        : {}),
    });
    if (created) {
      setCustomer(created.name);
      setCustomerPhone(created.phone);
      setCustomerVatNo(created.vatNo);
      setCustomerLocation(created.address || created.area || '');
      setCustomerLat(created.lat);
      setCustomerLng(created.lng);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustVat('');
      setNewCustAddr('');
      setNewCustLat(undefined);
      setNewCustLng(undefined);
      setCustModalOpen(false);
    }
  };

  const handleSaveNewItem = () => {
    if (!newItemGroup.trim() || !newItemSize.trim()) {
      onToast('Enter brand/group and size');
      return;
    }
    const price = Math.max(0, round2(parseFloat(newItemPrice || '0')));
    const opening = Math.max(0, parseFloat(newItemOpening || '0') || 0);
    onAddProduct(
      sheet,
      { g: newItemGroup.trim().toUpperCase(), s: newItemSize.trim(), o: opening, p: price },
      { warehouse: sheet === 'warehouse' ? opening : 0, shop: sheet === 'shop' ? opening : 0 }
    );
    setNewItemGroup('');
    setNewItemSize('');
    setNewItemPrice('');
    setNewItemOpening('0');
    setItemModalOpen(false);
    onToast('Item added to catalog');
  };

  const shareInvoice = async (inv: BillingInvoice) => {
    const itemLines = inv.items
      .map(
        (l, idx) =>
          `${idx + 1}. ${l.name} — ${fmt(l.qty)} ${l.unit || ''} × ${l.rate.toFixed(2)} = ${l.amount.toFixed(2)}`
      )
      .join('\n');
    const text = [
      `*${inv.company}*`,
      `Tax Invoice: ${inv.invoiceNo}`,
      `Date: ${inv.d} | Source: ${inv.sheet === 'shop' ? 'Shop' : 'Warehouse'}`,
      `Customer: ${inv.customer}${inv.customerVatNo ? ` (VAT: ${inv.customerVatNo})` : ''}`,
      inv.rep ? `Salesman: ${inv.rep}` : '',
      inv.poRefNo ? `P.O Ref: ${inv.poRefNo} ${inv.poDate || ''}` : '',
      inv.deliveryNoteNo ? `DN No: ${inv.deliveryNoteNo} ${inv.deliveryNoteDate || ''}` : '',
      '────────────────────',
      itemLines,
      '────────────────────',
      `Total: ${fmtSAR(inv.totalAmount)}`,
      inv.offer > 0 ? `Offer: -${fmtSAR(inv.offer)}` : '',
      inv.discountIncVat > 0 ? `Discount (Inc VAT): -${fmtSAR(inv.discountIncVat)}` : '',
      `VAT (${inv.vatPercent}%): ${fmtSAR(inv.vatAmount)}`,
      `*Payable: ${fmtSAR(inv.payable)}*`,
      `Cash: ${fmtSAR(inv.cashAmt)} | Bank: ${fmtSAR(inv.bankAmt)} | Credit: ${fmtSAR(inv.creditAmt)}`,
      inv.bankDetails ? `Bank: ${inv.bankDetails}` : '',
      inv.notes ? `Note: ${inv.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: inv.invoiceNo, text });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast('Invoice summary copied');
    } catch {
      onToast('Unable to share invoice');
    }
  };

  // List view filtering: completed salesman-assigned bills STAY in 'to_approve'
  // (whether saved as Paid or Pending) until Admin explicitly approves them.
  const getInvoicePayBucket = (
    inv: BillingInvoice
  ): 'to_approve' | 'to_deliver' | 'cash_pending' | 'paid' => {
    const a = inv.id ? assignmentByInvoiceId[inv.id] : undefined;
    if (a) {
      if (a.status !== 'completed') return 'to_deliver';
      if (!a.adminApproved) return 'to_approve';
      return isDeliveryFullyPaid(a) ? 'paid' : 'cash_pending';
    }
    const total = Math.max(0, Number(inv.payable) || 0);
    const received = Math.max(0, Number(inv.cashAmt) || 0) + Math.max(0, Number(inv.bankAmt) || 0);
    if (inv.creditAmt > 0.01 || (total > 0.01 && received < total - 0.01)) {
      return 'cash_pending';
    }
    return 'paid';
  };

  const monthSearchedInvoices = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (listFilterMode === 'day') {
        if (listDate && inv.d !== listDate) return false;
      } else {
        if (listMonth && !(inv.d || '').startsWith(listMonth)) return false;
      }
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.customer.toLowerCase().includes(q) ||
        inv.rep.toLowerCase().includes(q) ||
        (inv.poRefNo || '').toLowerCase().includes(q) ||
        (inv.ourRefNo || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, listFilterMode, listDate, listMonth, listSearch]);

  const activePeriodInvoiceCount = useMemo(() => {
    if (viewMode === 'list' && listFilterMode === 'month') {
      return invoices.filter((inv) => !listMonth || (inv.d || '').startsWith(listMonth)).length;
    }
    const targetDay = viewMode === 'list' ? listDate : date;
    return invoices.filter((inv) => inv.d === targetDay).length;
  }, [invoices, viewMode, listFilterMode, listDate, listMonth, date]);

  const listBucketCounts = useMemo(() => {
    let toApprove = 0;
    let toDeliver = 0;
    let cashPending = 0;
    let paid = 0;
    for (const inv of monthSearchedInvoices) {
      const b = getInvoicePayBucket(inv);
      if (b === 'to_approve') toApprove++;
      else if (b === 'to_deliver') toDeliver++;
      else if (b === 'cash_pending') cashPending++;
      else paid++;
    }
    return { all: monthSearchedInvoices.length, toApprove, toDeliver, cashPending, paid };
  }, [monthSearchedInvoices, assignmentByInvoiceId]);

  const filteredInvoices = useMemo(() => {
    if (listPayFilter === 'all') return monthSearchedInvoices;
    return monthSearchedInvoices.filter((inv) => getInvoicePayBucket(inv) === listPayFilter);
  }, [monthSearchedInvoices, listPayFilter, assignmentByInvoiceId]);

  const listTotals = useMemo(
    () =>
      filteredInvoices.reduce(
        (acc, inv) => {
          acc.count += 1;
          acc.payable += inv.payable;
          acc.cash += inv.cashAmt;
          acc.bank += inv.bankAmt;
          acc.credit += inv.creditAmt;
          acc.vat += inv.vatAmount;
          return acc;
        },
        { count: 0, payable: 0, cash: 0, bank: 0, credit: 0, vat: 0 }
      ),
    [filteredInvoices]
  );

  const invoiceDates = useMemo(
    () => new Set(invoices.map((inv) => inv.d).filter(Boolean)),
    [invoices]
  );

  const invoiceMonths = useMemo(
    () => new Set(invoices.map((inv) => (inv.d || '').slice(0, 7)).filter(Boolean)),
    [invoices]
  );

  const periodLabel = useMemo(() => {
    if (listFilterMode === 'day') {
      const dt = new Date(`${listDate}T12:00:00`);
      return Number.isNaN(dt.getTime())
        ? listDate
        : dt.toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          });
    }
    const [y, m] = listMonth.split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [listFilterMode, listDate, listMonth]);

  const quickQtyDisplay =
    quickEffectiveIdx && quickQty !== ''
      ? quickQty
      : currentLineForQuick
      ? String(currentLineForQuick.qty)
      : '';

  const quickRateDisplay =
    quickEffectiveIdx && quickRate !== ''
      ? quickRate
      : currentLineForQuick
      ? String(currentLineForQuick.rate)
      : quickDefaultPrice > 0
      ? String(quickDefaultPrice)
      : '';

  const refCount = [poRefNo, deliveryNoteNo, reference, bankDetails].filter(Boolean).length;

  return (
    <div className="w-full space-y-4 pb-24 md:pb-8">
      {/* Compact 2-Row Header */}
      <div className="space-y-2.5">
        {/* Row 1: WH/Shop toggle + New/Invoices toggle on one crisp underline rail */}
        <div className="flex items-end justify-between gap-4 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]">
          {!editingId && viewMode === 'form' ? (
            <div
              role="tablist"
              aria-label="Sheet selector"
              className="flex items-center gap-4 shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={sheet === 'warehouse'}
                onClick={() => handleSheetSwitch('warehouse')}
                className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  sheet === 'warehouse'
                    ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                }`}
              >
                <Warehouse className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">WH</span>
                <span className="hidden sm:inline">{t('warehouse')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sheet === 'shop'}
                onClick={() => handleSheetSwitch('shop')}
                className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  sheet === 'shop'
                    ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                }`}
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span>{t('shop')}</span>
              </button>
            </div>
          ) : editingId ? (
            <div className="pb-2 flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-num font-bold text-[#141A17] dark:text-[#c8ff4d] truncate">
                {invoiceNo}
              </span>
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[28px] px-2 rounded-lg bg-transparent text-slate-500 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-white/10 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <p className="pb-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
              {sheet === 'shop' ? 'Shop' : 'WH'} · {activePeriodInvoiceCount} {t('invoices')}
            </p>
          )}

          <div
            className="flex items-center gap-4 shrink-0"
            role="tablist"
            aria-label="Billing view"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'form'}
              onClick={() => setViewMode('form')}
              className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'form'
                  ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
              }`}
            >
              <span className="sm:hidden">New</span>
              <span className="hidden sm:inline">{t('new_invoice')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                viewMode === 'list'
                  ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
              }`}
            >
              <span>{t('invoices')}</span>
              <span className="font-num text-[12px] opacity-75">{activePeriodInvoiceCount}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Unified Pill Calendar Bar + exact same Date | Month popup on both tabs */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {viewMode === 'form' ? (
            <DatePickerBar
              date={date}
              onChange={(d) => d && onDateChange(d)}
              ariaLabel="Invoice date"
              activeDates={invoiceDates}
              activeMonths={invoiceMonths}
              compact
              className="flex-1 min-w-0"
            />
          ) : listFilterMode === 'day' ? (
            <DatePickerBar
              date={listDate}
              onChange={(d) => {
                setListDate(d);
                setListMonth(d.slice(0, 7));
                onDateChange(d);
              }}
              onSelectMonth={(m) => {
                setListMonth(m);
                setListFilterMode('month');
              }}
              ariaLabel="Filter invoices by date or month"
              activeDates={invoiceDates}
              activeMonths={invoiceMonths}
              compact
              className="flex-1 min-w-0"
            />
          ) : (
            <MonthPickerBar
              month={listMonth}
              onChange={setListMonth}
              onSelectDate={(d) => {
                setListDate(d);
                setListMonth(d.slice(0, 7));
                setListFilterMode('day');
              }}
              ariaLabel="Filter invoices by month or date"
              activeDates={invoiceDates}
              activeMonths={invoiceMonths}
              compact
              className="flex-1 min-w-0"
            />
          )}

          {onOpenLiveMap && (
            <button
              type="button"
              onClick={onOpenLiveMap}
              title={t('live_map')}
              aria-label={t('live_map')}
              className="w-10 h-10 sm:w-auto sm:h-10 sm:px-3 rounded-full bg-transparent sm:bg-white sm:dark:bg-[#141A17] sm:border sm:border-[#cfddd6] sm:dark:border-[#26322c] text-[#0e7562] dark:text-[#2de2c4] hover:bg-[#eef4f1] dark:hover:bg-white/10 active:scale-95 flex items-center justify-center gap-1.5 text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer"
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline text-[#141A17] dark:text-slate-200">
                {t('live_map')}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAddEntry}
            title={t('add_entry')}
            aria-label={t('add_entry')}
            className="w-10 h-10 sm:w-auto sm:h-10 sm:px-3.5 rounded-full bg-[#c8ff4d] hover:bg-[#b8f037] active:scale-95 text-[#0a0c0a] flex items-center justify-center gap-1.5 text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer"
          >
            <Package className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{t('add_entry')}</span>
          </button>
        </div>
      </div>

      {viewMode === 'form' ? (
        <>
          {/* Section 1: Invoice Details (Same calm white rounded-2xl rhythm as AddEntryView) */}
          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3.5">
            {/* Company & Invoice No top strip */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Company
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full min-h-[44px] ps-9 pe-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-bold text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
                  >
                    {DEFAULT_COMPANIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Invoice / Our Ref No
                </label>
                <input
                  type="text"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-bold text-[#0e7562] dark:text-[#c8ff4d] focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
                />
              </div>
            </div>

            {/* 2-col row: Sales Rep | Customer (Date moved into top single-row action bar) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

              <div>
                <label
                  htmlFor="bill-rep"
                  className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  {sheet === 'shop' ? 'Sales Person' : 'Sales Rep'}
                </label>
                {customRepMode ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      id="bill-rep"
                      type="text"
                      value={rep}
                      onChange={(e) => setRep(e.target.value)}
                      placeholder="Type new name"
                      className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
                    />
                    <button
                      type="button"
                      onClick={() => setCustomRepMode(false)}
                      className="min-h-[44px] px-3 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-[#eef4f1] dark:bg-[#1c2420] text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      List
                    </button>
                  </div>
                ) : (
                  <select
                    id="bill-rep"
                    value={reps.includes(rep) ? rep : rep ? '__custom__' : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__new__') {
                        setRep('');
                        setCustomRepMode(true);
                        return;
                      }
                      if (val === '__custom__') return;
                      setRep(val);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-medium text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
                  >
                    <option value="">Direct / Admin</option>
                    {reps.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                    {rep && !reps.includes(rep) && <option value="__custom__">{rep}</option>}
                    <option value="__new__">+ Type new name...</option>
                  </select>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="bill-customer"
                    className="text-xs font-semibold text-slate-500 dark:text-slate-400"
                  >
                    Customer *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (customer.trim() && !newCustName.trim()) {
                        setNewCustName(customer.trim());
                      }
                      if (customerLocation.trim() && !newCustAddr.trim()) {
                        setNewCustAddr(customerLocation.trim());
                      }
                      if (typeof customerLat === 'number' && typeof customerLng === 'number') {
                        setNewCustLat(customerLat);
                        setNewCustLng(customerLng);
                      }
                      setCustModalOpen(true);
                    }}
                    className="text-[11px] font-bold text-[#0e7562] dark:text-[#2de2c4] hover:underline flex items-center gap-0.5"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>Add New</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="bill-customer"
                    type="text"
                    value={customer}
                    onFocus={() => setCustomerFocused(true)}
                    onBlur={() => setTimeout(() => setCustomerFocused(false), 160)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomer(val);
                      applySavedCustomerDetails(val);
                    }}
                    placeholder="Select or type customer"
                    className="w-full min-h-[44px] px-3 pe-9 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-medium text-[#141A17] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
                  />
                  {customer && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomer('');
                        setCustomerPhone('');
                        setCustomerVatNo('');
                        setCustomerLocation('');
                        setCustomerLat(undefined);
                        setCustomerLng(undefined);
                        setLocationAutoFilled(false);
                        autoFilledCustKeyRef.current = '';
                      }}
                      aria-label="Clear customer"
                      className="absolute end-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Customer quick-pick chips (with saved location preview) */}
            {customerFocused && customerSuggestions.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                {customerSuggestions.map((c) => {
                  const hasCoords = typeof c.lat === 'number' && typeof c.lng === 'number';
                  const hasLoc = Boolean(c.address || hasCoords);
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        autoFilledCustKeyRef.current = c.name.trim().toLowerCase();
                        setCustomer(c.name);
                        setCustomerPhone(c.phone);
                        setCustomerVatNo(c.vatNo);
                        setCustomerLocation(c.address);
                        setCustomerLat(c.lat);
                        setCustomerLng(c.lng);
                        setLocationAutoFilled(hasLoc);
                        setCustomerFocused(false);
                      }}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-[#cfddd6] dark:hover:bg-[#26332d] inline-flex items-center gap-1 max-w-full"
                    >
                      <span className="truncate">{c.name}</span>
                      {hasLoc && (
                        <MapPin className="w-3 h-3 text-[#0e7562] dark:text-[#2de2c4] shrink-0" />
                      )}
                      {c.address && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[110px]">
                          {c.address}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Auto-saved Customer Location & GPS Pin */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#2de2c4] pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  id="bill-location"
                  type="text"
                  maxLength={200}
                  value={customerLocation}
                  onChange={(e) => {
                    setCustomerLocation(e.target.value);
                    setLocationAutoFilled(false);
                  }}
                  placeholder="Customer location / area (auto-saves)"
                  className={`w-full min-h-[40px] ps-8 py-1.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border text-xs font-medium text-[#141A17] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328] ${
                    locationAutoFilled && customerLocation ? 'pe-16' : 'pe-8'
                  } ${
                    locationAutoFilled
                      ? 'border-[#0e7562]/40 dark:border-[#2de2c4]/40'
                      : 'border-[#cfddd6] dark:border-[#314139]'
                  }`}
                />
                {locationAutoFilled && customerLocation && (
                  <span className="pointer-events-none absolute end-8 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-wide text-[#0e7562] dark:text-[#2de2c4]">
                    Auto
                  </span>
                )}
                {customerLocation && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerLocation('');
                      setLocationAutoFilled(false);
                    }}
                    aria-label="Clear location"
                    className="absolute end-1 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={locatingCustomer}
                onClick={() => void handleCaptureCustomerGps('form')}
                aria-label="Pin current GPS location"
                title={
                  typeof customerLat === 'number' && typeof customerLng === 'number'
                    ? `GPS pinned: ${customerLat.toFixed(4)}, ${customerLng.toFixed(4)}`
                    : 'Pin current GPS location'
                }
                className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60 ${
                  typeof customerLat === 'number' && typeof customerLng === 'number'
                    ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                    : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-[#0e7562] dark:text-[#2de2c4] hover:bg-[#e2ece7] dark:hover:bg-[#26332d]'
                }`}
              >
                <MapPin className={`w-3.5 h-3.5 ${locatingCustomer ? 'animate-pulse' : ''}`} />
                <span>
                  {locatingCustomer
                    ? 'GPS…'
                    : typeof customerLat === 'number' && typeof customerLng === 'number'
                    ? 'GPS Saved'
                    : 'GPS'}
                </span>
              </button>
              {((typeof customerLat === 'number' && typeof customerLng === 'number') ||
                customerLocation.trim()) && (
                <a
                  href={
                    typeof customerLat === 'number' && typeof customerLng === 'number'
                      ? `https://www.google.com/maps/dir/?api=1&destination=${customerLat},${customerLng}`
                      : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                          [customer.trim(), customerLocation.trim()].filter(Boolean).join(', ')
                        )}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open customer location in Google Maps"
                  title="Open in Google Maps"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#0e7562] dark:text-[#2de2c4] hover:bg-[#dff6ee] dark:hover:bg-[#162c22] shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            {/* Collapsible Bank / Reference / PO / Delivery Note Drawer */}
            <div className="pt-2 border-t border-[#e2ece7] dark:border-[#26322c]">
              <button
                type="button"
                onClick={() => setShowRefsDrawer((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 py-1"
              >
                <span className="flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#2de2c4]" />
                  <span>Bank, Reference, P.O &amp; Delivery Note</span>
                  {refCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d] font-num text-[10px] font-bold">
                      {refCount}
                    </span>
                  )}
                </span>
                {showRefsDrawer ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showRefsDrawer && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Bank Details
                      </label>
                      <button
                        type="button"
                        onClick={() => setCustomBankMode((v) => !v)}
                        className="text-[11px] font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline"
                      >
                        {customBankMode ? 'List' : 'Custom'}
                      </button>
                    </div>
                    {customBankMode ? (
                      <input
                        type="text"
                        value={bankDetails}
                        onChange={(e) => setBankDetails(e.target.value)}
                        placeholder="Bank / IBAN note"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                      />
                    ) : (
                      <div className="relative">
                        <Landmark className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={bankDetails}
                          onChange={(e) => setBankDetails(e.target.value)}
                          className="w-full min-h-[42px] ps-9 pe-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                        >
                          <option value="">Select Bank</option>
                          {DEFAULT_BANKS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Reference
                    </label>
                    <input
                      type="text"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="Reference"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Our Ref No
                    </label>
                    <input
                      type="text"
                      value={ourRefNo}
                      onChange={(e) => setOurRefNo(e.target.value)}
                      placeholder={invoiceNo}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      P.O Ref.No
                    </label>
                    <input
                      type="text"
                      value={poRefNo}
                      onChange={(e) => setPoRefNo(e.target.value)}
                      placeholder="P.O Ref"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      P.O Date
                    </label>
                    <DateInputField
                      value={poDate}
                      onChange={setPoDate}
                      placeholder="Optional"
                      ariaLabel="P.O Date"
                      allowClear
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        DN No
                      </label>
                      <input
                        type="text"
                        value={deliveryNoteNo}
                        onChange={(e) => setDeliveryNoteNo(e.target.value)}
                        placeholder="DN"
                        className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        DN Date
                      </label>
                      <DateInputField
                        compact
                        value={deliveryNoteDate}
                        onChange={setDeliveryNoteDate}
                        placeholder="Optional"
                        ariaLabel="DN Date"
                        allowClear
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 2: Items (EXACT AddEntryView Quick Brand/Size Picker + Table Mode!) */}
          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#e2ece7] dark:border-[#26322c] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#141A17] dark:text-white flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d]" />
                  <span>Items</span>
                  <span className="ms-1 text-xs font-num font-semibold text-slate-500 dark:text-slate-400">
                    ({lines.length} · {fmt(totalQty)} qty)
                  </span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {itemViewMode === 'quick'
                    ? 'Tap brand & size, tap qty — auto-adds to invoice (Alt+A)'
                    : 'Classic invoice rows for keyboard entry'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(true)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>

                <div
                  className="flex items-center gap-4 shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
                  role="tablist"
                  aria-label="Item entry mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={itemViewMode === 'quick'}
                    onClick={() => setItemViewMode('quick')}
                    className={`pb-1.5 pt-0.5 text-[12px] border-b-2 bg-transparent flex items-center gap-1 transition-colors cursor-pointer ${
                      itemViewMode === 'quick'
                        ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                        : 'border-transparent text-slate-500 dark:text-slate-400 font-medium'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Quick</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={itemViewMode === 'table'}
                    onClick={() => setItemViewMode('table')}
                    className={`pb-1.5 pt-0.5 text-[12px] border-b-2 bg-transparent flex items-center gap-1 transition-colors cursor-pointer ${
                      itemViewMode === 'table'
                        ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                        : 'border-transparent text-slate-500 dark:text-slate-400 font-medium'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Table</span>
                  </button>
                </div>
              </div>
            </div>

            {itemViewMode === 'quick' ? (
              <div className="p-4 space-y-4">
                {/* 1. Brand Chips */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Brand &amp; Size *
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowUnitConvert((v) => !v)}
                      className="text-[11px] font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Convert Unit ({quickUnit})</span>
                    </button>
                  </div>

                  {showUnitConvert && (
                    <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139]">
                      {UNIT_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setQuickUnit(preset.label);
                            setQuickUnitFactor(preset.factor);
                            if (quickEffectiveIdx && currentLineForQuick) {
                              upsertQuickLine(
                                quickEffectiveIdx,
                                currentLineForQuick.qty,
                                currentLineForQuick.rate,
                                { unit: preset.label, unitFactor: preset.factor }
                              );
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                            quickUnit === preset.label
                              ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                              : 'bg-white dark:bg-[#0d110f] text-slate-700 dark:text-slate-300 border border-[#cfddd6] dark:border-[#314139]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {groupedProducts.map(({ group, items }) => {
                      const active = quickSelectedGroup === group;
                      const brandCount = items.filter(({ idx }) =>
                        lines.some((l) => l.productIdx === idx)
                      ).length;
                      return (
                        <button
                          key={group}
                          type="button"
                          onClick={() => handleSelectQuickBrand(group)}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
                            active
                              ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a] shadow-xs'
                              : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300 hover:border-[#c8ff4d]/60'
                          }`}
                        >
                          <span>{group}</span>
                          {brandCount > 0 && (
                            <span
                              className={`px-1.5 rounded-md font-num text-[10px] ${
                                active
                                  ? 'bg-[#0a0c0a] text-[#c8ff4d]'
                                  : 'bg-[#0e7562] text-white dark:bg-[#c8ff4d] dark:text-[#0a0c0a]'
                              }`}
                            >
                              {brandCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* 2. Size Chips */}
                  {quickGroupItems.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {quickGroupItems.map(({ p, idx }) => {
                        const key = String(idx);
                        const active = quickEffectiveIdx === key;
                        const avail = liveStock.find((s) => s.i === idx)?.c ?? 0;
                        const lineMatch = lines.find((l) => l.productIdx === idx);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSelectQuickSize(key)}
                            className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
                              active
                                ? 'bg-[#2de2c4] border-[#2de2c4] text-[#0a0c0a] shadow-xs'
                                : lineMatch
                                ? 'bg-[#e6fbf5] dark:bg-[#162c22] border-[#2de2c4]/60 text-[#0e7562] dark:text-[#c8ff4d]'
                                : 'bg-white dark:bg-[#0d110f] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-200 hover:border-[#2de2c4]/60'
                            }`}
                          >
                            <span>{p.s}</span>
                            <span
                              className={`font-num text-[10px] ${
                                active
                                  ? 'text-[#0a0c0a]/75'
                                  : avail <= 0
                                  ? 'text-red-500 font-bold'
                                  : 'text-slate-400'
                              }`}
                            >
                              ({fmt(avail)})
                            </span>
                            {lineMatch && (
                              <span className="px-1.5 py-0.5 rounded bg-[#0a0c0a] text-[#c8ff4d] font-num text-[10px]">
                                ×{fmt(lineMatch.qty)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 3. Qty Stepper + Rate + Barcode + Next Item */}
                {quickProduct && (
                  <div className="rounded-2xl bg-[#eef4f1]/70 dark:bg-[#18221d] border border-[#cfddd6] dark:border-[#2a3932] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-bold text-[#141A17] dark:text-white">
                        {quickProduct.g} {quickProduct.s}
                      </div>
                      <div
                        className={`font-num font-semibold ${
                          quickStock <= 0
                            ? 'text-red-600 dark:text-red-400'
                            : quickStock <= 20
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-[#0e7562] dark:text-[#2de2c4]'
                        }`}
                      >
                        {sheet === 'shop' ? 'Shop' : 'WH'} stock: {fmt(quickStock)}
                        {quickDefaultPrice > 0 ? ` · ${fmtSAR(quickDefaultPrice)}` : ''}
                      </div>
                    </div>

                    {/* Qty Input + Quick Qty Taps directly underneath */}
                    <div className="space-y-2">
                      <div>
                        <label
                          htmlFor="bill-quick-qty"
                          className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                        >
                          Qty ({quickUnit})
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => bumpQuickQty(-1)}
                            aria-label="Decrease qty"
                            className="min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-[#0d110f] border border-[#cfddd6] dark:border-[#314139] text-lg font-bold text-[#141A17] dark:text-white hover:border-[#c8ff4d]/60 cursor-pointer"
                          >
                            −
                          </button>
                          <input
                            ref={quickQtyRef}
                            id="bill-quick-qty"
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={quickQtyDisplay}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => handleQuickQtyChange(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickNextItem();
                              }
                            }}
                            placeholder="0"
                            className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-center text-base font-num font-bold text-[#141A17] dark:text-[#c8ff4d] focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
                          />
                          <button
                            type="button"
                            onClick={() => bumpQuickQty(1)}
                            aria-label="Increase qty"
                            className="min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-[#0d110f] border border-[#cfddd6] dark:border-[#314139] text-lg font-bold text-[#141A17] dark:text-white hover:border-[#c8ff4d]/60 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Quick Qty Taps */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[1, 5, 10, 20, 50].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => bumpQuickQty(n)}
                            className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-num font-bold text-[#0e7562] dark:text-[#2de2c4] hover:border-[#c8ff4d]/60 cursor-pointer"
                          >
                            +{n}
                          </button>
                        ))}
                        {currentLineForQuick && (
                          <button
                            type="button"
                            onClick={() => {
                              setQuickQty('');
                              upsertQuickLine(quickEffectiveIdx, 0);
                            }}
                            className="ms-auto min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Rate + Barcode + Add Item */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Rate (SAR)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={quickRateDisplay}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => handleQuickRateChange(e.target.value)}
                          placeholder="0.00"
                          className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-semibold text-[#141A17] dark:text-white text-center focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Barcode
                        </label>
                        <input
                          type="text"
                          value={quickBarcode}
                          onChange={(e) => {
                            setQuickBarcode(e.target.value);
                            if (quickEffectiveIdx && currentLineForQuick) {
                              upsertQuickLine(
                                quickEffectiveIdx,
                                currentLineForQuick.qty,
                                currentLineForQuick.rate,
                                { barcode: e.target.value }
                              );
                            }
                          }}
                          placeholder="Optional"
                          className="w-full min-h-[44px] px-2.5 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-xs font-num text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <button
                          type="button"
                          onClick={handleQuickNextItem}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-dashed border-[#0e7562] dark:border-[#2de2c4] bg-[#e6fbf5] dark:bg-[#162c22] text-xs font-bold text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center gap-1 hover:bg-[#d7f7ee] dark:hover:bg-[#1c382b] whitespace-nowrap cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Add Item</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. Added Items List */}
                {lines.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Added Items ({lines.length})</span>
                      <span className="font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                        Subtotal: {fmtSAR(calc.totalAmount)}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[#cfddd6] dark:border-[#2a3932] divide-y divide-[#e2ece7] dark:divide-[#26322c] overflow-hidden">
                      {lines.map((line, i) => {
                        const isFocused = String(line.productIdx) === quickEffectiveIdx;
                        return (
                          <div
                            key={`${line.productIdx}-${i}`}
                            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                              isFocused
                                ? 'bg-[#e6fbf5]/70 dark:bg-[#162c22]/60'
                                : 'bg-white dark:bg-[#0f1512]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const prod = activeSheet.P[line.productIdx];
                                if (prod) {
                                  setQuickGroup(prod.g);
                                  handleSelectQuickSize(String(line.productIdx));
                                  quickQtyRef.current?.focus();
                                }
                              }}
                              className="min-w-0 text-start flex-1"
                            >
                              <div className="font-bold text-[#141A17] dark:text-white truncate">
                                {line.name}
                                {line.barcode ? ` · #${line.barcode}` : ''}
                              </div>
                              <div className="text-[11px] font-num text-slate-500 dark:text-slate-400">
                                {fmtSAR(line.rate)} × {fmt(line.qty)} {line.unit || 'Carton'} ={' '}
                                <strong className="text-[#0e7562] dark:text-[#c8ff4d]">
                                  {fmtSAR(line.amount)}
                                </strong>
                              </div>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="px-2 py-1 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                                ×{fmt(line.qty)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveLine(i)}
                                aria-label={`Remove ${line.name}`}
                                className="min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Classic Table Mode (matching AddEntryView) */
              <>
                <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-4 py-2 bg-[#eef4f1] dark:bg-[#18221d] text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-[#e2ece7] dark:border-[#26322c]">
                  <div className="col-span-5">Brand &amp; Size</div>
                  <div className="col-span-2 text-center">Qty</div>
                  <div className="col-span-2 text-center">Rate (SAR)</div>
                  <div className="col-span-2 text-end">Amount</div>
                  <div className="col-span-1" />
                </div>

                {lines.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No items added yet. Tap <strong>Add another item</strong> below.
                  </div>
                ) : (
                  <div className="divide-y divide-[#e2ece7] dark:divide-[#26322c]">
                    {lines.map((line, i) => {
                      const stk = liveStock.find((s) => s.i === line.productIdx)?.c ?? 0;
                      return (
                        <div
                          key={`${line.productIdx}-${i}`}
                          className="p-3 sm:px-4 sm:py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-2 items-center"
                        >
                          <div className="sm:col-span-5 flex items-center gap-2">
                            <div className="flex-1 min-w-0">
                              <select
                                value={String(line.productIdx)}
                                onChange={(e) =>
                                  handleUpdateLine(i, { productIdx: Number(e.target.value) })
                                }
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-[#141A17] dark:text-white"
                              >
                                {groupedProducts.map(({ group, items }) => (
                                  <optgroup key={group} label={group}>
                                    {items.map(({ p, idx }) => (
                                      <option key={idx} value={String(idx)}>
                                        {p.g} {p.s} — {fmt(liveStock.find((s) => s.i === idx)?.c ?? 0)} avail
                                      </option>
                                    ))}
                                  </optgroup>
                                ))}
                              </select>
                              <div className="mt-1 text-[11px] font-num text-slate-500 dark:text-slate-400">
                                {sheet === 'shop' ? 'Shop' : 'WH'} available: {fmt(stk)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(i)}
                              className="sm:hidden min-h-[44px] min-w-[44px] rounded-xl text-slate-400 hover:text-red-500 flex items-center justify-center shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="sm:contents grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                            <div className="sm:col-span-2">
                              <label className="sm:hidden block text-[11px] font-semibold text-slate-500 mb-1">
                                Qty
                              </label>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0.01"
                                step="any"
                                value={line.qty}
                                onChange={(e) =>
                                  handleUpdateLine(i, { qty: parseFloat(e.target.value) || 0 })
                                }
                                className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-bold text-center text-[#141A17] dark:text-[#c8ff4d]"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="sm:hidden block text-[11px] font-semibold text-slate-500 mb-1">
                                Rate
                              </label>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={line.rate}
                                onChange={(e) =>
                                  handleUpdateLine(i, { rate: parseFloat(e.target.value) || 0 })
                                }
                                className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-semibold text-center text-[#141A17] dark:text-white"
                              />
                            </div>
                            <div className="sm:col-span-2 text-end">
                              <div className="sm:hidden text-[11px] font-semibold text-slate-500 mb-1">
                                Amount
                              </div>
                              <div className="min-h-[44px] px-2 flex items-center justify-end font-num text-sm font-bold text-[#175c4a] dark:text-[#c8ff4d] whitespace-nowrap">
                                {fmtSAR(line.amount)}
                              </div>
                            </div>
                          </div>

                          <div className="hidden sm:flex sm:col-span-1 justify-end">
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(i)}
                              className="min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="p-3 sm:px-4 border-t border-[#e2ece7] dark:border-[#26322c] bg-[#f5faf8] dark:bg-[#16201b]">
                  <button
                    type="button"
                    onClick={handleAddTableRow}
                    className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-[#a8e328] dark:border-[#c8ff4d]/60 bg-[#e6fbf5]/60 dark:bg-[#162b22]/40 text-sm font-bold text-[#175c4a] dark:text-[#c8ff4d] hover:bg-[#e6fbf5] dark:hover:bg-[#162b22] flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>Add another item</span>
                  </button>
                </div>
              </>
            )}
          </section>

          {/* Section 3: Total, VAT, Split Payment & Save (EXACT AddEntryView hero + checkbox pattern!) */}
          <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-4">
            {/* Dark Gradient Total & VAT Hero Card */}
            <div className="rounded-2xl bg-gradient-to-br from-[#133126] via-[#101b16] to-[#141A17] border border-[#1f4a3b]/60 p-4 text-white space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#c8ff4d]">Payable Amount</div>
                  <div className="mt-0.5 text-3xl font-bold font-num text-white">
                    {fmtSAR(calc.payable)}
                  </div>
                  <div className="text-xs text-slate-300/80 font-num mt-0.5">
                    {lines.length} {lines.length === 1 ? 'item' : 'items'} · {fmt(totalQty)} qty · VAT {calc.vatPctNum}% ({fmtSAR(calc.vatAmount)})
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {[15, 0].map((pct) => {
                    const active = calc.vatPctNum === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setVatPercent(String(pct))}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-[#2de2c4] border-[#2de2c4] text-[#0a0c0a]'
                            : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        VAT {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Offer / Discount (Inc VAT) / RoundOff / Breakdown row */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-white/10">
                <div className="rounded-xl bg-white/6 px-2.5 py-2">
                  <div className="text-[10px] font-semibold text-slate-400">Total</div>
                  <div className="text-sm font-num font-bold text-white">
                    {calc.totalAmount.toFixed(2)}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-300 mb-0.5">
                    Offer
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={offer}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setOffer(sanitizeDecimalInput(e.target.value))}
                    className="w-full min-h-[36px] px-2 rounded-xl bg-[#222c27] border border-[#1e5846] text-xs font-num font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-300 mb-0.5">
                    Disc (Inc VAT)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={discountIncVat}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setDiscountIncVat(sanitizeDecimalInput(e.target.value))}
                    className="w-full min-h-[36px] px-2 rounded-xl bg-[#222c27] border border-[#1e5846] text-xs font-num font-bold text-white"
                  />
                </div>
                <div className="rounded-xl bg-white/6 px-2.5 py-2">
                  <div className="text-[10px] font-semibold text-slate-400">VAT</div>
                  <div className="text-sm font-num font-bold text-[#2de2c4]">
                    {calc.vatAmount.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/6 px-2.5 py-2">
                  <div className="text-[10px] font-semibold text-slate-400">NET</div>
                  <div className="text-sm font-num font-bold text-white">
                    {calc.netAmount.toFixed(2)}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-300 mb-0.5">
                    RoundOff
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={roundOff}
                    onChange={(e) => setRoundOff(e.target.value)}
                    className="w-full min-h-[36px] px-2 rounded-xl bg-[#222c27] border border-[#1e5846] text-xs font-num font-bold text-white"
                  />
                </div>
              </div>
            </div>

            {/* Payment Status 3-Button Checkboxes (Exact AddEntryView style!) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Payment Method
                </div>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  Supports split Cash + Bank + Credit
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Payment method">
                {(
                  [
                    { id: 'cash', label: 'Cash Paid' },
                    { id: 'bank', label: 'Bank' },
                    { id: 'credit', label: 'Credit' },
                  ] as const
                ).map((opt) => {
                  const active = payMode === opt.id;
                  const isCredit = opt.id === 'credit';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectPayMode(opt.id)}
                      className={`min-h-[46px] px-2.5 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        active
                          ? isCredit
                            ? 'bg-amber-400 border-amber-500 text-[#0a0c0a] shadow-xs'
                            : 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a] shadow-xs'
                          : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300 hover:border-[#c8ff4d]/60'
                      }`}
                    >
                      {active ? (
                        <CheckSquare className="w-4 h-4 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 shrink-0 opacity-60" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Split Cash / Bank / Credit inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    <Banknote className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d]" />
                    <span>Cash (SAR)</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={payMode === 'credit' ? '0' : cashAmt}
                    disabled={payMode === 'credit'}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      if (payMode === 'bank') setPayMode('cash');
                      setCashAmt(sanitizeDecimalInput(e.target.value));
                    }}
                    placeholder={payMode === 'cash' ? calc.payable.toFixed(2) : '0.00'}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-bold text-[#0e7562] dark:text-[#c8ff4d] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    <CreditCard className="w-3.5 h-3.5 text-sky-600 dark:text-[#2de2c4]" />
                    <span>Bank (SAR)</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={payMode === 'credit' ? '0' : bankAmt}
                    disabled={payMode === 'credit'}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setBankAmt(sanitizeDecimalInput(e.target.value))}
                    placeholder={payMode === 'bank' ? calc.payable.toFixed(2) : '0.00'}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-sm font-num font-bold text-sky-700 dark:text-[#2de2c4] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label
                    className={`block text-xs font-semibold mb-1 ${
                      calc.creditNum > 0.01
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Credit / Balance (SAR)
                  </label>
                  <div
                    className={`min-h-[44px] px-3 rounded-xl border flex items-center justify-between text-sm font-num font-bold ${
                      calc.creditNum > 0.01
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400/70 text-amber-800 dark:text-amber-300'
                        : 'bg-[#eef4f1]/60 dark:bg-[#1c2420]/60 border-[#cfddd6] dark:border-[#314139] text-[#0e7562] dark:text-[#2de2c4]'
                    }`}
                  >
                    <span>{calc.creditNum.toFixed(2)}</span>
                    <span className="text-[10px] font-sans font-semibold opacity-75">
                      {calc.creditNum > 0.01 ? 'Pending' : 'Full Paid'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Cash Tendered / Change / Notes row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Cash Tendered
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={tenderedCash}
                    onChange={(e) => setTenderedCash(sanitizeDecimalInput(e.target.value))}
                    placeholder="0.00"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-semibold text-[#141A17] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Change
                  </label>
                  <div className="min-h-[42px] px-3 rounded-xl bg-[#eef4f1]/60 dark:bg-[#1c2420]/60 border border-[#cfddd6] dark:border-[#314139] flex items-center text-sm font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                    {calc.changeNum.toFixed(2)}
                  </div>
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional invoice note"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons (Full-width lime Save matching AddEntryView + compact Print / Clear) */}
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit(false)}
                className="flex-1 min-h-[50px] px-5 py-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] disabled:opacity-50"
              >
                <Check className="w-5 h-5 stroke-[2.5]" />
                <span>
                  {saving
                    ? 'Saving...'
                    : editingId
                    ? `Update Invoice · ${fmtSAR(calc.payable)}`
                    : `Save ${sheet === 'shop' ? 'Shop' : 'WH'} Invoice · ${fmtSAR(calc.payable)}`}
                </span>
              </button>

              <div className="grid grid-cols-2 sm:flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSubmit(true)}
                  className="min-h-[50px] px-4 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#2de2c4]/50 text-[#0e7562] dark:text-[#2de2c4] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" />
                  <span>Save &amp; Print</span>
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[50px] px-4 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-white dark:bg-[#0d110f] text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            </div>
          </section>
        </>
      ) : (
        /* SAVED INVOICES LIST VIEW */
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder="Search Invoice No, Customer, Salesman, PO Ref..."
              className="w-full min-h-[44px] ps-10 pe-3 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-sm text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40"
            />
          </div>

          <section className="rounded-2xl bg-gradient-to-br from-[#133126] via-[#101b16] to-[#141A17] border border-[#1f4a3b]/60 p-4 text-white space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#c8ff4d]">
                  Total Billed ({listTotals.count} invoices)
                </div>
                <div className="text-2xl sm:text-3xl font-num font-bold text-white mt-0.5">
                  {fmtSAR(listTotals.payable)}
                </div>
              </div>
              <div className="text-end">
                <div className="text-[11px] font-semibold text-amber-300">Credit Pending</div>
                <div className="text-lg font-num font-bold text-amber-300">
                  {fmtSAR(listTotals.credit)}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10">
              <div className="rounded-xl bg-white/6 p-2.5">
                <div className="text-[10px] text-slate-300 font-semibold">Cash</div>
                <div className="text-sm font-num font-bold text-[#c8ff4d]">
                  {fmtSAR(listTotals.cash)}
                </div>
              </div>
              <div className="rounded-xl bg-white/6 p-2.5">
                <div className="text-[10px] text-slate-300 font-semibold">Bank</div>
                <div className="text-sm font-num font-bold text-[#2de2c4]">
                  {fmtSAR(listTotals.bank)}
                </div>
              </div>
              <div className="rounded-xl bg-white/6 p-2.5">
                <div className="text-[10px] text-slate-300 font-semibold">VAT</div>
                <div className="text-sm font-num font-bold text-white">
                  {fmtSAR(listTotals.vat)}
                </div>
              </div>
            </div>
          </section>

          {/* Separate Payment Status Tabs: All | To Approve | Cash Pending | Paid | To Deliver */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                {
                  id: 'all',
                  label: `All (${listBucketCounts.all})`,
                  activeCls: 'bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] border-transparent',
                },
                {
                  id: 'to_approve',
                  label: `To Approve (${listBucketCounts.toApprove})`,
                  activeCls: 'bg-[#c8ff4d] text-[#0a0c0a] border-transparent',
                },
                {
                  id: 'cash_pending',
                  label: `Cash Pending (${listBucketCounts.cashPending})`,
                  activeCls: 'bg-rose-600 text-white border-transparent',
                },
                {
                  id: 'paid',
                  label: `Paid (${listBucketCounts.paid})`,
                  activeCls: 'bg-emerald-600 text-white border-transparent',
                },
                {
                  id: 'to_deliver',
                  label: `To Deliver (${listBucketCounts.toDeliver})`,
                  activeCls: 'bg-amber-500 text-white border-transparent',
                },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setListPayFilter(item.id)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors border cursor-pointer ${
                  listPayFilter === item.id
                    ? item.activeCls
                    : item.id === 'to_approve' && listBucketCounts.toApprove > 0
                    ? 'bg-[#c8ff4d]/20 text-[#141A17] dark:text-[#c8ff4d] border-[#a8e328]'
                    : item.id === 'cash_pending' && listBucketCounts.cashPending > 0
                    ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                    : 'bg-white dark:bg-[#141A17] text-slate-600 dark:text-slate-300 border-[#cfddd6] dark:border-[#26322c] hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-dashed border-[#cfddd6] dark:border-[#26322c] p-10 text-center space-y-2">
              <FileText className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
              <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                {listPayFilter === 'to_approve'
                  ? `No invoices waiting for approval for ${periodLabel}`
                  : listPayFilter === 'cash_pending'
                  ? `No cash pending invoices for ${periodLabel}`
                  : listPayFilter === 'paid'
                  ? `No paid invoices for ${periodLabel}`
                  : listPayFilter === 'to_deliver'
                  ? `No undelivered invoices for ${periodLabel}`
                  : `No invoices found for ${periodLabel}`}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredInvoices.map((inv) => (
                <article
                  key={inv.id}
                  className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-num font-extrabold text-[#0e7562] dark:text-[#c8ff4d]">
                          {inv.invoiceNo}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300">
                          {inv.sheet === 'shop' ? 'Shop' : 'WH'}
                        </span>
                        <span className="text-xs font-num text-slate-400">{inv.d}</span>
                      </div>
                      <h3 className="text-base font-bold text-[#141A17] dark:text-white truncate mt-0.5">
                        {inv.customer}
                      </h3>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3">
                        <span>{inv.items.length} items</span>
                        {inv.rep && <span>Rep: {inv.rep}</span>}
                        {inv.poRefNo && <span>PO: {inv.poRefNo}</span>}
                      </div>
                    </div>

                    <div className="text-end shrink-0">
                      <div className="text-lg font-num font-extrabold text-[#141A17] dark:text-white">
                        {fmtSAR(inv.payable)}
                      </div>
                      {inv.vatAmount > 0 && (
                        <div className="text-[11px] font-num text-slate-400">
                          VAT {inv.vatAmount.toFixed(2)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Salesman Reassignment & Delivery Status */}
                  {(() => {
                    const assignment = inv.id ? assignmentByInvoiceId[inv.id] : undefined;
                    const isEnRoute = assignment?.status === 'en_route';
                    const isCompleted = assignment?.status === 'completed';
                    const isBusy = Boolean(inv.id && reassigningId === inv.id);
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f5f8f6] dark:bg-[#1a221e] border border-[#e2ece7] dark:border-[#26322c] px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 shrink-0 ${
                              isEnRoute
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : isCompleted
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : assignment
                                ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                                : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {isEnRoute ? (
                              <Truck className="w-3 h-3" />
                            ) : isCompleted ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            {isEnRoute
                              ? 'On the Way'
                              : isCompleted
                              ? 'Completed'
                              : assignment
                              ? 'Assigned'
                              : 'Unassigned'}
                          </span>
                          {isEnRoute && onOpenLiveMap && (
                            <button
                              type="button"
                              onClick={onOpenLiveMap}
                              className="text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:underline flex items-center gap-0.5 shrink-0"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>Track Live</span>
                            </button>
                          )}
                          {isCompleted && assignment?.completedAtMs && (
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                              {formatRelativeTime(assignment.completedAtMs)}
                            </span>
                          )}
                          {assignment?.completionNote && (
                            <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                              “{assignment.completionNote}”
                            </span>
                          )}
                          {typeof assignment?.completedLat === 'number' &&
                            typeof assignment?.completedLng === 'number' && (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${assignment.completedLat},${assignment.completedLng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-0.5 shrink-0"
                              >
                                <MapPin className="w-3 h-3" />
                                <span>GPS</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          {isCompleted && assignment && (
                            <span className="inline-flex flex-wrap items-center gap-1.5 text-[10px] font-num font-bold">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                Paid {fmtSAR(assignment.paidAmt || 0)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                                Tr {fmtSAR(assignment.transferAmt || 0)}
                              </span>
                              {getPendingCashAmount(assignment) > 0.01 && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                                  Pend {fmtSAR(getPendingCashAmount(assignment))}
                                </span>
                              )}
                            </span>
                          )}
                          {isCompleted && assignment && assignment.adminApproved && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                                isDeliveryFullyPaid(assignment)
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>
                                {isDeliveryFullyPaid(assignment)
                                  ? (assignment.transferAmt || 0) > 0.01 &&
                                    (assignment.paidAmt || 0) <= 0.01
                                    ? 'Approved · Transfer Paid'
                                    : 'Approved · Cash Paid'
                                  : 'Approved · Balance Due'}
                              </span>
                            </span>
                          )}
                          {isCompleted && assignment && !assignment.adminApproved && (
                            <span className="inline-flex items-center gap-1.5 flex-wrap shrink-0">
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                                Waiting Approval ({isDeliveryFullyPaid(assignment) ? 'Paid' : 'Pending'})
                              </span>
                              {onApproveAssignment && (
                                <button
                                  type="button"
                                  disabled={approvingId === (assignment.id || assignment.invoiceId)}
                                  onClick={async () => {
                                    const key = assignment.id || assignment.invoiceId;
                                    setApprovingId(key);
                                    try {
                                      await onApproveAssignment(assignment);
                                    } finally {
                                      setApprovingId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#c8ff4d] hover:bg-[#b8f037] text-[#0a0c0a] text-[10px] font-extrabold shrink-0 transition-colors cursor-pointer disabled:opacity-60"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>
                                    {approvingId === (assignment.id || assignment.invoiceId)
                                      ? 'Approving…'
                                      : isDeliveryFullyPaid(assignment)
                                      ? 'Approve → Paid'
                                      : 'Approve → Pending'}
                                  </span>
                                </button>
                              )}
                            </span>
                          )}
                          {isCompleted &&
                            assignment &&
                            getPendingCashAmount(assignment) > 0.01 &&
                            onSettlePendingCash && (
                              <button
                                type="button"
                                onClick={() => setSettleTarget(assignment)}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold shrink-0 transition-colors cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Mark Paid</span>
                              </button>
                            )}
                          {isCompleted && assignment?.invoiceProofData ? (
                            <button
                              type="button"
                              onClick={() =>
                                setProofPreview({
                                  src: assignment.invoiceProofData!,
                                  label: `${assignment.invoiceNo} · ${assignment.customer}`,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-[10px] font-bold text-[#0e7562] dark:text-[#c8ff4d] hover:border-emerald-500 shrink-0"
                            >
                              <ImageIcon className="w-3 h-3" />
                              <span>Invoice Photo</span>
                            </button>
                          ) : isCompleted && assignment ? (
                            <span className="inline-flex items-center gap-1.5 shrink-0">
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 text-[10px] font-bold">
                                Invoice Missing
                              </span>
                              {onUploadInvoiceProof && (
                                <button
                                  type="button"
                                  disabled={uploadingProofId === assignment.invoiceId}
                                  onClick={() => {
                                    adminProofTargetRef.current = assignment;
                                    adminProofFileRef.current?.click();
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold shrink-0 transition-colors disabled:opacity-60"
                                >
                                  <ImagePlus className="w-3 h-3" />
                                  <span>
                                    {uploadingProofId === assignment.invoiceId
                                      ? 'Uploading…'
                                      : 'Upload Invoice'}
                                  </span>
                                </button>
                              )}
                            </span>
                          ) : null}
                        </div>

                        {(assignment || (onReassignInvoice && inv.id)) && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {assignment && !isCompleted && onToggleGps && (
                              <button
                                type="button"
                                disabled={togglingGpsId === assignment.invoiceId}
                                onClick={async () => {
                                  const nextEnabled = assignment.gpsEnabled === false;
                                  setTogglingGpsId(assignment.invoiceId);
                                  try {
                                    await onToggleGps(assignment, nextEnabled);
                                  } finally {
                                    setTogglingGpsId(null);
                                  }
                                }}
                                title={
                                  assignment.gpsEnabled !== false
                                    ? 'Live GPS is ON for this sale — tap to turn OFF'
                                    : 'Live GPS is OFF for this sale — tap to turn ON'
                                }
                                className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-60 ${
                                  assignment.gpsEnabled !== false
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                    : 'bg-slate-100 dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-white'
                                }`}
                              >
                                {assignment.gpsEnabled !== false ? (
                                  <>
                                    <MapPin className="w-3 h-3" />
                                    <span>GPS ON</span>
                                  </>
                                ) : (
                                  <>
                                    <MapPinOff className="w-3 h-3" />
                                    <span>GPS OFF</span>
                                  </>
                                )}
                              </button>
                            )}
                            {onReassignInvoice && inv.id && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                                <select
                                  aria-label="Assign or change salesman"
                                  disabled={isBusy}
                                  value={inv.rep || ''}
                                  onChange={async (e) => {
                                    const nextRep = e.target.value;
                                    if (!nextRep || nextRep === inv.rep) return;
                                    setReassigningId(inv.id!);
                                    try {
                                      await onReassignInvoice(inv, nextRep);
                                    } finally {
                                      setReassigningId(null);
                                    }
                                  }}
                                  className="min-h-[32px] px-2 py-1 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 disabled:opacity-60"
                                >
                                  <option value="">Assign salesman…</option>
                                  {reps.map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                  {inv.rep && !reps.includes(inv.rep) && (
                                    <option value={inv.rep}>{inv.rep}</option>
                                  )}
                                </select>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#e2ece7] dark:border-[#26322c]">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-num font-bold">
                      {inv.cashAmt > 0 && (
                        <span className="px-2 py-1 rounded-lg bg-lime-100 dark:bg-lime-950/40 text-lime-800 dark:text-[#c8ff4d]">
                          Cash {inv.cashAmt.toFixed(2)}
                        </span>
                      )}
                      {inv.bankAmt > 0 && (
                        <span className="px-2 py-1 rounded-lg bg-teal-100 dark:bg-teal-950/40 text-teal-800 dark:text-[#2de2c4]">
                          Bank {inv.bankAmt.toFixed(2)}
                        </span>
                      )}
                      {inv.creditAmt > 0 && (
                        <span className="px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300">
                          Credit {inv.creditAmt.toFixed(2)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPrintInvoice(inv)}
                        title="Print / View Invoice"
                        aria-label="Print invoice"
                        className="w-9 h-9 rounded-xl hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] flex items-center justify-center text-slate-600 dark:text-slate-300"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void shareInvoice(inv)}
                        title="Share Invoice"
                        aria-label="Share invoice"
                        className="w-9 h-9 rounded-xl hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] flex items-center justify-center text-slate-600 dark:text-slate-300"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadInvoiceForEdit(inv)}
                        title="Edit Invoice"
                        aria-label="Edit invoice"
                        className="w-9 h-9 rounded-xl hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] flex items-center justify-center text-slate-600 dark:text-slate-300"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(inv)}
                        title="Delete Invoice"
                        aria-label="Delete invoice"
                        className="w-9 h-9 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center text-rose-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add New Customer Modal */}
      {custModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-4">
          <div className="w-full max-w-md bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                Add New Customer
              </h3>
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="Customer Name *"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
              />
              <input
                type="tel"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder="Phone (optional)"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
              />
              <input
                type="text"
                value={newCustVat}
                onChange={(e) => setNewCustVat(e.target.value)}
                placeholder="VAT Number (optional)"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
              />
              <input
                type="text"
                value={newCustAddr}
                onChange={(e) => setNewCustAddr(e.target.value)}
                placeholder="Location / Address (optional)"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
              />
              <button
                type="button"
                disabled={locatingNewCust}
                onClick={() => void handleCaptureCustomerGps('modal')}
                className={`w-full min-h-[42px] px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                  typeof newCustLat === 'number' && typeof newCustLng === 'number'
                    ? 'bg-[#c8ff4d]/25 border-[#a8e328] text-[#0e7562] dark:text-[#c8ff4d]'
                    : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-[#0e7562] dark:text-[#2de2c4] hover:bg-[#e2ece7]'
                }`}
              >
                <MapPin className={`w-4 h-4 ${locatingNewCust ? 'animate-pulse' : ''}`} />
                <span>
                  {locatingNewCust
                    ? 'Capturing GPS…'
                    : typeof newCustLat === 'number' && typeof newCustLng === 'number'
                    ? `GPS Saved: ${newCustLat.toFixed(4)}, ${newCustLng.toFixed(4)}`
                    : 'Pin Current GPS Location'}
                </span>
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveNewCustomer()}
                className="min-h-[42px] px-5 rounded-xl bg-[#c8ff4d] text-[#0a0c0a] text-xs font-bold"
              >
                Save Customer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Item Modal */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-4">
          <div className="w-full max-w-md bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                Add Item to {sheet === 'shop' ? 'Shop' : 'Warehouse'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                value={newItemGroup}
                onChange={(e) => setNewItemGroup(e.target.value)}
                placeholder="Brand / Group (e.g. QARYAH) *"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
              />
              <input
                type="text"
                value={newItemSize}
                onChange={(e) => setNewItemSize(e.target.value)}
                placeholder="Size / Pack (e.g. XXL, 1.5 Ltr) *"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={newItemPrice}
                  onChange={(e) => setNewItemPrice(e.target.value)}
                  placeholder="Rate (SAR)"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                />
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={newItemOpening}
                  onChange={(e) => setNewItemOpening(e.target.value)}
                  placeholder="Opening Stock"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num text-[#141A17] dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNewItem}
                className="min-h-[42px] px-5 rounded-xl bg-[#c8ff4d] text-[#0a0c0a] text-xs font-bold"
              >
                Add Item
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Tax Invoice Modal — Unified Dorar Card Pattern */}
      {printInvoice && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-6 overflow-y-auto print:bg-white print:p-0 print:items-start"
          onClick={() => setPrintInvoice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md sm:max-w-lg max-h-[calc(100dvh-100px)] sm:max-h-[90vh] overflow-y-auto bg-white dark:bg-[#141A17] text-[#141A17] dark:text-white border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-2.5 sm:p-3 shadow-2xl print:max-h-none print:overflow-visible print:shadow-none print:border-0 print:bg-white print:text-[#141A17] print:rounded-none print:max-w-none print:p-6"
          >
            {/* Rounded Top Dorar Hero Header */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/20 text-white p-4 sm:p-5 space-y-4 print:bg-none print:border-0 print:text-[#141A17] print:rounded-none print:p-0 print:pb-4 print:border-b print:border-slate-300 print:space-y-2">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full bg-[#2de2c4]/18 blur-3xl print:hidden"
              />

              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="type-label text-[#c8ff4d] print:text-slate-500">
                    Tax Invoice · {printInvoice.sheet === 'shop' ? 'Shop' : 'Warehouse'}
                  </div>
                  <h2 className="mt-0.5 type-section text-white print:text-[#141A17] truncate">
                    {printInvoice.company}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setPrintInvoice(null)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer print:hidden"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="type-meta text-slate-300/80 print:text-slate-500">
                    Payable Total
                  </div>
                  <div className="mt-1 type-hero text-white print:text-[#141A17]">
                    {fmtSAR(printInvoice.payable)}
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="type-kpi-sm text-[#2de2c4] print:text-[#0e7562]">
                    {printInvoice.invoiceNo}
                  </div>
                  <div className="mt-0.5 type-meta font-num text-slate-300/80 print:text-slate-500">
                    {printInvoice.d}
                  </div>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="px-2.5 pt-4 pb-2 space-y-4 print:px-0 print:pt-4">
              {/* Customer Title, Subtitle & Meta Row */}
              <div className="space-y-1.5">
                <div className="type-section text-[#141A17] dark:text-white print:text-[#141A17]">
                  {printInvoice.customer}
                </div>
                <div className="type-meta text-slate-500 dark:text-slate-400 print:text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {printInvoice.rep && <span>Salesman: {printInvoice.rep}</span>}
                  {printInvoice.rep && printInvoice.customerPhone && (
                    <span aria-hidden="true">·</span>
                  )}
                  {printInvoice.customerPhone && <span>Tel: {printInvoice.customerPhone}</span>}
                  {(printInvoice.rep || printInvoice.customerPhone) && printInvoice.customerVatNo && (
                    <span aria-hidden="true">·</span>
                  )}
                  {printInvoice.customerVatNo && <span>VAT: {printInvoice.customerVatNo}</span>}
                  {!printInvoice.rep && !printInvoice.customerPhone && !printInvoice.customerVatNo && (
                    <span>{printInvoice.sheet === 'shop' ? 'Shop Branch' : 'Warehouse Branch'}</span>
                  )}
                </div>

                {/* Inline Icon Meta Strip */}
                <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 type-meta text-slate-600 dark:text-slate-300 print:text-slate-600">
                  <span className="inline-flex items-center gap-1.5 font-num font-semibold text-[#141A17] dark:text-white print:text-[#141A17]">
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{printInvoice.invoiceNo}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-num">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{printInvoice.d}</span>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {printInvoice.items.length} {printInvoice.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                {(printInvoice.ourRefNo ||
                  printInvoice.poRefNo ||
                  printInvoice.deliveryNoteNo ||
                  printInvoice.bankDetails) && (
                  <div className="pt-0.5 type-meta text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                    {printInvoice.ourRefNo && <span>Our Ref: {printInvoice.ourRefNo}</span>}
                    {printInvoice.poRefNo && (
                      <span>
                        PO: {printInvoice.poRefNo} {printInvoice.poDate || ''}
                      </span>
                    )}
                    {printInvoice.deliveryNoteNo && (
                      <span>
                        DN: {printInvoice.deliveryNoteNo} {printInvoice.deliveryNoteDate || ''}
                      </span>
                    )}
                    {printInvoice.bankDetails && <span>Bank: {printInvoice.bankDetails}</span>}
                  </div>
                )}
              </div>

              {/* Clean Hairline Items List */}
              <div className="border-t border-b border-[#e2ece7] dark:border-[#24302a] print:border-slate-300 overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#e2ece7] dark:border-[#24302a] print:border-slate-200 type-label text-slate-500 dark:text-slate-400 print:text-slate-600">
                      <th className="text-start py-2">Item</th>
                      <th className="text-center py-2 px-1.5">Qty</th>
                      <th className="text-end py-2 px-1.5">Rate</th>
                      <th className="text-end py-2">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef4f1] dark:divide-[#24302a] print:divide-slate-100">
                    {printInvoice.items.map((l, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 pr-2">
                          <div className="type-card-title text-[#141A17] dark:text-white print:text-[#141A17]">
                            {l.name}
                          </div>
                          <div className="type-meta text-slate-500 dark:text-slate-400">
                            {l.unit || 'Carton'}
                          </div>
                        </td>
                        <td className="py-2.5 px-1.5 text-center type-meta font-num text-slate-700 dark:text-slate-200 print:text-slate-700">
                          {fmt(l.qty)}
                        </td>
                        <td className="py-2.5 px-1.5 text-end type-meta font-num text-slate-500 dark:text-slate-400 print:text-slate-500">
                          {l.rate.toFixed(2)}
                        </td>
                        <td className="py-2.5 text-end type-kpi-sm text-[#141A17] dark:text-white print:text-[#141A17]">
                          {l.amount.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Payment Split & Totals */}
              <div className="space-y-2.5">
                <div className="space-y-1.5 type-meta font-num">
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>Subtotal</span>
                    <span>{printInvoice.totalAmount.toFixed(2)}</span>
                  </div>
                  {printInvoice.offer > 0 && (
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>Offer</span>
                      <span>-{printInvoice.offer.toFixed(2)}</span>
                    </div>
                  )}
                  {printInvoice.discountIncVat > 0 && (
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>Discount (Inc VAT)</span>
                      <span>-{printInvoice.discountIncVat.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>VAT ({printInvoice.vatPercent}%)</span>
                    <span>{printInvoice.vatAmount.toFixed(2)}</span>
                  </div>
                  {printInvoice.roundOff !== 0 && (
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>Round Off</span>
                      <span>{printInvoice.roundOff.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline pt-2 border-t border-[#dce6e0] dark:border-[#24302a] print:border-slate-300">
                    <span className="type-label text-[#141A17] dark:text-white print:text-[#141A17]">
                      Payable (SAR)
                    </span>
                    <span className="type-kpi text-[#0e7562] dark:text-[#c8ff4d] print:text-[#141A17]">
                      {printInvoice.payable.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 type-meta pt-0.5">
                  <div className="flex flex-wrap items-center gap-3 font-num font-semibold">
                    <span className="text-[#0e7562] dark:text-[#c8ff4d] print:text-emerald-700">
                      Cash {printInvoice.cashAmt.toFixed(2)}
                    </span>
                    <span className="text-sky-600 dark:text-sky-400 print:text-sky-700">
                      Bank {printInvoice.bankAmt.toFixed(2)}
                    </span>
                    <span className="text-amber-700 dark:text-amber-300 print:text-amber-700">
                      Credit {printInvoice.creditAmt.toFixed(2)}
                    </span>
                  </div>
                  {printInvoice.notes && (
                    <div className="text-slate-500 dark:text-slate-400 italic">
                      {printInvoice.notes}
                    </div>
                  )}
                </div>
              </div>

              {/* Action Row: Signature Primary Lime/Dark Button + Round Share Button */}
              <div className="flex items-center gap-2.5 pt-2 pb-1 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 min-h-[46px] px-5 rounded-full bg-[#0a0c0a] dark:bg-[#c8ff4d] hover:opacity-90 active:scale-[0.99] text-white dark:text-[#0a0c0a] type-label inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={() => void shareInvoice(printInvoice)}
                  title="Share"
                  aria-label="Share"
                  className="w-11 h-11 rounded-full border border-[#dce6e0] dark:border-[#24302a] hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] active:scale-95 text-[#141A17] dark:text-white inline-flex items-center justify-center shrink-0 transition-all cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.invoiceNo || 'Invoice'}?`}
        description="This will also remove the linked stock sale entry from Warehouse/Shop."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void onDeleteInvoice(deleteTarget);
          }
          setDeleteTarget(null);
        }}
      />

      <input
        ref={adminProofFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          const target = adminProofTargetRef.current;
          adminProofTargetRef.current = null;
          if (!file || !target || !onUploadInvoiceProof) return;
          setUploadingProofId(target.invoiceId);
          try {
            const compressed = await processProofPhoto(file);
            await onUploadInvoiceProof(target, compressed);
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Could not upload invoice photo');
          } finally {
            setUploadingProofId(null);
          }
        }}
      />

      {proofPreview && (
        <div
          className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-4"
          onClick={() => setProofPreview(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#141A17] rounded-2xl overflow-hidden shadow-2xl border border-[#cfddd6] dark:border-[#26322c]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#e2ece7] dark:border-[#26322c]">
              <span className="text-xs font-bold text-[#141A17] dark:text-white truncate">
                {proofPreview.label}
              </span>
              <button
                type="button"
                onClick={() => setProofPreview(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center"
                aria-label="Close invoice photo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-100 dark:bg-[#0a0c0a] flex items-center justify-center">
              <img
                src={proofPreview.src}
                alt={proofPreview.label}
                className="max-h-[70vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
      {settleTarget && onSettlePendingCash && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-4"
          onClick={() => !settlingPending && setSettleTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-[#141A17] rounded-2xl p-5 space-y-4 shadow-2xl border border-[#cfddd6] dark:border-[#26322c]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                  Clear Pending Cash
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {settleTarget.invoiceNo} · {settleTarget.customer}
                </p>
                <p className="text-sm font-num font-extrabold text-rose-600 dark:text-rose-400 mt-1">
                  Pending: {fmtSAR(getPendingCashAmount(settleTarget))}
                </p>
              </div>
              <button
                type="button"
                disabled={settlingPending}
                onClick={() => setSettleTarget(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Select how the pending balance was received. This clears the recurring reminders for both you and the salesman.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={settlingPending}
                onClick={async () => {
                  setSettlingPending(true);
                  try {
                    await onSettlePendingCash(settleTarget, 'cash');
                    setSettleTarget(null);
                  } finally {
                    setSettlingPending(false);
                  }
                }}
                className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Banknote className="w-4 h-4" />
                <span>{settlingPending ? 'Saving…' : 'Paid (Cash)'}</span>
              </button>
              <button
                type="button"
                disabled={settlingPending}
                onClick={async () => {
                  setSettlingPending(true);
                  try {
                    await onSettlePendingCash(settleTarget, 'transfer');
                    setSettleTarget(null);
                  } finally {
                    setSettlingPending(false);
                  }
                }}
                className="min-h-[44px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Landmark className="w-4 h-4" />
                <span>{settlingPending ? 'Saving…' : 'Bank Transfer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
