import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { shiftDateISO, todayISO } from '../data/seed';
import { useI18n } from '../lib/i18n';

interface DatePickerBarProps {
  date: string;
  onChange: (newDate: string) => void;
  ariaLabel?: string;
  compact?: boolean;
  className?: string;
}

const LOCALE_MAP: Record<string, string> = {
  en: 'en-GB',
  ml: 'ml-IN',
  ar: 'ar-SA',
  hi: 'hi-IN',
  ur: 'ur-PK',
};

function toISO(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function formatPickerParts(
  iso: string,
  lang: string,
  _todayLabel?: string
): {
  main: string;
  sub: string;
  shortDay: string;
  shortDayDate: string;
  isToday: boolean;
  isYesterday: boolean;
} {
  const today = todayISO();
  const yesterday = shiftDateISO(today, -1);
  const isToday = iso === today;
  const isYesterday = iso === yesterday;

  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) {
    return { main: iso, sub: '', shortDay: '', shortDayDate: iso, isToday, isYesterday };
  }

  const locale = LOCALE_MAP[lang] || 'en-GB';
  let main = iso;
  let weekday = '';
  let shortDay = '';
  let shortDayDate = iso;
  try {
    main = new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      numberingSystem: 'latn',
    }).format(dt);
    weekday = new Intl.DateTimeFormat(locale, {
      weekday: 'long',
    }).format(dt);
    shortDay = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
    }).format(dt);
    const shortDM = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      numberingSystem: 'latn',
    }).format(dt);
    shortDayDate = `${shortDay} · ${shortDM}`;
  } catch {
    main = dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    weekday = dt.toLocaleDateString('en-US', { weekday: 'long' });
    shortDay = dt.toLocaleDateString('en-US', { weekday: 'short' });
    shortDayDate = `${shortDay} · ${dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
  }

  return { main, sub: weekday, shortDay, shortDayDate, isToday, isYesterday };
}

interface CalendarModalProps {
  open: boolean;
  value: string;
  onSelect: (iso: string) => void;
  onClose: () => void;
  activeDates?: Set<string>;
}

export const CalendarModal: React.FC<CalendarModalProps> = ({
  open,
  value,
  onSelect,
  onClose,
  activeDates,
}) => {
  const { t, lang } = useI18n();
  const today = todayISO();
  const yesterday = shiftDateISO(today, -1);
  const locale = LOCALE_MAP[lang] || 'en-GB';

  const [viewYear, setViewYear] = useState(() => {
    const dt = new Date(`${value}T12:00:00`);
    return Number.isNaN(dt.getTime()) ? new Date().getFullYear() : dt.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState(() => {
    const dt = new Date(`${value}T12:00:00`);
    return Number.isNaN(dt.getTime()) ? new Date().getMonth() : dt.getMonth();
  });

  useEffect(() => {
    if (!open) return;
    const dt = new Date(`${value}T12:00:00`);
    if (!Number.isNaN(dt.getTime())) {
      setViewYear(dt.getFullYear());
      setViewMonth(dt.getMonth());
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, value, onClose]);

  const monthHeading = useMemo(() => {
    const dt = new Date(viewYear, viewMonth, 15, 12, 0, 0);
    try {
      return new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric',
        numberingSystem: 'latn',
      }).format(dt);
    } catch {
      return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
  }, [viewYear, viewMonth, locale]);

  const weekdayLabels = useMemo(() => {
    const labels: string[] = [];
    // Jan 4, 2026 is a Sunday
    for (let i = 0; i < 7; i++) {
      const dt = new Date(2026, 0, 4 + i, 12, 0, 0);
      try {
        labels.push(new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(dt));
      } catch {
        labels.push(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]);
      }
    }
    return labels;
  }, [locale]);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1, 12, 0, 0);
    const startDow = first.getDay(); // 0 = Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();

    const list: { iso: string; day: number; inMonth: boolean }[] = [];

    for (let i = startDow - 1; i >= 0; i--) {
      const d = daysInPrev - i;
      const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
      const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
      list.push({ iso: toISO(prevYear, prevMonth, d), day: d, inMonth: false });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      list.push({ iso: toISO(viewYear, viewMonth, d), day: d, inMonth: true });
    }

    const trailing = list.length % 7 === 0 ? 0 : 7 - (list.length % 7);
    for (let d = 1; d <= trailing; d++) {
      const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
      const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
      list.push({ iso: toISO(nextYear, nextMonth, d), day: d, inMonth: false });
    }

    return list;
  }, [viewYear, viewMonth]);

  if (!open || typeof document === 'undefined') return null;

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 15, 12, 0, 0);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const handlePick = (iso: string) => {
    onSelect(iso);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={t('entry_date')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#2c3b34] rounded-3xl p-4 shadow-2xl space-y-3.5"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#f4f8f6] dark:bg-[#1c2420] text-slate-700 dark:text-slate-200 hover:bg-[#e2ece7] dark:hover:bg-[#26322c] flex items-center justify-center active:scale-95 transition-all"
            >
              <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#f4f8f6] dark:bg-[#1c2420] text-slate-700 dark:text-slate-200 hover:bg-[#e2ece7] dark:hover:bg-[#26322c] flex items-center justify-center active:scale-95 transition-all"
            >
              <ChevronRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>

          <h3 className="text-sm sm:text-base font-bold text-[#141A17] dark:text-white tracking-tight text-center truncate px-1">
            {monthHeading}
          </h3>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#f4f8f6] dark:bg-[#1c2420] text-slate-500 dark:text-slate-300 hover:bg-[#e2ece7] dark:hover:bg-[#26322c] flex items-center justify-center active:scale-95 transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Weekday headers */}
        <div className="grid grid-cols-7 gap-1 text-center">
          {weekdayLabels.map((lbl, idx) => (
            <div
              key={`${lbl}-${idx}`}
              className="text-[11px] font-bold text-slate-400 dark:text-slate-500 py-1 truncate"
            >
              {lbl}
            </div>
          ))}
        </div>

        {/* Days grid */}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const isSelected = cell.iso === value;
            const isTodayCell = cell.iso === today;
            const hasActivity = activeDates?.has(cell.iso);
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => handlePick(cell.iso)}
                className={`relative min-h-[42px] rounded-xl font-num text-sm flex flex-col items-center justify-center transition-all active:scale-95 ${
                  isSelected
                    ? 'bg-[#c8ff4d] text-[#0a0c0a] font-bold shadow-xs'
                    : isTodayCell
                    ? 'bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] font-bold ring-1 ring-[#2de2c4]/60'
                    : cell.inMonth
                    ? 'text-[#141A17] dark:text-slate-100 hover:bg-[#eef4f1] dark:hover:bg-[#1f2924] font-semibold'
                    : 'text-slate-300 dark:text-slate-600 hover:bg-[#f4f8f6] dark:hover:bg-[#1a221e]'
                }`}
              >
                <span className="leading-none">{cell.day}</span>
                {hasActivity && (
                  <span
                    className={`mt-1 w-1.5 h-1.5 rounded-full ${
                      isSelected ? 'bg-[#0a0c0a]/70' : 'bg-[#2de2c4] dark:bg-[#c8ff4d]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Quick jumps (day-wise) */}
        <div className="flex items-center gap-2 pt-2 border-t border-[#e2ece7] dark:border-[#26322c]">
          <button
            type="button"
            onClick={() => handlePick(today)}
            className={`flex-1 min-h-[40px] px-2 rounded-xl text-xs font-bold transition-colors truncate ${
              value === today
                ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                : 'bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#2de2c4] hover:bg-[#d2f5eb] dark:hover:bg-[#1d3a2c]'
            }`}
          >
            {formatPickerParts(today, lang).shortDayDate}
          </button>
          <button
            type="button"
            onClick={() => handlePick(yesterday)}
            className={`flex-1 min-h-[40px] px-2 rounded-xl text-xs font-bold transition-colors truncate ${
              value === yesterday
                ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                : 'bg-[#eef4f1] dark:bg-[#1c2420] text-slate-700 dark:text-slate-200 hover:bg-[#e2ece7] dark:hover:bg-[#26322c]'
            }`}
          >
            {formatPickerParts(yesterday, lang).shortDayDate}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const DatePickerBar: React.FC<DatePickerBarProps> = ({
  date,
  onChange,
  ariaLabel = 'Select date',
  compact = false,
  className = '',
}) => {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const today = todayISO();

  const parts = useMemo(
    () => formatPickerParts(date, lang, t('today')),
    [date, lang, t]
  );

  const navBtnClass = compact
    ? 'min-h-[38px] min-w-[38px] rounded-xl'
    : 'min-h-[42px] min-w-[42px] rounded-xl';

  return (
    <>
      <div
        className={`bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-1.5 flex items-center gap-1.5 shadow-xs ${className}`}
      >
        <button
          type="button"
          onClick={() => onChange(shiftDateISO(date, -1))}
          aria-label="Previous day"
          className={`${navBtnClass} flex items-center justify-center text-slate-600 dark:text-slate-300 bg-[#f4f8f6] dark:bg-[#1a221e] hover:bg-[#e2ece7] dark:hover:bg-[#222c27] active:scale-95 transition-all shrink-0`}
        >
          <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
        </button>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={ariaLabel}
          className={`flex-1 min-w-0 ${
            compact ? 'min-h-[38px] px-2' : 'min-h-[44px] px-2.5'
          } rounded-xl flex items-center justify-center gap-2.5 hover:bg-[#f4f8f6] dark:hover:bg-[#1a221e] active:scale-[0.99] transition-all cursor-pointer`}
        >
          <span
            className={`${
              compact ? 'w-7 h-7 rounded-lg' : 'w-9 h-9 rounded-xl'
            } bg-[#e6fbf5] dark:bg-[#162c22] text-[#0e7562] dark:text-[#c8ff4d] flex items-center justify-center shrink-0 border border-[#8be8d5]/40 dark:border-[#2de2c4]/20`}
          >
            <Calendar className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
          </span>

          <span className="min-w-0 text-start">
            <span
              className={`block font-num font-bold tracking-tight text-[#141A17] dark:text-white leading-none truncate ${
                compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
              }`}
            >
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
            className={`${
              compact ? 'min-h-[38px] px-2.5' : 'min-h-[42px] px-3'
            } rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-95 text-[#0a0c0a] text-xs font-bold whitespace-nowrap shrink-0 transition-all`}
          >
            {formatPickerParts(today, lang).shortDay}
          </button>
        )}

        <button
          type="button"
          onClick={() => onChange(shiftDateISO(date, 1))}
          aria-label="Next day"
          className={`${navBtnClass} flex items-center justify-center text-slate-600 dark:text-slate-300 bg-[#f4f8f6] dark:bg-[#1a221e] hover:bg-[#e2ece7] dark:hover:bg-[#222c27] active:scale-95 transition-all shrink-0`}
        >
          <ChevronRight className="w-4 h-4 rtl:rotate-180" />
        </button>
      </div>

      <CalendarModal
        open={open}
        value={date}
        onSelect={onChange}
        onClose={() => setOpen(false)}
      />
    </>
  );
};
