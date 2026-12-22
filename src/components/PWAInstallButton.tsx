import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BrandLogo } from './BrandLogo';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4">
          <div className="flex items-center gap-3">
            <BrandLogo
              variant="badge"
              className="w-10 h-10 shrink-0 shadow-xs"
              alt="Dorar Warehouse app logo"
            />
            <div>
              <div className="text-sm font-semibold text-[#141A17] dark:text-white">
                Installed as App
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Running in standalone mode with offline support.
              </p>
            </div>
          </div>
        </div>
      );
    }
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        isInstallable || isIOS ? (
          <button
            type="button"
            onClick={handleAction}
            className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Install</span>
          </button>
        ) : null
      ) : (
        <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-3">
            <BrandLogo
              variant="badge"
              className="w-12 h-12 shrink-0 shadow-sm"
              alt="Dorar Warehouse app logo"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-[#141A17] dark:text-white">
                Install Dorar on Phone
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Add this app icon to your home screen for one-tap launch &amp; offline use.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAction}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{isInstallable ? 'Install App Now' : 'How to Install on Phone'}</span>
          </button>
        </section>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0a0c0a]/75 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#141A17] border-t sm:border border-[#cfddd6] dark:border-[#26322c] rounded-t-3xl sm:rounded-2xl p-5 pb-safe shadow-xl space-y-4"
          >
            <div className="w-10 h-1.5 bg-slate-200 dark:bg-[#283730] rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141A17] dark:text-white">
                Install on Your Phone
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <p>
                  1. Open this app in <strong>Safari</strong> on your iPhone or iPad.
                </p>
                <p className="flex items-center gap-1.5 flex-wrap">
                  2. Tap the <Share className="w-4 h-4 inline text-[#0e7562] dark:text-[#c8ff4d]" />{' '}
                  <strong>Share</strong> button in the bottom toolbar.
                </p>
                <p>
                  3. Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                  <strong>Add</strong>.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <p>
                  1. Open this app&apos;s live URL in <strong>Chrome</strong> on your Android phone
                  (or <strong>Safari</strong> on iPhone).
                </p>
                <p>
                  2. On Android Chrome, tap the <strong>⋮ menu</strong> (top-right) and choose{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
                <p>
                  3. On iPhone Safari, tap <strong>Share</strong> and choose{' '}
                  <strong>Add to Home Screen</strong>.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#e2ece7] dark:bg-[#1c2420] text-sm font-semibold text-slate-800 dark:text-white hover:bg-[#cfddd6] dark:hover:bg-[#26332d]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
