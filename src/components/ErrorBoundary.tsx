import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  private handleClearCacheAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        await Promise.all(
          dbs
            .map((d) => d.name)
            .filter((name): name is string => Boolean(name && name.includes('firestore')))
            .map(
              (name) =>
                new Promise<void>((resolve) => {
                  const req = indexedDB.deleteDatabase(name);
                  req.onsuccess = () => resolve();
                  req.onerror = () => resolve();
                  req.onblocked = () => resolve();
                })
            )
        );
      }
    } catch {
      // Ignore cleanup failures and still reload
    }
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      let friendlyMessage = this.state.error.message;
      let contextLine: string | null = null;
      let isPermissionError = false;
      try {
        const parsed = JSON.parse(this.state.error.message);
        if (parsed && typeof parsed.error === 'string') {
          friendlyMessage = parsed.error;
          isPermissionError = friendlyMessage.toLowerCase().includes('permission');
          if (parsed.operationType || parsed.path) {
            contextLine = [parsed.operationType, parsed.path].filter(Boolean).join(' · ');
          }
        }
      } catch {
        // Non-JSON error message
      }

      const lower = friendlyMessage.toLowerCase();
      const isInternalError =
        lower.includes('internal') ||
        lower.includes('indexed database') ||
        lower.includes('indexeddb');

      return (
        <div className="min-h-screen bg-[#eef4f1] dark:bg-[#0a0c0a] flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-6 space-y-4 shadow-sm">
            <div className="w-11 h-11 rounded-full bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#141A17] dark:text-white">
                {isPermissionError
                  ? 'Action not permitted'
                  : isInternalError
                  ? 'Temporary sync error'
                  : 'Something went wrong'}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 break-words leading-relaxed">
                {isPermissionError
                  ? 'Your account does not have permission for this action. Ask the Main Admin if you need access updated.'
                  : isInternalError
                  ? 'The browser cache or cloud connection hit an internal error. Tap "Reset Cache & Reload" below to fix it cleanly.'
                  : friendlyMessage}
              </p>
              {contextLine && (
                <p className="mt-2 text-[11px] font-mono text-slate-400 break-all">
                  {contextLine}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => this.setState({ error: null })}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
              <button
                type="button"
                onClick={() => void (isInternalError ? this.handleClearCacheAndReload() : window.location.reload())}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-slate-700 dark:text-slate-200 hover:bg-[#eef4f1] dark:hover:bg-[#222c27] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <span>{isInternalError ? 'Reset Cache & Reload' : 'Reload App'}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
