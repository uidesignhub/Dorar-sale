import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  MapPin,
  Navigation,
  Pencil,
  Route,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { fmtSAR } from '../data/seed';
import {
  DeliverySettlementInput,
  formatRelativeTime,
  getCurrentCoords,
  getDeliveryEditRemainingMs,
  getPendingCashAmount,
  isDeliveryFullyPaid,
} from '../lib/dispatchStore';
import { useI18n } from '../lib/i18n';
import { processProofPhoto } from '../lib/photoImage';
import {
  BillingCustomer,
  DeliveryAssignment,
  SalesmanVisit,
  VisitOutcome,
} from '../types/warehouse';

interface SalesmanDeliveriesViewProps {
  assignments: DeliveryAssignment[];
  customers?: BillingCustomer[];
  visits?: SalesmanVisit[];
  repName?: string;
  userEmail?: string;
  date?: string;
  initialView?: 'deliveries' | 'beat';
  initialFilter?: 'all' | 'pending' | 'cash_pending' | 'paid';
  onAddVisit?: (item: Omit<SalesmanVisit, 'id' | 'createdAtMs'>) => Promise<void>;
  onQuickCollect?: (customerName: string) => void;
  onStartDelivery: (
    assignment: DeliveryAssignment,
    coords?: { lat: number; lng: number; accuracy?: number } | null
  ) => Promise<void>;
  onCompleteDelivery: (
    assignment: DeliveryAssignment,
    note: string,
    coords?: { lat: number; lng: number; accuracy?: number } | null,
    settlement?: DeliverySettlementInput
  ) => Promise<void>;
  onUpdateDeliverySettlement?: (
    assignment: DeliveryAssignment,
    note: string,
    settlement: DeliverySettlementInput
  ) => Promise<void>;
  onToast: (msg: string) => void;
}

type FilterMode = 'all' | 'pending' | 'cash_pending' | 'paid';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const VISIT_OUTCOMES: { id: VisitOutcome; label: string; tone: string }[] = [
  { id: 'order_taken', label: 'Order Taken', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  { id: 'payment_only', label: 'Payment Only', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300' },
  { id: 'shop_closed', label: 'Shop Closed', tone: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' },
  { id: 'sufficient_stock', label: 'Sufficient Stock', tone: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  { id: 'owner_unavailable', label: 'Owner Unavailable', tone: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300' },
  { id: 'price_issue', label: 'Price Issue', tone: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300' },
  { id: 'other', label: 'Other', tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
];

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function parseAmt(raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

function calcPending(payable: number, paidRaw: string, transferRaw: string): {
  paid: number;
  transfer: number;
  pending: number;
  overpaid: number;
} {
  const paid = parseAmt(paidRaw);
  const transfer = parseAmt(transferRaw);
  const total = Math.max(0, Number(payable) || 0);
  const sum = paid + transfer;
  return {
    paid,
    transfer,
    pending: Math.max(0, Math.round((total - sum) * 100) / 100),
    overpaid: Math.max(0, Math.round((sum - total) * 100) / 100),
  };
}

export const SalesmanDeliveriesView: React.FC<SalesmanDeliveriesViewProps> = ({
  assignments,
  customers = [],
  visits = [],
  repName = '',
  userEmail = '',
  date = new Date().toISOString().slice(0, 10),
  initialView = 'deliveries',
  initialFilter = 'all',
  onAddVisit,
  onQuickCollect,
  onStartDelivery,
  onCompleteDelivery,
  onUpdateDeliverySettlement,
  onToast,
}) => {
  const { t } = useI18n();
  const [sectionView, setSectionView] = useState<'deliveries' | 'beat'>(initialView);
  const [filter, setFilter] = useState<FilterMode>(initialFilter);
  const [startingId, setStartingId] = useState<string | null>(null);

  // Live clock for 10-minute edit lock countdown
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const hasActiveCountdown = useMemo(
    () =>
      assignments.some(
        (a) =>
          a.status === 'completed' &&
          typeof a.settlementSavedAtMs === 'number' &&
          nowMs - a.settlementSavedAtMs < 10 * 60 * 1000
      ),
    [assignments, nowMs]
  );
  useEffect(() => {
    if (!hasActiveCountdown) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasActiveCountdown]);

  // Complete delivery modal state
  const [completeTarget, setCompleteTarget] = useState<DeliveryAssignment | null>(null);
  const [completeNote, setCompleteNote] = useState('');
  const [completePaid, setCompletePaid] = useState('');
  const [completeTransfer, setCompleteTransfer] = useState('');
  const [completeProofData, setCompleteProofData] = useState<string>('');
  const [uploadingCompleteProof, setUploadingCompleteProof] = useState(false);
  const [attachGpsOnComplete, setAttachGpsOnComplete] = useState(true);
  const [completing, setCompleting] = useState(false);
  const completeFileRef = useRef<HTMLInputElement>(null);

  // Inline completed-card settlement editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPaid, setEditPaid] = useState('');
  const [editTransfer, setEditTransfer] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editProofData, setEditProofData] = useState<string>('');
  const [editProofRemoved, setEditProofRemoved] = useState(false);
  const [uploadingEditProof, setUploadingEditProof] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const editFileRef = useRef<HTMLInputElement>(null);

  // Invoice proof lightbox preview
  const [previewPhoto, setPreviewPhoto] = useState<{ src: string; label: string } | null>(null);

  // Beat plan & Visit / No-Sale Log state
  const todayDayLabel = useMemo(() => {
    const parsed = new Date(`${date}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) ? DAY_NAMES[parsed.getUTCDay()] : 'Daily';
  }, [date]);
  const [showAllDays, setShowAllDays] = useState(false);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [visitCustomer, setVisitCustomer] = useState('');
  const [visitOutcome, setVisitOutcome] = useState<VisitOutcome>('shop_closed');
  const [visitNote, setVisitNote] = useState('');
  const [visitAttachGps, setVisitAttachGps] = useState(true);
  const [savingVisit, setSavingVisit] = useState(false);

  const counts = useMemo(() => {
    let enRoute = 0;
    let assigned = 0;
    let cashPending = 0;
    let cashPendingAmt = 0;
    let paid = 0;
    for (const a of assignments) {
      if (a.status === 'en_route') enRoute++;
      else if (a.status === 'completed') {
        if (isDeliveryFullyPaid(a)) {
          paid++;
        } else {
          cashPending++;
          cashPendingAmt += getPendingCashAmount(a);
        }
      } else {
        assigned++;
      }
    }
    return {
      total: assignments.length,
      pending: enRoute + assigned,
      enRoute,
      assigned,
      cashPending,
      cashPendingAmt: Math.round(cashPendingAmt * 100) / 100,
      paid,
    };
  }, [assignments]);

  const filtered = useMemo(() => {
    if (filter === 'pending') return assignments.filter((a) => a.status !== 'completed');
    if (filter === 'cash_pending') {
      return assignments.filter((a) => a.status === 'completed' && !isDeliveryFullyPaid(a));
    }
    if (filter === 'paid') {
      return assignments.filter((a) => isDeliveryFullyPaid(a));
    }
    return assignments;
  }, [assignments, filter]);

  const todayVisits = useMemo(
    () => visits.filter((v) => v.d === date),
    [visits, date]
  );

  const visitedCustomerMap = useMemo(() => {
    const map = new Map<string, SalesmanVisit>();
    for (const v of todayVisits) {
      const k = v.customer.trim().toLowerCase();
      if (k && !map.has(k)) map.set(k, v);
    }
    return map;
  }, [todayVisits]);

  const beatCustomers = useMemo(() => {
    const repLower = repName.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (c.assignedRep && repLower && c.assignedRep.trim().toLowerCase() !== repLower) {
          return false;
        }
        if (showAllDays) return true;
        const bd = (c.beatDay || 'Daily').trim().toLowerCase();
        return !bd || bd === 'daily' || bd === todayDayLabel.toLowerCase();
      })
      .sort((a, b) => {
        const oa = Number(a.beatOrder) || 9999;
        const ob = Number(b.beatOrder) || 9999;
        if (oa !== ob) return oa - ob;
        return a.name.localeCompare(b.name);
      });
  }, [customers, repName, showAllDays, todayDayLabel]);

  const openCompleteModal = (a: DeliveryAssignment) => {
    setCompleteTarget(a);
    setCompleteNote('');
    setCompletePaid('');
    setCompleteTransfer('');
    setCompleteProofData('');
    setAttachGpsOnComplete(true);
  };

  const openInlineEdit = (a: DeliveryAssignment) => {
    const lock = getDeliveryEditRemainingMs(a, Date.now());
    if (!lock.canEdit) {
      onToast('Edit time expired (10 minutes passed). Contact Admin.');
      return;
    }
    setEditingId(a.invoiceId);
    setEditPaid(typeof a.paidAmt === 'number' && a.paidAmt > 0 ? String(a.paidAmt) : '');
    setEditTransfer(
      typeof a.transferAmt === 'number' && a.transferAmt > 0 ? String(a.transferAmt) : ''
    );
    setEditNote(a.completionNote || '');
    setEditProofData(a.invoiceProofData || '');
    setEditProofRemoved(false);
  };

  const closeInlineEdit = () => {
    setEditingId(null);
    setEditPaid('');
    setEditTransfer('');
    setEditNote('');
    setEditProofData('');
    setEditProofRemoved(false);
  };

  const handleProofFileChange = async (
    file: File | undefined,
    mode: 'complete' | 'edit'
  ) => {
    if (!file) return;
    if (mode === 'complete') setUploadingCompleteProof(true);
    else setUploadingEditProof(true);
    try {
      const compressed = await processProofPhoto(file);
      if (mode === 'complete') {
        setCompleteProofData(compressed);
      } else {
        setEditProofData(compressed);
        setEditProofRemoved(false);
      }
      onToast('Invoice photo ready');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load invoice photo');
    } finally {
      if (mode === 'complete') setUploadingCompleteProof(false);
      else setUploadingEditProof(false);
    }
  };

  const handleStartDeliveryClick = async (assignment: DeliveryAssignment) => {
    setStartingId(assignment.invoiceId);
    try {
      let coords: { lat: number; lng: number; accuracy?: number } | null = null;
      if (assignment.gpsEnabled !== false) {
        try {
          coords = await getCurrentCoords(8000);
        } catch {
          // Proceed even if GPS denied or timed out
        }
      }
      await onStartDelivery(assignment, coords);
      onToast(`Started ${assignment.invoiceNo} · Admin notified`);
    } finally {
      setStartingId(null);
    }
  };

  const handleConfirmCompleteDelivery = async () => {
    if (!completeTarget) return;
    const calc = calcPending(completeTarget.payable, completePaid, completeTransfer);
    setCompleting(true);
    try {
      let coords: { lat: number; lng: number; accuracy?: number } | null = null;
      if (attachGpsOnComplete && completeTarget.gpsEnabled !== false) {
        try {
          coords = await getCurrentCoords(8000);
        } catch {
          // Proceed without GPS if user denied or timed out
        }
      }
      await onCompleteDelivery(completeTarget, completeNote, coords, {
        paidAmt: calc.paid,
        transferAmt: calc.transfer,
        pendingAmt: calc.pending,
        ...(completeProofData ? { invoiceProofData: completeProofData } : {}),
      });
      setCompleteTarget(null);
      setCompleteNote('');
      setCompletePaid('');
      setCompleteTransfer('');
      setCompleteProofData('');
    } finally {
      setCompleting(false);
    }
  };

  const handleSaveInlineEdit = async (a: DeliveryAssignment) => {
    if (!onUpdateDeliverySettlement) return;
    const lock = getDeliveryEditRemainingMs(a, Date.now());
    if (!lock.canEdit) {
      closeInlineEdit();
      onToast('Edit locked — 10 minutes have passed since saving.');
      return;
    }
    const calc = calcPending(a.payable, editPaid, editTransfer);
    setSavingEdit(true);
    try {
      await onUpdateDeliverySettlement(a, editNote, {
        paidAmt: calc.paid,
        transferAmt: calc.transfer,
        pendingAmt: calc.pending,
        invoiceProofData: editProofRemoved ? null : editProofData || undefined,
      });
      closeInlineEdit();
    } finally {
      setSavingEdit(false);
    }
  };

  const openVisitModal = (customerName = '') => {
    setVisitCustomer(customerName);
    setVisitOutcome('shop_closed');
    setVisitNote('');
    setVisitModalOpen(true);
  };

  const handleSaveVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddVisit) return;
    const cleanCustomer = visitCustomer.trim();
    if (!cleanCustomer) {
      onToast('Enter or select shop name');
      return;
    }
    setSavingVisit(true);
    try {
      let lat: number | undefined;
      let lng: number | undefined;
      if (visitAttachGps) {
        try {
          const c = await getCurrentCoords(7000);
          lat = c.lat;
          lng = c.lng;
        } catch {
          // Proceed without GPS if unavailable
        }
      }
      await onAddVisit({
        d: date,
        rep: repName.trim() || 'Salesman',
        email: userEmail,
        customer: cleanCustomer,
        outcome: visitOutcome,
        note: visitNote.trim(),
        ...(typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : {}),
      });
      setVisitModalOpen(false);
      setVisitNote('');
    } finally {
      setSavingVisit(false);
    }
  };

  const outcomeMeta = (id: VisitOutcome) =>
    VISIT_OUTCOMES.find((o) => o.id === id) || VISIT_OUTCOMES[VISIT_OUTCOMES.length - 1];

  const completeCalc = completeTarget
    ? calcPending(completeTarget.payable, completePaid, completeTransfer)
    : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex-1 min-w-0">
          {sectionView === 'beat'
            ? `Beat Plan · ${todayDayLabel} · ${todayVisits.length} logged`
            : counts.enRoute > 0
            ? `${counts.enRoute} on the way`
            : 'Assigned invoices'}
        </p>

        <div className="flex items-center gap-1.5 shrink-0">
          {counts.enRoute > 0 && sectionView === 'deliveries' && (
            <span className="hidden sm:inline-flex px-2.5 py-1 rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-xs font-bold items-center gap-1.5 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              {counts.enRoute} live
            </span>
          )}
          {onAddVisit && (
            <button
              type="button"
              onClick={() => openVisitModal('')}
              className="min-h-[38px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-[#141A17] dark:text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d] shrink-0" />
              <span>Log Visit</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher: Deliveries vs Route / Beat Plan */}
      <div
        role="tablist"
        aria-label="Deliveries view"
        className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sectionView === 'deliveries'}
          onClick={() => setSectionView('deliveries')}
          className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            sectionView === 'deliveries'
              ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
          }`}
        >
          <Truck className="w-3.5 h-3.5 shrink-0" />
          <span>Deliveries</span>
          <span className="font-num text-[12px] opacity-75">{counts.pending}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionView === 'beat'}
          onClick={() => setSectionView('beat')}
          className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            sectionView === 'beat'
              ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
          }`}
        >
          <Route className="w-3.5 h-3.5 shrink-0" />
          <span>Beat Plan</span>
          <span className="font-num text-[12px] opacity-75">{beatCustomers.length}</span>
        </button>
      </div>

      {sectionView === 'deliveries' ? (
        <>
          {/* Summary Metrics */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setFilter('pending')}
              className={`rounded-2xl border p-3 text-center transition-colors ${
                filter === 'pending'
                  ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-400 dark:border-amber-700'
                  : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
              }`}
            >
              <div className="text-lg sm:text-xl font-num font-bold text-amber-600 dark:text-amber-400">
                {counts.pending}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                To Deliver
              </div>
            </button>
            <button
              type="button"
              onClick={() => setFilter('cash_pending')}
              className={`rounded-2xl border p-3 text-center transition-colors ${
                filter === 'cash_pending'
                  ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-400 dark:border-rose-700'
                  : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
              }`}
            >
              <div className="text-lg sm:text-xl font-num font-bold text-rose-600 dark:text-rose-400">
                {counts.cashPending}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Cash Pending
              </div>
            </button>
            <button
              type="button"
              onClick={() => setFilter('paid')}
              className={`rounded-2xl border p-3 text-center transition-colors ${
                filter === 'paid'
                  ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-400 dark:border-emerald-700'
                  : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
              }`}
            >
              <div className="text-lg sm:text-xl font-num font-bold text-emerald-600 dark:text-emerald-400">
                {counts.paid}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Paid
              </div>
            </button>
          </div>

          {/* Separate Status Tabs: All | To Deliver | Cash Pending | Paid */}
          {assignments.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {(
                [
                  {
                    id: 'all',
                    label: `All (${counts.total})`,
                    activeCls: 'bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] border-transparent',
                  },
                  {
                    id: 'pending',
                    label: `To Deliver (${counts.pending})`,
                    activeCls: 'bg-amber-500 text-white border-transparent',
                  },
                  {
                    id: 'cash_pending',
                    label: `Cash Pending (${counts.cashPending})`,
                    activeCls: 'bg-rose-600 text-white border-transparent',
                  },
                  {
                    id: 'paid',
                    label: `Paid (${counts.paid})`,
                    activeCls: 'bg-emerald-600 text-white border-transparent',
                  },
                ] as { id: FilterMode; label: string; activeCls: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors border ${
                    filter === item.id
                      ? item.activeCls
                      : item.id === 'cash_pending' && counts.cashPending > 0
                      ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                      : 'bg-white dark:bg-[#141A17] text-slate-600 dark:text-slate-300 border-[#cfddd6] dark:border-[#26322c] hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {/* Deliveries List */}
          {filtered.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-dashed border-[#cfddd6] dark:border-[#314139] p-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#eef4f1] dark:bg-[#1c2420] text-slate-400 mx-auto flex items-center justify-center">
                <Truck className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-[#141A17] dark:text-white">
                {assignments.length === 0
                  ? 'No assigned deliveries yet'
                  : filter === 'pending'
                  ? 'All deliveries completed!'
                  : filter === 'cash_pending'
                  ? 'No cash pending deliveries!'
                  : 'No paid deliveries yet'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {assignments.length === 0
                  ? 'Invoices assigned to you by Admin will appear here.'
                  : 'Switch tabs above to view other deliveries.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((a) => {
                const isEnRoute = a.status === 'en_route';
                const isDone = a.status === 'completed';
                const isStarting = startingId === a.invoiceId;
                const lock = isDone ? getDeliveryEditRemainingMs(a, nowMs) : null;
                const isEditing = editingId === a.invoiceId;
                const hasSettlementSaved =
                  typeof a.paidAmt === 'number' ||
                  typeof a.transferAmt === 'number' ||
                  typeof a.pendingAmt === 'number' ||
                  Boolean(a.invoiceProofData);
                const savedPaid = Number(a.paidAmt) || 0;
                const savedTransfer = Number(a.transferAmt) || 0;
                const savedPending = getPendingCashAmount(a);
                const editCalc = isEditing
                  ? calcPending(a.payable, editPaid, editTransfer)
                  : null;

                return (
                  <div
                    key={a.invoiceId}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      isEnRoute
                        ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300 dark:border-amber-700/70'
                        : isDone
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'
                        : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-num font-extrabold text-[#0e7562] dark:text-[#c8ff4d]">
                            {a.invoiceNo}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-[#eef4f1] dark:bg-[#232f29] text-slate-600 dark:text-slate-300">
                            {a.sheet === 'shop' ? 'Shop' : 'WH'}
                          </span>
                          <span className="text-[11px] font-num text-slate-400">{a.d}</span>
                          {isEnRoute && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-200/80 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
                              {a.gpsEnabled !== false ? 'On the Way (Live GPS)' : 'On the Way'}
                            </span>
                          )}
                          {isDone && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200 flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3" /> Completed
                            </span>
                          )}
                          {isDone && !a.adminApproved && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              Waiting Admin Approval
                            </span>
                          )}
                          {isDone && a.adminApproved && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#c8ff4d]/35 text-[#0a0c0a] dark:text-[#c8ff4d]">
                              Admin Approved
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                          {a.customer}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 break-words">
                          {a.itemsSummary} · <strong className="font-num">{a.totalQty} qty</strong> ·{' '}
                          <strong className="font-num">{fmtSAR(a.payable)}</strong>
                        </div>
                        {a.customerPhone && (
                          <a
                            href={`tel:${a.customerPhone}`}
                            className="inline-block text-[11px] font-num font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline"
                          >
                            Tel: {a.customerPhone}
                          </a>
                        )}
                        {isDone && (a.completionNote || a.completedAtMs || typeof a.completedLat === 'number') && (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-emerald-700 dark:text-emerald-300 pt-0.5">
                            {a.completionNote && <span>Note: {a.completionNote}</span>}
                            {a.completedAtMs ? (
                              <span className="text-slate-400">
                                {formatRelativeTime(a.completedAtMs)}
                              </span>
                            ) : null}
                            {typeof a.completedLat === 'number' && typeof a.completedLng === 'number' && (
                              <a
                                href={`https://www.google.com/maps?q=${a.completedLat},${a.completedLng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 font-semibold hover:underline"
                              >
                                <MapPin className="w-3 h-3" />
                                <span>Drop Pin</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      {!isDone && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {!isEnRoute && (
                            <button
                              type="button"
                              disabled={isStarting}
                              onClick={() => void handleStartDeliveryClick(a)}
                              className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-all disabled:opacity-60"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              <span>{isStarting ? 'Starting…' : 'Start Delivery'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openCompleteModal(a)}
                            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-all"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Mark Completed</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Completed Card: Payment Breakdown + Invoice Proof + 10-min Edit Lock */}
                    {isDone && (
                      <div className="pt-2.5 border-t border-emerald-200/80 dark:border-emerald-900/50 space-y-2.5">
                        {!isEditing ? (
                          <>
                            <div className="grid grid-cols-3 gap-2">
                              <div className="rounded-xl bg-white/80 dark:bg-[#0a0c0a]/60 border border-[#cfddd6] dark:border-[#26322c] px-2.5 py-2">
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                  Paid
                                </div>
                                <div className="text-xs sm:text-sm font-num font-bold text-emerald-700 dark:text-emerald-300">
                                  {fmtSAR(savedPaid)}
                                </div>
                              </div>
                              <div className="rounded-xl bg-white/80 dark:bg-[#0a0c0a]/60 border border-[#cfddd6] dark:border-[#26322c] px-2.5 py-2">
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                  Transfer
                                </div>
                                <div className="text-xs sm:text-sm font-num font-bold text-sky-700 dark:text-sky-300">
                                  {fmtSAR(savedTransfer)}
                                </div>
                              </div>
                              <div className="rounded-xl bg-white/80 dark:bg-[#0a0c0a]/60 border border-[#cfddd6] dark:border-[#26322c] px-2.5 py-2">
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                  Pending
                                </div>
                                <div
                                  className={`text-xs sm:text-sm font-num font-bold ${
                                    savedPending > 0
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {fmtSAR(savedPending)}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              {/* Invoice Photo thumbnail or status */}
                              <div className="flex items-center gap-2 min-w-0">
                                {a.invoiceProofData ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewPhoto({
                                        src: a.invoiceProofData!,
                                        label: `${a.invoiceNo} · ${a.customer}`,
                                      })
                                    }
                                    className="inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#314139] hover:border-emerald-500 transition-colors"
                                  >
                                    <img
                                      src={a.invoiceProofData}
                                      alt={`Invoice ${a.invoiceNo}`}
                                      className="w-8 h-8 rounded-lg object-cover shrink-0"
                                    />
                                    <span className="text-[11px] font-bold text-[#141A17] dark:text-white">
                                      View Invoice
                                    </span>
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 text-[10px] font-bold">
                                    <ImageIcon className="w-3 h-3" />
                                    <span>
                                      {lock?.canEdit
                                        ? 'Invoice Missing — upload now'
                                        : 'Invoice Missing · Admin can upload'}
                                    </span>
                                  </span>
                                )}
                              </div>

                              {/* 10-minute Lock / Edit Action */}
                              <div className="flex items-center gap-2 shrink-0">
                                {lock?.canEdit ? (
                                  <>
                                    {!lock.legacyUnstamped && (
                                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-num font-bold">
                                        <Clock className="w-3 h-3" />
                                        {formatCountdown(lock.remainingMs)} left
                                      </span>
                                    )}
                                    {onUpdateDeliverySettlement && (
                                      <button
                                        type="button"
                                        onClick={() => openInlineEdit(a)}
                                        className="min-h-[34px] px-3 rounded-xl bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] text-[11px] font-bold inline-flex items-center gap-1.5"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>
                                          {lock.legacyUnstamped || !hasSettlementSaved
                                            ? 'Add Payment / Invoice'
                                            : 'Edit / Upload'}
                                        </span>
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {savedPending > 0.01 && hasSettlementSaved && (
                                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                                        Pending · Admin clears
                                      </span>
                                    )}
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-[#232f29] text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                                      <Lock className="w-3 h-3" />
                                      <span>Locked (10m expired)</span>
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </>
                        ) : (
                          /* Inline Card Editor (Payment + Invoice Upload) */
                          <div className="rounded-xl bg-white dark:bg-[#0a0c0a] border border-[#cfddd6] dark:border-[#314139] p-3 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#141A17] dark:text-white">
                                Update Payment & Invoice
                              </span>
                              {lock && !lock.legacyUnstamped && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-num font-bold ${
                                    lock.canEdit
                                      ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
                                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  }`}
                                >
                                  <Clock className="w-3 h-3" />
                                  {lock.canEdit ? `${formatCountdown(lock.remainingMs)} left` : 'Expired'}
                                </span>
                              )}
                            </div>

                            {/* 1-tap quick-fill */}
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditPaid(String(Math.round(a.payable * 100) / 100));
                                  setEditTransfer('');
                                }}
                                className="min-h-[30px] px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 text-[11px] font-bold"
                              >
                                Full Paid
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditPaid('');
                                  setEditTransfer(String(Math.round(a.payable * 100) / 100));
                                }}
                                className="min-h-[30px] px-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-900/60 text-[11px] font-bold"
                              >
                                Full Transfer
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditPaid('');
                                  setEditTransfer('');
                                }}
                                className="min-h-[30px] px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 text-[11px] font-bold"
                              >
                                Full Pending
                              </button>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                  Paid (Cash)
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="0.01"
                                  value={editPaid}
                                  onChange={(e) => setEditPaid(e.target.value)}
                                  placeholder="0"
                                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-num font-bold text-[#141A17] dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                  Transfer
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="0.01"
                                  value={editTransfer}
                                  onChange={(e) => setEditTransfer(e.target.value)}
                                  placeholder="0"
                                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-num font-bold text-[#141A17] dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                  Pending
                                </label>
                                <div
                                  className={`w-full min-h-[38px] px-2.5 rounded-xl border flex items-center text-xs font-num font-bold ${
                                    (editCalc?.pending || 0) > 0
                                      ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400'
                                      : 'bg-slate-50 dark:bg-[#141A17] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {fmtSAR(editCalc?.pending || 0)}
                                </div>
                              </div>
                            </div>

                            {editCalc && editCalc.overpaid > 0 && (
                              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                Paid + Transfer exceeds invoice total by {fmtSAR(editCalc.overpaid)}.
                              </div>
                            )}

                            {/* Invoice Photo Upload */}
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                ref={editFileRef}
                                type="file"
                                accept="image/*"
                                capture="environment"
                                className="hidden"
                                onChange={(e) => {
                                  void handleProofFileChange(e.target.files?.[0], 'edit');
                                  e.target.value = '';
                                }}
                              />
                              <button
                                type="button"
                                disabled={uploadingEditProof}
                                onClick={() => editFileRef.current?.click()}
                                className="min-h-[36px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-[#141A17] dark:text-white inline-flex items-center gap-1.5 disabled:opacity-60"
                              >
                                <Camera className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d]" />
                                <span>
                                  {uploadingEditProof
                                    ? 'Compressing…'
                                    : editProofData
                                    ? 'Replace Invoice Photo'
                                    : 'Upload Invoice Photo'}
                                </span>
                              </button>
                              {editProofData && (
                                <div className="flex items-center gap-1.5">
                                  <img
                                    src={editProofData}
                                    alt="Invoice preview"
                                    className="w-9 h-9 rounded-lg object-cover border border-[#cfddd6] dark:border-[#314139]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditProofData('');
                                      setEditProofRemoved(true);
                                    }}
                                    className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center"
                                    aria-label="Remove invoice photo"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            <input
                              type="text"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              maxLength={240}
                              placeholder="Note (optional)"
                              className="w-full min-h-[38px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs text-[#141A17] dark:text-white"
                            />

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={closeInlineEdit}
                                className="flex-1 min-h-[38px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-slate-700 dark:text-slate-200"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={savingEdit || uploadingEditProof || (lock ? !lock.canEdit : false)}
                                onClick={() => void handleSaveInlineEdit(a)}
                                className="flex-1 min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
                              >
                                {savingEdit ? 'Saving…' : 'Save Changes'}
                              </button>
                            </div>
                            {lock?.legacyUnstamped && (
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 text-center">
                                After saving, this record locks automatically after 10 minutes.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Route / Beat Plan + Today's Visit Log */
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3 text-center">
              <div className="text-lg font-num font-bold text-[#141A17] dark:text-white">
                {beatCustomers.length}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Planned Stops
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3 text-center">
              <div className="text-lg font-num font-bold text-emerald-600 dark:text-emerald-400">
                {todayVisits.length}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Visited Today
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3 text-center">
              <div className="text-lg font-num font-bold text-amber-600 dark:text-amber-400">
                {beatCustomers.filter((c) => !visitedCustomerMap.has(c.name.trim().toLowerCase())).length}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Remaining
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowAllDays(false)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border ${
                  !showAllDays
                    ? 'bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] border-transparent'
                    : 'bg-white dark:bg-[#141A17] text-slate-600 dark:text-slate-300 border-[#cfddd6] dark:border-[#26322c]'
                }`}
              >
                Today ({todayDayLabel})
              </button>
              <button
                type="button"
                onClick={() => setShowAllDays(true)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border ${
                  showAllDays
                    ? 'bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] border-transparent'
                    : 'bg-white dark:bg-[#141A17] text-slate-600 dark:text-slate-300 border-[#cfddd6] dark:border-[#26322c]'
                }`}
              >
                All Outlets
              </button>
            </div>
          </div>

          {beatCustomers.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-dashed border-[#cfddd6] dark:border-[#314139] p-8 text-center space-y-2">
              <Route className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="text-sm font-bold text-[#141A17] dark:text-white">
                No outlets assigned for {todayDayLabel}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add outlets in Customers / Parties with beat day &amp; order, or tap All Outlets.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {beatCustomers.map((c, idx) => {
                const visited = visitedCustomerMap.get(c.name.trim().toLowerCase());
                const meta = visited ? outcomeMeta(visited.outcome) : null;
                const hasCoords = typeof c.lat === 'number' && typeof c.lng === 'number';
                const mapUrl = hasCoords
                  ? `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`
                  : c.address || c.area
                  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      [c.name, c.area, c.address].filter(Boolean).join(', ')
                    )}`
                  : '';
                return (
                  <div
                    key={c.id || c.name}
                    className={`rounded-2xl border p-3.5 space-y-2.5 ${
                      visited
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/15 border-emerald-200 dark:border-emerald-900/50'
                        : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] text-xs font-num font-bold flex items-center justify-center shrink-0">
                          {c.beatOrder || idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                            {c.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {[c.area, c.beatDay || 'Daily', c.address].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </div>
                      {meta && (
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${meta.tone}`}>
                          {meta.label}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {mapUrl && (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[34px] px-2.5 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Navigate</span>
                        </a>
                      )}
                      {onQuickCollect && (
                        <button
                          type="button"
                          onClick={() => onQuickCollect(c.name)}
                          className="min-h-[34px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-[#141A17] dark:text-white inline-flex items-center gap-1"
                        >
                          <Wallet className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d]" />
                          <span>Collect</span>
                        </button>
                      )}
                      {onAddVisit && (
                        <button
                          type="button"
                          onClick={() => openVisitModal(c.name)}
                          className="min-h-[34px] px-2.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold inline-flex items-center gap-1"
                        >
                          <ClipboardList className="w-3.5 h-3.5" />
                          <span>{visited ? 'Log Again' : 'Log Visit'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Today's Visit / No-Sale Log History */}
          {todayVisits.length > 0 && (
            <div className="space-y-2 pt-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                Today&apos;s Visit / No-Sale Log ({todayVisits.length})
              </h2>
              <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] divide-y divide-[#e2ece7] dark:divide-[#26322c]">
                {todayVisits.map((v) => {
                  const meta = outcomeMeta(v.outcome);
                  return (
                    <div key={v.id || `${v.customer}-${v.createdAtMs}`} className="px-3.5 py-2.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-[#141A17] dark:text-white truncate">
                            {v.customer}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${meta.tone}`}>
                            {meta.label}
                          </span>
                        </div>
                        {v.note && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {v.note}
                          </div>
                        )}
                      </div>
                      {typeof v.lat === 'number' && typeof v.lng === 'number' && (
                        <a
                          href={`https://www.google.com/maps?q=${v.lat},${v.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold text-[#0e7562] dark:text-[#2de2c4] inline-flex items-center gap-0.5 shrink-0"
                        >
                          <MapPin className="w-3 h-3" /> Pin
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Delivery Completion Modal (with Paid / Transfer / Pending + Invoice Upload) */}
      {completeTarget && completeCalc && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4">
          <div className="w-full max-w-sm max-h-[calc(100dvh-108px)] sm:max-h-[92vh] overflow-y-auto bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                  Complete Delivery
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {completeTarget.invoiceNo} · {completeTarget.customer}
                </p>
                <p className="text-xs font-num font-extrabold text-[#0e7562] dark:text-[#c8ff4d] mt-0.5">
                  Bill Total: {fmtSAR(completeTarget.payable)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompleteTarget(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Quick-fill buttons */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCompletePaid(String(Math.round(completeTarget.payable * 100) / 100));
                    setCompleteTransfer('');
                  }}
                  className="min-h-[34px] rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 text-[11px] font-bold"
                >
                  Full Paid
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCompletePaid('');
                    setCompleteTransfer(String(Math.round(completeTarget.payable * 100) / 100));
                  }}
                  className="min-h-[34px] rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-900/60 text-[11px] font-bold"
                >
                  Full Transfer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCompletePaid('');
                    setCompleteTransfer('');
                  }}
                  className="min-h-[34px] rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 text-[11px] font-bold"
                >
                  Full Pending
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Paid (Cash)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={completePaid}
                    onChange={(e) => setCompletePaid(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-bold text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Transfer
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={completeTransfer}
                    onChange={(e) => setCompleteTransfer(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-bold text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Pending
                  </label>
                  <div
                    className={`w-full min-h-[42px] px-2.5 rounded-xl border flex items-center text-xs font-num font-bold ${
                      completeCalc.pending > 0
                        ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400'
                        : 'bg-slate-50 dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {fmtSAR(completeCalc.pending)}
                  </div>
                </div>
              </div>

              {completeCalc.overpaid > 0 && (
                <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Paid + Transfer exceeds bill total by {fmtSAR(completeCalc.overpaid)}.
                </div>
              )}

              {/* Invoice Photo Upload */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Invoice Photo (optional)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={completeFileRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      void handleProofFileChange(e.target.files?.[0], 'complete');
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingCompleteProof}
                    onClick={() => completeFileRef.current?.click()}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-dashed border-[#9bb5a8] dark:border-[#3b4f45] text-xs font-bold text-[#141A17] dark:text-white flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Camera className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d]" />
                    <span>
                      {uploadingCompleteProof
                        ? 'Compressing…'
                        : completeProofData
                        ? 'Change Invoice Photo'
                        : 'Upload / Capture Invoice'}
                    </span>
                  </button>
                  {completeProofData && (
                    <div className="flex items-center gap-1 shrink-0">
                      <img
                        src={completeProofData}
                        alt="Invoice preview"
                        className="w-10 h-10 rounded-xl object-cover border border-[#cfddd6] dark:border-[#314139]"
                      />
                      <button
                        type="button"
                        onClick={() => setCompleteProofData('')}
                        className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center"
                        aria-label="Remove invoice photo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Delivery Note (optional)
                </label>
                <input
                  type="text"
                  value={completeNote}
                  onChange={(e) => setCompleteNote(e.target.value)}
                  maxLength={240}
                  placeholder="e.g. Delivered, signed bill uploaded"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              {completeTarget.gpsEnabled !== false && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={attachGpsOnComplete}
                    onChange={(e) => setAttachGpsOnComplete(e.target.checked)}
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span>Attach current GPS location &amp; update map pin</span>
                </label>
              )}

              <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/50 rounded-xl px-2.5 py-2">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>You can edit payment or invoice photo for 10 minutes after saving.</span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCompleteTarget(null)}
                className="flex-1 min-h-[42px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={completing || uploadingCompleteProof}
                onClick={() => void handleConfirmCompleteDelivery()}
                className="flex-1 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {completing ? 'Saving…' : 'Confirm & Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Photo Lightbox Preview */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#141A17] rounded-2xl overflow-hidden shadow-2xl border border-[#cfddd6] dark:border-[#26322c]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#e2ece7] dark:border-[#26322c]">
              <span className="text-xs font-bold text-[#141A17] dark:text-white truncate">
                {previewPhoto.label}
              </span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center"
                aria-label="Close invoice preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-100 dark:bg-[#0a0c0a] flex items-center justify-center">
              <img
                src={previewPhoto.src}
                alt={previewPhoto.label}
                className="max-h-[70vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Visit / No-Sale Log Modal */}
      {visitModalOpen && onAddVisit && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4"
          onClick={() => setVisitModalOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSaveVisit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm max-h-[calc(100dvh-108px)] sm:max-h-[88vh] overflow-y-auto bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                Log Visit / No-Sale
              </h3>
              <button
                type="button"
                onClick={() => setVisitModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Outlet / Shop Name *
                </label>
                <input
                  type="text"
                  required
                  list="beat-customers-list"
                  value={visitCustomer}
                  onChange={(e) => setVisitCustomer(e.target.value)}
                  placeholder="Select or type shop name"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
                <datalist id="beat-customers-list">
                  {customers.map((c) => (
                    <option key={c.id || c.name} value={c.name} />
                  ))}
                </datalist>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Outcome / Reason *
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {VISIT_OUTCOMES.map((o) => {
                    const active = visitOutcome === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setVisitOutcome(o.id)}
                        className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-bold border transition-all ${
                          active
                            ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                            : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={visitNote}
                  onChange={(e) => setVisitNote(e.target.value)}
                  placeholder="e.g. Owner returning tomorrow"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={visitAttachGps}
                  onChange={(e) => setVisitAttachGps(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-600"
                />
                <span>Attach current GPS check-in pin</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVisitModalOpen(false)}
                className="flex-1 min-h-[42px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingVisit}
                className="flex-1 min-h-[42px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold disabled:opacity-60"
              >
                {savingVisit ? 'Saving…' : 'Save Visit Log'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};


