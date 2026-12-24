import React from 'react';
import { Store, Warehouse, Layers } from 'lucide-react';
import { SheetId, ViewScope } from '../types/warehouse';
import { useI18n } from '../lib/i18n';

interface SheetSwitcherProps {
  scope: ViewScope;
  onChange: (next: ViewScope) => void;
  includeCombined?: boolean;
  combinedLabel?: string;
}

export const SheetSwitcher: React.FC<SheetSwitcherProps> = ({
  scope,
  onChange,
  includeCombined = true,
  combinedLabel = 'Total',
}) => {
  const { t } = useI18n();
  const options: { id: ViewScope; label: string; Icon: React.FC<{ className?: string }> }[] = includeCombined
    ? [
        { id: 'combined', label: combinedLabel === 'Total (Both)' ? t('total_both') : combinedLabel, Icon: Layers },
        { id: 'warehouse', label: t('warehouse'), Icon: Warehouse },
        { id: 'shop', label: t('shop'), Icon: Store },
      ]
    : [
        { id: 'warehouse', label: t('warehouse'), Icon: Warehouse },
        { id: 'shop', label: t('shop'), Icon: Store },
      ];

  return (
    <div
      role="tablist"
      aria-label="Sheet selector"
      className={`grid ${includeCombined ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c]`}
    >
      {options.map(({ id, label, Icon }) => {
        const active = scope === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
              active
                ? 'bg-[#c8ff4d] text-[#0a0c0a] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-white'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
};

export function resolveActiveSheet(scope: ViewScope, fallback: SheetId = 'warehouse'): SheetId {
  return scope === 'shop' ? 'shop' : scope === 'warehouse' ? 'warehouse' : fallback;
}
