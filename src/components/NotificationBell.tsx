import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  FileText,
  MapPin,
  RefreshCw,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  canUseBrowserNotifications,
  formatRelativeTime,
  requestBrowserNotificationPermission,
} from '../lib/dispatchStore';
import { AppNotification } from '../types/warehouse';

interface NotificationBellProps {
  notifications: AppNotification[];
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSelectNotification?: (notif: AppNotification) => void;
  onToast?: (msg: string) => void;
  compact?: boolean;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onSelectNotification,
  onToast,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    canUseBrowserNotifications() ? Notification.permission : 'unsupported'
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.reduce((acc, n) => acc + (n.read ? 0 : 1), 0);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleEnableBrowserAlerts = async () => {
    const res = await requestBrowserNotificationPermission();
    setPerm(res);
    if (res === 'granted') {
      onToast?.('Browser notifications enabled');
    } else if (res === 'denied') {
      onToast?.('Notifications blocked in browser settings');
    }
  };

  const renderIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'delivery_started':
        return (
          <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
        );
      case 'delivery_completed':
        return (
          <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        );
      case 'location_updated':
        return (
          <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
        );
      case 'invoice_reassigned':
        return (
          <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <RefreshCw className="w-4 h-4" />
          </div>
        );
      default:
        return (
          <div className="w-9 h-9 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#141A17] dark:text-[#c8ff4d] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
        );
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        title="Notifications"
        className={`relative rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-[#141A17] dark:text-white hover:border-[#141A17]/30 dark:hover:border-[#c8ff4d]/40 transition-colors flex items-center justify-center shrink-0 ${
          compact ? 'w-9 h-9' : 'w-10 h-10'
        }`}
      >
        {unreadCount > 0 ? (
          <BellRing className="w-4 h-4 text-[#133126] dark:text-[#c8ff4d]" />
        ) : (
          <Bell className="w-4 h-4" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 sm:inset-x-auto sm:top-full sm:end-0 sm:mt-2 sm:w-[360px] z-50 bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#cfddd6] dark:border-[#26322c]">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-[#141A17] dark:text-[#c8ff4d] shrink-0" />
              <h3 className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void onMarkAllRead()}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 dark:text-[#c8ff4d] hover:bg-emerald-50 dark:hover:bg-[#1c2420] flex items-center gap-1"
                  title="Mark all as read"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Read all</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center"
                aria-label="Close notifications"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {perm === 'default' && (
            <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 flex items-center justify-between gap-2">
              <span className="text-[11px] text-amber-900 dark:text-amber-200 font-medium">
                Turn on desktop/phone pop-up alerts?
              </span>
              <button
                type="button"
                onClick={() => void handleEnableBrowserAlerts()}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0"
              >
                Enable
              </button>
            </div>
          )}

          <div className="max-h-[60vh] sm:max-h-[380px] overflow-y-auto divide-y divide-[#eef2ef] dark:divide-[#202a25]">
            {notifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1">
                <Bell className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  No notifications yet.
                </p>
              </div>
            ) : (
              notifications.slice(0, 40).map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 flex items-start gap-3 transition-colors ${
                    n.read
                      ? 'bg-white dark:bg-[#141A17]'
                      : 'bg-emerald-50/60 dark:bg-[#192822]'
                  }`}
                >
                  {renderIcon(n.type)}
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.read && n.id) void onMarkRead(n.id);
                      onSelectNotification?.(n);
                      setOpen(false);
                    }}
                    className="flex-1 min-w-0 text-start"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#141A17] dark:text-white leading-snug">
                        {n.title}
                      </p>
                      {!n.read && (
                        <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0 mt-1" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug break-words">
                      {n.message}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {formatRelativeTime(n.createdAtMs)}
                    </p>
                  </button>
                  {n.id && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDelete(n.id!);
                      }}
                      aria-label="Delete notification"
                      className="w-7 h-7 rounded-lg text-slate-300 hover:text-rose-600 dark:text-slate-600 dark:hover:text-rose-400 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
