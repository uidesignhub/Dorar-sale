import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  FileCheck2,
  Plus,
  Printer,
  Share2,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { fmtSAR } from '../data/seed';
import { shareTextSummary } from '../lib/shareSummary';
import {
  formatEscPosReceipt,
  getConnectedPrinterName,
  openPrintableReceiptWindow,
  sendEscPosText,
} from '../lib/thermalPrinter';
import {
  BillingCustomer,
  ReceiptPaymentMode,
  SalesmanReceipt,
  SheetId,
} from '../types/warehouse';
import { DatePickerBar } from './DatePickerBar';

interface SalesmanCollectionsViewProps {
  defaultSheet: SheetId;
  repName: string;
  userEmail: string;
  date: string;
  onDateChange: (d: string) => void;
  customers: BillingCustomer[];
  receipts: SalesmanReceipt[];
  prefillCustomer?: string;
  onAddReceipt: (item: Omit<SalesmanReceipt, 'id' | 'createdAtMs'>) => Promise<SalesmanReceipt | void>;
  onDeleteReceipt: (id: string) => Promise<void>;
  onToast: (msg: string) => void;
}

const MODE_META: Record<
  ReceiptPaymentMode,
  { label: string; badge: string; Icon: React.FC<{ className?: string }> }
> = {
  cash: {
    label: 'Cash',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    Icon: Banknote,
  },
  upi: {
    label: 'UPI / Wallet',
    badge: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
    Icon: Smartphone,
  },
  cheque: {
    label: 'Cheque',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    Icon: FileCheck2,
  },
  transfer: {
    label: 'Bank Transfer',
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    Icon: Building2,
  },
};

export const SalesmanCollectionsView: React.FC<SalesmanCollectionsViewProps> = ({
  defaultSheet,
  repName,
  userEmail,
  date,
  onDateChange,
  customers,
  receipts,
  prefillCustomer,
  onAddReceipt,
  onDeleteReceipt,
  onToast,
}) => {
  const [modeFilter, setModeFilter] = useState<'all' | ReceiptPaymentMode>('all');
  const [showAdd, setShowAdd] = useState(Boolean(prefillCustomer));
  const [customer, setCustomer] = useState(prefillCustomer || '');
  const [mode, setMode] = useState<ReceiptPaymentMode>('cash');
  const [amt, setAmt] = useState('');
  const [refNo, setRefNo] = useState('');
  const [chequeDate, setChequeDate] = useState(date);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const dayReceipts = useMemo(
    () =>
      receipts.filter((r) => r.d === date && (modeFilter === 'all' || r.mode === modeFilter)),
    [receipts, date, modeFilter]
  );

  const totals = useMemo(() => {
    const t = { cash: 0, upi: 0, cheque: 0, transfer: 0, all: 0 };
    for (const r of receipts) {
      if (r.d !== date) continue;
      t[r.mode] += r.amt;
      t.all += r.amt;
    }
    return t;
  }, [receipts, date]);

  const printReceipt = async (r: SalesmanReceipt) => {
    const text = formatEscPosReceipt({
      subtitle: 'Payment Receipt',
      lines: [
        { left: 'Receipt No', right: r.receiptNo },
        { left: 'Date', right: r.d },
        { left: 'Rep', right: r.rep },
        { left: '---' },
        { left: `Customer: ${r.customer}` },
        { left: 'Mode', right: MODE_META[r.mode].label },
        ...(r.refNo ? [{ left: 'Ref/Cheque', right: r.refNo }] : []),
        ...(r.chequeDate ? [{ left: 'Cheque Date', right: r.chequeDate }] : []),
        { left: '---' },
        { left: 'AMOUNT PAID', right: fmtSAR(r.amt) },
        ...(r.note ? [{ left: `Note: ${r.note}` }] : []),
      ],
      footer: 'Payment Received - Thank You!',
    });
    if (getConnectedPrinterName()) {
      try {
        await sendEscPosText(text);
        onToast(`Printed on ${getConnectedPrinterName()}`);
        return;
      } catch {
        // Fallback to browser print
      }
    }
    openPrintableReceiptWindow(`Receipt ${r.receiptNo}`, text);
  };

  const shareReceipt = (r: SalesmanReceipt) => {
    const lines = [
      `Dorar Payment Receipt`,
      `No: ${r.receiptNo}`,
      `Date: ${r.d}`,
      `Customer: ${r.customer}`,
      `Mode: ${MODE_META[r.mode].label}${r.refNo ? ` (${r.refNo})` : ''}`,
      ...(r.chequeDate ? [`Cheque Date: ${r.chequeDate}`] : []),
      `Amount: ${fmtSAR(r.amt)}`,
      `Received by: ${r.rep}`,
      ...(r.note ? [`Note: ${r.note}`] : []),
    ];
    void shareTextSummary(`Receipt ${r.receiptNo}`, lines.join('\n'), onToast);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amt);
    if (!customer.trim()) {
      onToast('Enter customer name');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      onToast('Enter valid amount');
      return;
    }
    setSaving(true);
    try {
      const seq = String(receipts.length + 1).padStart(4, '0');
      await onAddReceipt({
        receiptNo: `RCP-${date.replace(/-/g, '').slice(2)}-${seq}`,
        d: date,
        rep: repName.trim() || 'Salesman',
        email: userEmail,
        sheet: defaultSheet,
        customer: customer.trim(),
        mode,
        amt: Math.round(num * 100) / 100,
        refNo: refNo.trim(),
        chequeDate: mode === 'cheque' ? chequeDate : undefined,
        note: note.trim(),
      });
      setCustomer('');
      setAmt('');
      setRefNo('');
      setNote('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="w-10 h-10 rounded-2xl bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] flex items-center justify-center shrink-0">
            <Banknote className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate leading-tight">
              Collections
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
              Cash, Bank & Cheque
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="min-h-[38px] px-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Receipt</span>
        </button>
      </div>

      <DatePickerBar date={date} onChange={onDateChange} ariaLabel="Collection date" />

      {/* Totals Hero */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-[#133126] text-white p-3.5">
          <div className="text-[11px] text-[#c8ff4d] font-semibold">Cash</div>
          <div className="text-lg font-num font-bold mt-0.5">{fmtSAR(totals.cash)}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3.5">
          <div className="text-[11px] text-violet-600 dark:text-violet-400 font-semibold">UPI / Wallet</div>
          <div className="text-lg font-num font-bold text-[#141A17] dark:text-white mt-0.5">{fmtSAR(totals.upi)}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3.5">
          <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">Cheque</div>
          <div className="text-lg font-num font-bold text-[#141A17] dark:text-white mt-0.5">{fmtSAR(totals.cheque)}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-3.5">
          <div className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold">Bank Transfer</div>
          <div className="text-lg font-num font-bold text-[#141A17] dark:text-white mt-0.5">{fmtSAR(totals.transfer)}</div>
        </div>
      </div>

      {/* Mode filter */}
      <div className="flex flex-wrap gap-1.5">
        {(['all', 'cash', 'upi', 'cheque', 'transfer'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setModeFilter(m)}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border ${
              modeFilter === m
                ? 'bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] border-transparent'
                : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] text-slate-600 dark:text-slate-300'
            }`}
          >
            {m === 'all' ? `All (${fmtSAR(totals.all)})` : MODE_META[m].label}
          </button>
        ))}
      </div>

      {/* Receipts list */}
      <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl divide-y divide-[#e2ece7] dark:divide-[#26322c]">
        {dayReceipts.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No payment receipts recorded for {date}.
          </div>
        ) : (
          dayReceipts.map((r) => {
            const meta = MODE_META[r.mode];
            return (
              <div key={r.id || r.receiptNo} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                      {r.receiptNo}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${meta.badge}`}>
                      {meta.label}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                    {r.customer}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {r.refNo ? `Ref: ${r.refNo}` : ''}
                    {r.chequeDate ? ` · Chq: ${r.chequeDate}` : ''}
                    {r.note ? ` · ${r.note}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-num font-bold text-emerald-700 dark:text-[#c8ff4d] me-1">
                    {fmtSAR(r.amt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void printReceipt(r)}
                    title="Print receipt"
                    className="min-h-[34px] min-w-[34px] rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-white flex items-center justify-center"
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => shareReceipt(r)}
                    title="Share receipt"
                    className="min-h-[34px] min-w-[34px] rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  {r.id && (
                    <button
                      type="button"
                      onClick={() => void onDeleteReceipt(r.id!)}
                      title="Delete receipt"
                      className="min-h-[34px] min-w-[34px] rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Receipt Modal */}
      {showAdd && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4"
          onClick={() => setShowAdd(false)}
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-3xl p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                Record Payment Receipt
              </h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="w-8 h-8 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              required
              list="sm-receipt-customers"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder="Customer / Shop Name *"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
            />
            <datalist id="sm-receipt-customers">
              {customers.map((c) => (
                <option key={c.id || c.name} value={c.name} />
              ))}
            </datalist>

            <div className="grid grid-cols-2 gap-1.5">
              {(['cash', 'upi', 'cheque', 'transfer'] as ReceiptPaymentMode[]).map((m) => {
                const Icon = MODE_META[m].Icon;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                      mode === m
                        ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                        : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{MODE_META[m].label}</span>
                  </button>
                );
              })}
            </div>

            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={amt}
              onChange={(e) => setAmt(e.target.value)}
              placeholder="Amount (SAR) *"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#b4c9bf] dark:border-[#3a4f45] text-base font-num font-bold text-[#141A17] dark:text-white"
            />

            {mode !== 'cash' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                  placeholder={mode === 'cheque' ? 'Cheque No' : 'Ref / UTR No'}
                  className={`min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs text-[#141A17] dark:text-white ${
                    mode === 'cheque' ? '' : 'col-span-2'
                  }`}
                />
                {mode === 'cheque' && (
                  <input
                    type="date"
                    value={chequeDate}
                    onChange={(e) => setChequeDate(e.target.value)}
                    className="min-h-[40px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-num text-[#141A17] dark:text-white"
                  />
                )}
              </div>
            )}

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
            />

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Receipt'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
