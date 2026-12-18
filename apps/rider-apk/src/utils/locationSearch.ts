import type { LatLng } from './routeGeometry';

export interface MapSearchPlace {
  id: string;
  label: string;
  address: string;
  coords: LatLng;
  category?: 'home' | 'favourite' | 'landmark';
}

export const HOME_SAVED_PLACE: MapSearchPlace = {
  id: 'home',
  label: 'Home',
  address: 'Maryland, Ikeja, Lagos',
  coords: { lat: 6.5718, lng: 3.3666 },
  category: 'home',
};

export const FAVOURITE_SAVED_PLACE: MapSearchPlace = {
  id: 'fav',
  label: 'Favourite',
  address: 'Ikeja, Computer Village, Lagos',
  coords: { lat: 6.5933, lng: 3.3421 },
  category: 'favourite',
};

export const CURATED_NIGERIA_PLACES: MapSearchPlace[] = [
  HOME_SAVED_PLACE,
  FAVOURITE_SAVED_PLACE,
  {
    id: 'vi-towers',
    label: 'Victoria Island',
    address: 'Victoria Island Towers, Lagos',
    coords: { lat: 6.4281, lng: 3.4219 },
    category: 'landmark',
  },
  {
    id: 'yaba-tech',
    label: 'Yaba Corridor',
    address: 'Commercial Ave, Yaba, Lagos',
    coords: { lat: 6.5158, lng: 3.3718 },
    category: 'landmark',
  },
  {
    id: 'lekki-1',
    label: 'Lekki Phase 1',
    address: 'Admiralty Way, Lekki Phase 1, Lagos',
    coords: { lat: 6.4474, lng: 3.4723 },
    category: 'landmark',
  },
  {
    id: 'warri-airport',
    label: 'Warri Airport Road',
    address: '78 Airport Road, Warri, Delta',
    coords: { lat: 5.5345, lng: 5.7524 },
    category: 'landmark',
  },
];

export function extractNigerianHousePrefix(rawQuery: string): string | null {
  const match = rawQuery
    .trim()
    .match(/^((?:no\.?|number|plot|blk|block|house|flat|suite)\s*[a-z0-9/-]+)(?:[,\s]+|$)/i);
  return match ? match[1]!.replace(/\s+/g, ' ').trim() : null;
}

export function buildRiderQueryVariants(rawQuery: string): string[] {
  const trimmed = rawQuery.replace(/\s+/g, ' ').trim();
  if (!trimmed) return [];
  const variants: string[] = [];
  const pushUnique = (v: string) => {
    const clean = v.replace(/\s+/g, ' ').replace(/^,+|,+$/g, '').trim();
    if (clean.length >= 2 && !variants.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      variants.push(clean);
    }
  };
  pushUnique(trimmed);
  const stripped = trimmed
    .replace(/^(?:no\.?|number|plot|blk|block|house|flat|suite)\s*[a-z0-9/-]+[,\s]+/i, '')
    .trim();
  if (stripped && stripped.toLowerCase() !== trimmed.toLowerCase()) {
    pushUnique(stripped);
  }
  const numStripped = trimmed.replace(/^\d+[a-z]?(?:[,\s]+)+/i, '').trim();
  if (numStripped && numStripped.toLowerCase() !== trimmed.toLowerCase()) {
    pushUnique(numStripped);
  }
  return variants;
}

/** Searches Nigerian places via Bayniks Backend + Photon + OpenStreetMap Nominatim + curated local hubs fallback. */
export async function searchMapLocations(query: string): Promise<MapSearchPlace[]> {
  const rawTrimmed = query.trim();
  const trimmed = rawTrimmed.toLowerCase();
  const localMatches = trimmed
    ? CURATED_NIGERIA_PLACES.filter(
        (p) =>
          p.address.toLowerCase().includes(trimmed) ||
          p.label.toLowerCase().includes(trimmed)
      )
    : CURATED_NIGERIA_PLACES;

  const isVitest =
    (import.meta as any)?.env?.MODE === 'test' ||
    (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''));
  const fetchIsMocked = typeof (globalThis.fetch as any)?.mock !== 'undefined';

  if (trimmed.length < 2 || typeof fetch === 'undefined' || (isVitest && !fetchIsMocked)) {
    return localMatches;
  }

  const housePrefix = extractNigerianHousePrefix(rawTrimmed);
  const variants = buildRiderQueryVariants(rawTrimmed);
  const primarySearch = variants.length > 1 ? variants[1]! : variants[0] || rawTrimmed;

  const envApiUrl = ((import.meta as any)?.env?.VITE_API_BASE_URL || '').trim();
  const apiBase = envApiUrl || 'https://bayniks-logistics.onrender.com';

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 4500) : null;

  try {
    const osmUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&addressdetails=1&limit=6&q=${encodeURIComponent(
      primarySearch
    )}`;
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      primarySearch
    )}&limit=6&lat=6.5244&lon=3.3792`;
    const backendUrl = `${apiBase.replace(/\/+$/, '')}/api/v1/maps/autocomplete?q=${encodeURIComponent(
      rawTrimmed
    )}`;

    const [backendPlaces, osmPlaces, photonPlaces] = await Promise.all([
      fetch(backendUrl, {
        ...(controller ? { signal: controller.signal } : {}),
        headers: { Accept: 'application/json' },
      })
        .then(async (res) => {
          if (!res.ok) return [] as MapSearchPlace[];
          const data = (await res.json()) as Array<{
            placeId?: string;
            mainText?: string;
            secondaryText?: string;
            description?: string;
            lat?: number;
            lng?: number;
          }>;
          if (!Array.isArray(data)) return [] as MapSearchPlace[];
          return data
            .filter(
              (item) =>
                typeof item.mainText === 'string' &&
                typeof item.lat === 'number' &&
                typeof item.lng === 'number' &&
                Number.isFinite(item.lat) &&
                Number.isFinite(item.lng)
            )
            .map((item, idx) => ({
              id: item.placeId || `api-${idx}`,
              label: item.mainText!,
              address: item.description || `${item.mainText}, ${item.secondaryText || 'Nigeria'}`,
              coords: { lat: item.lat!, lng: item.lng! },
              category: 'landmark' as const,
            }));
        })
        .catch(() => [] as MapSearchPlace[]),

      fetch(osmUrl, {
        ...(controller ? { signal: controller.signal } : {}),
        headers: { Accept: 'application/json' },
      })
        .then(async (res) => {
          if (!res.ok) return [] as MapSearchPlace[];
          const payload = (await res.json()) as Array<{
            place_id?: number | string;
            display_name?: string;
            name?: string;
            lat?: string;
            lon?: string;
          }>;
          if (!Array.isArray(payload)) return [] as MapSearchPlace[];
          return payload
            .filter((item) => item.lat && item.lon && item.display_name)
            .map((item, idx) => {
              const displayName = String(item.display_name);
              const rawLabel = item.name?.trim() || displayName.split(',')[0]?.trim() || 'Location';
              const prefixedLabel =
                housePrefix && !rawLabel.toLowerCase().includes(housePrefix.toLowerCase())
                  ? `${housePrefix}, ${rawLabel}`
                  : rawLabel;
              const prefixedAddr =
                housePrefix && !displayName.toLowerCase().includes(housePrefix.toLowerCase())
                  ? `${housePrefix}, ${displayName}`
                  : displayName;
              return {
                id: `osm-${item.place_id ?? idx}`,
                label: prefixedLabel,
                address: prefixedAddr,
                coords: { lat: Number(item.lat), lng: Number(item.lon) },
                category: 'landmark' as const,
              };
            })
            .filter((item) => Number.isFinite(item.coords.lat) && Number.isFinite(item.coords.lng));
        })
        .catch(() => [] as MapSearchPlace[]),

      fetch(photonUrl, {
        ...(controller ? { signal: controller.signal } : {}),
        headers: { Accept: 'application/json' },
      })
        .then(async (res) => {
          if (!res.ok) return [] as MapSearchPlace[];
          const data = (await res.json()) as {
            features?: Array<{
              geometry?: { coordinates?: [number, number] };
              properties?: Record<string, any>;
            }>;
          };
          if (!Array.isArray(data?.features)) return [] as MapSearchPlace[];
          const out: MapSearchPlace[] = [];
          for (const feat of data.features) {
            const coords = feat.geometry?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) continue;
            // GeoJSON [lng, lat] -> { lat, lng } (Golden Rule 4)
            const lng = Number(coords[0]);
            const lat = Number(coords[1]);
            const p = feat.properties || {};
            if (p.countrycode && String(p.countrycode).toUpperCase() !== 'NG') continue;
            if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 4 || lat > 14.2 || lng < 2.5 || lng > 14.8) {
              continue;
            }
            const base = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.district || p.city;
            if (!base) continue;
            const prefixed =
              housePrefix && !String(base).toLowerCase().includes(housePrefix.toLowerCase())
                ? `${housePrefix}, ${base}`
                : String(base);
            const area = [p.district, p.city, p.state].filter(Boolean).join(', ') || 'Nigeria';
            out.push({
              id: `photon-${p.osm_id ?? out.length}`,
              label: prefixed,
              address: `${prefixed}, ${area}`,
              coords: { lat, lng },
              category: 'landmark',
            });
          }
          return out;
        })
        .catch(() => [] as MapSearchPlace[]),
    ]);

    const combined = [...backendPlaces, ...osmPlaces, ...photonPlaces, ...localMatches];
    const seen = new Set<string>();
    const deduped: MapSearchPlace[] = [];
    for (const item of combined) {
      const key = item.address.toLowerCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
      if (deduped.length >= 10) break;
    }
    return deduped;
  } catch {
    return localMatches;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface DeviceLocationFix extends LatLng {
  accuracy?: number;
  heading?: number;
  speed?: number;
  source?: 'gps' | 'network_wifi' | 'ip_approx';
}

export interface DeviceLocationDiagnostics {
  fix: DeviceLocationFix | null;
  errorCode?: 'permission_denied' | 'insecure_origin' | 'unavailable' | 'timeout';
  errorMessage?: string;
}

function getBrowserPositionOnce(options: PositionOptions): Promise<{
  pos?: GeolocationPosition;
  code?: number;
}> {
  return new Promise((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ pos }),
        (err) => resolve({ code: err?.code }),
        options
      );
    } catch {
      resolve({ code: 2 });
    }
  });
}

async function fetchApproximateIpLocation(): Promise<DeviceLocationFix | null> {
  if (typeof fetch === 'undefined') return null;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
    return null;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
  try {
    const res = await fetch('https://ipwho.is/', {
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      success?: boolean;
      latitude?: number;
      longitude?: number;
    };
    if (data && data.success !== false && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
      return {
        lat: Number(data.latitude),
        lng: Number(data.longitude),
        accuracy: 2500,
        heading: 0,
        speed: 0,
        source: 'ip_approx',
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Fetches current device coordinates with multi-tier fallback:
 * 1) High-accuracy hardware GPS (`maximumAge: 0`)
 * 2) Low-power Wi-Fi / OS Location Service (`enableHighAccuracy: false`) on timeout/unavailable
 * 3) Explicit error diagnostic (+ coarse IP geo fallback in live browsers if blocked/timed out)
 */
export async function requestRealDeviceLocationWithDiagnostics(): Promise<DeviceLocationDiagnostics> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    const ipFix = await fetchApproximateIpLocation();
    return {
      fix: ipFix,
      errorCode: 'unavailable',
      errorMessage: 'Geolocation API is unavailable in this browser.',
    };
  }

  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    const ipFix = await fetchApproximateIpLocation();
    return {
      fix: ipFix,
      errorCode: 'insecure_origin',
      errorMessage:
        'Browser blocked exact GPS on non-HTTPS LAN URL. Open via localhost/HTTPS or Android APK for exact street GPS.',
    };
  }

  // Pass 1: High-accuracy fresh GPS fix
  const highAcc = await getBrowserPositionOnce({
    enableHighAccuracy: true,
    timeout: 9000,
    maximumAge: 0,
  });

  if (highAcc.pos) {
    return {
      fix: {
        lat: highAcc.pos.coords.latitude,
        lng: highAcc.pos.coords.longitude,
        accuracy: highAcc.pos.coords.accuracy,
        heading: highAcc.pos.coords.heading ?? 0,
        speed: highAcc.pos.coords.speed ?? 0,
        source: 'gps',
      },
    };
  }

  // If permission was explicitly denied, do not retry geolocation — fall back only to diagnostic (+ optional IP approx)
  if (highAcc.code === 1) {
    const ipFix = await fetchApproximateIpLocation();
    return {
      fix: ipFix,
      errorCode: 'permission_denied',
      errorMessage: 'Location permission denied. Allow location access in browser or Android settings.',
    };
  }

  // Pass 2: Wi-Fi / OS Location Services (resolves reliably indoors & on Windows/macOS laptops)
  const lowAcc = await getBrowserPositionOnce({
    enableHighAccuracy: false,
    timeout: 8000,
    maximumAge: 60000,
  });

  if (lowAcc.pos) {
    return {
      fix: {
        lat: lowAcc.pos.coords.latitude,
        lng: lowAcc.pos.coords.longitude,
        accuracy: lowAcc.pos.coords.accuracy,
        heading: lowAcc.pos.coords.heading ?? 0,
        speed: lowAcc.pos.coords.speed ?? 0,
        source: 'network_wifi',
      },
    };
  }

  const ipFix = await fetchApproximateIpLocation();
  const isTimeout = highAcc.code === 3 || lowAcc.code === 3;
  return {
    fix: ipFix,
    errorCode: isTimeout ? 'timeout' : 'unavailable',
    errorMessage: isTimeout
      ? 'GPS signal timed out indoors. Turn on Windows/Android Location Services and retry.'
      : 'Device location sensor unavailable. Enable Location Services in system settings.',
  };
}

/** Fetches the device/browser's current physical GPS coordinates (`{ lat, lng }`). */
export async function requestRealDeviceLocation(): Promise<DeviceLocationFix | null> {
  const result = await requestRealDeviceLocationWithDiagnostics();
  return result.fix;
}

/** Subscribes to live device GPS updates with automatic Wi-Fi fallback & accuracy guard. */
export function watchRealDeviceLocation(
  onFix: (fix: DeviceLocationFix) => void
): () => void {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return () => undefined;
  }

  let primaryWatchId: number | null = null;
  let fallbackWatchId: number | null = null;
  let lastFixAt = 0;
  let lastAccuracy = Infinity;

  const emitIfQualityAcceptable = (pos: GeolocationPosition, source: 'gps' | 'network_wifi') => {
    const acc = typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : 50;
    const now = Date.now();
    // Avoid overwriting a fresh <100m GPS fix with a noisy >1000m cell-tower jump
    if (lastAccuracy < 100 && acc > 1000 && now - lastFixAt < 30000) {
      return;
    }
    lastFixAt = now;
    lastAccuracy = acc;
    onFix({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: acc,
      heading: pos.coords.heading ?? 0,
      speed: pos.coords.speed ?? 0,
      source,
    });
  };

  try {
    primaryWatchId = navigator.geolocation.watchPosition(
      (pos) => emitIfQualityAcceptable(pos, 'gps'),
      (err) => {
        // Attach network/Wi-Fi fallback watcher if high-accuracy GPS times out or is unavailable
        if (err?.code !== 1 && fallbackWatchId === null) {
          try {
            fallbackWatchId = navigator.geolocation.watchPosition(
              (pos) => emitIfQualityAcceptable(pos, 'network_wifi'),
              () => undefined,
              { enableHighAccuracy: false, timeout: 15000, maximumAge: 10000 }
            );
          } catch {
            // Ignore fallback watcher errors
          }
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  } catch {
    return () => undefined;
  }

  return () => {
    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      try {
        if (primaryWatchId !== null) navigator.geolocation.clearWatch(primaryWatchId);
        if (fallbackWatchId !== null) navigator.geolocation.clearWatch(fallbackWatchId);
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
