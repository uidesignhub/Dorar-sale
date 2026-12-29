import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatShortDate, shiftDateISO, todayISO } from '../data/seed';
import { useI18n } from '../lib/i18n';
import { CalendarModal, formatPickerParts } from './DatePickerBar';

interface DateStripProps {
  date: string;
  onChange: (newDate: string) => void;
  activeDates?: Set<string>;
}

export const DateStrip: React.FC<DateStripProps> = ({ date, onChange, activeDates }) => {
  const { t, lang } = useI18n();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const today = todayISO();

  const parts = useMemo(
    () => formatPickerParts(date, lang, t('today')),
    [date, lang, t]
  );

  const stripDates = useMemo(() => {
    return [-3, -2, -1, 0, 1, 2, 3].map((offset) => shiftDateISO(date, offset));
  }, [date]);

  const sortedRecentActive = useMemo(() => {
    if (!activeDates || activeDates.size === 0) return [];
    return Array.from(activeDates)
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 4);
  }, [activeDates]);

  return (
    <div className="bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-[28px] p-3 shadow-[0_12px_32px_-20px_rgba(10,12,10,0.2)]">
      {/* Top Month / Day / Arrows bar */}
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => onChange(shiftDateISO(date, -1))}
          aria-label="Previous day"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-transparent text-slate-500 dark:text-slate-300 hover:text-[#0e7562] dark:hover:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-white/10 active:scale-90 transition-all shrink-0 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5 rtl:rotate-180" />
        </button>

        <button
          type="button"
          onClick={() => setCalendarOpen(true)}
          aria-label="Select date or month"
          className="flex-1 min-w-0 min-h-[42px] px-2.5 rounded-full flex items-center justify-center gap-2.5 hover:bg-[#f4f8f6] dark:hover:bg-white/5 active:scale-[0.99] transition-all cursor-pointer"
        >
          <span
            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
              parts.isToday ? 'bg-[#2de2c4] text-[#0a0c0a]' : 'bg-[#c8ff4d] text-[#0a0c0a]'
            }`}
          >
            <span className="font-num text-[11px] font-extrabold leading-none tabular-nums">
              {parts.dayNum}
            </span>
          </span>

          <span className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#141A17]/75 dark:text-[#2de2c4] shrink-0">
              {parts.shortDay}
            </span>
            <span
              className="w-px h-4 bg-[#cfddd6] dark:bg-[#2c3b34] shrink-0"
              aria-hidden="true"
            />
            <span className="text-[13px] font-num tabular-nums font-bold uppercase tracking-tight text-[#141A17] dark:text-white leading-none truncate">
              {parts.monthShort} {parts.yearNum}
            </span>
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        {date !== today && (
          <button
            type="button"
            onClick={() => onChange(today)}
            className="min-h-[32px] px-3 rounded-full bg-[#c8ff4d] hover:bg-[#b8f037] active:scale-95 text-[#0a0c0a] text-[10px] font-extrabold uppercase tracking-[0.08em] whitespace-nowrap shrink-0 transition-all cursor-pointer"
          >
            {t('today')}
          </button>
        )}

        <button
          type="button"
          onClick={() => onChange(shiftDateISO(date, 1))}
          aria-label="Next day"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-transparent text-slate-500 dark:text-slate-300 hover:text-[#0e7562] dark:hover:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-white/10 active:scale-90 transition-all shrink-0 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5 rtl:rotate-180" />
        </button>
      </div>

      <CalendarModal
        open={calendarOpen}
        value={date}
        onSelect={onChange}
        onClose={() => setCalendarOpen(false)}
        activeDates={activeDates}
      />

      {/* Airy circular 7-day thumb strip matching reference concept */}
      <div className="mt-3 grid grid-cols-7 gap-1">
        {stripDates.map((d) => {
          const { dow, day } = formatShortDate(d);
          const isSelected = d === date;
          const isTodayCell = d === today;
          const hasData = activeDates?.has(d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => onChange(d)}
              className="group min-h-[58px] flex flex-col items-center justify-center gap-1.5 active:scale-90 transition-all cursor-pointer"
            >
              <span
                className={`text-[10px] uppercase tracking-[0.08em] leading-none font-bold ${
                  isSelected
                    ? 'text-[#141A17] dark:text-[#c8ff4d]'
                    : isTodayCell
                    ? 'text-[#141A17] dark:text-[#2de2c4]'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {dow}
              </span>
              <span
                className={`relative w-9 h-9 rounded-full flex items-center justify-center font-num tabular-nums text-[13px] transition-all ${
                  isSelected
                    ? 'bg-[#c8ff4d] text-[#0a0c0a] font-bold shadow-[0_6px_14px_-4px_rgba(200,255,77,0.85)]'
                    : isTodayCell
                    ? 'bg-[#2de2c4] text-[#0a0c0a] font-bold'
                    : 'text-[#141A17] dark:text-slate-200 group-hover:bg-[#eef4f1] dark:group-hover:bg-white/10 font-semibold'
                }`}
              >
                {day}
                {hasData && !isSelected && !isTodayCell && (
                  <span className="absolute -bottom-1 w-1 h-1 rounded-full bg-[#2de2c4]" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Minimal recent active pills */}
      {sortedRecentActive.length > 0 && (
        <div className="mt-2.5 pt-2.5 border-t border-[#eef2ef] dark:border-[#202a25] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {sortedRecentActive.map((ad) => {
            const { month, day } = formatShortDate(ad);
            const active = ad === date;
            return (
              <button
                key={ad}
                type="button"
                onClick={() => onChange(ad)}
                className={`min-h-[30px] px-3 rounded-full text-[11px] font-num tabular-nums font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                    : 'bg-[#f4f8f6] dark:bg-[#1c2420] text-slate-600 dark:text-slate-400 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]'
                }`}
              >
                {month} {day}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
