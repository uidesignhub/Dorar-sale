import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  activeDates?: Set<string>;
  activeMonths?: Set<string>;
  /** When provided, picking a month in the popup selects month-wise directly */
  onSelectMonth?: (monthKey: string) => void;
  /** Extra-compact horizontal sizing for sharing a single row with a search bar on 360px phones */
  tight?: boolean;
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

const ENGLISH_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function shiftMonthKey(monthKey: string, delta: number): string {
  const [yRaw, mRaw] = monthKey.split('-').map(Number);
  const now = new Date();
  const y = Number.isFinite(yRaw) && yRaw > 0 ? yRaw : now.getFullYear();
  const m = Number.isFinite(mRaw) && mRaw >= 1 && mRaw <= 12 ? mRaw - 1 : now.getMonth();
  const dt = new Date(y, m + delta, 15, 12, 0, 0);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthPickerParts(
  monthKey: string,
  lang: string
): {
  monthNum: string;
  monthShort: string;
  monthLong: string;
  yearNum: string;
  isThisMonth: boolean;
} {
  const nowKey = todayISO().slice(0, 7);
  const isThisMonth = monthKey === nowKey;
  const [yRaw, mRaw] = monthKey.split('-').map(Number);
  const dt =
    Number.isFinite(yRaw) && Number.isFinite(mRaw) && mRaw >= 1 && mRaw <= 12
      ? new Date(yRaw, mRaw - 1, 15, 12, 0, 0)
      : new Date();
  const locale = LOCALE_MAP[lang] || 'en-GB';
  let monthShort = '';
  let monthLong = '';
  try {
    monthShort = new Intl.DateTimeFormat(locale, { month: 'short' }).format(dt);
    monthLong = new Intl.DateTimeFormat(locale, { month: 'long' }).format(dt);
  } catch {
    monthShort = dt.toLocaleDateString('en-US', { month: 'short' });
    monthLong = dt.toLocaleDateString('en-US', { month: 'long' });
  }
  return {
    monthNum: String(dt.getMonth() + 1).padStart(2, '0'),
    monthShort,
    monthLong,
    yearNum: String(dt.getFullYear()),
    isThisMonth,
  };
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
  dayNum: string;
  monthShort: string;
  monthLong: string;
  yearNum: string;
  isToday: boolean;
  isYesterday: boolean;
} {
  const today = todayISO();
  const yesterday = shiftDateISO(today, -1);
  const isToday = iso === today;
  const isYesterday = iso === yesterday;

  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) {
    return {
      main: iso,
      sub: '',
      shortDay: '',
      shortDayDate: iso,
      dayNum: '',
      monthShort: '',
      monthLong: '',
      yearNum: '',
      isToday,
      isYesterday,
    };
  }

  const locale = LOCALE_MAP[lang] || 'en-GB';
  let main = iso;
  let weekday = '';
  let shortDay = '';
  let shortDayDate = iso;
  let dayNum = String(dt.getDate()).padStart(2, '0');
  let monthShort = '';
  let monthLong = '';
  let yearNum = String(dt.getFullYear());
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
    monthShort = new Intl.DateTimeFormat(locale, {
      month: 'short',
    }).format(dt);
    monthLong = new Intl.DateTimeFormat(locale, {
      month: 'long',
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
    monthShort = dt.toLocaleDateString('en-US', { month: 'short' });
    monthLong = dt.toLocaleDateString('en-US', { month: 'long' });
    shortDayDate = `${shortDay} · ${dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
  }

  return {
    main,
    sub: weekday,
    shortDay,
    shortDayDate,
    dayNum,
    monthShort,
    monthLong,
    yearNum,
    isToday,
    isYesterday,
  };
}

interface CalendarModalProps {
  open: boolean;
  value: string;
  onSelect: (iso: string) => void;
  onClose: () => void;
  activeDates?: Set<string>;
  /** Highlight months that have data (entries can be 'YYYY-MM' or English month name like 'March') */
  activeMonths?: Set<string>;
  allowClear?: boolean;
  onClear?: () => void;
  title?: string;
  /** Open directly on Date ('days') or Month ('months') picker */
  initialView?: 'days' | 'months';
  /** When true, picking a month immediately confirms YYYY-MM-01 and closes */
  monthOnly?: boolean;
  /** When true with monthOnly, hides year switching and matches month names (e.g. 'March') */
  hideYear?: boolean;
  /** Optional callback for dual Date/Month filter mode: picking a month immediately confirms 'YYYY-MM' */
  onSelectMonth?: (monthKey: string) => void;
}

export const CalendarModal: React.FC<CalendarModalProps> = ({
  open,
  value,
  onSelect,
  onClose,
  activeDates,
  activeMonths,
  title,
  initialView = 'days',
  monthOnly = false,
  hideYear = false,
  onSelectMonth,
}) => {
  const { t, lang } = useI18n();
  const today = todayISO();
  const locale = LOCALE_MAP[lang] || 'en-GB';
  const namedMonthIdx = value ? ENGLISH_MONTH_NAMES.indexOf(value) : -1;
  const anchorValue =
    namedMonthIdx >= 0
      ? `${new Date().getFullYear()}-${String(namedMonthIdx + 1).padStart(2, '0')}-01`
      : value && /^\d{4}-\d{2}$/.test(value)
      ? `${value}-01`
      : value || today;

  const [viewMode, setViewMode] = useState<'days' | 'months'>(
    monthOnly ? 'months' : initialView
  );
  const [viewYear, setViewYear] = useState(() => {
    const dt = new Date(`${anchorValue}T12:00:00`);
    return Number.isNaN(dt.getTime()) ? new Date().getFullYear() : dt.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState(() => {
    const dt = new Date(`${anchorValue}T12:00:00`);
    return Number.isNaN(dt.getTime()) ? new Date().getMonth() : dt.getMonth();
  });

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setViewMode(monthOnly ? 'months' : initialView);
      const nIdx = value ? ENGLISH_MONTH_NAMES.indexOf(value) : -1;
      const target =
        nIdx >= 0
          ? `${new Date().getFullYear()}-${String(nIdx + 1).padStart(2, '0')}-01`
          : value && /^\d{4}-\d{2}$/.test(value)
          ? `${value}-01`
          : value || todayISO();
      const dt = new Date(`${target}T12:00:00`);
      if (!Number.isNaN(dt.getTime())) {
        setViewYear(dt.getFullYear());
        setViewMonth(dt.getMonth());
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, value, initialView, monthOnly]);

  const monthHeading = useMemo(() => {
    const dt = new Date(viewYear, viewMonth, 15, 12, 0, 0);
    try {
      return new Intl.DateTimeFormat(locale, {
        month: 'long',
        numberingSystem: 'latn',
      }).format(dt);
    } catch {
      return dt.toLocaleDateString('en-US', { month: 'long' });
    }
  }, [viewYear, viewMonth, locale]);

  const monthGridLabels = useMemo(() => {
    const list: string[] = [];
    for (let m = 0; m < 12; m++) {
      const dt = new Date(2026, m, 15, 12, 0, 0);
      try {
        list.push(new Intl.DateTimeFormat(locale, { month: 'short' }).format(dt));
      } catch {
        list.push(dt.toLocaleDateString('en-US', { month: 'short' }));
      }
    }
    return list;
  }, [locale]);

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

    const list: { iso: string; day: number; inMonth: boolean; dow: number }[] = [];

    for (let i = startDow - 1; i >= 0; i--) {
      const d = daysInPrev - i;
      const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
      const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
      const iso = toISO(prevYear, prevMonth, d);
      list.push({ iso, day: d, inMonth: false, dow: list.length % 7 });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toISO(viewYear, viewMonth, d);
      list.push({ iso, day: d, inMonth: true, dow: list.length % 7 });
    }

    const trailing = list.length % 7 === 0 ? 0 : 7 - (list.length % 7);
    for (let d = 1; d <= trailing; d++) {
      const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
      const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
      const iso = toISO(nextYear, nextMonth, d);
      list.push({ iso, day: d, inMonth: false, dow: list.length % 7 });
    }

    return list;
  }, [viewYear, viewMonth]);

  if (!open || typeof document === 'undefined') return null;

  const todayDt = new Date(`${today}T12:00:00`);
  const currentYear = todayDt.getFullYear();
  const currentMonth = todayDt.getMonth();

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 15, 12, 0, 0);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const handlePick = (iso: string) => {
    onSelect(iso);
    onClose();
  };

  const handlePickMonth = (monthIdx: number) => {
    setViewMonth(monthIdx);
    if (monthOnly) {
      onSelect(toISO(viewYear, monthIdx, 1));
      onClose();
    } else if (onSelectMonth) {
      onSelectMonth(`${viewYear}-${String(monthIdx + 1).padStart(2, '0')}`);
      onClose();
    } else {
      setViewMode('days');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#0a0c0a]/55 dark:bg-black/75 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label={title || t('entry_date')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[296px] rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] px-3.5 pt-3.5 pb-4 shadow-[0_20px_56px_-18px_rgba(10,12,10,0.32)] dark:shadow-[0_24px_64px_-12px_rgba(0,0,0,0.85)] animate-calendar-pop"
      >
        {/* Symmetric Top Row: centered mode tabs (or title) + borderless close */}
        <div className="flex items-center justify-between gap-2">
          <span className="w-7 h-7 shrink-0" aria-hidden="true" />

          {!monthOnly ? (
            <div
              className="flex items-center justify-center gap-5"
              role="tablist"
              aria-label="Calendar mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'days'}
                onClick={() => setViewMode('days')}
                className={`relative pb-1 text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                  viewMode === 'days'
                    ? 'text-[#0a0c0a] dark:text-white'
                    : 'text-slate-400 dark:text-slate-500 hover:text-[#141A17] dark:hover:text-slate-300'
                }`}
              >
                Date
                {viewMode === 'days' && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c8ff4d]" />
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'months'}
                onClick={() => setViewMode('months')}
                className={`relative pb-1 text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                  viewMode === 'months'
                    ? 'text-[#0a0c0a] dark:text-white'
                    : 'text-slate-400 dark:text-slate-500 hover:text-[#141A17] dark:hover:text-slate-300'
                }`}
              >
                Month
                {viewMode === 'months' && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c8ff4d]" />
                )}
              </button>
            </div>
          ) : (
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500 truncate">
              {title || 'Select Month'}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="w-7 h-7 rounded-full bg-transparent text-slate-400 hover:text-[#0a0c0a] dark:hover:text-white hover:bg-[#eef4f1] dark:hover:bg-white/10 flex items-center justify-center active:scale-90 transition-all cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Centered Navigation Row: transparent prev arrow + centered month/year title + transparent next arrow */}
        {!hideYear && (
          <div className="mt-1.5 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() =>
                viewMode === 'days' ? shiftMonth(-1) : setViewYear((y) => y - 1)
              }
              aria-label={viewMode === 'days' ? 'Previous month' : 'Previous year'}
              className="w-8 h-8 rounded-full bg-transparent text-[#4f6359] dark:text-slate-300 hover:text-[#0a0c0a] dark:hover:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-white/10 flex items-center justify-center active:scale-90 transition-all cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
            </button>

            <button
              type="button"
              onClick={() =>
                !monthOnly && setViewMode((m) => (m === 'days' ? 'months' : 'days'))
              }
              className={`flex-1 min-w-0 px-2 py-1 rounded-full text-center transition-colors ${
                monthOnly
                  ? 'cursor-default'
                  : 'hover:bg-[#eef4f1] dark:hover:bg-white/5 cursor-pointer'
              }`}
            >
              <span className="text-[13px] font-bold uppercase tracking-[0.06em] text-[#141A17] dark:text-[#c8ff4d] leading-none font-num tabular-nums truncate block">
                {viewMode === 'days' ? `${monthHeading} ${viewYear}` : `${viewYear}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                viewMode === 'days' ? shiftMonth(1) : setViewYear((y) => y + 1)
              }
              aria-label={viewMode === 'days' ? 'Next month' : 'Next year'}
              className="w-8 h-8 rounded-full bg-transparent text-[#4f6359] dark:text-slate-300 hover:text-[#0a0c0a] dark:hover:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-white/10 flex items-center justify-center active:scale-90 transition-all cursor-pointer shrink-0"
            >
              <ChevronRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>
        )}

        {/* Grid Area */}
        <div className="mt-3">
          {viewMode === 'months' ? (
            <div className="grid grid-cols-3 gap-1.5 py-1">
              {monthGridLabels.map((lbl, idx) => {
                const isActive =
                  Boolean(value) &&
                  (hideYear
                    ? idx === namedMonthIdx
                    : idx === viewMonth &&
                      (!/^\d{4}-\d{2}/.test(value) ||
                        Number(value.slice(0, 4)) === viewYear));
                const isCurrent =
                  idx === currentMonth && (hideYear || viewYear === currentYear);
                const keyISO = `${viewYear}-${String(idx + 1).padStart(2, '0')}`;
                const hasMonthActivity =
                  activeMonths?.has(keyISO) ||
                  activeMonths?.has(ENGLISH_MONTH_NAMES[idx]);
                return (
                  <button
                    key={`${lbl}-${idx}`}
                    type="button"
                    onClick={() => handlePickMonth(idx)}
                    className={`relative min-h-[38px] rounded-full text-[11px] uppercase tracking-[0.06em] font-bold transition-all active:scale-95 cursor-pointer flex items-center justify-center ${
                      isActive
                        ? 'bg-[#c8ff4d] text-[#0a0c0a] shadow-[0_6px_14px_-6px_rgba(200,255,77,0.75)]'
                        : isCurrent
                        ? 'bg-[#2de2c4]/20 text-[#0a0c0a] dark:text-[#2de2c4]'
                        : 'text-[#141A17] dark:text-slate-200 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]'
                    }`}
                  >
                    <span>{lbl}</span>
                    {hasMonthActivity && !isActive && (
                      <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#2de2c4]" />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              {/* Uppercase weekday row */}
              <div className="grid grid-cols-7 text-center mb-1">
                {weekdayLabels.map((lbl, idx) => (
                  <div
                    key={`${lbl}-${idx}`}
                    className={`text-[9px] font-bold uppercase tracking-[0.08em] py-1 truncate ${
                      idx === 5
                        ? 'text-[#2de2c4]'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {lbl}
                  </div>
                ))}
              </div>

              {/* Compact circular days with subtle Dorar trailing glow */}
              <div className="grid grid-cols-7 gap-y-0.5">
                {cells.map((cell) => {
                  const isSelected = Boolean(value) && cell.iso === anchorValue;
                  const isTodayCell = cell.iso === today;
                  const hasActivity = activeDates?.has(cell.iso);
                  return (
                    <div
                      key={cell.iso}
                      className="relative flex items-center justify-center h-[35px]"
                    >
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-1/2 translate-x-3.5 h-6 w-11 rounded-full bg-gradient-to-l from-[#c8ff4d]/35 to-transparent"
                        />
                      )}
                      {isTodayCell && !isSelected && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-1/2 translate-x-3.5 h-6 w-10 rounded-full bg-gradient-to-l from-[#2de2c4]/30 to-transparent"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => handlePick(cell.iso)}
                        className={`relative z-10 w-8 h-8 rounded-full font-num text-[12px] tabular-nums flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                          isSelected
                            ? 'bg-[#c8ff4d] text-[#0a0c0a] font-bold shadow-[0_4px_12px_-4px_rgba(200,255,77,0.85)]'
                            : isTodayCell
                            ? 'bg-[#2de2c4] text-[#0a0c0a] font-bold'
                            : cell.inMonth
                            ? 'text-[#141A17] dark:text-slate-100 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] font-semibold'
                            : 'text-slate-300 dark:text-slate-600 hover:bg-[#f4f8f6] dark:hover:bg-white/5 font-normal'
                        }`}
                      >
                        <span className="leading-none">{cell.day}</span>
                        {hasActivity && !isSelected && !isTodayCell && (
                          <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-[#2de2c4]" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export interface DateInputFieldProps {
  id?: string;
  value: string;
  onChange: (newDate: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
  activeDates?: Set<string>;
  title?: string;
}

/**
 * Custom styled date input that replaces native <input type="date">
 * and opens the clean editorial CalendarModal popup everywhere.
 */
export const DateInputField: React.FC<DateInputFieldProps> = ({
  id,
  value,
  onChange,
  placeholder = 'Select date',
  ariaLabel,
  className = '',
  compact = false,
  disabled = false,
  allowClear = false,
  activeDates,
  title,
}) => {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);

  const parts = useMemo(
    () => (value ? formatPickerParts(value, lang) : null),
    [value, lang]
  );

  return (
    <>
      <div className={`relative flex items-center ${className}`}>
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setOpen(true)}
          aria-label={ariaLabel || title || placeholder}
          className={`w-full ${
            compact ? 'min-h-[40px] px-2.5 text-xs' : 'min-h-[44px] px-3 text-sm'
          } rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] hover:border-[#0e7562]/60 dark:hover:border-[#c8ff4d]/60 flex items-center justify-between gap-2 text-start transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            allowClear && value ? 'pe-9' : ''
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Calendar
              className={`${
                compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
              } text-[#0e7562] dark:text-[#c8ff4d] shrink-0`}
            />
            {parts ? (
              <span className="flex items-center gap-2 min-w-0 truncate">
                {!compact && parts.shortDay && (
                  <>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0e7562] dark:text-[#2de2c4] shrink-0">
                      {parts.shortDay}
                    </span>
                    <span
                      className="w-px h-3.5 bg-[#cfddd6] dark:bg-[#314139] shrink-0"
                      aria-hidden="true"
                    />
                  </>
                )}
                <span className="font-num tabular-nums font-semibold text-[#141A17] dark:text-white truncate">
                  {parts.main}
                </span>
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500 font-normal truncate">
                {placeholder}
              </span>
            )}
          </span>
          {!allowClear || !value ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          ) : null}
        </button>

        {allowClear && value && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            aria-label="Clear date"
            className="absolute end-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-transparent text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <CalendarModal
        open={open}
        value={value}
        onSelect={onChange}
        onClose={() => setOpen(false)}
        activeDates={activeDates}
        allowClear={allowClear}
        onClear={() => onChange('')}
        title={title}
      />
    </>
  );
};

export const DatePickerBar: React.FC<DatePickerBarProps> = ({
  date,
  onChange,
  ariaLabel = 'Select date',
  compact = false,
  className = '',
  activeDates,
  activeMonths,
  onSelectMonth,
  tight = false,
}) => {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const today = todayISO();

  const parts = useMemo(
    () => formatPickerParts(date, lang, t('today')),
    [date, lang, t]
  );

  const navBtnClass = tight
    ? 'min-h-[32px] min-w-[26px] sm:min-h-[34px] sm:min-w-[34px] rounded-full'
    : compact
    ? 'min-h-[34px] min-w-[34px] rounded-full'
    : 'min-h-[42px] min-w-[42px] rounded-full';

  return (
    <>
      <div
        className={`bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-full ${
          tight
            ? 'px-0.5 py-0.5 gap-0 sm:px-1 sm:gap-0.5 min-h-[42px]'
            : compact
            ? 'px-1 py-0.5 gap-0.5'
            : 'px-1.5 py-1 gap-1'
        } flex items-center shadow-[0_8px_24px_-16px_rgba(10,12,10,0.22)] ${className}`}
      >
        <button
          type="button"
          onClick={() => onChange(shiftDateISO(date, -1))}
          aria-label="Previous day"
          className={`${navBtnClass} flex items-center justify-center bg-transparent text-slate-500 dark:text-slate-300 hover:text-[#0a0c0a] dark:hover:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-white/10 active:scale-90 transition-all shrink-0 cursor-pointer`}
        >
          <ChevronLeft className={`${compact || tight ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-5 h-5'} rtl:rotate-180`} />
        </button>

        {/* Clickable center button with separated DAY | DATE */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={ariaLabel}
          className={`flex-1 min-w-0 ${
            tight
              ? 'min-h-[34px] px-1 gap-1 sm:min-h-[36px] sm:px-1.5 sm:gap-2'
              : compact
              ? 'min-h-[36px] px-1.5 gap-1.5 sm:gap-2.5'
              : 'min-h-[44px] px-2.5 gap-2.5'
          } rounded-full flex items-center justify-center hover:bg-[#f4f8f6] dark:hover:bg-white/5 active:scale-[0.99] transition-all cursor-pointer`}
        >
          <span
            className={`${
              tight
                ? 'w-6 h-6 sm:w-7 sm:h-7'
                : compact
                ? 'w-6 h-6 sm:w-7 sm:h-7'
                : 'w-7 h-7'
            } rounded-full flex items-center justify-center shrink-0 ${
              parts.isToday ? 'bg-[#2de2c4] text-[#0a0c0a]' : 'bg-[#c8ff4d] text-[#0a0c0a]'
            }`}
          >
            <span className="font-num text-[11px] font-extrabold leading-none tabular-nums">
              {parts.dayNum}
            </span>
          </span>

          <span
            className={`flex items-center ${
              tight ? 'gap-1 sm:gap-2' : compact ? 'gap-1.5 sm:gap-2' : 'gap-2'
            } min-w-0`}
          >
            <span
              className={`${
                tight ? 'text-[10px] sm:text-[11px]' : 'text-[11px]'
              } font-extrabold uppercase tracking-[0.06em] sm:tracking-[0.08em] text-[#141A17]/75 dark:text-[#2de2c4] shrink-0`}
            >
              {parts.shortDay}
            </span>
            <span
              className="w-px h-3 bg-[#cfddd6] dark:bg-[#2c3b34] shrink-0"
              aria-hidden="true"
            />
            <span
              className={`font-num tabular-nums font-bold tracking-tight text-[#141A17] dark:text-white leading-none truncate uppercase ${
                tight
                  ? 'text-[10px] sm:text-xs'
                  : compact
                  ? 'text-[11px] sm:text-xs'
                  : 'text-[13px]'
              }`}
            >
              {parts.monthShort}{' '}
              <span className={compact || tight ? 'hidden sm:inline' : ''}>{parts.yearNum}</span>
            </span>
          </span>

          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 shrink-0 ${
              compact || tight ? 'hidden sm:block' : ''
            }`}
          />
        </button>

        {date !== today && (
          <button
            type="button"
            onClick={() => onChange(today)}
            className={`${
              tight
                ? 'hidden sm:inline-flex items-center min-h-[28px] px-2.5 text-[9px]'
                : compact
                ? 'min-h-[28px] px-2 text-[9px]'
                : 'min-h-[32px] px-3 text-[10px]'
            } rounded-full bg-[#c8ff4d] hover:bg-[#b8f037] active:scale-95 text-[#0a0c0a] font-extrabold uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-all cursor-pointer`}
          >
            {t('today')}
          </button>
        )}

        <button
          type="button"
          onClick={() => onChange(shiftDateISO(date, 1))}
          aria-label="Next day"
          className={`${navBtnClass} flex items-center justify-center bg-transparent text-slate-500 dark:text-slate-300 hover:text-[#0a0c0a] dark:hover:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-white/10 active:scale-90 transition-all shrink-0 cursor-pointer`}
        >
          <ChevronRight className={`${compact || tight ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-5 h-5'} rtl:rotate-180`} />
        </button>
      </div>

      <CalendarModal
        open={open}
        value={date}
        onSelect={onChange}
        onClose={() => setOpen(false)}
        activeDates={activeDates}
        activeMonths={activeMonths}
        onSelectMonth={onSelectMonth}
      />
    </>
  );
};

export interface MonthPickerBarProps {
  /** 'YYYY-MM' month value */
  month: string;
  onChange: (newMonth: string) => void;
  ariaLabel?: string;
  compact?: boolean;
  className?: string;
  activeMonths?: Set<string>;
  activeDates?: Set<string>;
  /** When provided, shows the full Date | Month popup so user can pick a specific day too */
  onSelectDate?: (iso: string) => void;
}

/**
 * Pill-shaped Month switcher matching DatePickerBar visually and opening
 * the compact CalendarModal in month mode (or dual Date | Month mode when onSelectDate is provided).
 */
export const MonthPickerBar: React.FC<MonthPickerBarProps> = ({
  month,
  onChange,
  ariaLabel = 'Choose month',
  compact = false,
  className = '',
  activeMonths,
  activeDates,
  onSelectDate,
}) => {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const currentMonth = todayISO().slice(0, 7);

  const parts = useMemo(
    () => formatMonthPickerParts(month, lang),
    [month, lang]
  );

  const navBtnClass = compact
    ? 'min-h-[34px] min-w-[34px] rounded-full'
    : 'min-h-[42px] min-w-[42px] rounded-full';

  return (
    <>
      <div
        className={`bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-full ${
          compact ? 'px-1 py-0.5 gap-0.5' : 'px-1.5 py-1 gap-1'
        } flex items-center shadow-[0_8px_24px_-16px_rgba(10,12,10,0.22)] ${className}`}
      >
        <button
          type="button"
          onClick={() => onChange(shiftMonthKey(month, -1))}
          aria-label="Previous month"
          className={`${navBtnClass} flex items-center justify-center bg-transparent text-slate-500 dark:text-slate-300 hover:text-[#0a0c0a] dark:hover:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-white/10 active:scale-90 transition-all shrink-0 cursor-pointer`}
        >
          <ChevronLeft className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} rtl:rotate-180`} />
        </button>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={ariaLabel}
          className={`flex-1 min-w-0 ${
            compact ? 'min-h-[36px] px-1.5 gap-1.5 sm:gap-2.5' : 'min-h-[44px] px-2.5 gap-2.5'
          } rounded-full flex items-center justify-center hover:bg-[#f4f8f6] dark:hover:bg-white/5 active:scale-[0.99] transition-all cursor-pointer`}
        >
          <span
            className={`${
              compact ? 'w-6 h-6 sm:w-7 sm:h-7' : 'w-7 h-7'
            } rounded-full flex items-center justify-center shrink-0 ${
              parts.isThisMonth
                ? 'bg-[#2de2c4] text-[#0a0c0a]'
                : 'bg-[#c8ff4d] text-[#0a0c0a]'
            }`}
          >
            <span className="font-num text-[11px] font-extrabold leading-none tabular-nums">
              {parts.monthNum}
            </span>
          </span>

          <span className={`flex items-center ${compact ? 'gap-1.5 sm:gap-2' : 'gap-2'} min-w-0`}>
            <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#141A17]/75 dark:text-[#2de2c4] shrink-0">
              {parts.monthShort}
            </span>
            <span
              className="w-px h-3.5 bg-[#cfddd6] dark:bg-[#2c3b34] shrink-0"
              aria-hidden="true"
            />
            <span
              className={`font-num tabular-nums font-bold tracking-tight text-[#141A17] dark:text-white leading-none truncate uppercase ${
                compact ? 'text-[11px] sm:text-xs' : 'text-[13px]'
              }`}
            >
              {parts.yearNum}
            </span>
          </span>

          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 shrink-0 ${compact ? 'hidden sm:block' : ''}`}
          />
        </button>

        {month !== currentMonth && (
          <button
            type="button"
            onClick={() => onChange(currentMonth)}
            className={`${
              compact ? 'min-h-[28px] px-2 text-[9px]' : 'min-h-[32px] px-2.5 text-[10px]'
            } rounded-full bg-[#c8ff4d] hover:bg-[#b8f037] active:scale-95 text-[#0a0c0a] font-extrabold uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-all cursor-pointer`}
          >
            Now
          </button>
        )}

        <button
          type="button"
          onClick={() => onChange(shiftMonthKey(month, 1))}
          aria-label="Next month"
          className={`${navBtnClass} flex items-center justify-center bg-transparent text-slate-500 dark:text-slate-300 hover:text-[#0a0c0a] dark:hover:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-white/10 active:scale-90 transition-all shrink-0 cursor-pointer`}
        >
          <ChevronRight className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} rtl:rotate-180`} />
        </button>
      </div>

      <CalendarModal
        open={open}
        value={month}
        onSelect={(iso) => {
          if (onSelectDate) onSelectDate(iso);
          else onChange(iso.slice(0, 7));
        }}
        onSelectMonth={onSelectDate ? onChange : undefined}
        onClose={() => setOpen(false)}
        initialView="months"
        monthOnly={!onSelectDate}
        activeMonths={activeMonths}
        activeDates={activeDates}
      />
    </>
  );
};

export interface MonthInputFieldProps {
  id?: string;
  /** 'YYYY-MM' when valueType='iso' (default), or English month name ('March') / '' when valueType='name' */
  value: string;
  onChange: (newMonth: string) => void;
  valueType?: 'iso' | 'name';
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
  activeMonths?: Set<string>;
  title?: string;
}

/**
 * Custom styled month input matching DateInputField and replacing native
 * <input type="month"> and month <select> filters with CalendarModal.
 */
export const MonthInputField: React.FC<MonthInputFieldProps> = ({
  id,
  value,
  onChange,
  valueType = 'iso',
  placeholder = 'All Months',
  ariaLabel,
  className = '',
  compact = false,
  disabled = false,
  allowClear = false,
  activeMonths,
  title,
}) => {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);

  const label = useMemo(() => {
    if (!value) return '';
    if (valueType === 'name') {
      const idx = ENGLISH_MONTH_NAMES.indexOf(value);
      if (idx < 0) return value;
      const dt = new Date(2026, idx, 15, 12, 0, 0);
      const locale = LOCALE_MAP[lang] || 'en-GB';
      try {
        return new Intl.DateTimeFormat(locale, { month: 'short' }).format(dt);
      } catch {
        return value.slice(0, 3);
      }
    }
    const p = formatMonthPickerParts(value, lang);
    return `${p.monthShort} ${p.yearNum}`;
  }, [value, valueType, lang]);

  return (
    <>
      <div className={`relative flex items-center ${className}`}>
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setOpen(true)}
          aria-label={ariaLabel || title || placeholder}
          className={`w-full ${
            compact ? 'min-h-[40px] px-2.5 text-xs' : 'min-h-[44px] px-3 text-sm'
          } rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] hover:border-[#0a0c0a]/30 dark:hover:border-[#c8ff4d]/60 flex items-center justify-between gap-2 text-start transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            allowClear && value ? 'pe-9' : ''
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Calendar
              className={`${
                compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
              } text-[#141A17]/75 dark:text-[#c8ff4d] shrink-0`}
            />
            {label ? (
              <span className="font-num tabular-nums font-bold uppercase tracking-wide text-[#141A17] dark:text-white truncate">
                {label}
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400 font-semibold truncate">
                {placeholder}
              </span>
            )}
          </span>
          {!allowClear || !value ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          ) : null}
        </button>

        {allowClear && value && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            aria-label="Clear month filter"
            className="absolute end-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-transparent text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <CalendarModal
        open={open}
        value={value}
        onSelect={(iso) => {
          if (valueType === 'name') {
            const mIdx = Number(iso.slice(5, 7)) - 1;
            onChange(ENGLISH_MONTH_NAMES[mIdx] || '');
          } else {
            onChange(iso.slice(0, 7));
          }
        }}
        onClose={() => setOpen(false)}
        initialView="months"
        monthOnly
        hideYear={valueType === 'name'}
        activeMonths={activeMonths}
        title={title || (valueType === 'name' ? 'Filter Month' : 'Select Month')}
      />
    </>
  );
};
