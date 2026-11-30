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

/** Searches Nigerian places via OpenStreetMap Nominatim + curated local hubs fallback. */
export async function searchMapLocations(query: string): Promise<MapSearchPlace[]> {
  const trimmed = query.trim().toLowerCase();
  const localMatches = trimmed
    ? CURATED_NIGERIA_PLACES.filter(
        (p) =>
          p.address.toLowerCase().includes(trimmed) ||
          p.label.toLowerCase().includes(trimmed)
      )
    : CURATED_NIGERIA_PLACES;

  if (trimmed.length < 3 || typeof fetch === 'undefined') {
    return localMatches;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&limit=6&q=${encodeURIComponent(
      query.trim()
    )}`;
    const res = await fetch(url, {
      ...(controller ? { signal: controller.signal } : {}),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return localMatches;

    const payload = (await res.json()) as Array<{
      place_id?: number | string;
      display_name?: string;
      name?: string;
      lat?: string;
      lon?: string;
    }>;

    const remotePlaces: MapSearchPlace[] = payload
      .filter((item) => item.lat && item.lon && item.display_name)
      .map((item, idx) => {
        const displayName = String(item.display_name);
        const shortLabel =
          item.name?.trim() || displayName.split(',')[0]?.trim() || 'Location';
        return {
          id: `osm-${item.place_id ?? idx}`,
          label: shortLabel,
          address: displayName,
          coords: {
            lat: Number(item.lat),
            lng: Number(item.lon),
          },
          category: 'landmark' as const,
        };
      })
      .filter((item) => Number.isFinite(item.coords.lat) && Number.isFinite(item.coords.lng));

    const combined = [...localMatches];
    remotePlaces.forEach((remote) => {
      const duplicate = combined.some(
        (existing) => existing.address.toLowerCase() === remote.address.toLowerCase()
      );
      if (!duplicate) combined.push(remote);
    });
    return combined;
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
