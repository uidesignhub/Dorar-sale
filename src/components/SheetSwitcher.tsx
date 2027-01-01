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
      className="flex items-center gap-5 overflow-x-auto no-scrollbar shadow-[inset_0_-1px_0_0_#dce6e0] dark:shadow-[inset_0_-1px_0_0_#24302a]"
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
            className={`pb-2.5 pt-1 text-[13px] border-b-2 bg-transparent flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'border-[#0e7562] dark:border-[#c8ff4d] text-[#141A17] dark:text-white font-bold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200 font-medium'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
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
