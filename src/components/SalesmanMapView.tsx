import React, { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Package,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/dispatchStore';
import {
  DeliveryAssignment,
  SalesmanLocation,
  StaffMember,
} from '../types/warehouse';
import { ProfileAvatar } from './ProfileAvatar';

interface SalesmanMapViewProps {
  locations: SalesmanLocation[];
  assignments: DeliveryAssignment[];
  staffList: StaffMember[];
  avatarMap: Record<string, string>;
  onBack?: () => void;
  onOpenBilling?: () => void;
}

// Dammam, Saudi Arabia default center (used only before any salesman shares GPS)
const DEFAULT_CENTER = { lat: 26.4207, lng: 50.0888 };
const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

interface MapCameraControllerProps {
  selectedEmail: string | null;
  locations: SalesmanLocation[];
}

const MapCameraController: React.FC<MapCameraControllerProps> = ({
  selectedEmail,
  locations,
}) => {
  const map = useMap();
  const focusKey = useMemo(() => {
    if (!selectedEmail) return '';
    const loc = locations.find((l) => l.email === selectedEmail);
    if (!loc) return '';
    return `${loc.email}:${loc.lat.toFixed(5)}:${loc.lng.toFixed(5)}`;
  }, [selectedEmail, locations]);

  useEffect(() => {
    if (!map || !focusKey) return;
    const loc = locations.find((l) => l.email === selectedEmail);
    if (!loc) return;
    map.panTo({ lat: loc.lat, lng: loc.lng });
    if ((map.getZoom() || 0) < 13) {
      map.setZoom(14);
    }
  }, [map, focusKey, selectedEmail, locations]);

  return null;
};

export const SalesmanMapView: React.FC<SalesmanMapViewProps> = ({
  locations,
  assignments,
  staffList,
  avatarMap,
  onBack,
  onOpenBilling,
}) => {
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'en_route' | 'active' | 'delivery_complete'
  >('all');

  const salesmenStaff = useMemo(
    () => staffList.filter((s) => s.role === 'salesman'),
    [staffList]
  );

  const locationByEmail = useMemo(() => {
    const rec: Record<string, SalesmanLocation> = {};
    for (const loc of locations) {
      rec[loc.email] = loc;
    }
    return rec;
  }, [locations]);

  const assignmentStatsByEmail = useMemo(() => {
    const rec: Record<
      string,
      { enRoute: number; assigned: number; completed: number; activeInvoices: DeliveryAssignment[] }
    > = {};
    for (const a of assignments) {
      const k = a.assignedEmail;
      if (!rec[k]) rec[k] = { enRoute: 0, assigned: 0, completed: 0, activeInvoices: [] };
      if (a.status === 'completed') {
        rec[k].completed += 1;
      } else if (a.status === 'en_route') {
        rec[k].enRoute += 1;
        rec[k].activeInvoices.unshift(a);
      } else {
        rec[k].assigned += 1;
        rec[k].activeInvoices.push(a);
      }
    }
    return rec;
  }, [assignments]);

  const filteredLocations = useMemo(() => {
    if (statusFilter === 'all') return locations;
    if (statusFilter === 'en_route') {
      return locations.filter(
        (l) => l.status === 'en_route' || (assignmentStatsByEmail[l.email]?.enRoute || 0) > 0
      );
    }
    return locations.filter((l) => l.status === statusFilter);
  }, [locations, statusFilter, assignmentStatsByEmail]);

  const selectedLocation = selectedEmail ? locationByEmail[selectedEmail] || null : null;

  const initialCenter = useMemo(() => {
    if (filteredLocations.length > 0) {
      return { lat: filteredLocations[0].lat, lng: filteredLocations[0].lng };
    }
    return DEFAULT_CENTER;
  }, [filteredLocations]);

  const totalPendingDeliveries = useMemo(
    () => assignments.filter((a) => a.status === 'assigned').length,
    [assignments]
  );
  const totalCompletedDeliveries = useMemo(
    () => assignments.filter((a) => a.status === 'completed').length,
    [assignments]
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="w-10 h-10 rounded-xl border border-[#cfddd6] dark:border-[#26322c] bg-white dark:bg-[#141A17] text-[#141A17] dark:text-white flex items-center justify-center shrink-0 hover:bg-[#eef4f1] dark:hover:bg-[#1c2420]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#141A17] dark:text-white truncate">
              Salesman Live Locations
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest shared GPS pins and invoice delivery check-ins
            </p>
          </div>
        </div>
        {onOpenBilling && (
          <button
            type="button"
            onClick={onOpenBilling}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#133126] dark:bg-[#c8ff4d] text-white dark:text-[#0a0c0a] text-xs font-bold flex items-center gap-2 shrink-0"
          >
            <Package className="w-4 h-4" />
            <span>Invoices & Dispatch</span>
          </button>
        )}
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Shared GPS
          </div>
          <div className="text-xl font-bold font-num text-[#141A17] dark:text-white mt-0.5">
            {locations.length}
            <span className="text-xs font-normal text-slate-400 ms-1">
              / {salesmenStaff.length || locations.length}
            </span>
          </div>
        </div>
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Pending Deliveries
          </div>
          <div className="text-xl font-bold font-num text-amber-600 dark:text-amber-400 mt-0.5">
            {totalPendingDeliveries}
          </div>
        </div>
        <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Completed
          </div>
          <div className="text-xl font-bold font-num text-emerald-600 dark:text-emerald-400 mt-0.5">
            {totalCompletedDeliveries}
          </div>
        </div>
      </div>

      {/* Filter Row */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: 'All Pins' },
            { id: 'en_route', label: 'On the Way' },
            { id: 'active', label: 'Active Check-in' },
            { id: 'delivery_complete', label: 'Delivered' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border ${
              statusFilter === tab.id
                ? 'bg-[#133126] text-white border-[#133126] dark:bg-[#c8ff4d] dark:text-[#0a0c0a] dark:border-[#c8ff4d]'
                : 'bg-white dark:bg-[#141A17] text-slate-600 dark:text-slate-300 border-[#cfddd6] dark:border-[#26322c]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Google Map Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-[24px] overflow-hidden">
          {!MAPS_API_KEY ? (
            <div className="h-[400px] sm:h-[500px] flex flex-col items-center justify-center p-6 text-center space-y-2">
              <MapPin className="w-8 h-8 text-amber-500" />
              <p className="text-sm font-bold text-[#141A17] dark:text-white">
                Google Maps API key not configured
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Please enable Google Maps Platform in AI Studio settings so salesman pins can render here.
              </p>
            </div>
          ) : (
            <div className="w-full h-[400px] sm:h-[500px] relative">
              <APIProvider apiKey={MAPS_API_KEY} language="en" region="SA">
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  defaultCenter={initialCenter}
                  defaultZoom={filteredLocations.length > 0 ? 11 : 10}
                  gestureHandling="greedy"
                  className="w-full h-full"
                  style={{ width: '100%', height: '100%' }}
                >
                  <MapCameraController
                    selectedEmail={selectedEmail}
                    locations={filteredLocations}
                  />
                  {filteredLocations.map((loc) => {
                    const stats = assignmentStatsByEmail[loc.email];
                    const isEnRoute = loc.status === 'en_route' || (stats?.enRoute || 0) > 0;
                    const isComplete = !isEnRoute && loc.status === 'delivery_complete';
                    return (
                      <AdvancedMarker
                        key={loc.email}
                        position={{ lat: loc.lat, lng: loc.lng }}
                        title={`${loc.name || loc.rep} (${isEnRoute ? 'On the Way' : loc.status})`}
                        onClick={() => setSelectedEmail(loc.email)}
                      >
                        <Pin
                          background={isEnRoute ? '#f59e0b' : isComplete ? '#10b981' : '#133126'}
                          glyphColor="#ffffff"
                          borderColor="#c8ff4d"
                        />
                      </AdvancedMarker>
                    );
                  })}

                  {selectedLocation && (
                    <InfoWindow
                      position={{ lat: selectedLocation.lat, lng: selectedLocation.lng }}
                      onCloseClick={() => setSelectedEmail(null)}
                    >
                      <div className="p-1 text-slate-900 min-w-[205px] space-y-1">
                        <div className="font-bold text-sm">
                          {selectedLocation.name || selectedLocation.rep}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {selectedLocation.rep || selectedLocation.email}
                        </div>
                        {(() => {
                          const activeInv =
                            assignmentStatsByEmail[selectedLocation.email]?.activeInvoices?.[0];
                          if (!activeInv) return null;
                          return (
                            <div className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1">
                              {activeInv.status === 'en_route' ? 'On the Way: ' : 'Assigned: '}
                              {activeInv.invoiceNo} · {activeInv.customer}
                            </div>
                          );
                        })()}
                        {selectedLocation.note && (
                          <div className="text-[11px] text-slate-800 font-medium pt-0.5">
                            {selectedLocation.note}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 flex items-center gap-1 pt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>{formatRelativeTime(selectedLocation.updatedAtMs)}</span>
                          <span>· ±{Math.round(selectedLocation.accuracy || 0)}m</span>
                        </div>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${selectedLocation.lat},${selectedLocation.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline pt-1"
                        >
                          <span>Open in Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </InfoWindow>
                  )}
                </GoogleMap>
              </APIProvider>
              {filteredLocations.length === 0 && (
                <div className="pointer-events-none absolute inset-x-4 bottom-4 bg-white/95 dark:bg-[#141A17]/95 border border-[#cfddd6] dark:border-[#26322c] rounded-2xl px-4 py-3 shadow-lg flex items-center gap-2.5">
                  <Navigation className="w-4 h-4 text-emerald-600 shrink-0" />
                  <p className="text-xs text-slate-700 dark:text-slate-200">
                    Waiting for salesmen to tap <strong>Share Location</strong> or mark a delivery completed.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Salesmen List Sidebar */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold text-[#141A17] dark:text-white">
              Field Salesmen
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Tap to focus map
            </span>
          </div>

          <div className="space-y-2 max-h-[500px] overflow-y-auto pe-0.5">
            {salesmenStaff.length === 0 && locations.length === 0 ? (
              <div className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-6 text-center space-y-1">
                <MapPin className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No salesman accounts found yet. Add salesmen under Tools & Staff.
                </p>
              </div>
            ) : (
              (salesmenStaff.length > 0
                ? salesmenStaff.map((s) => ({
                    email: s.email.toLowerCase(),
                    name: s.name || s.repName || s.email,
                    rep: s.repName || s.name || '',
                    loc: locationByEmail[s.email.toLowerCase()],
                  }))
                : locations.map((l) => ({
                    email: l.email,
                    name: l.name || l.rep,
                    rep: l.rep,
                    loc: l,
                  }))
              ).map(({ email, name, rep, loc }) => {
                const stats = assignmentStatsByEmail[email] || {
                  enRoute: 0,
                  assigned: 0,
                  completed: 0,
                  activeInvoices: [],
                };
                const isSelected = selectedEmail === email;
                const isEnRoute = loc?.status === 'en_route' || stats.enRoute > 0;
                const isComplete = !isEnRoute && loc?.status === 'delivery_complete';
                const topInvoice = stats.activeInvoices[0];
                return (
                  <div
                    key={email}
                    className={`rounded-2xl border p-3.5 transition-colors ${
                      isSelected
                        ? 'bg-[#eef4f1] dark:bg-[#1c2420] border-[#133126] dark:border-[#c8ff4d]'
                        : 'bg-white dark:bg-[#141A17] border-[#cfddd6] dark:border-[#26322c]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!loc}
                      onClick={() => loc && setSelectedEmail(email)}
                      className="w-full text-start flex items-start gap-3 disabled:opacity-75"
                    >
                      <ProfileAvatar
                        name={name}
                        src={avatarMap[email]}
                        sizeClass="w-9 h-9"
                        textClass="text-xs font-bold"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#141A17] dark:text-white truncate">
                            {name}
                          </span>
                          {isEnRoute ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 flex items-center gap-1 bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              <Truck className="w-3 h-3" />
                              On the Way
                            </span>
                          ) : loc ? (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 flex items-center gap-1 ${
                                isComplete
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              }`}
                            >
                              {isComplete ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <RefreshCw className="w-2.5 h-2.5" />
                              )}
                              {isComplete ? 'Delivered' : 'Shared'}
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium text-slate-400 shrink-0">
                              No GPS yet
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {rep ? `Rep: ${rep}` : email}
                        </div>

                        {topInvoice && (
                          <div className="mt-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 px-2 py-1 text-[10px] font-semibold text-amber-900 dark:text-amber-200 truncate">
                            {topInvoice.status === 'en_route' ? 'Delivering: ' : 'Assigned: '}
                            <span className="font-num font-bold">{topInvoice.invoiceNo}</span> ·{' '}
                            {topInvoice.customer}
                          </div>
                        )}

                        {loc && (
                          <div className="mt-1.5 space-y-0.5">
                            {loc.note && (
                              <p className="text-[11px] text-slate-700 dark:text-slate-200 line-clamp-2">
                                {loc.note}
                              </p>
                            )}
                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                              <span className="font-num">
                                {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}
                              </span>
                              <span>{formatRelativeTime(loc.updatedAtMs)}</span>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center gap-3 mt-2 pt-2 border-t border-[#eef2ef] dark:border-[#202a25] text-[11px]">
                          {stats.enRoute > 0 && (
                            <span className="text-amber-700 dark:text-amber-300 font-bold">
                              {stats.enRoute} Live
                            </span>
                          )}
                          <span className="text-slate-600 dark:text-slate-300 font-semibold">
                            {stats.assigned} Pending
                          </span>
                          <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                            {stats.completed} Done
                          </span>
                          {loc && (
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="ms-auto text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-0.5 font-semibold"
                            >
                              <span>Maps</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
