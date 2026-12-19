import type { LatLng } from './routeGeometry';

export type RiderPlaceCategory =
  | 'home'
  | 'favourite'
  | 'office'
  | 'store'
  | 'hospital'
  | 'hotel'
  | 'restaurant'
  | 'bank'
  | 'pharmacy'
  | 'mall'
  | 'fuel'
  | 'school'
  | 'airport'
  | 'landmark';

export interface MapSearchPlace {
  id: string;
  label: string;
  address: string;
  coords: LatLng;
  category?: RiderPlaceCategory;
  distanceKm?: number;
}

export interface RiderPoiCategoryOption {
  id: RiderPlaceCategory;
  label: string;
  query: string;
}

export const RIDER_POI_CATEGORIES: RiderPoiCategoryOption[] = [
  { id: 'office', label: 'Offices', query: 'office' },
  { id: 'store', label: 'Stores', query: 'store' },
  { id: 'hospital', label: 'Hospitals', query: 'hospital' },
  { id: 'hotel', label: 'Hotels', query: 'hotel' },
  { id: 'fuel', label: 'Fuel', query: 'fuel station' },
  { id: 'bank', label: 'Banks', query: 'bank' },
  { id: 'restaurant', label: 'Restaurants', query: 'restaurant' },
  { id: 'pharmacy', label: 'Pharmacies', query: 'pharmacy' },
  { id: 'mall', label: 'Malls', query: 'mall' },
];

const RIDER_QUERY_CATEGORY_MAP: Record<string, RiderPlaceCategory> = {
  office: 'office',
  offices: 'office',
  workspace: 'office',
  coworking: 'office',
  hq: 'office',
  headquarters: 'office',
  store: 'store',
  stores: 'store',
  shop: 'store',
  shops: 'store',
  supermarket: 'store',
  supermarkets: 'store',
  mart: 'store',
  market: 'store',
  hospital: 'hospital',
  hospitals: 'hospital',
  clinic: 'hospital',
  clinics: 'hospital',
  medical: 'hospital',
  hotel: 'hotel',
  hotels: 'hotel',
  suite: 'hotel',
  suites: 'hotel',
  resort: 'hotel',
  lodging: 'hotel',
  fuel: 'fuel',
  petrol: 'fuel',
  gas: 'fuel',
  filling: 'fuel',
  bank: 'bank',
  banks: 'bank',
  atm: 'bank',
  restaurant: 'restaurant',
  restaurants: 'restaurant',
  eatery: 'restaurant',
  cafe: 'restaurant',
  food: 'restaurant',
  pharmacy: 'pharmacy',
  pharmacies: 'pharmacy',
  chemist: 'pharmacy',
  mall: 'mall',
  malls: 'mall',
  school: 'school',
  schools: 'school',
  university: 'school',
  airport: 'airport',
  airports: 'airport',
};

export function inferRiderPlaceCategory(text: string, rawTypes?: string[]): RiderPlaceCategory {
  const joined = `${(rawTypes || []).join(' ')} ${text}`.toLowerCase();
  if (
    /\b(hospital|clinic|medical|health\s*center|luth|lasuth|reddington|lagoon\s+hospital|evercare|st\.?\s*nicholas|doctor|dentist)\b/.test(
      joined
    )
  ) {
    return 'hospital';
  }
  if (/\b(pharmacy|chemist|medplus|healthplus|drug\s*store|drugstore)\b/.test(joined)) {
    return 'pharmacy';
  }
  if (
    /\b(hotel|suites|resort|marriott|radisson|sheraton|hilton|lodging|guest\s*house|wheatbaker|eko\s+hotel|inn)\b/.test(
      joined
    )
  ) {
    return 'hotel';
  }
  if (
    /\b(fuel|petrol|filling\s+station|gas_station|totalenergies|mobil|nnpc|ardova|oando|conoil)\b/.test(
      joined
    )
  ) {
    return 'fuel';
  }
  if (/\b(mall|shoprite|palms\s+shopping|novare|shopping_mall|jara\s+shopping)\b/.test(joined)) {
    return 'mall';
  }
  if (
    /\b(bank|gtbank|guaranty\s+trust|zenith|access\s+bank|uba|first\s+bank|stanbic|fidelity|atm)\b/.test(
      joined
    )
  ) {
    return 'bank';
  }
  if (
    /\b(restaurant|cafe|eatery|kitchen|chicken|pizza|bistro|bakery|bar|food|fast_food|dining)\b/.test(
      joined
    )
  ) {
    return 'restaurant';
  }
  if (
    /\b(store|supermarket|mart|spar|ebeano|market|shop|slot|boutique|grocery|convenience|retail|department_store)\b/.test(
      joined
    )
  ) {
    return 'store';
  }
  if (/\b(university|college|school|polytechnic|unilag|yabatech|academy)\b/.test(joined)) {
    return 'school';
  }
  if (/\b(airport|terminal|mma2?|aerodrome|flight)\b/.test(joined)) {
    return 'airport';
  }
  if (
    /\b(office|tower|towers|plaza|secretariat|headquarters|hq|corporate|cchub|hub|coworking|civic|heritage\s+place|wings\s+office|company)\b/.test(
      joined
    )
  ) {
    return 'office';
  }
  return 'landmark';
}

function calcDistanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLng / 2) * Math.sin(dLng / 2) * Math.cos(lat1) * Math.cos(lat2);
  return Number((R * (2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)))).toFixed(1));
}

function detectRiderQueryCategory(query: string): RiderPlaceCategory | undefined {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  for (const w of words) {
    if (RIDER_QUERY_CATEGORY_MAP[w]) return RIDER_QUERY_CATEGORY_MAP[w];
  }
  return undefined;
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
    category: 'airport',
  },
  // Hospitals
  {
    id: 'hosp-lasuth',
    label: 'LASUTH (Ikeja Teaching Hospital)',
    address: 'Oba Akinjobi Way, Ikeja GRA, Lagos',
    coords: { lat: 6.5897, lng: 3.3446 },
    category: 'hospital',
  },
  {
    id: 'hosp-luth',
    label: 'LUTH (Teaching Hospital)',
    address: 'Idi-Araba, Surulere, Lagos',
    coords: { lat: 6.5177, lng: 3.3539 },
    category: 'hospital',
  },
  {
    id: 'hosp-reddington-vi',
    label: 'Reddington Hospital, VI',
    address: '12 Idowu Martins Street, Victoria Island, Lagos',
    coords: { lat: 6.4292, lng: 3.4163 },
    category: 'hospital',
  },
  {
    id: 'hosp-lagoon-ikoyi',
    label: 'Lagoon Hospital, Ikoyi',
    address: '17B Bourdillon Road, Ikoyi, Lagos',
    coords: { lat: 6.4479, lng: 3.4384 },
    category: 'hospital',
  },
  {
    id: 'hosp-evercare-lekki',
    label: 'Evercare Hospital, Lekki',
    address: 'Admiralty Way, Lekki Phase 1, Lagos',
    coords: { lat: 6.4449, lng: 3.4799 },
    category: 'hospital',
  },
  // Hotels
  {
    id: 'hotel-marriott-ikeja',
    label: 'Lagos Marriott Hotel Ikeja',
    address: '122 Joel Ogunnaike Street, Ikeja GRA, Lagos',
    coords: { lat: 6.5825, lng: 3.3474 },
    category: 'hotel',
  },
  {
    id: 'hotel-radisson-ikeja',
    label: 'Radisson Blu Hotel, Ikeja GRA',
    address: '38-40 Isaac John Street, Ikeja GRA, Lagos',
    coords: { lat: 6.5858, lng: 3.3561 },
    category: 'hotel',
  },
  {
    id: 'hotel-eko-vi',
    label: 'Eko Hotel & Suites',
    address: '1415 Adetokunbo Ademola Street, VI, Lagos',
    coords: { lat: 6.4269, lng: 3.4312 },
    category: 'hotel',
  },
  {
    id: 'hotel-sheraton-ikeja',
    label: 'Sheraton Lagos Hotel',
    address: '30 Mobolaji Bank Anthony Way, Ikeja, Lagos',
    coords: { lat: 6.5781, lng: 3.3596 },
    category: 'hotel',
  },
  // Offices
  {
    id: 'office-civic-towers',
    label: 'Civic Towers Office Complex',
    address: 'Ozumba Mbadiwe Avenue, Victoria Island, Lagos',
    coords: { lat: 6.4345, lng: 3.4191 },
    category: 'office',
  },
  {
    id: 'office-heritage-place',
    label: 'Heritage Place Office Tower',
    address: '21 Lugard Avenue, Ikoyi, Lagos',
    coords: { lat: 6.4494, lng: 3.4352 },
    category: 'office',
  },
  {
    id: 'office-mtn-ikoyi',
    label: 'MTN Nigeria Plaza',
    address: 'Falomo, Ikoyi, Lagos',
    coords: { lat: 6.4472, lng: 3.4292 },
    category: 'office',
  },
  {
    id: 'office-cchub-yaba',
    label: 'Co-Creation Hub (CcHUB)',
    address: '294 Herbert Macaulay Way, Yaba, Lagos',
    coords: { lat: 6.5095, lng: 3.3792 },
    category: 'office',
  },
  {
    id: 'office-alausa-secretariat',
    label: 'Alausa State Secretariat',
    address: 'Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    coords: { lat: 6.6143, lng: 3.3581 },
    category: 'office',
  },
  // Stores & Malls
  {
    id: 'store-slot-ikeja',
    label: 'SLOT Systems Store, Ikeja',
    address: '2B Medical Road, Computer Village, Ikeja, Lagos',
    coords: { lat: 6.5944, lng: 3.3408 },
    category: 'store',
  },
  {
    id: 'store-spar-vi',
    label: 'SPAR Supermarket, VI',
    address: 'Adeola Odeku Street, Victoria Island, Lagos',
    coords: { lat: 6.4288, lng: 3.4126 },
    category: 'store',
  },
  {
    id: 'store-ebeano-lekki',
    label: 'Prince Ebeano Supermarket',
    address: 'Admiralty Way, Lekki Phase 1, Lagos',
    coords: { lat: 6.4479, lng: 3.4706 },
    category: 'store',
  },
  {
    id: 'mall-icm-ikeja',
    label: 'Ikeja City Mall (Shoprite)',
    address: 'Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    coords: { lat: 6.6198, lng: 3.3587 },
    category: 'mall',
  },
  {
    id: 'mall-palms-lekki',
    label: 'The Palms Shopping Mall',
    address: '1 Bisway Street, Maroko, Lekki, Lagos',
    coords: { lat: 6.4357, lng: 3.4508 },
    category: 'mall',
  },
  // Fuel, Banks, Pharmacies, Restaurants
  {
    id: 'fuel-total-ikeja',
    label: 'TotalEnergies Station, Ikeja',
    address: 'Oba Akran Avenue, Ikeja, Lagos',
    coords: { lat: 6.6032, lng: 3.3374 },
    category: 'fuel',
  },
  {
    id: 'fuel-nnpc-vi',
    label: 'NNPC Mega Station, VI',
    address: 'Ahmadu Bello Way, Victoria Island, Lagos',
    coords: { lat: 6.4265, lng: 3.4121 },
    category: 'fuel',
  },
  {
    id: 'bank-zenith-hq',
    label: 'Zenith Bank Head Office',
    address: '84 Ajose Adeogun Street, Victoria Island, Lagos',
    coords: { lat: 6.4272, lng: 3.4281 },
    category: 'bank',
  },
  {
    id: 'bank-gtbank-hq',
    label: 'GTBank Head Office',
    address: '635 Akin Adesola Street, Victoria Island, Lagos',
    coords: { lat: 6.4264, lng: 3.4176 },
    category: 'bank',
  },
  {
    id: 'pharm-healthplus-ikeja',
    label: 'HealthPlus Pharmacy, Ikeja GRA',
    address: 'Isaac John Street, Ikeja GRA, Lagos',
    coords: { lat: 6.5844, lng: 3.3548 },
    category: 'pharmacy',
  },
  {
    id: 'rest-mega-chicken-ikeja',
    label: 'Mega Chicken Restaurant',
    address: 'First Gate, Agidingbi, Ikeja, Lagos',
    coords: { lat: 6.6209, lng: 3.3502 },
    category: 'restaurant',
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

/** Searches Nigerian places & POIs (offices, stores, hospitals, hotels, fuel, banks, streets) via Google Places + Bayniks Backend + Photon + OSM Nominatim + curated fallback. */
export async function searchMapLocations(
  query: string,
  biasLocation?: LatLng
): Promise<MapSearchPlace[]> {
  const rawTrimmed = query.trim();
  const trimmed = rawTrimmed.toLowerCase();
  const queryCategory = detectRiderQueryCategory(trimmed);
  const bias: LatLng | undefined =
    biasLocation &&
    Number.isFinite(biasLocation.lat) &&
    Number.isFinite(biasLocation.lng) &&
    biasLocation.lat >= 4 &&
    biasLocation.lat <= 14.2 &&
    biasLocation.lng >= 2.5 &&
    biasLocation.lng <= 14.8
      ? biasLocation
      : undefined;

  const withDistance = (place: MapSearchPlace): MapSearchPlace =>
    bias ? { ...place, distanceKm: calcDistanceKm(bias, place.coords) } : place;

  const localMatches = (trimmed
    ? CURATED_NIGERIA_PLACES.filter((p) => {
        const cat = p.category || inferRiderPlaceCategory(`${p.label} ${p.address}`);
        if (
          p.address.toLowerCase().includes(trimmed) ||
          p.label.toLowerCase().includes(trimmed) ||
          cat.toLowerCase().includes(trimmed)
        ) {
          return true;
        }
        return Boolean(queryCategory && cat === queryCategory);
      })
    : CURATED_NIGERIA_PLACES
  ).map(withDistance);

  if (bias && localMatches.length > 1) {
    localMatches.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
  }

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
    const centerLat = bias?.lat ?? 6.5244;
    const centerLng = bias?.lng ?? 3.3792;
    const viewboxParam = bias
      ? `&viewbox=${(bias.lng - 0.35).toFixed(4)},${(bias.lat + 0.35).toFixed(4)},${(
          bias.lng + 0.35
        ).toFixed(4)},${(bias.lat - 0.35).toFixed(4)}&bounded=0`
      : '';
    const osmUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&addressdetails=1&extratags=1&limit=8&q=${encodeURIComponent(
      primarySearch
    )}${viewboxParam}`;
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      primarySearch
    )}&limit=8&lat=${centerLat}&lon=${centerLng}`;
    const backendParams = new URLSearchParams({ q: rawTrimmed });
    if (bias) {
      backendParams.set('lat', String(bias.lat));
      backendParams.set('lng', String(bias.lng));
    }
    if (queryCategory) {
      backendParams.set('category', queryCategory);
    }
    const backendUrl = `${apiBase.replace(/\/+$/, '')}/api/v1/maps/autocomplete?${backendParams.toString()}`;

    const googleJsPromise = (async (): Promise<MapSearchPlace[]> => {
      if (typeof window === 'undefined') return [];
      const g = (window as any).google;
      if (!g?.maps?.places?.PlacesService || typeof document === 'undefined') return [];
      try {
        const svc = new g.maps.places.PlacesService(document.createElement('div'));
        const req: Record<string, any> = { query: `${rawTrimmed} Nigeria`, region: 'ng' };
        if (typeof g.maps.LatLng === 'function') {
          req.location = new g.maps.LatLng(centerLat, centerLng);
          req.radius = 20000;
        }
        const results: any[] = await new Promise((resolve) => {
          svc.textSearch(req, (res: any[], status: string) => {
            if (status === 'OK' && Array.isArray(res)) resolve(res);
            else resolve([]);
          });
        });
        return results
          .slice(0, 6)
          .map((r, idx) => {
            const loc = r.geometry?.location;
            const lat = loc ? (typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat)) : NaN;
            const lng = loc ? (typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng)) : NaN;
            if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 4 || lat > 14.2 || lng < 2.5 || lng > 14.8) {
              return null;
            }
            const label = String(r.name || r.formatted_address?.split(',')[0]?.trim() || rawTrimmed);
            const address = String(r.formatted_address || label);
            return withDistance({
              id: r.place_id || `gtxt-${idx}`,
              label,
              address,
              coords: { lat, lng },
              category: inferRiderPlaceCategory(`${label} ${address}`, r.types),
            });
          })
          .filter((item): item is MapSearchPlace => Boolean(item));
      } catch {
        return [];
      }
    })();

    const [googlePlaces, backendPlaces, osmPlaces, photonPlaces] = await Promise.all([
      googleJsPromise,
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
            category?: RiderPlaceCategory;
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
            .map((item, idx) =>
              withDistance({
                id: item.placeId || `api-${idx}`,
                label: item.mainText!,
                address: item.description || `${item.mainText}, ${item.secondaryText || 'Nigeria'}`,
                coords: { lat: item.lat!, lng: item.lng! },
                category:
                  item.category ||
                  inferRiderPlaceCategory(`${item.mainText} ${item.description || ''}`),
              })
            );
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
            category?: string;
            class?: string;
            type?: string;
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
              return withDistance({
                id: `osm-${item.place_id ?? idx}`,
                label: prefixedLabel,
                address: prefixedAddr,
                coords: { lat: Number(item.lat), lng: Number(item.lon) },
                category: inferRiderPlaceCategory(rawLabel, [
                  item.category || '',
                  item.class || '',
                  item.type || '',
                ]),
              });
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
            out.push(
              withDistance({
                id: `photon-${p.osm_id ?? out.length}`,
                label: prefixed,
                address: `${prefixed}, ${area}`,
                coords: { lat, lng },
                category: inferRiderPlaceCategory(String(base), [
                  p.osm_key || '',
                  p.osm_value || '',
                ]),
              })
            );
          }
          return out;
        })
        .catch(() => [] as MapSearchPlace[]),
    ]);

    const combined = [
      ...googlePlaces,
      ...backendPlaces,
      ...osmPlaces,
      ...photonPlaces,
      ...localMatches,
    ];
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
