import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  MapPin,
  Wallet,
  X,
} from 'lucide-react';
import { fmtSAR } from '../data/seed';
import {
  ReceiptPaymentMode,
  SalesmanAttendance,
  SalesmanDayClose,
  SalesmanReceipt,
  SalesmanVisit,
  VisitOutcome,
} from '../types/warehouse';
import { DatePickerBar } from './DatePickerBar';

interface AdminFieldReviewViewProps {
  date: string;
  onDateChange: (d: string) => void;
  attendance: SalesmanAttendance[];
  visits: SalesmanVisit[];
  receipts: SalesmanReceipt[];
  dayCloses: SalesmanDayClose[];
  onCheckOutAttendance?: (docId: string) => Promise<void>;
  onBack: () => void;
}

type ReviewTab = 'attendance' | 'visits' | 'collections' | 'dayclose';

const OUTCOME_LABEL: Record<VisitOutcome, string> = {
  order_taken: 'Order Taken',
  payment_only: 'Payment Only',
  shop_closed: 'Shop Closed',
  sufficient_stock: 'Sufficient Stock',
  owner_unavailable: 'Owner Unavailable',
  price_issue: 'Price Issue',
  other: 'Other',
};

const MODE_LABEL: Record<ReceiptPaymentMode, string> = {
  cash: 'Cash',
  upi: 'UPI / Wallet',
  cheque: 'Cheque',
  transfer: 'Bank Transfer',
};

function fmtTime(ms?: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtDuration(startMs?: number, endMs?: number): string {
  if (!startMs || !endMs || endMs <= startMs) return '';
  const mins = Math.max(1, Math.round((endMs - startMs) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export const AdminFieldReviewView: React.FC<AdminFieldReviewViewProps> = ({
  date,
  onDateChange,
  attendance,
  visits,
  receipts,
  dayCloses,
  onCheckOutAttendance,
  onBack,
}) => {
  const [subTab, setSubTab] = useState<ReviewTab>('attendance');
  const [repFilter, setRepFilter] = useState<string>('all');
  const [visitFilter, setVisitFilter] = useState<'all' | 'productive' | 'nosale'>('all');
  const [selfiePreview, setSelfiePreview] = useState<{ src: string; label: string } | null>(null);
  const [busyAttId, setBusyAttId] = useState<string | null>(null);

  const repOptions = useMemo(() => {
    const s = new Set<string>();
    attendance.filter((a) => a.d === date).forEach((a) => a.rep && s.add(a.rep));
    visits.filter((v) => v.d === date).forEach((v) => v.rep && s.add(v.rep));
    receipts.filter((r) => r.d === date).forEach((r) => r.rep && s.add(r.rep));
    dayCloses.filter((c) => c.d === date).forEach((c) => c.rep && s.add(c.rep));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [attendance, visits, receipts, dayCloses, date]);

  const matchRep = (rep: string) => repFilter === 'all' || rep === repFilter;

  const dayAtt = useMemo(
    () =>
      attendance
        .filter((a) => a.d === date && matchRep(a.rep))
        .sort((a, b) => (b.checkInAtMs || 0) - (a.checkInAtMs || 0)),
    [attendance, date, repFilter]
  );
  const dayVisits = useMemo(
    () => visits.filter((v) => v.d === date && matchRep(v.rep)),
    [visits, date, repFilter]
  );
  const dayReceipts = useMemo(
    () => receipts.filter((r) => r.d === date && matchRep(r.rep)),
    [receipts, date, repFilter]
  );
  const dayClosesList = useMemo(
    () => dayCloses.filter((c) => c.d === date && matchRep(c.rep)),
    [dayCloses, date, repFilter]
  );

  const filteredVisits = useMemo(() => {
    if (visitFilter === 'all') return dayVisits;
    if (visitFilter === 'productive') {
      return dayVisits.filter((v) => v.outcome === 'order_taken' || v.outcome === 'payment_only');
    }
    return dayVisits.filter((v) => v.outcome !== 'order_taken' && v.outcome !== 'payment_only');
  }, [dayVisits, visitFilter]);

  const metrics = useMemo(() => {
    const activeShifts = dayAtt.filter((a) => !a.checkOutAtMs).length;
    const noSaleVisits = dayVisits.filter(
      (v) => v.outcome !== 'order_taken' && v.outcome !== 'payment_only'
    ).length;
    const byMode: Record<ReceiptPaymentMode, number> = {
      cash: 0,
      upi: 0,
      cheque: 0,
      transfer: 0,
    };
    let receiptTotal = 0;
    dayReceipts.forEach((r) => {
      byMode[r.mode] = Math.round(((byMode[r.mode] || 0) + r.amt) * 100) / 100;
      receiptTotal += r.amt;
    });
    const varianceAlerts = dayClosesList.filter((c) => Math.abs(c.variance) >= 1).length;
    return {
      activeShifts,
      noSaleVisits,
      byMode,
      receiptTotal: Math.round(receiptTotal * 100) / 100,
      varianceAlerts,
    };
  }, [dayAtt, dayVisits, dayReceipts, dayClosesList]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Attendance, visits, collections &amp; end-of-day variance
        </p>

        {repOptions.length > 0 && (
          <select
            value={repFilter}
            onChange={(e) => setRepFilter(e.target.value)}
            aria-label="Filter by salesman"
            className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-xs font-bold text-[#141A17] dark:text-white"
          >
            <option value="all">All Salesmen ({repOptions.length})</option>
            {repOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        )}
      </div>

      <DatePickerBar date={date} onChange={onDateChange} ariaLabel="Review date" />

      {/* Compact Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#2de2c4]" />
            <span>Attendance</span>
          </div>
          <div className="mt-1 text-lg font-num font-bold text-[#141A17] dark:text-white">
            {dayAtt.length}
          </div>
          <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
            {metrics.activeShifts} active now
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Shop Visits</span>
          </div>
          <div className="mt-1 text-lg font-num font-bold text-[#141A17] dark:text-white">
            {dayVisits.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
            {metrics.noSaleVisits} no-sale
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Wallet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Collections</span>
          </div>
          <div className="mt-1 text-lg font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
            {fmtSAR(metrics.receiptTotal)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
            {dayReceipts.length} {dayReceipts.length === 1 ? 'receipt' : 'receipts'}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <ClipboardCheck className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span>Day Closes</span>
          </div>
          <div className="mt-1 text-lg font-num font-bold text-[#141A17] dark:text-white">
            {dayClosesList.length}
          </div>
          <div
            className={`text-[11px] font-semibold ${
              metrics.varianceAlerts > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {metrics.varianceAlerts > 0
              ? `${metrics.varianceAlerts} variance alert`
              : 'All balanced'}
          </div>
        </div>
      </section>

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="Field review sections"
        className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
      >
        {(
          [
            { id: 'attendance', label: 'Attendance', Icon: CalendarCheck, count: dayAtt.length },
            { id: 'visits', label: 'Visits', Icon: MapPin, count: dayVisits.length },
            { id: 'collections', label: 'Receipts', Icon: Wallet, count: dayReceipts.length },
            { id: 'dayclose', label: 'Day Close', Icon: CheckCircle2, count: dayClosesList.length },
          ] as {
            id: ReviewTab;
            label: string;
            Icon: React.FC<{ className?: string }>;
            count: number;
          }[]
        ).map(({ id, label, Icon, count }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(id)}
              className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              <span className={`font-num text-[12px] ${active ? 'text-[#0e7562] dark:text-[#c8ff4d]' : 'opacity-70'}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 1. Attendance */}
      {subTab === 'attendance' && (
        <div className="space-y-2.5">
          {dayAtt.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-8 text-center text-xs text-slate-500">
              No attendance check-ins recorded on {date}.
            </div>
          ) : (
            dayAtt.map((a) => {
              const dur = fmtDuration(a.checkInAtMs, a.checkOutAtMs);
              return (
                <div
                  key={a.id || `${a.email}-${a.checkInAtMs}`}
                  className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-4 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {a.checkInSelfie ? (
                      <button
                        type="button"
                        onClick={() =>
                          setSelfiePreview({
                            src: a.checkInSelfie!,
                            label: `${a.rep} · ${a.d} (${fmtTime(a.checkInAtMs)})`,
                          })
                        }
                        className="shrink-0 rounded-xl overflow-hidden border border-[#cfddd6] dark:border-[#314139] hover:ring-2 hover:ring-[#c8ff4d]"
                        title="Preview selfie"
                      >
                        <img
                          src={a.checkInSelfie}
                          alt={`${a.rep} check-in selfie`}
                          className="w-12 h-12 object-cover"
                        />
                      </button>
                    ) : (
                      <span className="w-12 h-12 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#0e7562] dark:text-[#c8ff4d] flex items-center justify-center font-bold text-sm shrink-0">
                        {(a.rep || 'S').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[#141A17] dark:text-white">
                          {a.rep}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            a.checkOutAtMs
                              ? 'bg-slate-100 dark:bg-[#1c2420] text-slate-600 dark:text-slate-300'
                              : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {a.checkOutAtMs ? `Done${dur ? ` · ${dur}` : ''}` : 'On Duty'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-num">
                        In: {fmtTime(a.checkInAtMs)}
                        {a.checkOutAtMs ? ` · Out: ${fmtTime(a.checkOutAtMs)}` : ''}
                      </div>
                      {a.note && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          {a.note}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {!a.checkOutAtMs && a.id && onCheckOutAttendance && (
                      <button
                        type="button"
                        disabled={busyAttId === a.id}
                        onClick={async () => {
                          if (!a.id) return;
                          setBusyAttId(a.id);
                          try {
                            await onCheckOutAttendance(a.id);
                          } finally {
                            setBusyAttId(null);
                          }
                        }}
                        className="min-h-[32px] px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                      >
                        <span>{busyAttId === a.id ? 'Ending…' : 'End Shift'}</span>
                      </button>
                    )}
                    {typeof a.checkInLat === 'number' && typeof a.checkInLng === 'number' && (
                      <a
                        href={`https://www.google.com/maps?q=${a.checkInLat},${a.checkInLng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>In GPS</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                    {typeof a.checkOutLat === 'number' && typeof a.checkOutLng === 'number' && (
                      <a
                        href={`https://www.google.com/maps?q=${a.checkOutLat},${a.checkOutLng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] text-slate-600 dark:text-slate-300 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Out GPS</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 2. Visits / No-Sale Log */}
      {subTab === 'visits' && (
        <div className="space-y-2.5">
          <div className="flex gap-1.5">
            {(
              [
                { id: 'all', label: `All (${dayVisits.length})` },
                {
                  id: 'productive',
                  label: `Order / Paid (${dayVisits.length - metrics.noSaleVisits})`,
                },
                { id: 'nosale', label: `No-Sale (${metrics.noSaleVisits})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setVisitFilter(f.id)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border ${
                  visitFilter === f.id
                    ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                    : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] text-slate-600 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredVisits.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-8 text-center text-xs text-slate-500">
              No visit logs found for {date}.
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] divide-y divide-[#e2ece7] dark:divide-[#26322c]">
              {filteredVisits.map((v) => {
                const isProductive =
                  v.outcome === 'order_taken' || v.outcome === 'payment_only';
                return (
                  <div
                    key={v.id || `${v.customer}-${v.createdAtMs}`}
                    className="p-3.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#141A17] dark:text-white">
                          {v.customer}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            isProductive
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {OUTCOME_LABEL[v.outcome] || v.outcome}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {v.rep}
                        {v.createdAtMs ? ` · ${fmtTime(v.createdAtMs)}` : ''}
                      </div>
                      {v.note && (
                        <div className="text-slate-600 dark:text-slate-300">{v.note}</div>
                      )}
                    </div>
                    {typeof v.lat === 'number' && typeof v.lng === 'number' && (
                      <a
                        href={`https://www.google.com/maps?q=${v.lat},${v.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>GPS</span>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. Collections / Receipts */}
      {subTab === 'collections' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(['cash', 'upi', 'cheque', 'transfer'] as ReceiptPaymentMode[]).map((m) => (
              <div
                key={m}
                className="rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3"
              >
                <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                  {MODE_LABEL[m]}
                </div>
                <div className="text-sm font-num font-bold text-[#141A17] dark:text-white mt-0.5">
                  {fmtSAR(metrics.byMode[m] || 0)}
                </div>
              </div>
            ))}
          </div>

          {dayReceipts.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-8 text-center text-xs text-slate-500">
              No collections/receipts recorded on {date}.
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] divide-y divide-[#e2ece7] dark:divide-[#26322c]">
              {dayReceipts.map((r) => (
                <div
                  key={r.id || r.receiptNo}
                  className="p-3.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-[#141A17] dark:text-white">
                        {r.customer}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] text-[10px] font-bold">
                        {MODE_LABEL[r.mode]}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-num">
                      {r.rep} · {r.receiptNo}
                      {r.refNo ? ` · Ref: ${r.refNo}` : ''}
                      {r.chequeDate ? ` · Chq: ${r.chequeDate}` : ''}
                    </div>
                    {r.note && <div className="text-slate-600 dark:text-slate-300">{r.note}</div>}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                      {fmtSAR(r.amt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Day Close / EOD Variance */}
      {subTab === 'dayclose' && (
        <div className="space-y-2.5">
          {dayClosesList.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-8 text-center text-xs text-slate-500">
              No end-of-day closes submitted on {date}.
            </div>
          ) : (
            dayClosesList.map((c) => {
              const balanced = Math.abs(c.variance) < 1;
              return (
                <div
                  key={c.id || `${c.email}-${c.d}`}
                  className={`rounded-2xl bg-white dark:bg-[#141A17] border p-4 space-y-3 ${
                    balanced
                      ? 'border-[#cfddd6] dark:border-[#26322c]'
                      : 'border-rose-300 dark:border-rose-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#141A17] dark:text-white">
                        {c.rep}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-num">
                        Closed {fmtTime(c.closedAtMs)}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-xl text-xs font-num font-bold ${
                        balanced
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {balanced
                        ? 'Balanced'
                        : c.variance < 0
                        ? `Short ${fmtSAR(Math.abs(c.variance))}`
                        : `Over +${fmtSAR(c.variance)}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]">
                      <div className="text-[10.5px] text-slate-500">Billed / Returns</div>
                      <div className="font-num font-bold text-[#141A17] dark:text-white mt-0.5">
                        {fmtSAR(c.totalBilled)}
                      </div>
                      <div className="text-[10px] font-num text-rose-600 dark:text-rose-400">
                        -{fmtSAR(c.totalReturns)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]">
                      <div className="text-[10.5px] text-slate-500">Cash / Digital</div>
                      <div className="font-num font-bold text-[#141A17] dark:text-white mt-0.5">
                        {fmtSAR(c.cashCollected)}
                      </div>
                      <div className="text-[10px] font-num text-slate-500">
                        Dig {fmtSAR(c.digitalCollected)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420]">
                      <div className="text-[10.5px] text-slate-500">Expenses / Chq</div>
                      <div className="font-num font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                        -{fmtSAR(c.totalExpenses)}
                      </div>
                      <div className="text-[10px] font-num text-slate-500">
                        Chq {fmtSAR(c.chequeCollected)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#133126] text-white">
                      <div className="text-[10.5px] text-slate-300">Physical / Exp Cash</div>
                      <div className="font-num font-bold text-[#c8ff4d] mt-0.5">
                        {fmtSAR(c.physicalCash)}
                      </div>
                      <div className="text-[10px] font-num text-slate-300">
                        Exp {fmtSAR(c.expectedCash)}
                      </div>
                    </div>
                  </div>
                  {c.note && (
                    <div className="text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-[#e2ece7] dark:border-[#26322c]">
                      Note: {c.note}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Selfie Lightbox Modal */}
      {selfiePreview && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-4"
          role="dialog"
          aria-modal="true"
          aria-label="Attendance selfie preview"
          onClick={() => setSelfiePreview(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-[#e2ece7] dark:border-[#26322c]">
              <span className="text-xs font-bold text-[#141A17] dark:text-white truncate">
                {selfiePreview.label}
              </span>
              <button
                type="button"
                onClick={() => setSelfiePreview(null)}
                className="w-8 h-8 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] flex items-center justify-center text-slate-600 dark:text-slate-300"
                aria-label="Close selfie preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={selfiePreview.src}
              alt={selfiePreview.label}
              className="w-full max-h-[70vh] object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
