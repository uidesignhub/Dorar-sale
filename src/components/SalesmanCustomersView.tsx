import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  MapPin,
  Phone,
  Plus,
  Search,
  Store,
  X,
} from 'lucide-react';
import { fmtSAR } from '../data/seed';
import { getCurrentCoords } from '../lib/dispatchStore';
import { BillingCustomer, Entry, SalesmanReceipt } from '../types/warehouse';

interface SalesmanCustomersViewProps {
  customers: BillingCustomer[];
  repName: string;
  entries: Entry[];
  receipts: SalesmanReceipt[];
  onAddCustomer: (item: Omit<BillingCustomer, 'id' | 'createdAtMs'>) => Promise<void>;
  onLogVisit?: (customerName: string) => void;
  onRecordPayment?: (customerName: string) => void;
  onToast: (msg: string) => void;
}

const BEAT_DAYS = ['Daily', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export const SalesmanCustomersView: React.FC<SalesmanCustomersViewProps> = ({
  customers,
  repName,
  entries,
  receipts,
  onAddCustomer,
  onLogVisit,
  onRecordPayment,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vatNo, setVatNo] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState('');
  const [beatDay, setBeatDay] = useState('Daily');
  const [beatOrder, setBeatOrder] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [lat, setLat] = useState<number | undefined>(undefined);
  const [lng, setLng] = useState<number | undefined>(undefined);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  const balancesByCustomer = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) {
      if (e.t !== 'sale' || !e.cl.trim()) continue;
      if (repName && e.rep.trim().toLowerCase() !== repName.trim().toLowerCase()) continue;
      const amt = Number(e.amt) || 0;
      const paid = e.payStatus === 'pending' ? 0 : Number(e.paidAmt) || amt;
      const due = Math.max(0, amt - paid);
      if (due > 0) {
        const key = e.cl.trim().toLowerCase();
        map.set(key, Math.round(((map.get(key) || 0) + due) * 100) / 100);
      }
    }
    for (const r of receipts) {
      const key = r.customer.trim().toLowerCase();
      if (!key) continue;
      map.set(key, Math.max(0, Math.round(((map.get(key) || 0) - r.amt) * 100) / 100));
    }
    return map;
  }, [entries, receipts, repName]);

  const areas = useMemo(() => {
    const set = new Set<string>();
    customers.forEach((c) => {
      if (c.area?.trim()) set.add(c.area.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (areaFilter !== 'all' && (c.area || '').trim() !== areaFilter) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q) ||
          (c.area || '').toLowerCase().includes(q) ||
          (c.address || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ao = a.beatOrder ?? 9999;
        const bo = b.beatOrder ?? 9999;
        if (ao !== bo) return ao - bo;
        return a.name.localeCompare(b.name);
      });
  }, [customers, search, areaFilter]);

  const totalOutstanding = useMemo(() => {
    let sum = 0;
    balancesByCustomer.forEach((v) => {
      sum += v;
    });
    return Math.round(sum * 100) / 100;
  }, [balancesByCustomer]);

  const handleCaptureGps = async () => {
    setLocating(true);
    try {
      const c = await getCurrentCoords(8000);
      setLat(Number(c.lat.toFixed(6)));
      setLng(Number(c.lng.toFixed(6)));
      onToast(`GPS captured (${c.lat.toFixed(4)}, ${c.lng.toFixed(4)})`);
    } catch {
      onToast('Could not capture GPS. Allow location permission.');
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onToast('Enter outlet / customer name');
      return;
    }
    setSaving(true);
    try {
      await onAddCustomer({
        name: name.trim(),
        phone: phone.trim(),
        vatNo: vatNo.trim(),
        address: address.trim(),
        area: area.trim() || undefined,
        beatDay,
        beatOrder: beatOrder ? Math.max(0, Math.floor(Number(beatOrder))) : undefined,
        creditLimit: creditLimit ? Math.max(0, Number(creditLimit)) : undefined,
        lat,
        lng,
        assignedRep: repName.trim() || undefined,
      });
      setName('');
      setPhone('');
      setVatNo('');
      setAddress('');
      setArea('');
      setBeatDay('Daily');
      setBeatOrder('');
      setCreditLimit('');
      setLat(undefined);
      setLng(undefined);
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
            <Store className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate leading-tight">
              Customers
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
              {customers.length} outlets · {fmtSAR(totalOutstanding)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="min-h-[38px] px-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Add</span>
        </button>
      </div>

      {/* Search + Area filter */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search shop, phone, area..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-sm text-[#141A17] dark:text-white"
          />
        </div>
        {areas.length > 0 && (
          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] text-xs font-bold text-[#141A17] dark:text-white"
          >
            <option value="all">All Areas ({customers.length})</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Outlet list */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-dashed border-[#cfddd6] dark:border-[#314139] p-10 text-center space-y-2">
          <Store className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-[#141A17] dark:text-white">No outlets found</div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tap “Add Outlet” to register a new shop with GPS & credit limit.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((c) => {
            const due = balancesByCustomer.get(c.name.trim().toLowerCase()) || 0;
            const overLimit =
              typeof c.creditLimit === 'number' && c.creditLimit > 0 && due > c.creditLimit;
            return (
              <div
                key={c.id || c.name}
                className={`rounded-2xl border p-4 space-y-2.5 ${
                  overLimit
                    ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800/70'
                    : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {typeof c.beatOrder === 'number' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#eef4f1] dark:bg-[#1c2420] text-[10px] font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                          #{c.beatOrder}
                        </span>
                      )}
                      <h3 className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                        {c.name}
                      </h3>
                      {c.area && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950/60 text-[10px] font-bold text-sky-800 dark:text-sky-300">
                          {c.area}
                        </span>
                      )}
                      {c.beatDay && (
                        <span className="px-1.5 py-0.5 rounded bg-[#eef4f1] dark:bg-[#232f29] text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          {c.beatDay}
                        </span>
                      )}
                    </div>
                    {c.address && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {c.address}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-num text-slate-500 dark:text-slate-400">
                      {c.phone && (
                        <a
                          href={`tel:${c.phone}`}
                          className="inline-flex items-center gap-1 font-semibold text-[#0e7562] dark:text-[#2de2c4] hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{c.phone}</span>
                        </a>
                      )}
                      {typeof c.creditLimit === 'number' && c.creditLimit > 0 && (
                        <span>Limit: {fmtSAR(c.creditLimit)}</span>
                      )}
                      {c.vatNo && <span>VAT: {c.vatNo}</span>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-semibold uppercase text-slate-400">
                      Outstanding
                    </div>
                    <div
                      className={`text-sm font-num font-bold ${
                        overLimit
                          ? 'text-rose-600 dark:text-rose-400'
                          : due > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {fmtSAR(due)}
                    </div>
                    {overLimit && (
                      <div className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                        <AlertTriangle className="w-3 h-3" /> Over Limit
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#e2ece7] dark:border-[#26322c]">
                  {typeof c.lat === 'number' && typeof c.lng === 'number' && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Navigate</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                  {onRecordPayment && (
                    <button
                      type="button"
                      onClick={() => onRecordPayment(c.name)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-[#141A17] dark:text-white"
                    >
                      Collect
                    </button>
                  )}
                  {onLogVisit && (
                    <button
                      type="button"
                      onClick={() => onLogVisit(c.name)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-[#141A17] dark:text-white"
                    >
                      Log Visit
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Outlet Modal */}
      {showAdd && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4"
          onClick={() => setShowAdd(false)}
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-3xl p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#141A17] dark:text-white">
                Add New Outlet / Customer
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
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Shop / Customer Name *"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
              />
              <input
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Area / Route"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
              />
            </div>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Address / Landmark"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={beatDay}
                onChange={(e) => setBeatDay(e.target.value)}
                className="min-h-[42px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-[#141A17] dark:text-white"
              >
                {BEAT_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="1"
                value={beatOrder}
                onChange={(e) => setBeatOrder(e.target.value)}
                placeholder="Order #"
                className="min-h-[42px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-num text-[#141A17] dark:text-white"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="Credit Limit"
                className="min-h-[42px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-num text-[#141A17] dark:text-white"
              />
            </div>
            <input
              type="text"
              value={vatNo}
              onChange={(e) => setVatNo(e.target.value)}
              placeholder="VAT No (optional)"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
            />
            <button
              type="button"
              disabled={locating}
              onClick={() => void handleCaptureGps()}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <MapPin className="w-4 h-4" />
              <span>
                {locating
                  ? 'Getting GPS…'
                  : lat !== undefined && lng !== undefined
                  ? `GPS Saved: ${lat.toFixed(4)}, ${lng.toFixed(4)}`
                  : 'Capture Current GPS Coordinates'}
              </span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Outlet'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
