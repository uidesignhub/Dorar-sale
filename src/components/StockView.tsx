import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  LayoutGrid,
  Link2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Table2,
  X,
} from 'lucide-react';
import {
  OIL_GROUPS,
  computeStock,
  computeStockForDate,
  fmt,
  fmtSAR,
  getProductGroups,
  shiftDateISO,
  todayISO,
} from '../data/seed';
import { shareTextSummary } from '../lib/shareSummary';
import { Product, SheetId, UserRole, ViewScope, WarehouseState } from '../types/warehouse';
import { DatePickerBar } from './DatePickerBar';
import { SheetSwitcher } from './SheetSwitcher';
import { useI18n } from '../lib/i18n';

interface StockViewProps {
  state: WarehouseState;
  userRole: UserRole;
  scope: ViewScope;
  onScopeChange: (s: ViewScope) => void;
  date: string;
  onDateChange: (d: string) => void;
  onUpdateOpening: (sheet: SheetId, index: number, opening: number) => void;
  onUpdatePrice: (sheet: SheetId, index: number, price: number, syncBoth?: boolean) => void;
  onRenameProduct: (index: number, group: string, size: string, scheme?: string) => void;
  onToggleHideProduct: (index: number, hide: boolean) => void;
  onAddProduct: (
    targetSheet: SheetId,
    product: Product,
    openings?: { warehouse: number; shop: number }
  ) => void;
  onToast: (msg: string) => void;
}

type StockFilter = 'all' | 'low' | 'eggs' | 'oils' | 'archived';
type StockMode = 'daily' | 'alltime';

export const StockView: React.FC<StockViewProps> = ({
  state,
  userRole,
  scope: rawScope,
  onScopeChange,
  date,
  onDateChange,
  onUpdateOpening,
  onUpdatePrice,
  onRenameProduct,
  onToggleHideProduct,
  onAddProduct,
  onToast,
}) => {
  const { t } = useI18n();
  const isShopOnly = userRole === 'shop_staff';
  const isWarehouseOnly = userRole === 'warehouse_staff';
  const isSalesman = userRole === 'salesman';
  const isRestrictedStaff = isShopOnly || isWarehouseOnly || isSalesman;
  const scope: ViewScope = isShopOnly
    ? 'shop'
    : isWarehouseOnly
    ? 'warehouse'
    : rawScope;
  const [stockMode, setStockMode] = useState<StockMode>('daily');
  const [syncPriceBoth, setSyncPriceBoth] = useState(true);
  const [filter, setFilter] = useState<StockFilter>('all');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [newGroup, setNewGroup] = useState('');
  const [newSize, setNewSize] = useState('');
  const [newWhOpen, setNewWhOpen] = useState('');
  const [newShopOpen, setNewShopOpen] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [renameTarget, setRenameTarget] = useState<{ idx: number; g: string; s: string; scheme?: string } | null>(
    null
  );

  const bumpOpening = (setter: React.Dispatch<React.SetStateAction<string>>, current: string, delta: number) => {
    const next = Math.max(0, Math.round(((Number(current) || 0) + delta) * 100) / 100);
    setter(next > 0 ? String(next) : '');
  };

  const today = todayISO();
  const isDaily = !isSalesman && stockMode === 'daily';

  const whStock = useMemo(
    () => (isDaily ? computeStockForDate(state, date) : computeStock(state)),
    [state, date, isDaily]
  );
  const shopStock = useMemo(
    () => (isDaily ? computeStockForDate(state.shop, date) : computeStock(state.shop)),
    [state.shop, date, isDaily]
  );
  const baseProducts = useMemo(
    () => (scope === 'shop' ? state.shop.P : state.P),
    [scope, state.shop.P, state.P]
  );
  const groups = useMemo(() => getProductGroups(baseProducts), [baseProducts]);

  const quickSizeSuggestions = useMemo(() => {
    const set = new Set<string>();
    const gUpper = newGroup.trim().toUpperCase();
    baseProducts.forEach((p) => {
      if (!gUpper || p.g.toUpperCase() === gUpper) {
        if (p.s) set.add(p.s);
      }
    });
    if (set.size === 0) {
      ['S', 'M', 'L', 'XL', 'XXL', '1.5L', '5L', '15L'].forEach((s) => set.add(s));
    }
    return Array.from(set).slice(0, 10);
  }, [baseProducts, newGroup]);

  const summary = useMemo(() => {
    let whTotal = 0;
    let shopTotal = 0;
    let totalClosing = 0;
    let eggsClosing = 0;
    let oilsClosing = 0;
    let lowCount = 0;
    let negativeCount = 0;
    let archivedCount = 0;
    const lowItems: { idx: number; name: string; closing: number; wh: number; sh: number }[] = [];

    baseProducts.forEach((p, idx) => {
      if (p.hidden) {
        archivedCount += 1;
        return;
      }
      const whC = whStock[idx]?.c ?? 0;
      const shC = shopStock[idx]?.c ?? 0;
      const c = scope === 'warehouse' ? whC : scope === 'shop' ? shC : whC + shC;

      whTotal += whC;
      shopTotal += shC;
      totalClosing += c;
      if (OIL_GROUPS.has(p.g)) oilsClosing += c;
      else eggsClosing += c;
      if (c <= 20) {
        lowCount += 1;
        lowItems.push({ idx, name: `${p.g} ${p.s}`, closing: c, wh: whC, sh: shC });
      }
      if (c < 0) negativeCount += 1;
    });

    lowItems.sort((a, b) => a.closing - b.closing);
    return {
      whTotal,
      shopTotal,
      totalClosing,
      eggsClosing,
      oilsClosing,
      lowCount,
      negativeCount,
      archivedCount,
      lowItems,
    };
  }, [baseProducts, whStock, shopStock, scope]);

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const zeroMetric = { open: 0, i: 0, r: 0, o: 0, c: 0 };
    return groups
      .filter((g) => {
        if (selectedBrand !== 'all' && g !== selectedBrand) return false;
        if (filter === 'eggs') return !OIL_GROUPS.has(g);
        if (filter === 'oils') return OIL_GROUPS.has(g);
        return true;
      })
      .map((g) => {
        const rows = baseProducts
          .map((p, idx) => {
            const wh = whStock[idx] || zeroMetric;
            const sh = shopStock[idx] || zeroMetric;
            const activeMetric = scope === 'shop' ? sh : wh;
            const activeProduct = scope === 'shop' ? state.shop.P[idx] || p : p;
            const combinedClose = wh.c + sh.c;
            const displayClose = scope === 'combined' ? combinedClose : activeMetric.c;
            const dayOpen =
              'open' in activeMetric ? Number(activeMetric.open) || 0 : Number(activeProduct.o) || 0;
            return {
              p: activeProduct,
              idx,
              wh,
              sh,
              activeMetric,
              dayOpen,
              combinedClose,
              displayClose,
            };
          })
          .filter(({ p, displayClose }) => {
            if (p.g !== g) return false;
            if (filter === 'archived') {
              if (!p.hidden) return false;
            } else {
              if (p.hidden) return false;
              if (filter === 'low' && displayClose > 20) return false;
            }
            if (q && !`${p.g} ${p.s}`.toLowerCase().includes(q)) return false;
            return true;
          });
        return { group: g, rows };
      })
      .filter((sec) => sec.rows.length > 0);
  }, [groups, filter, selectedBrand, search, baseProducts, state.shop.P, whStock, shopStock, scope]);

  const handleAddProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const g = newGroup.trim().toUpperCase();
    const s = newSize.trim();
    if (!g || !s) return;
    const target: SheetId = scope === 'shop' ? 'shop' : 'warehouse';
    const whOpen = Number(newWhOpen) || 0;
    const shopOpen = Number(newShopOpen) || 0;
    onAddProduct(
      target,
      {
        g,
        s,
        o: target === 'shop' ? shopOpen : whOpen,
        p: Math.max(0, Number(newPrice) || 0),
      },
      { warehouse: whOpen, shop: shopOpen }
    );
    setNewGroup('');
    setNewSize('');
    setNewWhOpen('');
    setNewShopOpen('');
    setNewPrice('');
    setAddOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex-1 min-w-0">
          {isSalesman
            ? 'Live available stock'
            : isDaily
            ? 'Daily Open / In / Out'
            : isRestrictedStaff
            ? 'View-only stock'
            : scope === 'combined'
            ? 'WH + Shop combined'
            : scope === 'shop'
            ? 'Shop · All-time ledger'
            : 'WH · All-time ledger'}
        </p>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const label =
                scope === 'combined'
                  ? 'Total (WH + Shop)'
                  : scope === 'shop'
                  ? 'Shop'
                  : 'Warehouse';
              const lines = isSalesman
                ? [
                    `Dorar Available Stock — ${label}`,
                    `Total Available: ${fmt(summary.totalClosing)} qty`,
                    '---',
                    ...filteredSections.flatMap((sec) => [
                      `[${sec.group}]`,
                      ...sec.rows.map((r) => {
                        const livePrice =
                          Number(r.p.p) > 0
                            ? Number(r.p.p)
                            : scope === 'combined'
                            ? Number(state.shop.P[r.idx]?.p) || 0
                            : 0;
                        const pricePart =
                          livePrice > 0 ? ` · Price ${fmtSAR(livePrice)}` : '';
                        return scope === 'combined'
                          ? `  ${r.p.s}: ${fmt(r.combinedClose)} (WH ${fmt(r.wh.c)} · Shop ${fmt(r.sh.c)})${pricePart}`
                          : `  ${r.p.s}: ${fmt(r.activeMetric.c)}${pricePart}`;
                      }),
                    ]),
                  ]
                : [
                    `Dorar Closing Stock — ${label} (${isDaily ? date : 'All Time'})`,
                    `Total Closing: ${fmt(summary.totalClosing)} units`,
                    '---',
                    ...filteredSections.flatMap((sec) =>
                      sec.rows.map((r) =>
                        scope === 'combined'
                          ? `${r.p.g} ${r.p.s}: WH ${fmt(r.wh.c)} | SH ${fmt(r.sh.c)} | Total ${fmt(r.combinedClose)}`
                          : `${r.p.g} ${r.p.s}: Open ${fmt(isDaily ? r.dayOpen : r.p.o)} | In ${fmt(r.activeMetric.i + r.activeMetric.r)} | Out ${fmt(r.activeMetric.o)} | Close ${fmt(r.activeMetric.c)}`
                      )
                    ),
                  ];
              void shareTextSummary(isSalesman ? 'Available Stock' : 'Closing Stock', lines.join('\n'), onToast);
            }}
            aria-label="Share stock summary"
            title="Share stock summary"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] border border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4] flex items-center justify-center hover:bg-[#d2f5eb] dark:hover:bg-[#1d3a2c] transition-colors shrink-0"
          >
            <Share2 className="w-4 h-4" />
          </button>
          {!isRestrictedStaff && (
            <button
              type="button"
              onClick={() => {
                setAddOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    requestAnimationFrame(() => {
                      document
                        .getElementById('quick-add-stock-form')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    });
                  }
                  return next;
                });
              }}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                addOpen
                  ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                  : 'border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-slate-800 dark:text-white hover:bg-[#eef4f1] dark:hover:bg-[#222c27]'
              }`}
            >
              {addOpen ? (
                <X className="w-4 h-4 stroke-[2.5]" />
              ) : (
                <Plus className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d] stroke-[2.5]" />
              )}
              <span>{addOpen ? 'Close' : 'Add Item'}</span>
            </button>
          )}
        </div>
      </div>

      {(!isRestrictedStaff || isSalesman) && (
        <SheetSwitcher scope={scope} onChange={onScopeChange} combinedLabel="Total (Both)" />
      )}

      {/* Daily Rolling vs All-Time Mode Switch + Date Picker (Hidden for Salesman) */}
      {!isSalesman && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
          role="tablist"
          aria-label="Stock calculation mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isDaily}
            onClick={() => setStockMode('daily')}
            className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isDaily
                ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
            }`}
          >
            Daily (Open → Close)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isDaily}
            onClick={() => setStockMode('alltime')}
            className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !isDaily
                ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
            }`}
          >
            {isRestrictedStaff ? 'All Time' : 'All Time (Edit Open)'}
          </button>
        </div>

        {isDaily && (
          <DatePickerBar
            date={date}
            onChange={onDateChange}
            ariaLabel="Stock date"
            compact
            className="w-full sm:w-auto sm:min-w-[290px]"
          />
        )}
      </div>
      )}

      {/* Admin Sync Price Toggle & High Entry Count Notice */}
      {!isRestrictedStaff && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {scope !== 'combined' && (
            <button
              type="button"
              aria-pressed={syncPriceBoth}
              onClick={() => setSyncPriceBoth((v) => !v)}
              className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                syncPriceBoth
                  ? 'bg-[#e6fbf5] dark:bg-[#162c22] border-[#8be8d5] dark:border-[#1e5846] text-[#0e7562] dark:text-[#2de2c4]'
                  : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c] text-slate-600 dark:text-slate-400'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {syncPriceBoth ? 'Price sync: WH & Shop together' : 'Price sync: This sheet only'}
              </span>
            </button>
          )}
          {(state.E.length >= 480 || state.shop.E.length >= 480) && (
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              Near 500 entry load limit — export backup CSV in Tools soon.
            </span>
          )}
        </div>
      )}

      {/* Modern Carbon/Moss/Lime Hero Summary Card (stacked mobile, horizontal desktop) */}
      <section
        className={`relative overflow-hidden bg-gradient-to-b lg:bg-gradient-to-r from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white rounded-2xl shadow-lg shadow-black/25 ${
          isSalesman ? 'p-3.5 sm:p-5 space-y-2.5 sm:space-y-4 lg:space-y-0' : 'p-5 lg:px-6 lg:py-5 space-y-4 lg:space-y-0'
        } lg:grid lg:grid-cols-12 lg:items-center lg:gap-6`}
      >
        <div
          className="pointer-events-none absolute -top-20 left-1/3 w-64 h-40 rounded-full bg-[#2de2c4]/18 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-2.5 lg:col-span-5">
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSelectedBrand('all');
            }}
            className="text-left"
          >
            <p className="text-[11px] sm:text-xs font-semibold text-[#2de2c4] flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              <span>
                {isSalesman
                  ? scope === 'combined'
                    ? t('total_available_stock')
                    : scope === 'shop'
                    ? t('shop_available_stock')
                    : t('wh_available_stock')
                  : scope === 'combined'
                  ? 'Total Combined Stock'
                  : scope === 'shop'
                  ? 'Shop Closing Stock'
                  : 'Warehouse Closing Stock'}
              </span>
            </p>
            <div
              className={`mt-0.5 font-num font-bold tracking-tight text-[#c8ff4d] leading-tight ${
                isSalesman ? 'text-3xl sm:text-5xl' : 'text-4xl sm:text-5xl'
              }`}
            >
              {fmt(summary.totalClosing)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-num flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{isSalesman ? t('live_qty') : isDaily ? date : 'All-Time Ledger'}</span>
              <span className="opacity-40">·</span>
              <span>{groups.length} {t('brands')}</span>
            </div>
          </button>

          {summary.lowCount > 0 && (
            <button
              type="button"
              onClick={() => setFilter((f) => (f === 'low' ? 'all' : 'low'))}
              className={`text-right rounded-2xl bg-amber-500/15 border border-amber-400/35 hover:bg-amber-500/25 transition-colors ${
                isSalesman ? 'px-2.5 py-1.5 sm:px-3.5 sm:py-2' : 'px-3.5 py-2'
              }`}
            >
              <div className="text-[10px] sm:text-[11px] text-amber-200 flex items-center justify-end gap-1">
                <AlertTriangle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                <span>{t('low_stock')}</span>
              </div>
              <div className="mt-0.5 text-xs sm:text-sm font-num font-bold text-amber-300">
                {summary.lowCount} {summary.lowCount === 1 ? t('item') : t('items')}
                {summary.negativeCount > 0 ? ` · ${summary.negativeCount} ${t('short')}` : ''}
              </div>
            </button>
          )}
        </div>

        <div
          className={`relative grid grid-cols-2 sm:grid-cols-4 border-t border-white/10 lg:border-t-0 lg:border-s lg:border-white/10 lg:ps-6 lg:pt-0 lg:col-span-7 ${
            isSalesman ? 'gap-2 pt-2' : 'gap-2.5 pt-2'
          }`}
        >
          {scope === 'combined' ? (
            <>
              <button
                type="button"
                onClick={() => onScopeChange('warehouse')}
                className={`text-left rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all ${
                  isSalesman ? 'p-2.5 sm:p-3' : 'p-3'
                }`}
              >
                <div className="text-[10px] sm:text-[11px] text-slate-300">Warehouse</div>
                <div className="mt-0.5 text-sm sm:text-base font-num font-bold text-[#2de2c4]">
                  {fmt(summary.whTotal)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onScopeChange('shop')}
                className={`text-left rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all ${
                  isSalesman ? 'p-2.5 sm:p-3' : 'p-3'
                }`}
              >
                <div className="text-[10px] sm:text-[11px] text-slate-300">Shop</div>
                <div className="mt-0.5 text-sm sm:text-base font-num font-bold text-sky-300">
                  {fmt(summary.shopTotal)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setFilter((f) => (f === 'eggs' ? 'all' : 'eggs'))}
                className={`text-left rounded-2xl p-3 border transition-all ${
                  filter === 'eggs'
                    ? 'bg-[#c8ff4d]/15 border-[#c8ff4d]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="text-[11px] text-slate-300">Eggs</div>
                <div className="mt-1 text-base font-num font-bold text-[#c8ff4d]">
                  {fmt(summary.eggsClosing)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setFilter((f) => (f === 'oils' ? 'all' : 'oils'))}
                className={`text-left rounded-2xl p-3 border transition-all ${
                  filter === 'oils'
                    ? 'bg-[#2de2c4]/15 border-[#2de2c4]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="text-[11px] text-slate-300">Oils</div>
                <div className="mt-1 text-base font-num font-bold text-white">
                  {fmt(summary.oilsClosing)}
                </div>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setFilter((f) => (f === 'eggs' ? 'all' : 'eggs'))}
                className={`text-left rounded-2xl p-3 border transition-all ${
                  filter === 'eggs'
                    ? 'bg-[#c8ff4d]/15 border-[#c8ff4d]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="text-[11px] text-slate-300">Eggs</div>
                <div className="mt-1 text-base font-num font-bold text-[#c8ff4d]">
                  {fmt(summary.eggsClosing)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setFilter((f) => (f === 'oils' ? 'all' : 'oils'))}
                className={`text-left rounded-2xl p-3 border transition-all ${
                  filter === 'oils'
                    ? 'bg-[#2de2c4]/15 border-[#2de2c4]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="text-[11px] text-slate-300">Oils</div>
                <div className="mt-1 text-base font-num font-bold text-[#2de2c4]">
                  {fmt(summary.oilsClosing)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setFilter((f) => (f === 'low' ? 'all' : 'low'))}
                className={`text-left rounded-2xl p-3 border transition-all ${
                  filter === 'low'
                    ? 'bg-amber-500/25 border-amber-300'
                    : 'bg-amber-500/10 border-amber-400/25 hover:bg-amber-500/15'
                }`}
              >
                <div className="text-[11px] text-amber-200">Low (≤ 20)</div>
                <div className="mt-1 text-base font-num font-bold text-amber-300">
                  {summary.lowCount}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setFilter((f) => (f === 'low' ? 'all' : 'low'))}
                className={`text-left rounded-2xl p-3 border transition-all ${
                  summary.negativeCount > 0
                    ? 'bg-rose-500/15 border-rose-400/30 hover:bg-rose-500/20'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="text-[11px] text-rose-200">Short (&lt; 0)</div>
                <div
                  className={`mt-1 text-base font-num font-bold ${
                    summary.negativeCount > 0 ? 'text-rose-300' : 'text-white'
                  }`}
                >
                  {summary.negativeCount}
                </div>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Inline Clickable Quick Add Stock Item Card (Admin only) */}
      {!isRestrictedStaff && addOpen && (
        <form
          id="quick-add-stock-form"
          onSubmit={handleAddProductSubmit}
          className="bg-white dark:bg-[#141A17] border-2 border-[#a8e328] dark:border-[#c8ff4d]/70 rounded-2xl p-4 space-y-3.5 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d] stroke-[2.5]" />
              <span className="text-sm font-bold text-[#141A17] dark:text-white">
                Quick Add Stock Item
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="min-h-[32px] px-2.5 rounded-lg border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-slate-600 dark:text-slate-300"
            >
              Cancel
            </button>
          </div>

          {/* 1. Brand Chips + Input */}
          <div className="space-y-2">
            <label
              htmlFor="stock-add-brand"
              className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
            >
              Brand / Group *
            </label>
            {groups.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {groups.map((g) => {
                  const active = newGroup.trim().toUpperCase() === g.toUpperCase();
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setNewGroup(g)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-all ${
                        active
                          ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                          : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            )}
            <input
              id="stock-add-brand"
              type="text"
              required
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              placeholder="Tap a brand above or type new (e.g. QARYAH)"
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
            />
          </div>

          {/* 2. Size Quick Chips + Custom Input & Price */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-7 space-y-1.5">
              <label
                htmlFor="stock-add-size"
                className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
              >
                Size / Pack *
              </label>
              <input
                id="stock-add-size"
                type="text"
                required
                value={newSize}
                onChange={(e) => setNewSize(e.target.value)}
                placeholder="e.g. XXL, L, 5L"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
              />
              {quickSizeSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {quickSizeSuggestions.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setNewSize(sz)}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold border transition-all ${
                        newSize.trim().toLowerCase() === sz.toLowerCase()
                          ? 'bg-[#2de2c4] border-[#2de2c4] text-[#0a0c0a]'
                          : 'bg-white dark:bg-[#0d110f] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-5">
              <label
                htmlFor="stock-add-price"
                className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Price (SAR)
              </label>
              <input
                id="stock-add-price"
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm font-num font-semibold text-[#141A17] dark:text-white"
              />
            </div>
          </div>

          {/* 3. WH & Shop Opening Steppers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="stock-add-wh"
                className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
              >
                WH Opening Qty
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => bumpOpening(setNewWhOpen, newWhOpen, -5)}
                  aria-label="Decrease warehouse opening"
                  className="min-h-[44px] min-w-[40px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white"
                >
                  −
                </button>
                <input
                  id="stock-add-wh"
                  type="number"
                  inputMode="numeric"
                  value={newWhOpen}
                  onChange={(e) => setNewWhOpen(e.target.value)}
                  placeholder="0"
                  className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-center text-base font-num font-bold text-[#141A17] dark:text-[#c8ff4d]"
                />
                <button
                  type="button"
                  onClick={() => bumpOpening(setNewWhOpen, newWhOpen, 5)}
                  aria-label="Increase warehouse opening"
                  className="min-h-[44px] min-w-[40px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="stock-add-shop"
                className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
              >
                Shop Opening Qty
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => bumpOpening(setNewShopOpen, newShopOpen, -5)}
                  aria-label="Decrease shop opening"
                  className="min-h-[44px] min-w-[40px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white"
                >
                  −
                </button>
                <input
                  id="stock-add-shop"
                  type="number"
                  inputMode="numeric"
                  value={newShopOpen}
                  onChange={(e) => setNewShopOpen(e.target.value)}
                  placeholder="0"
                  className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#0d110f] border border-[#b4c9bf] dark:border-[#3a4f45] text-center text-base font-num font-bold text-[#141A17] dark:text-[#2de2c4]"
                />
                <button
                  type="button"
                  onClick={() => bumpOpening(setNewShopOpen, newShopOpen, 5)}
                  aria-label="Increase shop opening"
                  className="min-h-[44px] min-w-[40px] rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-base font-bold text-[#141A17] dark:text-white"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-[#0e7562] dark:text-[#2de2c4]">
              Syncs live to Warehouse, Shop &amp; Salesman pages
            </span>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[46px] px-5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Save Stock Item</span>
            </button>
          </div>
        </form>
      )}

      {/* Low Stock Restock Alert Banner */}
      {summary.lowItems.length > 0 && filter !== 'archived' && (
        <section className="rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                Restock Alert · {summary.lowItems.length}{' '}
                {summary.lowItems.length === 1 ? 'item' : 'items'} ≤ 20
                {summary.negativeCount > 0 ? ` (${summary.negativeCount} short)` : ''}
              </div>
              <div className="text-[11px] text-amber-800/90 dark:text-amber-300/80 truncate">
                {summary.lowItems
                  .slice(0, 4)
                  .map((i) => `${i.name} (${fmt(i.closing)})`)
                  .join(' · ')}
                {summary.lowItems.length > 4 ? ` +${summary.lowItems.length - 4} more` : ''}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {filter !== 'low' && (
              <button
                type="button"
                onClick={() => setFilter('low')}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#141A17] border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold whitespace-nowrap"
              >
                View Low
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const label =
                  scope === 'combined'
                    ? 'Total (WH + Shop)'
                    : scope === 'shop'
                    ? 'Shop'
                    : 'Warehouse';
                const lines = [
                  `Dorar Low Stock Alert — ${label} (${isDaily ? date : 'All Time'})`,
                  '---',
                  ...summary.lowItems.map((i) =>
                    scope === 'combined'
                      ? `${i.closing < 0 ? 'SHORT' : 'LOW'} · ${i.name}: WH ${fmt(i.wh)} | SH ${fmt(i.sh)} | Total ${fmt(i.closing)}`
                      : `${i.closing < 0 ? 'SHORT' : 'LOW'} · ${i.name}: ${fmt(i.closing)} left`
                  ),
                ];
                void shareTextSummary('Restock Alert', lines.join('\n'), onToast);
              }}
              aria-label="Share alert"
              title="Share alert"
              className="min-h-[34px] min-w-[34px] rounded-lg bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] inline-flex items-center justify-center transition-colors shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Filter, Search & Clickable Brand Chips */}
      <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-3 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand or pack size..."
              className="w-full min-h-[42px] pl-9 pr-8 py-1.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear stock search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Filter stock items"
            className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'low', label: `Low (${summary.lowCount})` },
                { id: 'eggs', label: 'Eggs' },
                { id: 'oils', label: 'Oils' },
                ...(!isRestrictedStaff && (summary.archivedCount > 0 || filter === 'archived')
                  ? [{ id: 'archived' as const, label: `Archived (${summary.archivedCount})` }]
                  : []),
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}

            {/* Cards / Table View Toggle */}
            <div className="ml-auto inline-flex items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                aria-label="Card view"
                className={`pb-2.5 pt-1 border-b-2 bg-transparent flex items-center gap-1 text-[12px] whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === 'cards'
                    ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                className={`pb-2.5 pt-1 border-b-2 bg-transparent flex items-center gap-1 text-[12px] whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
            </div>
          </div>
        </div>

        {/* Clickable Brand Filter Chips */}
        {groups.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-[#e2ece7] dark:border-[#26322c]">
            <button
              type="button"
              onClick={() => setSelectedBrand('all')}
              className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 border transition-all ${
                selectedBrand === 'all'
                  ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                  : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
              }`}
            >
              All Brands
            </button>
            {groups.map((g) => {
              const active = selectedBrand === g;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setSelectedBrand((prev) => (prev === g ? 'all' : g))}
                  className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 border transition-all ${
                    active
                      ? 'bg-[#c8ff4d] border-[#a8e328] text-[#0a0c0a]'
                      : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Product Group Cards / Table */}
      {filteredSections.length === 0 ? (
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {baseProducts.length === 0
            ? 'No stock items loaded yet.'
            : 'No stock items match your filter.'}
        </div>
      ) : viewMode === 'cards' ? (
        <div className="space-y-4">
          {filteredSections.map(({ group, rows }) => {
            const whGroupTotal = rows.reduce((acc, r) => acc + r.wh.c, 0);
            const shGroupTotal = rows.reduce((acc, r) => acc + r.sh.c, 0);
            const groupTotal = rows.reduce((acc, r) => acc + r.displayClose, 0);

            if (isSalesman) {
              return (
                <section key={group} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <h2 className="text-[11px] font-bold tracking-wider uppercase text-[#0e7562] dark:text-[#2de2c4]">
                      {group}
                    </h2>
                    {scope === 'combined' ? (
                      <span className="text-[11px] font-num text-slate-500 dark:text-slate-400">
                        {t('wh')} {fmt(whGroupTotal)} · {t('shop')} {fmt(shGroupTotal)} ·{' '}
                        <strong className="text-[#141A17] dark:text-white">{fmt(groupTotal)}</strong>
                      </span>
                    ) : (
                      <span className="text-[11px] font-num font-bold text-[#141A17] dark:text-[#c8ff4d]">
                        {fmt(groupTotal)} {t('qty')}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {rows.map(({ p, idx, wh, sh, activeMetric, combinedClose }) => {
                      const qtyVal = scope === 'combined' ? combinedClose : activeMetric.c;
                      const isNeg = qtyVal < 0;
                      const isLow = qtyVal <= 20;
                      const livePrice =
                        Number(p.p) > 0
                          ? Number(p.p)
                          : scope === 'combined'
                          ? Number(state.shop.P[idx]?.p) || 0
                          : 0;
                      return (
                        <div
                          key={idx}
                          className={`rounded-xl border p-2.5 space-y-1.5 transition-colors ${
                            isNeg
                              ? 'bg-red-50/70 dark:bg-red-950/25 border-red-200 dark:border-red-900/60'
                              : isLow
                              ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/60'
                              : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
                          }`}
                        >
                          {/* Row 1: Size + Status Badge + Qty */}
                          <div className="flex items-baseline justify-between gap-1.5">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                                {p.s}
                              </span>
                              {isNeg && (
                                <span className="px-1 py-0.5 rounded bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 text-[9px] font-bold shrink-0">
                                  Short
                                </span>
                              )}
                              {!isNeg && isLow && (
                                <span className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[9px] font-bold shrink-0">
                                  Low
                                </span>
                              )}
                            </div>

                            <span
                              className={`text-base font-num font-bold leading-none shrink-0 ${
                                isNeg
                                  ? 'text-red-600 dark:text-red-400'
                                  : isLow
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#0e7562] dark:text-[#c8ff4d]'
                              }`}
                            >
                              {fmt(qtyVal)}
                            </span>
                          </div>

                          {/* Row 2: Today Price (live from Admin) */}
                          <div className="pt-1 border-t border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-1">
                            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                              Price
                            </span>
                            {livePrice > 0 ? (
                              <span className="text-[11px] font-num font-bold text-[#0e7562] dark:text-[#2de2c4] whitespace-nowrap">
                                {fmtSAR(livePrice)}
                              </span>
                            ) : (
                              <span className="text-[10px] font-num text-slate-400/70 dark:text-slate-500">
                                —
                              </span>
                            )}
                          </div>

                          {p.scheme && (
                            <div className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[9.5px] font-bold truncate">
                              {p.scheme}
                            </div>
                          )}

                          {scope === 'combined' && (
                            <div className="text-[9.5px] font-num text-slate-500 dark:text-slate-400 flex items-center gap-1 leading-none">
                              <span>WH {fmt(wh.c)}</span>
                              <span className="opacity-40">·</span>
                              <span>Shop {fmt(sh.c)}</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            }

            return (
              <section key={group} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="text-xs font-bold tracking-wider uppercase text-[#0e7562] dark:text-[#2de2c4]">
                    {group}
                  </h2>
                  {scope === 'combined' ? (
                    <span className="text-xs font-num text-slate-500 dark:text-slate-400">
                      WH {fmt(whGroupTotal)} · Shop {fmt(shGroupTotal)} ·{' '}
                      <strong className="text-[#141A17] dark:text-white">{fmt(groupTotal)}</strong>
                    </span>
                  ) : (
                    <span className="text-xs font-num font-bold text-[#141A17] dark:text-[#c8ff4d]">
                      Close {fmt(groupTotal)}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {rows.map(({ p, idx, wh, sh, activeMetric, dayOpen, combinedClose }) => {
                    const targetSheet: SheetId = scope === 'shop' ? 'shop' : 'warehouse';
                    const closeVal = scope === 'combined' ? combinedClose : activeMetric.c;
                    const isNeg = closeVal < 0;
                    const isLow = closeVal <= 20;
                    const priceVal = Number(p.p) || 0;

                    return (
                      <div
                        key={idx}
                        className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
                          isNeg
                            ? 'bg-red-50/70 dark:bg-red-950/25 border-red-200 dark:border-red-900/60'
                            : isLow
                            ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/60'
                            : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-base font-bold text-[#141A17] dark:text-white">
                                {p.s}
                              </span>
                              {isNeg && (
                                <span className="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-[10px] font-bold">
                                  Short
                                </span>
                              )}
                              {!isNeg && isLow && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                  Low
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                              <span>{p.g}</span>
                              {p.scheme && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                  {p.scheme}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`text-2xl font-num font-bold leading-none ${
                                isNeg
                                  ? 'text-red-600 dark:text-red-400'
                                  : isLow
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#0e7562] dark:text-[#c8ff4d]'
                              }`}
                            >
                              {fmt(closeVal)}
                            </div>
                            <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                              {scope === 'combined' ? 'Total qty' : 'Close qty'}
                            </div>
                          </div>
                        </div>

                        {scope === 'combined' ? (
                          <div className="grid grid-cols-3 gap-1.5 text-center">
                            <div className="rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] px-2 py-1.5">
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">WH</div>
                              <div className="text-xs font-num font-bold text-[#0e7562] dark:text-[#2de2c4]">
                                {fmt(wh.c)}
                              </div>
                            </div>
                            <div className="rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] px-2 py-1.5">
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">Shop</div>
                              <div className="text-xs font-num font-bold text-sky-700 dark:text-sky-300">
                                {fmt(sh.c)}
                              </div>
                            </div>
                            <div className="rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] px-2 py-1.5">
                              <div className="text-[10px] text-[#0e7562] dark:text-[#2de2c4]">Price</div>
                              <div className="text-xs font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                                {priceVal > 0 ? fmtSAR(priceVal) : '—'}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 gap-1.5 text-center">
                            <div className="rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] px-2 py-1.5">
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">Open</div>
                              <div className="text-xs font-num font-bold text-[#141A17] dark:text-white">
                                {fmt(isDaily ? dayOpen : p.o)}
                              </div>
                            </div>
                            <div className="rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] px-2 py-1.5">
                              <div className="text-[10px] text-[#0e7562] dark:text-[#2de2c4]">In</div>
                              <div className="text-xs font-num font-bold text-[#0e7562] dark:text-[#2de2c4]">
                                +{fmt(activeMetric.i + activeMetric.r)}
                              </div>
                            </div>
                            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/35 px-2 py-1.5">
                              <div className="text-[10px] text-rose-700 dark:text-rose-300">Out</div>
                              <div className="text-xs font-num font-bold text-rose-700 dark:text-rose-300">
                                −{fmt(activeMetric.o)}
                              </div>
                            </div>
                          </div>
                        )}

                        {scope !== 'combined' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e2ece7] dark:border-[#26322c]">
                            {isRestrictedStaff ? (
                              <span className="text-xs font-num font-bold text-[#0e7562] dark:text-[#c8ff4d]">
                                Price: {priceVal > 0 ? fmtSAR(priceVal) : '—'}
                              </span>
                            ) : (
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                                  <span>SAR</span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.01"
                                    min={0}
                                    value={priceVal || ''}
                                    placeholder="Price"
                                    onChange={(e) => {
                                      const v = parseFloat(e.target.value);
                                      onUpdatePrice(
                                        targetSheet,
                                        idx,
                                        Number.isFinite(v) && v >= 0 ? v : 0,
                                        syncPriceBoth
                                      );
                                    }}
                                    aria-label={`Price in SAR for ${p.g} ${p.s}`}
                                    className="w-20 min-h-[38px] px-2 text-center font-num text-xs font-bold rounded-xl bg-[#e6fbf5]/70 dark:bg-[#162c22]/70 border border-[#8be8d5] dark:border-[#1e5846] text-[#175c4a] dark:text-[#c8ff4d]"
                                  />
                                </label>
                                {!isDaily && (
                                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                                    <span>Open</span>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      value={p.o}
                                      onChange={(e) => {
                                        const v = parseFloat(e.target.value);
                                        onUpdateOpening(targetSheet, idx, Number.isFinite(v) ? v : 0);
                                      }}
                                      aria-label={`Opening stock for ${p.g} ${p.s}`}
                                      className="w-16 min-h-[38px] px-2 text-center font-num text-xs font-bold rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white"
                                    />
                                  </label>
                                )}
                              </div>
                            )}

                            {!isRestrictedStaff && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setRenameTarget({ idx, g: p.g, s: p.s, scheme: p.scheme || '' })}
                                  aria-label={`Rename ${p.g} ${p.s}`}
                                  className="min-h-[34px] min-w-[34px] rounded-full bg-transparent text-slate-500 hover:text-[#0e7562] dark:hover:text-[#2de2c4] hover:bg-[#eef4f1] dark:hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleHideProduct(idx, !p.hidden)}
                                  aria-label={
                                    p.hidden
                                      ? `Restore ${p.g} ${p.s}`
                                      : `Archive ${p.g} ${p.s}`
                                  }
                                  className={`min-h-[34px] min-w-[34px] rounded-xl border flex items-center justify-center ${
                                    p.hidden
                                      ? 'bg-[#e6fbf5] dark:bg-[#162c22] border-[#8be8d5] text-[#0e7562] dark:text-[#c8ff4d]'
                                      : 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-500 hover:text-amber-700 dark:hover:text-amber-400'
                                  }`}
                                >
                                  {p.hidden ? (
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  ) : (
                                    <Archive className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {filteredSections.map(({ group, rows }) => {
            const whGroupTotal = rows.reduce((acc, r) => acc + r.wh.c, 0);
            const shGroupTotal = rows.reduce((acc, r) => acc + r.sh.c, 0);
            const groupTotal = rows.reduce((acc, r) => acc + r.displayClose, 0);

            return (
              <section
                key={group}
                className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-[#eef4f1]/80 dark:bg-[#1c2420]/40 border-b border-[#e2ece7] dark:border-[#26322c] flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold tracking-wider uppercase text-slate-600 dark:text-slate-300">
                    {group}
                  </h2>
                  {scope === 'combined' ? (
                    <span className="text-xs font-num text-slate-500 dark:text-slate-400">
                      WH {fmt(whGroupTotal)} · Shop {fmt(shGroupTotal)} ·{' '}
                      <strong className="text-[#141A17] dark:text-white">
                        {fmt(groupTotal)}
                      </strong>
                    </span>
                  ) : (
                    <span className="text-xs font-semibold font-num text-slate-700 dark:text-slate-300">
                      {isSalesman ? `${fmt(groupTotal)} qty` : `Close ${fmt(groupTotal)}`}
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto">
                  {isSalesman ? (
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-[#e2ece7] dark:border-[#26322c]">
                          <th className="py-2 pl-4 pr-2 text-left">Size</th>
                          <th className="py-2 px-2 text-right">Qty</th>
                          {scope === 'combined' && (
                            <>
                              <th className="py-2 px-2 text-right">WH</th>
                              <th className="py-2 px-2 text-right">Shop</th>
                            </>
                          )}
                          <th className="py-2 pl-2 pr-4 text-right">Today Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e2ece7] dark:divide-[#26322c]">
                        {rows.map(({ p, idx, wh, sh, activeMetric, combinedClose }) => {
                          const qtyVal = scope === 'combined' ? combinedClose : activeMetric.c;
                          const isNeg = qtyVal < 0;
                          const isLow = qtyVal <= 20;
                          const livePrice =
                            Number(p.p) > 0
                              ? Number(p.p)
                              : scope === 'combined'
                              ? Number(state.shop.P[idx]?.p) || 0
                              : 0;
                          return (
                            <tr
                              key={idx}
                              className="hover:bg-[#eef4f1]/70 dark:hover:bg-[#222c27]/30"
                            >
                              <td className="py-2 pl-4 pr-2 text-xs font-bold text-[#141A17] dark:text-white whitespace-nowrap">
                                {p.s}
                              </td>
                              <td className="py-2 px-2 text-right whitespace-nowrap">
                                <span
                                  className={`text-xs font-num font-bold ${
                                    isNeg
                                      ? 'text-red-600 dark:text-red-400'
                                      : isLow
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-[#0e7562] dark:text-[#c8ff4d]'
                                  }`}
                                >
                                  {fmt(qtyVal)}
                                </span>
                                {isNeg && (
                                  <span className="ml-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
                                    Short
                                  </span>
                                )}
                                {!isNeg && isLow && (
                                  <span className="ml-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                    Low
                                  </span>
                                )}
                              </td>
                              {scope === 'combined' && (
                                <>
                                  <td className="py-2 px-2 text-right text-xs font-num text-slate-600 dark:text-slate-400">
                                    {fmt(wh.c)}
                                  </td>
                                  <td className="py-2 px-2 text-right text-xs font-num text-slate-600 dark:text-slate-400">
                                    {fmt(sh.c)}
                                  </td>
                                </>
                              )}
                              <td className="py-2 pl-2 pr-4 text-right font-num text-xs font-bold text-[#0e7562] dark:text-[#2de2c4] whitespace-nowrap">
                                {livePrice > 0 ? fmtSAR(livePrice) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : scope === 'combined' ? (
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-[#e2ece7] dark:border-[#26322c]">
                          <th className="py-2 pl-4 pr-2 text-left">Size</th>
                          <th className="py-2 px-2 text-right">Price</th>
                          <th className="py-2 px-2 text-right">WH</th>
                          <th className="py-2 px-2 text-right">Shop</th>
                          <th className="py-2 pl-2 pr-4 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e2ece7] dark:divide-[#26322c]">
                        {rows.map(({ p, idx, wh, sh, combinedClose }) => {
                          const isNeg = combinedClose < 0;
                          const isLow = combinedClose <= 20;
                          return (
                            <tr
                              key={idx}
                              className="hover:bg-[#eef4f1]/70 dark:hover:bg-[#222c27]/30"
                            >
                              <td className="py-2.5 pl-4 pr-2 font-semibold text-[#141A17] dark:text-white whitespace-nowrap">
                                {p.s}
                              </td>
                              <td className="py-2.5 px-2 text-right font-num text-xs text-[#0e7562] dark:text-[#c8ff4d] whitespace-nowrap">
                                {Number(p.p) > 0 ? fmtSAR(Number(p.p)) : '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-num text-slate-600 dark:text-slate-400">
                                {fmt(wh.c)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-num text-slate-600 dark:text-slate-400">
                                {fmt(sh.c)}
                              </td>
                              <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                                <span
                                  className={`font-num font-bold ${
                                    isNeg
                                      ? 'text-red-600 dark:text-red-400'
                                      : isLow
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-[#141A17] dark:text-white'
                                  }`}
                                >
                                  {fmt(combinedClose)}
                                </span>
                                {isNeg && (
                                  <span className="ml-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                                    Short
                                  </span>
                                )}
                                {!isNeg && isLow && (
                                  <span className="ml-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                    Low
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-[#e2ece7] dark:border-[#26322c]">
                          <th className="py-2 pl-4 pr-2 text-left">Size</th>
                          <th className="py-2 px-1 text-center">Price</th>
                          <th className="py-2 px-1 text-center">Open</th>
                          <th className="py-2 px-2 text-right">In</th>
                          <th className="py-2 px-2 text-right">Out</th>
                          <th className="py-2 pl-2 pr-4 text-right">Close</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e2ece7] dark:divide-[#26322c]">
                        {rows.map(({ p, idx, activeMetric, dayOpen }) => {
                          const isNeg = activeMetric.c < 0;
                          const isLow = activeMetric.c <= 20;
                          const targetSheet: SheetId = scope === 'shop' ? 'shop' : 'warehouse';
                          const priceVal = Number(p.p) || 0;
                          return (
                            <tr
                              key={idx}
                              className="hover:bg-[#eef4f1]/70 dark:hover:bg-[#222c27]/30"
                            >
                              <td className="py-2.5 pl-4 pr-2 font-semibold text-[#141A17] dark:text-white whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <span>{p.s}</span>
                                  {!isRestrictedStaff && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setRenameTarget({ idx, g: p.g, s: p.s, scheme: p.scheme || '' })
                                        }
                                        aria-label={`Rename ${p.g} ${p.s}`}
                                        title="Rename brand or size"
                                        className="p-1 rounded-md text-slate-400 hover:text-[#0e7562] dark:hover:text-[#2de2c4] hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]"
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onToggleHideProduct(idx, !p.hidden)}
                                        aria-label={
                                          p.hidden
                                            ? `Restore ${p.g} ${p.s}`
                                            : `Archive ${p.g} ${p.s}`
                                        }
                                        title={
                                          p.hidden
                                            ? 'Restore item to active stock'
                                            : 'Archive discontinued item (keeps history safe)'
                                        }
                                        className={`p-1 rounded-md ${
                                          p.hidden
                                            ? 'text-[#0e7562] dark:text-[#c8ff4d] hover:bg-[#e6fbf5] dark:hover:bg-[#162c22]'
                                            : 'text-slate-400 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                        }`}
                                      >
                                        {p.hidden ? (
                                          <RotateCcw className="w-3 h-3" />
                                        ) : (
                                          <Archive className="w-3 h-3" />
                                        )}
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                              <td className="py-1.5 px-1 text-center">
                                {isRestrictedStaff ? (
                                  <span className="font-num text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] whitespace-nowrap">
                                    {priceVal > 0 ? fmtSAR(priceVal) : '—'}
                                  </span>
                                ) : (
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.01"
                                    min={0}
                                    value={priceVal || ''}
                                    placeholder="SAR"
                                    onChange={(e) => {
                                      const v = parseFloat(e.target.value);
                                      onUpdatePrice(
                                        targetSheet,
                                        idx,
                                        Number.isFinite(v) && v >= 0 ? v : 0,
                                        syncPriceBoth
                                      );
                                    }}
                                    aria-label={`Price in SAR for ${p.g} ${p.s}`}
                                    className="w-16 min-h-[38px] px-1.5 py-1 text-center font-num text-xs font-semibold rounded-xl bg-[#e6fbf5]/60 dark:bg-[#162c22]/60 border border-[#8be8d5] dark:border-[#1e5846] text-[#175c4a] dark:text-[#c8ff4d] placeholder:text-slate-400/80 focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#c8ff4d]"
                                  />
                                )}
                              </td>
                              <td className="py-1.5 px-1 text-center">
                                {isDaily || isRestrictedStaff ? (
                                  <span className="font-num text-xs font-semibold text-[#0e7562] dark:text-[#2de2c4]">
                                    {fmt(isDaily ? dayOpen : p.o)}
                                  </span>
                                ) : (
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    value={p.o}
                                    onChange={(e) => {
                                      const v = parseFloat(e.target.value);
                                      onUpdateOpening(targetSheet, idx, Number.isFinite(v) ? v : 0);
                                    }}
                                    aria-label={`Opening stock for ${p.g} ${p.s}`}
                                    className="w-14 min-h-[38px] px-1 py-1 text-center font-num text-xs font-medium rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[#141A17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#c8ff4d]/40 focus:border-[#a8e328]"
                                  />
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-right font-num text-slate-600 dark:text-slate-400">
                                {fmt(activeMetric.i + activeMetric.r)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-num text-slate-600 dark:text-slate-400">
                                {fmt(activeMetric.o)}
                              </td>
                              <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                                <span
                                  className={`font-num font-bold ${
                                    isNeg
                                      ? 'text-red-600 dark:text-red-400'
                                      : isLow
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-[#141A17] dark:text-white'
                                  }`}
                                >
                                  {fmt(activeMetric.c)}
                                </span>
                                {isNeg && (
                                  <span className="ml-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                                    Short
                                  </span>
                                )}
                                {!isNeg && isLow && (
                                  <span className="ml-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                    Low
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}



      {renameTarget && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 backdrop-blur-xs p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onRenameProduct(renameTarget.idx, renameTarget.g, renameTarget.s, renameTarget.scheme);
              setRenameTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm max-h-[calc(100dvh-108px)] sm:max-h-[88vh] overflow-y-auto bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-5 shadow-xl space-y-4"
          >
            <div className="w-10 h-1.5 bg-slate-200 dark:bg-[#283730] rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141A17] dark:text-white">
                Rename Stock Item
              </h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Brand / Group
                </label>
                <input
                  type="text"
                  required
                  value={renameTarget.g}
                  onChange={(e) => setRenameTarget({ ...renameTarget, g: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Size / Pack
                </label>
                <input
                  type="text"
                  required
                  value={renameTarget.s}
                  onChange={(e) => setRenameTarget({ ...renameTarget, s: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Active Scheme / Offer (optional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={renameTarget.scheme || ''}
                  onChange={(e) => setRenameTarget({ ...renameTarget, scheme: e.target.value })}
                  placeholder="e.g. Buy 10 Get 1 Free"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white placeholder:text-slate-400"
                />
              </div>
              <p className="text-xs text-[#0e7562] dark:text-[#2de2c4]">
                Updates safely in both Warehouse &amp; Shop without affecting past sales history.
              </p>
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#cfddd6] dark:border-[#314139] text-sm font-semibold text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-semibold"
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
