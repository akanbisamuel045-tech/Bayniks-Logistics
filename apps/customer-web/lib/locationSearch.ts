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

let backendAutocompleteFailedAt = 0;
const BACKEND_AUTOCOMPLETE_COOLDOWN_MS = 30_000;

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

export function extractHousePrefix(rawQuery: string): string | null {
  const match = rawQuery
    .trim()
    .match(/^((?:no\.?|number|plot|blk|block|house|flat|suite)\s*[a-z0-9/-]+)(?:[,\s]+|$)/i);
  return match ? match[1]!.replace(/\s+/g, ' ').trim() : null;
}

export function buildCustomerQueryVariants(rawQuery: string): string[] {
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

export function matchCuratedPlaces(query: string): CuratedNigeriaPlace[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  const tokens = normalized.split(' ').filter(Boolean);

  return CURATED_NIGERIA_PLACES.filter((place) => {
    const haystack = normalizeSearchText(`${place.mainText} ${place.secondaryText} ${place.description}`);
    return tokens.every((token) => haystack.includes(token));
  });
}

function mapNominatimToPrediction(item: NominatimItem, housePrefix: string | null = null): PlacePrediction | null {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const parts = item.display_name
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const rawMain = (item.name && item.name.trim()) || parts[0] || item.display_name;
  const mainText =
    housePrefix && !rawMain.toLowerCase().includes(housePrefix.toLowerCase())
      ? `${housePrefix}, ${rawMain}`
      : rawMain;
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
    description:
      housePrefix && !item.display_name.toLowerCase().includes(housePrefix.toLowerCase())
        ? `${housePrefix}, ${item.display_name}`
        : item.display_name,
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

async function searchGoogleClientServices(query: string, housePrefix: string | null): Promise<PlacePrediction[]> {
  if (typeof window === 'undefined') return [];
  const g = (window as any).google;
  if (!g?.maps) return [];

  try {
    if (g.maps.places?.AutocompleteService) {
      const service = new g.maps.places.AutocompleteService();
      const predictions: any[] = await new Promise((resolve) => {
        service.getPlacePredictions(
          { input: query, componentRestrictions: { country: 'ng' } },
          (res: any[], status: string) => {
            if (status === 'OK' && Array.isArray(res)) resolve(res);
            else resolve([]);
          }
        );
      });
      if (predictions.length > 0) {
        const geocoder = g.maps.Geocoder ? new g.maps.Geocoder() : null;
        return await Promise.all(
          predictions.slice(0, 5).map(async (p, idx) => {
            let lat: number | undefined;
            let lng: number | undefined;
            if (idx < 2 && geocoder && p.place_id) {
              try {
                const geoRes: any = await geocoder.geocode({ placeId: p.place_id });
                const loc = geoRes?.results?.[0]?.geometry?.location;
                if (loc) {
                  lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
                  lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
                }
              } catch {
                // Non-fatal
              }
            }
            return {
              placeId: p.place_id || `gp_${idx}`,
              mainText: p.structured_formatting?.main_text || p.description,
              secondaryText: p.structured_formatting?.secondary_text || 'Nigeria',
              description: p.description,
              ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
            };
          })
        );
      }
    }

    if (g.maps.Geocoder) {
      const geocoder = new g.maps.Geocoder();
      const geoRes: any = await geocoder.geocode({
        address: query,
        componentRestrictions: { country: 'NG' },
      });
      const results = Array.isArray(geoRes?.results) ? geoRes.results : [];
      return results.slice(0, 4).map((r: any, idx: number) => {
        const formatted = String(r.formatted_address || query);
        const main = formatted.split(',')[0]?.trim() || formatted;
        const loc = r.geometry?.location;
        const lat = loc ? (typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat)) : undefined;
        const lng = loc ? (typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng)) : undefined;
        return {
          placeId: r.place_id || `gg_${idx}`,
          mainText:
            housePrefix && !main.toLowerCase().includes(housePrefix.toLowerCase())
              ? `${housePrefix}, ${main}`
              : main,
          secondaryText: formatted.split(',').slice(1, 3).join(',').trim() || 'Nigeria',
          description: formatted,
          ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
        };
      });
    }
  } catch {
    // Non-fatal Google Maps JS SDK fallback
  }
  return [];
}

async function queryPhotonPredictions(
  queryVariant: string,
  housePrefix: string | null,
  signal: AbortSignal
): Promise<PlacePrediction[]> {
  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(queryVariant)}&limit=6&lat=6.5244&lon=3.3792`,
      { signal, headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: Record<string, any>;
      }>;
    };
    if (!Array.isArray(data?.features)) return [];
    const list: PlacePrediction[] = [];
    for (const feat of data.features) {
      const coords = feat.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      // GeoJSON [lng, lat] -> { lat, lng } (Golden Rule 4)
      const lng = Number(coords[0]);
      const lat = Number(coords[1]);
      const p = feat.properties || {};
      if (p.countrycode && String(p.countrycode).toUpperCase() !== 'NG') continue;
      if (!isWithinNigeriaBounds({ lat, lng })) continue;
      const baseName =
        p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.district || p.city;
      if (!baseName) continue;
      const mainText =
        housePrefix && !String(baseName).toLowerCase().includes(housePrefix.toLowerCase())
          ? `${housePrefix}, ${baseName}`
          : String(baseName);
      const secondaryText = [p.district, p.city, p.state].filter(Boolean).join(', ') || 'Nigeria';
      list.push({
        placeId: `photon_${p.osm_id ?? list.length}`,
        mainText,
        secondaryText,
        description: `${mainText}, ${secondaryText}`,
        lat,
        lng,
      });
    }
    return list;
  } catch {
    return [];
  }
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
  const housePrefix = extractHousePrefix(trimmed);
  const queryVariants = buildCustomerQueryVariants(trimmed);
  const primarySearchQuery = queryVariants.length > 1 ? queryVariants[1]! : queryVariants[0] || trimmed;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    // 1. Live Nominatim (with normalized street query so "no 8, ajegunle street..." resolves) + Photon + Backend in parallel
    const backendCanTry = Date.now() - backendAutocompleteFailedAt > BACKEND_AUTOCOMPLETE_COOLDOWN_MS;
    const osmUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&addressdetails=1&limit=6&q=${encodeURIComponent(
      primarySearchQuery
    )}`;

    const [googleJsHits, backendHits, osmHits, photonHits] = await Promise.all([
      searchGoogleClientServices(trimmed, housePrefix),
      backendCanTry
        ? fetch(`/api/v1/maps/autocomplete?q=${encodeURIComponent(trimmed)}`, {
            signal: controller.signal,
          })
            .then(async (r) => {
              if (!r.ok) {
                backendAutocompleteFailedAt = Date.now();
                return [] as PlacePrediction[];
              }
              const data = await r.json();
              return Array.isArray(data)
                ? (data.filter((item) => item && typeof item.mainText === 'string') as PlacePrediction[])
                : ([] as PlacePrediction[]);
            })
            .catch(() => {
              backendAutocompleteFailedAt = Date.now();
              return [] as PlacePrediction[];
            })
        : Promise.resolve([] as PlacePrediction[]),
      fetch(osmUrl, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
        .then(async (r) => {
          if (!r.ok) return [] as PlacePrediction[];
          const osmData: NominatimItem[] = await r.json();
          return Array.isArray(osmData)
            ? osmData
                .map((item) => mapNominatimToPrediction(item, housePrefix))
                .filter((p): p is PlacePrediction => Boolean(p))
            : [];
        })
        .catch(() => [] as PlacePrediction[]),
      queryPhotonPredictions(primarySearchQuery, housePrefix, controller.signal),
    ]);

    remotePredictions.push(...googleJsHits, ...backendHits, ...osmHits, ...photonHits);

    // Fallback to raw / shorter comma variants if nothing resolved yet
    if (remotePredictions.length === 0 && !controller.signal.aborted && primarySearchQuery !== trimmed) {
      const [rawOsm, rawPhoton] = await Promise.all([
        fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&addressdetails=1&limit=5&q=${encodeURIComponent(
            trimmed
          )}`,
          { signal: controller.signal, headers: { Accept: 'application/json' } }
        )
          .then(async (r) => (r.ok ? ((await r.json()) as NominatimItem[]) : []))
          .then((items) =>
            items
              .map((item) => mapNominatimToPrediction(item, housePrefix))
              .filter((p): p is PlacePrediction => Boolean(p))
          )
          .catch(() => [] as PlacePrediction[]),
        queryPhotonPredictions(trimmed, housePrefix, controller.signal),
      ]);
      remotePredictions.push(...rawOsm, ...rawPhoton);
    }
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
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

