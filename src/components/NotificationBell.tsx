import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  FileText,
  ImagePlus,
  MapPin,
  RefreshCw,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  ActionReminderItem,
  canUseBrowserNotifications,
  formatRelativeTime,
  requestBrowserNotificationPermission,
} from '../lib/dispatchStore';
import { fmtSAR } from '../data/seed';
import { AppNotification } from '../types/warehouse';

interface NotificationBellProps {
  notifications: AppNotification[];
  actionReminders?: ActionReminderItem[];
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSelectNotification?: (notif: AppNotification) => void;
  onSelectReminder?: (item: ActionReminderItem) => void;
  onToast?: (msg: string) => void;
  compact?: boolean;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  actionReminders = [],
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onSelectNotification,
  onSelectReminder,
  onToast,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    canUseBrowserNotifications() ? Notification.permission : 'unsupported'
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  const notifUnreadCount = notifications.reduce((acc, n) => acc + (n.read ? 0 : 1), 0);
  const unreadCount = notifUnreadCount + actionReminders.length;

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
        <div className="fixed inset-x-3 top-16 sm:inset-x-auto sm:top-full sm:end-0 sm:mt-2 sm:w-[370px] z-50 bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] rounded-2xl shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#eef2ef] dark:border-[#202a25]">
            <div className="flex items-baseline gap-2 min-w-0">
              <h3 className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="text-xs font-num font-semibold text-rose-600 dark:text-rose-400">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {notifUnreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void onMarkAllRead()}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[#0e7562] dark:text-[#c8ff4d] hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] flex items-center gap-1"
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
            <button
              type="button"
              onClick={() => void handleEnableBrowserAlerts()}
              className="w-full px-4 py-2.5 bg-[#f4f8f6] dark:bg-[#1a221e] border-b border-[#eef2ef] dark:border-[#202a25] flex items-center justify-between gap-2 text-start hover:bg-[#e9f2ee] dark:hover:bg-[#202b25] transition-colors"
            >
              <span className="text-[11px] text-[#141A17] dark:text-slate-200 font-medium">
                Enable phone & desktop pop-up alerts
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#0e7562] dark:text-[#c8ff4d] shrink-0 rtl:rotate-180" />
            </button>
          )}

          <div className="max-h-[60vh] sm:max-h-[420px] overflow-y-auto divide-y divide-[#eef2ef] dark:divide-[#202a25]">
            {actionReminders.length > 0 && (
              <div className="p-2 space-y-1.5 bg-[#f8fbf9] dark:bg-[#101512]">
                <div className="px-2 pt-1 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    Action Required · {actionReminders.length}
                  </span>
                  <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                    Until complete
                  </span>
                </div>
                {actionReminders.map((item) => {
                  const iconCls = item.needsCash
                    ? 'bg-rose-50 dark:bg-rose-950/45 text-rose-600 dark:text-rose-400'
                    : item.needsDelivery
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'bg-sky-50 dark:bg-sky-950/45 text-sky-600 dark:text-sky-400';
                  const statusLabels: string[] = [];
                  if (item.needsDelivery) {
                    statusLabels.push(
                      item.assignment.status === 'en_route' ? 'On the way' : 'Delivery pending'
                    );
                  }
                  if (item.needsCash) {
                    statusLabels.push(`Cash pending`);
                  }
                  if (item.needsInvoice) {
                    statusLabels.push('Invoice missing');
                  }
                  return (
                    <button
                      key={`rem-${item.assignment.invoiceId}`}
                      type="button"
                      onClick={() => {
                        onSelectReminder?.(item);
                        setOpen(false);
                      }}
                      className="group w-full bg-white dark:bg-[#141A17] border border-[#dce6e0] dark:border-[#24302a] hover:border-rose-300 dark:hover:border-rose-800/80 rounded-xl px-3 py-2.5 flex items-center gap-2.5 text-start transition-all active:scale-[0.99]"
                    >
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconCls}`}>
                        {item.needsDelivery ? (
                          <Truck className="w-4 h-4" />
                        ) : item.needsCash ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : (
                          <ImagePlus className="w-4 h-4" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-[#141A17] dark:text-white leading-snug truncate">
                          {item.assignment.customer || item.assignment.invoiceNo}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {statusLabels.join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right">
                          {item.needsCash ? (
                            <div className="text-xs font-num font-bold text-rose-600 dark:text-rose-400 leading-snug">
                              {fmtSAR(item.pendingAmt)}
                            </div>
                          ) : (
                            <div className="text-[11px] font-num font-semibold text-slate-600 dark:text-slate-300 leading-snug">
                              {item.assignment.invoiceNo}
                            </div>
                          )}
                          <div className="text-[10px] text-slate-400 dark:text-slate-500">
                            {item.daysPending > 0 ? `${item.daysPending}d` : 'Today'}
                          </div>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-rose-500 transition-colors shrink-0 rtl:rotate-180" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {notifications.length === 0 && actionReminders.length === 0 ? (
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
