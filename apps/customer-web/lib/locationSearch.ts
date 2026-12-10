import { LatLng, PlacePrediction, haversineDistanceMeters } from '@logistics/shared-types';
import { isUnitTestEnv } from './runtime';

export interface CuratedNigeriaPlace extends PlacePrediction {
  lat: number;
  lng: number;
  category?: 'airport' | 'mall' | 'landmark' | 'district';
}

export const CURATED_NIGERIA_PLACES: CuratedNigeriaPlace[] = [
  {
    placeId: 'ng_ta_lagbaja_cantonment',
    mainText: 'TA Lagbaja Military Cantonment (Ikeja Cantonment)',
    secondaryText: 'Mobolaji Bank Anthony Way, Maryland / Ikeja, Lagos',
    description:
      'TA Lagbaja Military Cantonment (Ikeja Military Cantonment), Mobolaji Bank Anthony Way, Maryland, Ikeja, Lagos',
    lat: 6.5785,
    lng: 3.3568,
    category: 'landmark',
  },
  {
    placeId: 'ng_ikeja_gra',
    mainText: 'Ikeja GRA (Isaac John Street)',
    secondaryText: 'Government Reserved Area, Ikeja, Lagos',
    description: 'Ikeja GRA, Isaac John Street, Ikeja, Lagos',
    lat: 6.5831,
    lng: 3.3526,
    category: 'district',
  },
  {
    placeId: 'ng_alausa_secretariat',
    mainText: 'Alausa Secretariat, Ikeja',
    secondaryText: 'Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    description: 'Lagos State Secretariat, Alausa, Ikeja, Lagos',
    lat: 6.6143,
    lng: 3.3581,
    category: 'landmark',
  },
  {
    placeId: 'ng_opebi_ikeja',
    mainText: 'Opebi Road, Ikeja',
    secondaryText: 'Opebi / Allen Roundabout, Ikeja, Lagos',
    description: 'Opebi Road, Ikeja, Lagos',
    lat: 6.5967,
    lng: 3.3578,
    category: 'district',
  },
  {
    placeId: 'ng_mma_t2',
    mainText: 'Terminal 2 Lagos Murtala Muhammed Airport',
    secondaryText: 'Airport Road, Ikeja, Lagos',
    description: 'Terminal 2 Lagos Murtala Muhammed Airport, Airport Road, Ikeja, Lagos',
    lat: 6.5774,
    lng: 3.3212,
    category: 'airport',
  },
  {
    placeId: 'ng_mma_intl',
    mainText: 'International Terminal Lagos Murtala Muhammed Airport',
    secondaryText: '1 Airport Road, Ikeja, Lagos',
    description: 'International Terminal Lagos Murtala Muhammed Airport, 1 Airport Road, Ikeja, Lagos',
    lat: 6.5786,
    lng: 3.3189,
    category: 'airport',
  },
  {
    placeId: 'ng_ikeja_city_mall',
    mainText: 'Shoprite Ikeja City Mall (ICM)',
    secondaryText: 'Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    description: 'Shoprite Ikeja City Mall (ICM), Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    lat: 6.6198,
    lng: 3.3587,
    category: 'mall',
  },
  {
    placeId: 'ng_ikeja_computer_village',
    mainText: 'Computer Village, Ikeja',
    secondaryText: 'Otigba Street, opposite Slot, Ikeja, Lagos',
    description: 'Computer Village, Otigba Street, Ikeja, Lagos',
    lat: 6.5933,
    lng: 3.3421,
    category: 'landmark',
  },
  {
    placeId: 'ng_ikeja_allen_avenue',
    mainText: 'Allen Avenue, Ikeja',
    secondaryText: 'Opposite Oshopey Plaza, Ikeja, Lagos',
    description: 'Allen Avenue, Ikeja, Lagos',
    lat: 6.6018,
    lng: 3.3515,
    category: 'district',
  },
  {
    placeId: 'ng_maryland_mall',
    mainText: 'Maryland Mall',
    secondaryText: 'Ikorodu Road, Maryland, Lagos',
    description: 'Maryland Mall, Ikorodu Road, Maryland, Lagos',
    lat: 6.5721,
    lng: 3.3683,
    category: 'mall',
  },
  {
    placeId: 'ng_ojota',
    mainText: 'Ojota Bus Interchange',
    secondaryText: 'Ikorodu Road, Ojota, Lagos',
    description: 'Ojota Bus Interchange, Ikorodu Road, Ojota, Lagos',
    lat: 6.5828,
    lng: 3.3857,
    category: 'landmark',
  },
  {
    placeId: 'ng_gbagada',
    mainText: 'Gbagada Phase 2 / Express',
    secondaryText: 'Apapa-Oworonshoki Expressway, Gbagada, Lagos',
    description: 'Gbagada Phase 2, Apapa-Oworonshoki Expressway, Gbagada, Lagos',
    lat: 6.5542,
    lng: 3.3879,
    category: 'district',
  },
  {
    placeId: 'ng_yaba_tech',
    mainText: 'Yaba College of Technology (Yabatech)',
    secondaryText: 'Herbert Macaulay Way, Yaba, Lagos',
    description: 'Yaba College of Technology (Yabatech), Herbert Macaulay Way, Yaba, Lagos',
    lat: 6.5186,
    lng: 3.3712,
    category: 'landmark',
  },
  {
    placeId: 'ng_yaba_sabo',
    mainText: 'Sabo Commercial Avenue, Yaba',
    secondaryText: 'Opposite Ozone Cinemas, Sabo, Yaba, Lagos',
    description: '12 Commercial Avenue, Sabo, Yaba, Lagos',
    lat: 6.5112,
    lng: 3.3765,
    category: 'district',
  },
  {
    placeId: 'ng_unilag',
    mainText: 'University of Lagos (UNILAG)',
    secondaryText: 'Akoka, Yaba, Lagos',
    description: 'University of Lagos (UNILAG), Akoka, Yaba, Lagos',
    lat: 6.5173,
    lng: 3.3987,
    category: 'landmark',
  },
  {
    placeId: 'ng_surulere_stadium',
    mainText: 'National Stadium, Surulere',
    secondaryText: 'Western Avenue, beside Teslim Balogun, Surulere, Lagos',
    description: 'National Stadium, Western Avenue, Surulere, Lagos',
    lat: 6.4969,
    lng: 3.3615,
    category: 'landmark',
  },
  {
    placeId: 'ng_surulere_ojuelegba',
    mainText: 'Ojuelegba Underbridge',
    secondaryText: 'Funsho Williams Avenue, Surulere, Lagos',
    description: 'Ojuelegba Underbridge, Surulere, Lagos',
    lat: 6.5142,
    lng: 3.3638,
    category: 'landmark',
  },
  {
    placeId: 'ng_vi_adetokunbo',
    mainText: 'Adetokunbo Ademola Street, VI',
    secondaryText: 'Opposite Eko Hotel Roundabout, Victoria Island, Lagos',
    description: 'Adetokunbo Ademola Street, Victoria Island, Lagos',
    lat: 6.4281,
    lng: 3.4219,
    category: 'district',
  },
  {
    placeId: 'ng_vi_adeola_odeku',
    mainText: 'Adeola Odeku Street, Victoria Island',
    secondaryText: 'Beside Zenith Bank Head Office, Victoria Island, Lagos',
    description: 'Plot 4 Adeola Odeku Street, Victoria Island, Lagos',
    lat: 6.4294,
    lng: 3.4167,
    category: 'district',
  },
  {
    placeId: 'ng_ikoyi_falomo',
    mainText: 'Falomo Bridge / Bourdillon, Ikoyi',
    secondaryText: 'Alfred Rewane Road, Ikoyi, Lagos',
    description: 'Falomo Bridge / Bourdillon Road, Ikoyi, Lagos',
    lat: 6.4472,
    lng: 3.4296,
    category: 'district',
  },
  {
    placeId: 'ng_lekki_admiralty',
    mainText: 'Admiralty Way, Lekki Phase 1',
    secondaryText: 'Near Domino Pizza & Filmhouse, Lekki Phase 1, Lagos',
    description: 'Admiralty Way, Lekki Phase 1, Eti-Osa, Lagos',
    lat: 6.4474,
    lng: 3.4723,
    category: 'district',
  },
  {
    placeId: 'ng_lekki_toll_gate',
    mainText: 'Lekki Toll Gate (Admiralty Circle)',
    secondaryText: 'Lekki-Epe Expressway, Lekki, Lagos',
    description: 'Lekki Toll Gate, Lekki-Epe Expressway, Lekki, Lagos',
    lat: 6.4385,
    lng: 3.4411,
    category: 'landmark',
  },
  {
    placeId: 'ng_chevron_drive',
    mainText: 'Chevron Drive, Lekki',
    secondaryText: 'Lekki-Epe Expressway, Lekki Peninsula, Lagos',
    description: 'Chevron Drive, Lekki-Epe Expressway, Lekki, Lagos',
    lat: 6.4412,
    lng: 3.5326,
    category: 'district',
  },
  {
    placeId: 'ng_ajah_roundabout',
    mainText: 'Ajah Underbridge / Abraham Adesanya',
    secondaryText: 'Lekki-Epe Expressway, Ajah, Lagos',
    description: 'Ajah Underbridge, Lekki-Epe Expressway, Ajah, Lagos',
    lat: 6.4698,
    lng: 3.5852,
    category: 'district',
  },
  {
    placeId: 'ng_marina_cms',
    mainText: 'Marina CMS Terminal',
    secondaryText: 'Opposite CMS Ferry Terminal, Lagos Island, Lagos',
    description: 'Marina CMS, Lagos Island, Lagos',
    lat: 6.4531,
    lng: 3.3958,
    category: 'landmark',
  },
  {
    placeId: 'ng_apapa_wharf',
    mainText: 'Apapa Wharf / Tin Can Port',
    secondaryText: 'Creek Road, Apapa, Lagos',
    description: 'Apapa Wharf, Creek Road, Apapa, Lagos',
    lat: 6.4477,
    lng: 3.3642,
    category: 'landmark',
  },
  {
    placeId: 'ng_festac_town',
    mainText: 'Festac Town / 23 Road',
    secondaryText: 'Amuwo-Odofin, Lagos',
    description: 'Festac Town, Amuwo-Odofin, Lagos',
    lat: 6.4664,
    lng: 3.2835,
    category: 'district',
  },
  {
    placeId: 'ng_ojodu_berger',
    mainText: 'Ojodu Berger Bus Stop',
    secondaryText: 'Lagos-Ibadan Expressway, Ikeja North, Lagos',
    description: 'Ojodu Berger Bus Stop, Lagos-Ibadan Expressway, Lagos',
    lat: 6.6458,
    lng: 3.3746,
    category: 'landmark',
  },
  {
    placeId: 'ng_abuja_wuse2',
    mainText: 'Adetokunbo Ademola Crescent, Wuse II',
    secondaryText: 'Wuse II, Abuja FCT',
    description: 'Adetokunbo Ademola Crescent, Wuse II, Abuja, Nigeria',
    lat: 9.0765,
    lng: 7.4792,
    category: 'district',
  },
];

let backendAutocompleteUnavailable = false;

interface NominatimAddress {
  road?: string;
  suburb?: string;
  neighbourhood?: string;
  city?: string;
  town?: string;
  state?: string;
  country?: string;
}

interface NominatimItem {
  place_id: number | string;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  address?: NominatimAddress;
}

function normalizeSearchText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function matchCuratedPlaces(query: string): CuratedNigeriaPlace[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  const tokens = normalized.split(' ').filter(Boolean);

  return CURATED_NIGERIA_PLACES.filter((place) => {
    const haystack = normalizeSearchText(`${place.mainText} ${place.secondaryText} ${place.description}`);
    return tokens.every((token) => haystack.includes(token));
  });
}

function mapNominatimToPrediction(item: NominatimItem): PlacePrediction | null {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const parts = item.display_name
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const mainText = (item.name && item.name.trim()) || parts[0] || item.display_name;
  const secondaryParts = parts.filter((part, idx) => idx > 0 && part.toLowerCase() !== 'nigeria');
  const secondaryText =
    secondaryParts.slice(0, 3).join(', ') ||
    [item.address?.suburb || item.address?.neighbourhood, item.address?.city || item.address?.town || item.address?.state]
      .filter(Boolean)
      .join(', ') ||
    'Nigeria';

  return {
    placeId: `osm_${item.place_id}`,
    mainText,
    secondaryText,
    description: item.display_name,
    lat,
    lng,
  };
}

function mergePredictions(primary: PlacePrediction[], secondary: PlacePrediction[]): PlacePrediction[] {
  const seen = new Set<string>();
  const merged: PlacePrediction[] = [];

  for (const item of [...primary, ...secondary]) {
    const key = normalizeSearchText(`${item.mainText} ${item.secondaryText}`);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= 8) break;
  }

  return merged;
}

export async function searchCustomerLocations(
  query: string,
  externalSignal?: AbortSignal
): Promise<PlacePrediction[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const localMatches = matchCuratedPlaces(trimmed);

  const hasFetch = typeof globalThis.fetch === 'function';
  const fetchIsMocked =
    hasFetch && typeof (globalThis.fetch as unknown as { mock?: unknown }).mock !== 'undefined';

  // In unit test environments without a mocked fetch, return local curated matches immediately
  // so offline Vitest specs never stall trying to hit Nominatim over the network.
  if (!hasFetch || (isUnitTestEnv() && !fetchIsMocked)) {
    return localMatches.slice(0, 8);
  }

  const remotePredictions: PlacePrediction[] = [];

  // 1. Live OpenStreetMap Nominatim search scoped to Nigeria (no API key or local backend required)
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const osmUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&addressdetails=1&limit=6&q=${encodeURIComponent(trimmed)}`;
    const osmRes = await fetch(osmUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (osmRes.ok) {
      const osmData: NominatimItem[] = await osmRes.json();
      if (Array.isArray(osmData)) {
        for (const item of osmData) {
          const parsed = mapNominatimToPrediction(item);
          if (parsed) remotePredictions.push(parsed);
        }
      }
    }
  } catch {
    // Aborted or offline — keep falling through cleanly
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  // 2. Optionally check backend /api/v1/maps/autocomplete when online and backend has not errored
  if (!externalSignal?.aborted && remotePredictions.length < 2 && !backendAutocompleteUnavailable) {
    try {
      const apiRes = await fetch(`/api/v1/maps/autocomplete?q=${encodeURIComponent(trimmed)}`, {
        signal: externalSignal,
      });
      if (apiRes.ok) {
        const apiData = await apiRes.json();
        if (Array.isArray(apiData)) {
          for (const item of apiData) {
            if (item && typeof item.mainText === 'string') {
              remotePredictions.push(item as PlacePrediction);
            }
          }
        }
      } else {
        backendAutocompleteUnavailable = true;
      }
    } catch {
      backendAutocompleteUnavailable = true;
    }
  }

  return mergePredictions(remotePredictions, localMatches);
}

export interface ResolvedPinAddress {
  address: string;
  landmark: string;
  location: LatLng;
}

export const SAVED_PICKUP_STORAGE_KEY = 'bayniks_customer_pickup_pin';
export const RECENT_SEARCHES_STORAGE_KEY = 'bayniks_customer_recent_searches';
export const MAX_RECENT_SEARCHES = 6;

export interface RecentSearchItem {
  id: string;
  mainText: string;
  secondaryText: string;
  location?: LatLng;
  timestamp: number;
}

export function loadSavedPickupPin(): ResolvedPinAddress | null {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVED_PICKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResolvedPinAddress>;
    if (
      parsed &&
      typeof parsed.address === 'string' &&
      parsed.address.trim() &&
      parsed.location &&
      isWithinNigeriaBounds(parsed.location)
    ) {
      return {
        address: parsed.address,
        landmark: typeof parsed.landmark === 'string' ? parsed.landmark : parsed.address,
        location: {
          lat: Number(parsed.location.lat),
          lng: Number(parsed.location.lng),
        },
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function saveCustomerPickupPin(pin: ResolvedPinAddress): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  if (!isWithinNigeriaBounds(pin.location)) return;
  try {
    window.localStorage.setItem(SAVED_PICKUP_STORAGE_KEY, JSON.stringify(pin));
  } catch {
    // Ignore quota errors
  }
}

export function loadRecentSearches(): RecentSearchItem[] {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentSearchItem =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.mainText === 'string' &&
          item.mainText.trim().length > 0
      )
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function saveRecentSearch(
  entry: Omit<RecentSearchItem, 'id' | 'timestamp'>
): RecentSearchItem[] {
  const mainText = entry.mainText.trim();
  if (!mainText) return loadRecentSearches();
  const secondaryText = (entry.secondaryText || '').trim();
  const dedupeKey = normalizeSearchText(`${mainText} ${secondaryText}`);

  const existing = loadRecentSearches().filter(
    (item) => normalizeSearchText(`${item.mainText} ${item.secondaryText}`) !== dedupeKey
  );

  const nextItem: RecentSearchItem = {
    id: `recent_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    mainText,
    secondaryText,
    location: entry.location,
    timestamp: Date.now(),
  };

  const updated = [nextItem, ...existing].slice(0, MAX_RECENT_SEARCHES);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore quota errors
    }
  }
  return updated;
}

export function removeRecentSearch(id: string): RecentSearchItem[] {
  const updated = loadRecentSearches().filter((item) => item.id !== id);
  if (typeof window !== 'undefined' && typeof window.localStorage === 'undefined') {
    return updated;
  }
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }
  }
  return updated;
}

export function clearRecentSearches(): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export const DEFAULT_LAGOS_COORDS: LatLng = { lat: 6.5933, lng: 3.3421 };

/**
 * Checks whether coordinates lie within Nigeria service corridor bounds
 * (~4.0°N to 14.2°N, 2.5°E to 14.8°E). Prevents desktop IP/VPN geolocation
 * (e.g. ISP exit nodes resolving in Cape Town or Europe) from moving pickup pins out of Nigeria.
 */
export function isWithinNigeriaBounds(coords: LatLng): boolean {
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= 4.0 &&
    coords.lat <= 14.2 &&
    coords.lng >= 2.5 &&
    coords.lng <= 14.8
  );
}

export function sanitizeNigeriaCoordinates(
  coords: LatLng,
  fallback: LatLng = DEFAULT_LAGOS_COORDS
): { coords: LatLng; wasOutsideNigeria: boolean } {
  if (isWithinNigeriaBounds(coords)) {
    return { coords, wasOutsideNigeria: false };
  }
  return { coords: fallback, wasOutsideNigeria: true };
}

export function findNearestCuratedPlace(
  coords: LatLng,
  maxDistanceMeters = 450
): CuratedNigeriaPlace | null {
  let closest: CuratedNigeriaPlace | null = null;
  let closestDistance = Infinity;
  for (const place of CURATED_NIGERIA_PLACES) {
    const dist = haversineDistanceMeters(coords, { lat: place.lat, lng: place.lng });
    if (dist <= maxDistanceMeters && dist < closestDistance) {
      closest = place;
      closestDistance = dist;
    }
  }
  return closest;
}

export function buildFallbackPinAddress(coords: LatLng): ResolvedPinAddress {
  const nearest = findNearestCuratedPlace(coords, 450);
  if (nearest) {
    return {
      address: nearest.mainText,
      landmark: nearest.secondaryText,
      location: coords,
    };
  }
  const latLabel = `${Math.abs(coords.lat).toFixed(5)}° ${coords.lat >= 0 ? 'N' : 'S'}`;
  const lngLabel = `${Math.abs(coords.lng).toFixed(5)}° ${coords.lng >= 0 ? 'E' : 'W'}`;
  return {
    address: `Pinned Location (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`,
    landmark: `Exact GPS Pin (${latLabel}, ${lngLabel})`,
    location: coords,
  };
}

export async function reverseGeocodeCoordinates(
  coords: LatLng,
  externalSignal?: AbortSignal
): Promise<ResolvedPinAddress> {
  const hasFetch = typeof globalThis.fetch === 'function';
  const fetchIsMocked =
    hasFetch && typeof (globalThis.fetch as unknown as { mock?: unknown }).mock !== 'undefined';

  if (!hasFetch || (isUnitTestEnv() && !fetchIsMocked)) {
    return buildFallbackPinAddress(coords);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${coords.lat}&lon=${coords.lng}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.display_name === 'string' && data.display_name.trim()) {
        const parts = data.display_name
          .split(',')
          .map((p: string) => p.trim())
          .filter(Boolean);
        const road =
          [data.address?.house_number, data.address?.road].filter(Boolean).join(' ').trim() ||
          data.name ||
          parts[0] ||
          data.display_name;
        const areaParts = parts
          .slice(1)
          .filter((p: string) => p.toLowerCase() !== 'nigeria')
          .slice(0, 3);
        const landmark =
          areaParts.join(', ') ||
          [
            data.address?.suburb || data.address?.neighbourhood,
            data.address?.city || data.address?.town || data.address?.state,
          ]
            .filter(Boolean)
            .join(', ') ||
          `GPS Pin (${coords.lat.toFixed(4)}° N, ${coords.lng.toFixed(4)}° E)`;

        return {
          address: road,
          landmark,
          location: coords,
        };
      }
    }
  } catch {
    // Offline or aborted — fall through cleanly
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  return buildFallbackPinAddress(coords);
}

