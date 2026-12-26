import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { fmt, formatShortDate, shiftDateISO, sumQty } from '../data/seed';
import { Entry, ViewScope, WarehouseState } from '../types/warehouse';

interface StockMovementChartProps {
  state: WarehouseState;
  scope: ViewScope;
  selectedDate: string;
  onSelectDate: (d: string) => void;
}

interface DayBar {
  date: string;
  label: string;
  inQty: number;
  outQty: number;
}

export const StockMovementChart: React.FC<StockMovementChartProps> = ({
  state,
  scope,
  selectedDate,
  onSelectDate,
}) => {
  const [windowDays, setWindowDays] = useState<7 | 10>(7);

  // Build window ending at selectedDate (or shifted so selectedDate stays visible)
  const days = useMemo(() => {
    const list: string[] = [];
    for (let i = -(windowDays - 1); i <= 0; i++) {
      list.push(shiftDateISO(selectedDate, i));
    }
    return list;
  }, [selectedDate, windowDays]);

  const bars: DayBar[] = useMemo(() => {
    const sourceEntries: Entry[] =
      scope === 'warehouse'
        ? state.E
        : scope === 'shop'
        ? state.shop.E
        : [...state.E, ...state.shop.E];

    const map = new Map<string, { inQty: number; outQty: number }>();
    for (const d of days) {
      map.set(d, { inQty: 0, outQty: 0 });
    }

    for (const e of sourceEntries) {
      const bucket = map.get(e.d);
      if (!bucket) continue;
      const qty = sumQty(e.q);
      if (e.t === 'in' || e.t === 'ret') bucket.inQty += qty;
      else bucket.outQty += qty;
    }

    return days.map((d) => {
      const { day, month } = formatShortDate(d);
      const val = map.get(d)!;
      return {
        date: d,
        label: `${day} ${month}`,
        inQty: val.inQty,
        outQty: val.outQty,
      };
    });
  }, [days, scope, state.E, state.shop.E]);

  const totalIn = useMemo(() => bars.reduce((a, b) => a + b.inQty, 0), [bars]);
  const totalOut = useMemo(() => bars.reduce((a, b) => a + b.outQty, 0), [bars]);

  const maxVal = useMemo(() => {
    let m = 10;
    for (const b of bars) {
      if (b.inQty > m) m = b.inQty;
      if (b.outQty > m) m = b.outQty;
    }
    return m;
  }, [bars]);

  const tickTop = Math.ceil(maxVal / 10) * 10;
  const tickMid = Math.round(tickTop / 2);

  return (
    <section className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl p-4 sm:p-5">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold tracking-tight text-[#141A17] dark:text-white">
          Stock Movement
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectDate(shiftDateISO(selectedDate, -1))}
            aria-label="Previous day"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl border border-[#dce6e0] dark:border-[#24302a] text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#222c27] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setWindowDays((w) => (w === 7 ? 10 : 7))}
            className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#dce6e0] dark:border-[#24302a] bg-[#eef4f1] dark:bg-[#1c2420] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <span>Last {windowDays} days</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => onSelectDate(shiftDateISO(selectedDate, 1))}
            aria-label="Next day"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl border border-[#dce6e0] dark:border-[#24302a] text-slate-600 dark:text-slate-300 hover:bg-[#eef4f1] dark:hover:bg-[#222c27] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Legend row */}
      <div className="mt-2.5 flex items-center gap-5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#141A17] dark:bg-[#c8ff4d] inline-block" />
          <span className="text-slate-600 dark:text-slate-400">Stock In</span>
          <strong className="font-num font-bold text-[#141A17] dark:text-white">
            {fmt(totalIn)}
          </strong>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-red-600 dark:bg-red-400 inline-block" />
          <span className="text-slate-600 dark:text-slate-400">Stock Out</span>
          <strong className="font-num font-bold text-[#141A17] dark:text-white">
            {fmt(totalOut)}
          </strong>
        </div>
      </div>

      {/* Diverging Vertical Pill Chart */}
      <div className="mt-4 flex items-stretch gap-2">
        {/* Y-Axis Ticks */}
        <div className="flex flex-col justify-between text-[10px] font-num text-slate-400 dark:text-slate-500 py-4 select-none shrink-0 text-right w-8">
          <span>{fmt(tickTop)}</span>
          <span>{fmt(tickMid)}</span>
          <span className="font-semibold text-slate-500 dark:text-slate-400">0</span>
          <span>{fmt(tickMid)}</span>
          <span>{fmt(tickTop)}</span>
        </div>

        {/* Columns Area */}
        <div className="relative flex-1 min-w-0">
          {/* Center Zero Line */}
          <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-slate-200 dark:bg-[#283730] pointer-events-none" />

          <div
            className="grid gap-1 sm:gap-2 h-48"
            style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
          >
            {bars.map((bar) => {
              const isSelected = bar.date === selectedDate;
              const inPct = bar.inQty > 0 ? Math.max(10, Math.round((bar.inQty / tickTop) * 100)) : 0;
              const outPct =
                bar.outQty > 0 ? Math.max(10, Math.round((bar.outQty / tickTop) * 100)) : 0;

              return (
                <button
                  key={bar.date}
                  type="button"
                  onClick={() => onSelectDate(bar.date)}
                  className="group flex flex-col items-center justify-center h-full focus:outline-none"
                  aria-label={`${bar.label}: In ${bar.inQty}, Out ${bar.outQty}`}
                >
                  {/* Upper half (Stock IN) */}
                  <div className="w-full h-1/2 flex flex-col items-center justify-end pb-[1px] relative">
                    {isSelected && bar.inQty > 0 && (
                      <span className="mb-1 px-1.5 py-0.5 rounded-md bg-[#e6fbf5] dark:bg-[#162c22]/70 text-[10px] font-num font-bold text-[#0e7562] dark:text-[#c8ff4d] leading-none">
                        {fmt(bar.inQty)}
                      </span>
                    )}
                    {inPct > 0 ? (
                      <div
                        className={`w-3 sm:w-4 rounded-t-full transition-all duration-200 ${
                          isSelected
                            ? 'bg-[#141A17] dark:bg-gradient-to-t dark:from-[#2de2c4] dark:to-[#c8ff4d]'
                            : 'bg-[#a8e328]/45 dark:bg-[#c8ff4d]/30 group-hover:bg-[#a8e328]/70 dark:group-hover:bg-[#c8ff4d]/55'
                        }`}
                        style={{ height: `${Math.min(76, inPct * 0.76)}%` }}
                      />
                    ) : (
                      <div className="w-3 sm:w-4 h-1 rounded-t-full bg-[#e2ece7] dark:bg-[#1c2420]" />
                    )}
                  </div>

                  {/* Lower half (Stock OUT) */}
                  <div className="w-full h-1/2 flex flex-col items-center justify-start pt-[1px] relative">
                    {outPct > 0 ? (
                      <div
                        className={`w-3 sm:w-4 rounded-b-full transition-all duration-200 ${
                          isSelected
                            ? 'bg-red-600 dark:bg-red-400'
                            : 'bg-red-500/25 dark:bg-red-500/30 group-hover:bg-red-500/45'
                        }`}
                        style={{ height: `${Math.min(76, outPct * 0.76)}%` }}
                      />
                    ) : (
                      <div className="w-3 sm:w-4 h-1 rounded-b-full bg-[#e2ece7] dark:bg-[#1c2420]" />
                    )}
                    {isSelected && bar.outQty > 0 && (
                      <span className="mt-1 px-1.5 py-0.5 rounded-md bg-red-50 dark:bg-red-950/70 text-[10px] font-num font-bold text-red-700 dark:text-red-300 leading-none">
                        {fmt(bar.outQty)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* X-Axis Day Labels */}
      <div className="mt-1 flex items-center gap-2">
        <div className="w-8 shrink-0" />
        <div
          className="flex-1 grid gap-1 sm:gap-2"
          style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
        >
          {bars.map((bar) => {
            const isSelected = bar.date === selectedDate;
            return (
              <button
                key={bar.date}
                type="button"
                onClick={() => onSelectDate(bar.date)}
                className={`py-1 text-center text-[10px] leading-tight truncate rounded-md transition-colors ${
                  isSelected
                    ? 'font-bold text-[#141A17] dark:text-white bg-[#e2ece7] dark:bg-[#1c2420]'
                    : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                {bar.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
