import React, { useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MapPinOff,
  Navigation,
  Truck,
} from 'lucide-react';
import { fmtSAR } from '../data/seed';
import { formatRelativeTime } from '../lib/dispatchStore';
import { DeliveryAssignment, SalesmanLocation } from '../types/warehouse';

interface SalesmanProfileLocationCardProps {
  salesmanName: string;
  repName: string;
  location?: SalesmanLocation | null;
  assignments: DeliveryAssignment[];
  onToggleGps?: (assignment: DeliveryAssignment, enabled: boolean) => Promise<void>;
  onOpenFullMap?: () => void;
}

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

const MiniMapRecenter: React.FC<{ lat: number; lng: number }> = ({ lat, lng }) => {
  const map = useMap();
  const key = `${lat.toFixed(5)}:${lng.toFixed(5)}`;
  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
  }, [map, key, lat, lng]);
  return null;
};

export const SalesmanProfileLocationCard: React.FC<SalesmanProfileLocationCardProps> = ({
  salesmanName,
  repName,
  location,
  assignments,
  onToggleGps,
  onOpenFullMap,
}) => {
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const activeEnRoute = assignments.filter((a) => a.status === 'en_route');
  const pendingAssigned = assignments.filter((a) => a.status === 'assigned');
  const recentCompleted = assignments.filter((a) => a.status === 'completed').slice(0, 3);
  const visibleAssignments = [...activeEnRoute, ...pendingAssigned, ...recentCompleted].slice(0, 5);

  const isEnRoute = activeEnRoute.length > 0 || location?.status === 'en_route';
  const isDelivered = !isEnRoute && location?.status === 'delivery_complete';

  const pinBg = isEnRoute ? '#f59e0b' : isDelivered ? '#10b981' : '#133126';

  return (
    <section className="rounded-2xl bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] overflow-hidden">
      {/* Card Header */}
      <div className="px-4 py-3 border-b border-[#eef2ef] dark:border-[#222c27] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isEnRoute
                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                : location
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-[#eef4f1] text-slate-500 dark:bg-[#1c2420] dark:text-slate-400'
            }`}
          >
            {isEnRoute ? <Truck className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                Where is {repName || salesmanName}?
              </h3>
              {isEnRoute ? (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  On the Way
                </span>
              ) : isDelivered ? (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Delivered
                </span>
              ) : location ? (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                  Shared GPS
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  No GPS yet
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
              {location ? (
                <>
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>Updated {formatRelativeTime(location.updatedAtMs)}</span>
                  <span className="opacity-50">·</span>
                  <span className="font-num">
                    {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                  </span>
                </>
              ) : (
                <span>Shows live pin once salesman taps Start Delivery or Check In</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {location && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[34px] px-3 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#0e7562] dark:text-[#c8ff4d] text-xs font-bold flex items-center gap-1 hover:bg-[#e2ece7] dark:hover:bg-[#24302a]"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Google Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {onOpenFullMap && (
            <button
              type="button"
              onClick={onOpenFullMap}
              className="min-h-[34px] px-3 rounded-xl border border-[#cfddd6] dark:border-[#314139] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]"
            >
              Full Map
            </button>
          )}
        </div>
      </div>

      {/* Embedded Mini Google Map when location exists */}
      {location && MAPS_API_KEY && (
        <div className="w-full h-[220px] sm:h-[260px] relative border-b border-[#eef2ef] dark:border-[#222c27]">
          <APIProvider apiKey={MAPS_API_KEY} language="en" region="SA">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={{ lat: location.lat, lng: location.lng }}
              defaultZoom={14}
              gestureHandling="cooperative"
              disableDefaultUI={false}
              className="w-full h-full"
              style={{ width: '100%', height: '100%' }}
            >
              <MiniMapRecenter lat={location.lat} lng={location.lng} />
              <AdvancedMarker
                position={{ lat: location.lat, lng: location.lng }}
                title={`${repName || salesmanName}${location.note ? ` — ${location.note}` : ''}`}
              >
                <Pin background={pinBg} glyphColor="#ffffff" borderColor="#c8ff4d" />
              </AdvancedMarker>
            </GoogleMap>
          </APIProvider>
          {location.note && (
            <div className="pointer-events-none absolute start-3 bottom-3 max-w-[85%] rounded-xl bg-white/95 dark:bg-[#141A17]/95 border border-[#cfddd6] dark:border-[#26322c] px-3 py-1.5 text-[11px] font-semibold text-[#141A17] dark:text-white shadow-md truncate">
              {location.note}
            </div>
          )}
        </div>
      )}

      {/* Active & Recent Assigned Invoices for this Salesman */}
      {visibleAssignments.length > 0 && (
        <div className="p-3.5 space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Assigned Invoices
            </span>
            <span className="text-[11px] text-slate-400 font-num">
              {activeEnRoute.length} en route · {pendingAssigned.length} pending
            </span>
          </div>
          <div className="space-y-1.5">
            {visibleAssignments.map((a) => {
              const enRoute = a.status === 'en_route';
              const done = a.status === 'completed';
              return (
                <div
                  key={a.invoiceId}
                  className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
                    enRoute
                      ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/60'
                      : done
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/15 border-emerald-200/70 dark:border-emerald-900/40'
                      : 'bg-[#f6f9f7] dark:bg-[#1a221e] border-[#e2ece7] dark:border-[#26322c]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-num font-extrabold text-[#0e7562] dark:text-[#c8ff4d]">
                        {a.invoiceNo}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 ${
                          enRoute
                            ? 'bg-amber-200/80 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200'
                            : done
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                            : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {enRoute ? (
                          <Truck className="w-3 h-3" />
                        ) : done ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {enRoute ? 'On the Way' : done ? 'Completed' : 'Assigned'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                      {a.customer} · <span className="font-num">{a.totalQty} qty</span> ·{' '}
                      <span className="font-num font-semibold">{fmtSAR(a.payable)}</span>
                    </div>
                  </div>
                  {!done && onToggleGps && (
                    <button
                      type="button"
                      disabled={togglingId === a.invoiceId}
                      onClick={async () => {
                        const nextEnabled = a.gpsEnabled === false;
                        setTogglingId(a.invoiceId);
                        try {
                          await onToggleGps(a, nextEnabled);
                        } finally {
                          setTogglingId(null);
                        }
                      }}
                      title={
                        a.gpsEnabled !== false
                          ? 'Live GPS is ON — tap to turn OFF'
                          : 'Live GPS is OFF — tap to turn ON'
                      }
                      className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors disabled:opacity-60 ${
                        a.gpsEnabled !== false
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-slate-100 dark:bg-[#1c2420] border-[#cfddd6] dark:border-[#314139] text-slate-500 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-white'
                      }`}
                    >
                      {a.gpsEnabled !== false ? (
                        <>
                          <MapPin className="w-3 h-3" />
                          <span>GPS ON</span>
                        </>
                      ) : (
                        <>
                          <MapPinOff className="w-3 h-3" />
                          <span>GPS OFF</span>
                        </>
                      )}
                    </button>
                  )}
                  {typeof a.completedLat === 'number' && typeof a.completedLng === 'number' && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${a.completedLat},${a.completedLng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-0.5 shrink-0"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>Drop GPS</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
