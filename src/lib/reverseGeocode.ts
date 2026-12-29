import { useEffect, useState } from 'react';

const CACHE_KEY = 'dorar_revgeo_cache_v1';
const memCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();

function loadCache() {
  if (memCache.size > 0 || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) memCache.set(k, v.trim());
    }
  } catch {
    // Ignore storage errors
  }
}

function saveCache() {
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(memCache.entries()).slice(-120);
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

function coordKey(lat: number, lng: number): string {
  // ~110m grid key so nearby deliveries share one cached lookup
  return `${lat.toFixed(3)},${lng.toFixed(3)}`;
}

function formatAddressLabel(addr?: Record<string, string>): string | null {
  if (!addr) return null;
  const city =
    addr.city ||
    addr.town ||
    addr.municipality ||
    addr.suburb ||
    addr.county ||
    addr.state_district ||
    addr.state ||
    '';
  const rawCountry = (addr.country_code || '').toUpperCase();
  const country =
    rawCountry === 'SA' ? 'KSA' : rawCountry || addr.country || '';
  if (city && country) return `${city}, ${country}`;
  if (city) return city;
  if (country) return country;
  return null;
}

export async function reverseGeocodePlace(
  lat: number,
  lng: number
): Promise<string | null> {
  loadCache();
  const key = coordKey(lat, lng);
  const cached = memCache.get(key);
  if (cached) return cached;

  const existing = inFlight.get(key);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
          lat
        )}&lon=${encodeURIComponent(lng)}&zoom=12&accept-language=en`,
        { signal: controller.signal }
      );
      window.clearTimeout(timer);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        address?: Record<string, string>;
      };
      const label = formatAddressLabel(data?.address);
      if (label) {
        memCache.set(key, label);
        saveCache();
        return label;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  return promise;
}

export function usePlaceLabel(lat?: number, lng?: number): string | null {
  const valid =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng);
  const key = valid ? coordKey(lat, lng) : '';

  const [label, setLabel] = useState<string | null>(() => {
    if (!valid) return null;
    loadCache();
    return memCache.get(key) || null;
  });

  useEffect(() => {
    if (!valid) {
      setLabel(null);
      return;
    }
    loadCache();
    const cached = memCache.get(key);
    if (cached) {
      setLabel(cached);
      return;
    }
    let active = true;
    void reverseGeocodePlace(lat, lng).then((resolved) => {
      if (active && resolved) setLabel(resolved);
    });
    return () => {
      active = false;
    };
  }, [valid, key, lat, lng]);

  return label;
}
