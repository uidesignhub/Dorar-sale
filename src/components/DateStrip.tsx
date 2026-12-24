import React, { useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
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
    <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-2.5 shadow-xs">
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => onChange(shiftDateISO(date, -1))}
          aria-label="Previous day"
          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-[#f4f8f6] dark:bg-[#1a221e] text-slate-600 dark:text-slate-300 hover:bg-[#e2ece7] dark:hover:bg-[#222c27] active:scale-95 transition-all shrink-0"
        >
          <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
        </button>

        <button
          type="button"
          onClick={() => setCalendarOpen(true)}
          aria-label="Select date"
          className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl flex items-center justify-center gap-2.5 hover:bg-[#f4f8f6] dark:hover:bg-[#1a221e] active:scale-[0.99] transition-all cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d] flex items-center justify-center shrink-0 border border-[#8be8d5]/40 dark:border-[#2de2c4]/20">
            <Calendar className="w-4 h-4" />
          </span>
          <span className="min-w-0 text-start">
            <span className="block text-sm sm:text-base font-num font-bold tracking-tight text-[#141A17] dark:text-white leading-none truncate">
              {parts.main}
            </span>
            {parts.sub && (
              <span className="block mt-0.5 text-[11px] font-medium text-[#0e7562] dark:text-[#2de2c4] leading-none truncate">
                {parts.sub}
              </span>
            )}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        {date !== today && (
          <button
            type="button"
            onClick={() => onChange(today)}
            className="min-h-[42px] px-3 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-95 text-[#0a0c0a] text-xs font-bold whitespace-nowrap shrink-0 transition-all"
          >
            {formatPickerParts(today, lang).shortDay}
          </button>
        )}

        <button
          type="button"
          onClick={() => onChange(shiftDateISO(date, 1))}
          aria-label="Next day"
          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-[#f4f8f6] dark:bg-[#1a221e] text-slate-600 dark:text-slate-300 hover:bg-[#e2ece7] dark:hover:bg-[#222c27] active:scale-95 transition-all shrink-0"
        >
          <ChevronRight className="w-4 h-4 rtl:rotate-180" />
        </button>
      </div>

      <CalendarModal
        open={calendarOpen}
        value={date}
        onSelect={onChange}
        onClose={() => setCalendarOpen(false)}
        activeDates={activeDates}
      />

      {/* 7-day thumb strip */}
      <div className="mt-2.5 grid grid-cols-7 gap-1">
        {stripDates.map((d) => {
          const { dow, day } = formatShortDate(d);
          const isSelected = d === date;
          const hasData = activeDates?.has(d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => onChange(d)}
              className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center transition-all ${
                isSelected
                  ? 'bg-[#c8ff4d] dark:bg-[#c8ff4d] text-[#0a0c0a] dark:text-[#0a0c0a] font-bold'
                  : 'bg-[#eef4f1] dark:bg-[#1c2420]/60 text-slate-700 dark:text-slate-300 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]'
              }`}
            >
              <span className={`text-[11px] leading-none ${isSelected ? 'opacity-90' : 'text-slate-500 dark:text-slate-400'}`}>
                {dow}
              </span>
              <span className="mt-1 text-sm font-num leading-none">{day}</span>
              <span
                className={`mt-1 h-0.5 w-3.5 rounded-full ${
                  hasData
                    ? isSelected
                      ? 'bg-white/80 dark:bg-[#0a0c0a]/70'
                      : 'bg-[#2de2c4] dark:bg-[#c8ff4d]'
                    : 'bg-transparent'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Quick jump row when viewing empty day or jumping to Today / recent recorded days */}
      {(date !== today || sortedRecentActive.length > 0) && (
        <div className="mt-2.5 pt-2.5 border-t border-[#e2ece7] dark:border-[#26322c] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {date !== today && (
            <button
              type="button"
              onClick={() => onChange(today)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#e2ece7] dark:bg-[#1c2420] text-xs font-semibold text-[#0e7562] dark:text-[#c8ff4d] whitespace-nowrap shrink-0 hover:bg-[#cfddd6] dark:hover:bg-[#26332d] transition-colors"
            >
              Today
            </button>
          )}
          {sortedRecentActive.map((ad) => {
            const { month, day } = formatShortDate(ad);
            const active = ad === date;
            return (
              <button
                key={ad}
                type="button"
                onClick={() => onChange(ad)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#c8ff4d]/10 dark:bg-[#c8ff4d]/15 text-[#0e7562] dark:text-[#c8ff4d] font-semibold'
                    : 'bg-[#eef4f1] dark:bg-[#1c2420]/50 text-slate-600 dark:text-slate-400 hover:bg-[#e2ece7] dark:hover:bg-[#222c27]'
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
