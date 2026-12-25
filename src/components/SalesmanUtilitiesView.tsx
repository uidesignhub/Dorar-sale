import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Clock,
  ExternalLink,
  LogIn,
  LogOut,
  MapPin,
  Printer,
  RefreshCw,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { getCurrentCoords } from '../lib/dispatchStore';
import { probeServerSync } from '../lib/fieldOpsStore';
import { processProofPhoto } from '../lib/photoImage';
import { SalesmanAttendance } from '../types/warehouse';

interface SalesmanUtilitiesViewProps {
  repName: string;
  userEmail: string;
  date: string;
  attendance: SalesmanAttendance[];
  initialTab?: 'attendance' | 'sync';
  onCheckIn: (item: Omit<SalesmanAttendance, 'id' | 'createdAtMs'>) => Promise<void>;
  onCheckOut: (docId: string, coords?: { lat: number; lng: number } | null) => Promise<void>;
  onOpenAccount?: () => void;
  onToast: (msg: string) => void;
}

type UtilTab = 'attendance' | 'sync';

export const SalesmanUtilitiesView: React.FC<SalesmanUtilitiesViewProps> = ({
  repName,
  userEmail,
  date,
  attendance,
  initialTab = 'attendance',
  onCheckIn,
  onCheckOut,
  onOpenAccount,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<UtilTab>(initialTab);

  // Attendance state
  const selfieRef = useRef<HTMLInputElement>(null);
  const [selfieData, setSelfieData] = useState<string>('');
  const [attNote, setAttNote] = useState('');
  const [busyAtt, setBusyAtt] = useState(false);

  // Sync state
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncing, setSyncing] = useState(false);
  const [lastSyncInfo, setLastSyncInfo] = useState<string>('Automatic cloud sync active');

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const todayAtt = attendance.find((a) => a.d === date && !a.checkOutAtMs) || attendance.find((a) => a.d === date);

  const handleSelfiePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await processProofPhoto(file);
      setSelfieData(compressed);
      onToast('Selfie attached');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load selfie');
    }
  };

  const handleCheckInClick = async () => {
    setBusyAtt(true);
    try {
      let coords: { lat: number; lng: number } | null = null;
      try {
        coords = await getCurrentCoords(8000);
      } catch {
        // Allow check-in even if GPS unavailable
      }
      await onCheckIn({
        d: date,
        rep: repName.trim() || 'Salesman',
        email: userEmail,
        checkInAtMs: Date.now(),
        checkInLat: coords?.lat,
        checkInLng: coords?.lng,
        checkInSelfie: selfieData || undefined,
        note: attNote.trim(),
      });
      setSelfieData('');
      setAttNote('');
      onToast('Shift started · Checked In');
    } finally {
      setBusyAtt(false);
    }
  };

  const handleCheckOutClick = async (docId: string) => {
    setBusyAtt(true);
    try {
      let coords: { lat: number; lng: number } | null = null;
      try {
        coords = await getCurrentCoords(8000);
      } catch {
        // Ignore
      }
      await onCheckOut(docId, coords);
      onToast('Shift ended · Checked Out');
    } finally {
      setBusyAtt(false);
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const res = await probeServerSync(userEmail);
      const now = new Date().toLocaleTimeString();
      if (res.ok) {
        setLastSyncInfo(`Synced at ${now} (${res.latencyMs}ms)`);
        onToast('Cloud data synced');
      } else {
        setLastSyncInfo(`Offline — changes queued locally (${now})`);
        onToast('Offline — changes will sync automatically');
      }
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-10 h-10 rounded-2xl bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] flex items-center justify-center shrink-0">
          <Wrench className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white truncate leading-tight">
            Attendance & Sync
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
            Shift & cloud sync
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#e2ece7] dark:bg-[#1c2420]">
        {(
          [
            { id: 'attendance', label: 'Attendance', Icon: Clock },
            { id: 'sync', label: 'Sync Data', Icon: RefreshCw },
          ] as { id: UtilTab; label: string; Icon: React.FC<{ className?: string }> }[]
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[40px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              subTab === id
                ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Attendance / Check-In */}
      {subTab === 'attendance' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#141A17] dark:text-white">
                  Shift Attendance ({date})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {todayAtt
                    ? todayAtt.checkOutAtMs
                      ? 'Shift completed for today'
                      : `Checked in at ${new Date(todayAtt.checkInAtMs).toLocaleTimeString()}`
                    : 'Not checked in yet'}
                </p>
              </div>
              {todayAtt && !todayAtt.checkOutAtMs && (
                <span className="px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                  On Duty
                </span>
              )}
            </div>

            {!todayAtt || todayAtt.checkOutAtMs ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => selfieRef.current?.click()}
                    className="min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-xs font-bold text-[#141A17] dark:text-white inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d]" />
                    <span>{selfieData ? 'Retake Selfie' : 'Optional Selfie'}</span>
                  </button>
                  {selfieData && (
                    <img
                      src={selfieData}
                      alt="Check-in selfie preview"
                      className="w-10 h-10 rounded-xl object-cover border border-[#cfddd6]"
                    />
                  )}
                  <input
                    ref={selfieRef}
                    type="file"
                    accept="image/*"
                    capture="user"
                    onChange={(e) => void handleSelfiePick(e)}
                    className="sr-only"
                  />
                </div>
                <input
                  type="text"
                  value={attNote}
                  onChange={(e) => setAttNote(e.target.value)}
                  placeholder="Shift note / vehicle no (optional)"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-sm text-[#141A17] dark:text-white"
                />
                <button
                  type="button"
                  disabled={busyAtt}
                  onClick={() => void handleCheckInClick()}
                  className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{busyAtt ? 'Checking in…' : 'Start Shift (Check In with GPS)'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busyAtt}
                onClick={() => todayAtt.id && void handleCheckOutClick(todayAtt.id)}
                className="w-full min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <LogOut className="w-4 h-4" />
                <span>{busyAtt ? 'Checking out…' : 'End Shift (Check Out)'}</span>
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl divide-y divide-[#e2ece7] dark:divide-[#26322c]">
            <div className="px-4 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400">
              Recent Attendance Log
            </div>
            {attendance.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No shifts logged yet.</div>
            ) : (
              attendance.slice(0, 10).map((a) => {
                const durMin =
                  a.checkOutAtMs && a.checkInAtMs
                    ? Math.max(1, Math.round((a.checkOutAtMs - a.checkInAtMs) / 60000))
                    : 0;
                return (
                  <div key={a.id || a.checkInAtMs} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {a.checkInSelfie && (
                        <img
                          src={a.checkInSelfie}
                          alt="Selfie"
                          className="w-9 h-9 rounded-xl object-cover border border-[#cfddd6] shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-[#141A17] dark:text-white font-num">{a.d}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          In {new Date(a.checkInAtMs).toLocaleTimeString()}
                          {a.checkOutAtMs ? ` · Out ${new Date(a.checkOutAtMs).toLocaleTimeString()}` : ' · Active'}
                          {durMin > 0 ? ` (${Math.floor(durMin / 60)}h ${durMin % 60}m)` : ''}
                        </div>
                      </div>
                    </div>
                    {typeof a.checkInLat === 'number' && typeof a.checkInLng === 'number' && (
                      <a
                        href={`https://www.google.com/maps?q=${a.checkInLat},${a.checkInLng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#0e7562] dark:text-[#2de2c4] shrink-0"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Sync Data */}
      {subTab === 'sync' && (
        <div className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                  online
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {online ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
              </span>
              <div>
                <h2 className="text-sm font-bold text-[#141A17] dark:text-white">
                  {online ? 'Online & Connected' : 'Offline Mode Active'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{lastSyncInfo}</p>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Entries, receipts, visits, and expenses save immediately on this device and sync automatically to the cloud whenever mobile data returns.
          </p>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleManualSync()}
            className="w-full min-h-[46px] rounded-xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing…' : 'Sync Now'}</span>
          </button>
        </div>
      )}

      {onOpenAccount && (
        <button
          type="button"
          onClick={onOpenAccount}
          className="w-full rounded-2xl bg-[#eef4f1] dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] px-4 py-3 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 hover:border-[#a8e328] transition-colors"
        >
          <span className="flex items-center gap-2 font-semibold">
            <Printer className="w-4 h-4 text-[#0e7562] dark:text-[#2de2c4]" />
            <span>Thermal Printer, Language & Sign Out</span>
          </span>
          <span className="font-bold text-[#0e7562] dark:text-[#c8ff4d]">Account →</span>
        </button>
      )}
    </div>
  );
};
