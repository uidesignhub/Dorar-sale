import React from 'react';

interface ConfirmSheetProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmSheet: React.FC<ConfirmSheetProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 backdrop-blur-xs p-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-sheet-title"
      onClick={onCancel}
    >
      <div
        className="w-full sm:max-w-md max-h-[calc(100dvh-108px)] sm:max-h-[88vh] overflow-y-auto bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-3xl sm:rounded-2xl p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-200 dark:bg-[#283730] rounded-full mx-auto mb-4 sm:hidden" />
        <h3 id="confirm-sheet-title" className="text-lg font-bold text-[#141A17] dark:text-white">
          {title}
        </h3>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{description}</p>
        <div className="mt-5 flex flex-col-reverse sm:flex-row gap-2.5 sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#cfddd6] dark:border-[#314139] bg-white dark:bg-[#1c2420] text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-[#eef4f1] dark:hover:bg-[#26332d] transition-colors whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              destructive
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-[#c8ff4d] hover:bg-[#b6f035] dark:bg-[#c8ff4d] dark:hover:bg-[#b6f035] text-[#0a0c0a] dark:text-[#0a0c0a]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
