import React from 'react';
import {
  ArrowRight,
  Boxes,
  ChevronRight,
  ClipboardCheck,
  MapPin,
  Receipt,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { TabId } from '../types/warehouse';
import { TranslationKey, useI18n } from '../lib/i18n';

interface AccountsHubViewProps {
  onNavigate: (tab: TabId) => void;
}

interface HubCard {
  id: TabId;
  shortTag: string;
  titleKey?: TranslationKey;
  titleFallback?: string;
  subtitleKey?: TranslationKey;
  subtitleFallback?: string;
  metaKey?: TranslationKey;
  metaFallback?: string;
  darkTile: boolean;
  Icon: React.FC<{ className?: string }>;
}

const HUB_CARDS: HubCard[] = [
  {
    id: 'salesmen',
    shortTag: 'SM',
    titleKey: 'salesmen_daily',
    subtitleKey: 'salesmen_daily_desc',
    metaKey: 'field_team',
    darkTile: true,
    Icon: UserCheck,
  },
  {
    id: 'field_review',
    shortTag: 'FR',
    titleFallback: 'Field Review',
    subtitleFallback: 'Attendance selfies, visits, receipts & EOD variance',
    metaFallback: 'Field team',
    darkTile: true,
    Icon: ClipboardCheck,
  },
  {
    id: 'live_locations',
    shortTag: 'GPS',
    titleKey: 'live_locations',
    subtitleKey: 'live_locations_desc',
    metaKey: 'field_team',
    darkTile: true,
    Icon: MapPin,
  },
  {
    id: 'reports',
    shortTag: 'PR',
    titleKey: 'pending_reports',
    subtitleKey: 'pending_reports_desc',
    metaKey: 'follow_ups',
    darkTile: true,
    Icon: TrendingUp,
  },
  {
    id: 'clients',
    shortTag: 'CB',
    titleKey: 'client_balance',
    subtitleKey: 'client_balance_desc',
    metaKey: 'receivables',
    darkTile: false,
    Icon: Users,
  },
  {
    id: 'advances',
    shortTag: 'EA',
    titleKey: 'emp_advances_title',
    subtitleKey: 'emp_advances_desc',
    metaKey: 'staff_payroll',
    darkTile: false,
    Icon: UserCheck,
  },
  {
    id: 'expenses',
    shortTag: 'EX',
    titleKey: 'total_expenses',
    subtitleKey: 'total_expenses_desc',
    metaKey: 'spend_log',
    darkTile: false,
    Icon: Receipt,
  },
  {
    id: 'ghadheer',
    shortTag: 'GH',
    titleKey: 'ghadheer_payments',
    subtitleKey: 'ghadheer_desc',
    metaKey: 'supplier',
    darkTile: true,
    Icon: Truck,
  },
  {
    id: 'packing',
    shortTag: 'PL',
    titleKey: 'packing_loading',
    subtitleKey: 'packing_desc',
    metaKey: 'operations',
    darkTile: false,
    Icon: Boxes,
  },
];

export const AccountsHubView: React.FC<AccountsHubViewProps> = ({ onNavigate }) => {
  const { t } = useI18n();
  return (
    <div className="space-y-5">
      {/* Carbon + Moss Shade + Aqua Glow Focal Hero Card */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#133126] via-[#1c2420] to-[#0a0c0a] border border-[#2de2c4]/25 text-white rounded-[28px] p-5 sm:p-7 space-y-5 shadow-lg shadow-black/25">
        <div
          className="pointer-events-none absolute -top-20 left-1/3 w-72 h-44 rounded-full bg-[#2de2c4]/18 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#c8ff4d]">{t('admin_only_5_registers')}</p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t('accounts_ops')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300/85 max-w-lg leading-relaxed">
              {t('accounts_hub_desc')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('collect')}
            className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-[0.98] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-2 transition-all shrink-0 whitespace-nowrap"
          >
            <Wallet className="w-4 h-4" />
            <span>{t('daily_collection')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-9 gap-1.5 pt-1">
          {HUB_CARDS.map((card) => {
            const label = card.titleKey ? t(card.titleKey) : card.titleFallback || '';
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="group text-start space-y-1.5"
              >
                <div className="h-1.5 w-full rounded-full bg-gradient-to-r from-[#c8ff4d]/80 to-[#2de2c4]/80 group-hover:from-[#c8ff4d] group-hover:to-[#2de2c4] transition-colors" />
                <div className="text-[10px] sm:text-xs font-medium text-slate-300 group-hover:text-white truncate transition-colors">
                  {label.split(' ')[0]}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Clean White Hairline Register Cards */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base font-bold text-[#141A17] dark:text-white">{t('all_ledgers')}</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-num">
            {HUB_CARDS.length} {t('sheets_count')}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {HUB_CARDS.map(({ id, shortTag, titleKey, titleFallback, subtitleKey, subtitleFallback, metaKey, metaFallback, darkTile, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className="group w-full text-start bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] hover:border-[#141A17]/30 dark:hover:border-[#c8ff4d]/40 rounded-[22px] p-4 flex items-center gap-4 transition-colors"
            >
              <div
                className={`w-12 h-12 rounded-2xl flex flex-col items-center justify-center shrink-0 transition-transform group-hover:scale-[1.03] ${
                  darkTile
                    ? 'bg-[#c8ff4d] text-[#0a0c0a]'
                    : 'bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-[#c8ff4d] border border-[#cfddd6] dark:border-[#314139]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[9px] font-bold leading-none mt-0.5 tracking-wide opacity-80">
                  {shortTag}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{metaKey ? t(metaKey) : metaFallback || ''}</span>
                </div>
                <h3 className="text-base font-bold text-[#141A17] dark:text-white truncate">
                  {titleKey ? t(titleKey) : titleFallback || ''}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {subtitleKey ? t(subtitleKey) : subtitleFallback || ''}
                </p>
              </div>

              <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-[#141A17] dark:group-hover:text-[#c8ff4d] group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
