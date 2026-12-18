import { LatLng, PlacePrediction } from '@logistics/shared-types';

export interface RouteLeg {
  distanceKm: number;
  durationMinutes: number;
  startLocation: LatLng;
  endLocation: LatLng;
}

export interface RouteCalculationResult {
  distanceKm: number;
  durationMinutes: number;
  encodedPolyline: string;
  legs: RouteLeg[];
}

export interface NavigationStep {
  instruction: string;
  distanceMeters: number;
  distanceText: string;
  durationSeconds: number;
  durationText: string;
  maneuver?: string;
  startLocation: LatLng;
  endLocation: LatLng;
}

export interface NavigationDirectionsResult {
  provider: 'google' | 'osrm' | 'fallback';
  distanceKm: number;
  durationMinutes: number;
  distanceText: string;
  durationText: string;
  encodedPolyline: string;
  path: LatLng[];
  steps: NavigationStep[];
}

export interface IMapsProvider {
  autocomplete(query: string): Promise<PlacePrediction[]>;
  calculateRoute(pickup: LatLng, stops: LatLng[]): Promise<RouteCalculationResult>;
  getDirections(
    origin: LatLng,
    destination: LatLng,
    waypoints?: LatLng[]
  ): Promise<NavigationDirectionsResult>;
}

function stripHtmlInstructions(html: string): string {
  return html
    .replace(/<div[^>]*>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDistanceText(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
}

function formatDurationText(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min${mins === 1 ? '' : 's'}`;
}

function appendUniquePathPoints(target: LatLng[], incoming: LatLng[]): void {
  for (const pt of incoming) {
    const last = target[target.length - 1];
    if (
      !last ||
      Math.abs(last.lat - pt.lat) > 1e-6 ||
      Math.abs(last.lng - pt.lng) > 1e-6
    ) {
      target.push(pt);
    }
  }
}

/**
 * Standard Haversine formula to compute great-circle distance between two points in km.
 */
export function calculateHaversineDistanceKm(p1: LatLng, p2: LatLng): number {
  const R = 6371; // Earth radius in km
  const dLat = ((p2.lat - p1.lat) * Math.PI) / 180;
  const dLng = ((p2.lng - p1.lng) * Math.PI) / 180;
  const lat1 = (p1.lat * Math.PI) / 180;
  const lat2 = (p2.lat * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLng / 2) * Math.sin(dLng / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Google Encoded Polyline algorithm encoder.
 * Encodes array of { lat, lng } points into standard ASCII polyline string.
 */
export function encodePolyline(points: LatLng[]): string {
  let encoded = '';
  let prevLat = 0;
  let prevLng = 0;

  for (const point of points) {
    const lat = Math.round(point.lat * 1e5);
    const lng = Math.round(point.lng * 1e5);

    const dLat = lat - prevLat;
    const dLng = lng - prevLng;

    prevLat = lat;
    prevLng = lng;

    encoded += encodeSignedNumber(dLat);
    encoded += encodeSignedNumber(dLng);
  }

  return encoded;
}

function encodeSignedNumber(num: number): string {
  const sgnNum = num < 0 ? ~(num << 1) : num << 1;
  return encodeNumber(sgnNum);
}

function encodeNumber(num: number): string {
  let encodeString = '';
  let n = num;
  while (n >= 0x20) {
    encodeString += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    n >>= 5;
  }
  encodeString += String.fromCharCode(n + 63);
  return encodeString;
}

/**
 * Decodes a Google Encoded Polyline string back into an array of { lat, lng } points.
 */
export function decodePolyline(encoded: string): LatLng[] {
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;
  const points: LatLng[] = [];

  while (index < len) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({
      lat: Number((lat / 1e5).toFixed(6)),
      lng: Number((lng / 1e5).toFixed(6)),
    });
  }

  return points;
}

/**
 * Curated Nigerian / Lagos landmarks for deterministic offline autocomplete.
 */
export const NIGERIAN_LANDMARKS_GAZETTEER: Array<PlacePrediction & { lat: number; lng: number }> = [
  {
    placeId: 'ng_place_ikeja_computer_village',
    description: 'Computer Village, Otigba Street, Ikeja, Lagos, Nigeria',
    mainText: 'Computer Village',
    secondaryText: 'Otigba Street, Ikeja, Lagos',
    lat: 6.5933,
    lng: 3.3421,
  },
  {
    placeId: 'ng_place_ikeja_allen_avenue',
    description: 'Allen Avenue, Ikeja, Lagos, Nigeria',
    mainText: 'Allen Avenue',
    secondaryText: 'Ikeja, Lagos',
    lat: 6.6018,
    lng: 3.3515,
  },
  {
    placeId: 'ng_place_ikeja_city_mall',
    description: 'Ikeja City Mall (ICM), Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    mainText: 'Ikeja City Mall (ICM)',
    secondaryText: 'Obafemi Awolowo Way, Alausa, Ikeja',
    lat: 6.6198,
    lng: 3.3587,
  },
  {
    placeId: 'ng_place_yaba_tech',
    description: 'Yaba College of Technology (Yabatech), Herbert Macaulay Way, Yaba, Lagos',
    mainText: 'Yaba College of Technology (Yabatech)',
    secondaryText: 'Herbert Macaulay Way, Yaba, Lagos',
    lat: 6.5186,
    lng: 3.3712,
  },
  {
    placeId: 'ng_place_unilag_akoka',
    description: 'University of Lagos (UNILAG), Akoka, Yaba, Lagos, Nigeria',
    mainText: 'University of Lagos (UNILAG)',
    secondaryText: 'Akoka, Yaba, Lagos',
    lat: 6.5173,
    lng: 3.3987,
  },
  {
    placeId: 'ng_place_surulere_national_stadium',
    description: 'National Stadium, Western Avenue, Surulere, Lagos, Nigeria',
    mainText: 'National Stadium',
    secondaryText: 'Western Avenue, Surulere, Lagos',
    lat: 6.4969,
    lng: 3.3615,
  },
  {
    placeId: 'ng_place_surulere_teslim_balogun',
    description: 'Teslim Balogun Stadium, Western Avenue, Surulere, Lagos, Nigeria',
    mainText: 'Teslim Balogun Stadium',
    secondaryText: 'Western Avenue, Surulere, Lagos',
    lat: 6.5008,
    lng: 3.3592,
  },
  {
    placeId: 'ng_place_surulere_ojuelegba',
    description: 'Ojuelegba Underbridge, Surulere, Lagos, Nigeria',
    mainText: 'Ojuelegba Underbridge',
    secondaryText: 'Surulere, Lagos',
    lat: 6.5142,
    lng: 3.3638,
  },
  {
    placeId: 'ng_place_maryland_mall',
    description: 'Maryland Mall, Ikorodu Road, Maryland, Lagos, Nigeria',
    mainText: 'Maryland Mall',
    secondaryText: 'Ikorodu Road, Maryland, Lagos',
    lat: 6.5721,
    lng: 3.3683,
  },
  {
    placeId: 'ng_place_ojota_interchange',
    description: 'Ojota Bus Interchange, Ikorodu Road, Ojota, Lagos, Nigeria',
    mainText: 'Ojota Bus Interchange',
    secondaryText: 'Ojota, Lagos',
    lat: 6.5828,
    lng: 3.3857,
  },
  {
    placeId: 'ng_place_vi_adetokunbo_ademola',
    description: 'Adetokunbo Ademola Street, Victoria Island, Lagos, Nigeria',
    mainText: 'Adetokunbo Ademola Street',
    secondaryText: 'Victoria Island, Lagos',
    lat: 6.4281,
    lng: 3.4219,
  },
  {
    placeId: 'ng_place_vi_eko_hotel',
    description: 'Eko Hotel & Suites, Plot 1415 Adetokunbo Ademola Street, Victoria Island, Lagos',
    mainText: 'Eko Hotel & Suites',
    secondaryText: 'Plot 1415 Adetokunbo Ademola Street, VI, Lagos',
    lat: 6.4269,
    lng: 3.4312,
  },
  {
    placeId: 'ng_place_lekki_admiralty_way',
    description: 'Admiralty Way, Lekki Phase 1, Eti-Osa, Lagos, Nigeria',
    mainText: 'Admiralty Way',
    secondaryText: 'Lekki Phase 1, Eti-Osa, Lagos',
    lat: 6.4474,
    lng: 3.4723,
  },
  {
    placeId: 'ng_place_lekki_toll_gate',
    description: 'Lekki Toll Gate, Lekki-Epe Expressway, Lekki, Lagos, Nigeria',
    mainText: 'Lekki Toll Gate',
    secondaryText: 'Lekki-Epe Expressway, Lekki, Lagos',
    lat: 6.4385,
    lng: 3.4411,
  },
  {
    placeId: 'ng_place_chevron_drive',
    description: 'Chevron Drive, Lekki-Epe Expressway, Lekki Peninsula, Lagos',
    mainText: 'Chevron Drive',
    secondaryText: 'Lekki Peninsula, Lagos',
    lat: 6.4398,
    lng: 3.5358,
  },
  {
    placeId: 'ng_place_ajah_roundabout',
    description: 'Ajah Roundabout, Lekki-Epe Expressway, Ajah, Lagos, Nigeria',
    mainText: 'Ajah Roundabout',
    secondaryText: 'Lekki-Epe Expressway, Ajah, Lagos',
    lat: 6.4674,
    lng: 3.5714,
  },
  {
    placeId: 'ng_place_festac_town',
    description: 'Festac Town 1st Avenue, Amuwo Odofin, Festac, Lagos, Nigeria',
    mainText: 'Festac Town 1st Avenue',
    secondaryText: 'Amuwo Odofin, Festac, Lagos',
    lat: 6.4698,
    lng: 3.2833,
  },
  {
    placeId: 'ng_place_oshodi_interchange',
    description: 'Oshodi Transport Interchange, Agege Motor Road, Oshodi, Lagos, Nigeria',
    mainText: 'Oshodi Transport Interchange',
    secondaryText: 'Agege Motor Road, Oshodi, Lagos',
    lat: 6.5569,
    lng: 3.3524,
  },
  {
    placeId: 'ng_place_lagos_island_balogun',
    description: 'Balogun Market, Lagos Island, Lagos, Nigeria',
    mainText: 'Balogun Market',
    secondaryText: 'Lagos Island, Lagos',
    lat: 6.4531,
    lng: 3.3882,
  },
  {
    placeId: 'ng_place_trade_fair_complex',
    description: 'Lagos International Trade Fair Complex, Badagry Expressway, Ojo, Lagos',
    mainText: 'Lagos International Trade Fair Complex',
    secondaryText: 'Badagry Expressway, Ojo, Lagos',
    lat: 6.4592,
    lng: 3.2201,
  },
  {
    placeId: 'ng_place_alaba_international',
    description: 'Alaba International Market, Ojo, Lagos, Nigeria',
    mainText: 'Alaba International Market',
    secondaryText: 'Ojo, Lagos',
    lat: 6.4619,
    lng: 3.1932,
  },
];

/**
 * Normalizes Nigerian street addresses so queries like "no 8, ajegunle street, onigbongbo, ikeja, lagos"
 * match OpenStreetMap / Photon / Google geocoders reliably.
 */
export function extractNigerianHousePrefix(rawQuery: string): string | null {
  const match = rawQuery
    .trim()
    .match(/^((?:no\.?|number|plot|blk|block|house|flat|suite)\s*[a-z0-9/-]+)(?:[,\s]+|$)/i);
  return match ? match[1]!.replace(/\s+/g, ' ').trim() : null;
}

export function buildNigerianQueryVariants(rawQuery: string): string[] {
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

  // Strip house/plot prefix like "no 8," -> "ajegunle street, onigbongbo, ikeja, lagos"
  const stripped = trimmed
    .replace(/^(?:no\.?|number|plot|blk|block|house|flat|suite)\s*[a-z0-9/-]+[,\s]+/i, '')
    .trim();
  if (stripped && stripped.toLowerCase() !== trimmed.toLowerCase()) {
    pushUnique(stripped);
  }

  // Also strip leading plain number like "8, ajegunle street, ..."
  const numStripped = trimmed.replace(/^\d+[a-z]?(?:[,\s]+)+/i, '').trim();
  if (numStripped && numStripped.toLowerCase() !== trimmed.toLowerCase()) {
    pushUnique(numStripped);
  }

  // Compact comma-separated query dropping leading house/building part if >= 3 parts
  const parts = (stripped || trimmed)
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    pushUnique(parts.slice(0, 3).join(', '));
    pushUnique(`${parts[0]}, ${parts[parts.length - 1]}`);
  }

  return variants;
}

function isWithinNigeriaCoords(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 4.0 && lat <= 14.2 && lng >= 2.5 && lng <= 14.8;
}

async function queryNominatimNigeria(
  queryVariant: string,
  housePrefix: string | null
): Promise<PlacePrediction[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&addressdetails=1&limit=6&q=${encodeURIComponent(
        queryVariant
      )}`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'BayniksLogistics/1.0 (+https://baynikscourier.vercel.app)',
        },
      });
      if (!res.ok) return [];
      const items = (await res.json()) as Array<{
        place_id?: string | number;
        lat?: string;
        lon?: string;
        name?: string;
        display_name?: string;
        address?: Record<string, string | undefined>;
      }>;
      if (!Array.isArray(items)) return [];

      const predictions: PlacePrediction[] = [];
      for (const item of items) {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!isWithinNigeriaCoords(lat, lng) || !item.display_name) continue;
        const parts = item.display_name.split(',').map((p) => p.trim()).filter(Boolean);
        const rawMain = (item.name && item.name.trim()) || parts[0] || item.display_name;
        const prefixedMain =
          housePrefix && !rawMain.toLowerCase().includes(housePrefix.toLowerCase())
            ? `${housePrefix}, ${rawMain}`
            : rawMain;
        const secondaryParts = parts.filter((p, idx) => idx > 0 && p.toLowerCase() !== 'nigeria');
        const secondaryText =
          secondaryParts.slice(0, 3).join(', ') ||
          [item.address?.suburb || item.address?.neighbourhood, item.address?.city || item.address?.state]
            .filter(Boolean)
            .join(', ') ||
          'Nigeria';
        predictions.push({
          placeId: `osm_${item.place_id ?? predictions.length}`,
          mainText: prefixedMain,
          secondaryText,
          description:
            housePrefix && !item.display_name.toLowerCase().includes(housePrefix.toLowerCase())
              ? `${housePrefix}, ${item.display_name}`
              : item.display_name,
          lat,
          lng,
        });
      }
      return predictions;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return [];
  }
}

async function queryPhotonNigeria(
  queryVariant: string,
  housePrefix: string | null
): Promise<PlacePrediction[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(queryVariant)}&limit=6&lat=6.5244&lon=3.3792`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number | string;
            name?: string;
            street?: string;
            housenumber?: string;
            district?: string;
            city?: string;
            state?: string;
            country?: string;
            countrycode?: string;
          };
        }>;
      };
      if (!Array.isArray(data?.features)) return [];

      const predictions: PlacePrediction[] = [];
      for (const feat of data.features) {
        const coords = feat.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        // GeoJSON [lng, lat] -> { lat, lng } (Golden Rule 4)
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        const p = feat.properties || {};
        if (p.countrycode && p.countrycode.toUpperCase() !== 'NG') continue;
        if (!isWithinNigeriaCoords(lat, lng)) continue;

        const baseName =
          p.name ||
          [p.housenumber, p.street].filter(Boolean).join(' ') ||
          p.district ||
          p.city;
        if (!baseName) continue;

        const mainText =
          housePrefix && !baseName.toLowerCase().includes(housePrefix.toLowerCase())
            ? `${housePrefix}, ${baseName}`
            : baseName;
        const secondaryText =
          [p.district, p.city, p.state].filter(Boolean).join(', ') || 'Nigeria';
        predictions.push({
          placeId: `photon_${p.osm_id ?? predictions.length}`,
          mainText,
          secondaryText,
          description: `${mainText}, ${secondaryText}`,
          lat,
          lng,
        });
      }
      return predictions;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return [];
  }
}

export async function searchOpenStreetSearchProviders(query: string): Promise<PlacePrediction[]> {
  const isVitest = Boolean(process.env.VITEST || process.env.NODE_ENV === 'test');
  const fetchIsMocked = typeof (globalThis.fetch as any)?.mock !== 'undefined';
  if (typeof fetch !== 'function' || (isVitest && !fetchIsMocked)) {
    return [];
  }

  const variants = buildNigerianQueryVariants(query);
  if (variants.length === 0) return [];
  const housePrefix = extractNigerianHousePrefix(query);

  // Query stripped street variant first if present (much higher hit rate for Nigerian house numbers), plus raw query
  const primaryQuery = variants.length > 1 ? variants[1]! : variants[0]!;
  const [nominatimPrimary, photonPrimary] = await Promise.all([
    queryNominatimNigeria(primaryQuery, housePrefix),
    queryPhotonNigeria(primaryQuery, housePrefix),
  ]);

  let combined = [...nominatimPrimary, ...photonPrimary];

  // Fallback to remaining shorter variants if both returned empty
  if (combined.length === 0) {
    for (const variant of variants) {
      if (variant === primaryQuery) continue;
      const [nom, pho] = await Promise.all([
        queryNominatimNigeria(variant, housePrefix),
        queryPhotonNigeria(variant, housePrefix),
      ]);
      combined = [...combined, ...nom, ...pho];
      if (combined.length > 0) break;
    }
  }

  const seen = new Set<string>();
  const deduped: PlacePrediction[] = [];
  for (const item of combined) {
    const key = `${item.mainText.toLowerCase()}|${item.secondaryText.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= 8) break;
  }
  return deduped;
}

/**
 * Offline / Local deterministic MapsProvider implementation.
 * Uses Nigerian gazetteer and Haversine + 1.32x urban winding factor, plus live Nominatim/Photon street search outside offline tests.
 */
export class OfflineMapsProvider implements IMapsProvider {
  /**
   * Searches the gazetteer + live OSM/Photon providers for matching Nigerian places.
   */
  async autocomplete(query: string): Promise<PlacePrediction[]> {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return NIGERIAN_LANDMARKS_GAZETTEER.slice(0, 5).map(this.toPrediction);
    }

    const tokens = trimmed
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    const matches = NIGERIAN_LANDMARKS_GAZETTEER.filter((item) => {
      const haystack = `${item.description} ${item.mainText} ${item.secondaryText}`.toLowerCase();
      if (haystack.includes(trimmed)) return true;
      return tokens.length > 0 && tokens.every((tok) => haystack.includes(tok));
    });

    // Sort by relevance (startsWith gets priority over contains)
    matches.sort((a, b) => {
      const aStarts = a.mainText.toLowerCase().startsWith(trimmed);
      const bStarts = b.mainText.toLowerCase().startsWith(trimmed);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      return 0;
    });

    const localPredictions = matches.slice(0, 6).map(this.toPrediction);
    const livePredictions = await searchOpenStreetSearchProviders(query);

    const seen = new Set<string>();
    const merged: PlacePrediction[] = [];
    for (const item of [...livePredictions, ...localPredictions]) {
      const key = `${item.mainText.toLowerCase()}|${item.secondaryText.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= 10) break;
    }
    return merged;
  }

  /**
   * Computes route distance, duration, and encoded polyline across multiple stops.
   * Uses Haversine * 1.32 Lagos road winding factor.
   */
  async calculateRoute(pickup: LatLng, stops: LatLng[]): Promise<RouteCalculationResult> {
    const allWaypoints = [pickup, ...stops];
    const legs: RouteLeg[] = [];
    let totalDistanceKm = 0;
    let totalDurationMinutes = 0;

    // Fetch live OSRM road-following geometry outside automated test runners
    if (
      process.env.NODE_ENV !== 'test' &&
      !process.env.VITEST &&
      allWaypoints.length >= 2 &&
      typeof fetch === 'function'
    ) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const coordStr = allWaypoints.map((pt) => `${pt.lng},${pt.lat}`).join(';');
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=polyline`;
        const osrmRes = await fetch(osrmUrl, { signal: controller.signal });
        if (osrmRes.ok) {
          const osrmData = (await osrmRes.json()) as {
            code?: string;
            routes?: Array<{
              geometry?: string;
              distance?: number;
              duration?: number;
              legs?: Array<{ distance?: number; duration?: number }>;
            }>;
          };
          const best = osrmData?.routes?.[0];
          if (osrmData?.code === 'Ok' && best?.geometry && typeof best.distance === 'number') {
            const osrmLegs: RouteLeg[] = [];
            for (let i = 0; i < allWaypoints.length - 1; i++) {
              const rawLeg = best.legs?.[i];
              const legDistKm = Number(((rawLeg?.distance || 0) / 1000).toFixed(2));
              const legDurMin = Math.max(5, Math.round((rawLeg?.duration || 0) / 60) + 4);
              osrmLegs.push({
                distanceKm: legDistKm,
                durationMinutes: legDurMin,
                startLocation: allWaypoints[i]!,
                endLocation: allWaypoints[i + 1]!,
              });
            }
            return {
              distanceKm: Number((best.distance / 1000).toFixed(2)),
              durationMinutes: Math.max(
                5,
                Math.round(((best.duration || 0) / 60) * 1.25) + 4
              ),
              encodedPolyline: best.geometry,
              legs: osrmLegs,
            };
          }
        }
      } catch {
        // Fallback smoothly to deterministic offline Haversine routing below
      } finally {
        clearTimeout(timeout);
      }
    }

    const polylineCoordinates: LatLng[] = [];

    for (let i = 0; i < allWaypoints.length - 1; i++) {
      const from = allWaypoints[i]!;
      const to = allWaypoints[i + 1]!;

      const straightLineKm = calculateHaversineDistanceKm(from, to);
      // 1.32 urban winding factor to model actual Lagos street networks
      const roadDistanceKm = Number((straightLineKm * 1.32).toFixed(2));

      // Urban speed model: average 25 km/h in Lagos traffic + 5 mins handling per stop
      const baseDurationMin = Math.round((roadDistanceKm / 25) * 60);
      const legDurationMinutes = Math.max(5, baseDurationMin + 5);

      legs.push({
        distanceKm: roadDistanceKm,
        durationMinutes: legDurationMinutes,
        startLocation: from,
        endLocation: to,
      });

      totalDistanceKm += roadDistanceKm;
      totalDurationMinutes += legDurationMinutes;

      // Interpolate points for smooth polyline rendering
      const intermediateSteps = 4;
      for (let s = 0; s < intermediateSteps; s++) {
        const fraction = s / intermediateSteps;
        polylineCoordinates.push({
          lat: Number((from.lat + (to.lat - from.lat) * fraction).toFixed(6)),
          lng: Number((from.lng + (to.lng - from.lng) * fraction).toFixed(6)),
        });
      }
    }

    const destination = allWaypoints[allWaypoints.length - 1]!;
    polylineCoordinates.push({
      lat: Number(destination.lat.toFixed(6)),
      lng: Number(destination.lng.toFixed(6)),
    });

    const encodedPolyline = encodePolyline(polylineCoordinates);

    return {
      distanceKm: Number(totalDistanceKm.toFixed(2)),
      durationMinutes: totalDurationMinutes,
      encodedPolyline,
      legs,
    };
  }

  private toPrediction(item: typeof NIGERIAN_LANDMARKS_GAZETTEER[number]): PlacePrediction {
    return {
      placeId: item.placeId,
      description: item.description,
      mainText: item.mainText,
      secondaryText: item.secondaryText,
      lat: item.lat,
      lng: item.lng,
    };
  }

  async getDirections(
    origin: LatLng,
    destination: LatLng,
    waypoints: LatLng[] = []
  ): Promise<NavigationDirectionsResult> {
    const allWaypoints = [origin, ...waypoints, destination];

    if (
      process.env.NODE_ENV !== 'test' &&
      !process.env.VITEST &&
      typeof fetch === 'function'
    ) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const coordStr = allWaypoints.map((pt) => `${pt.lng},${pt.lat}`).join(';');
        const url = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson&steps=true`;
        const res = await fetch(url, { signal: controller.signal });
        if (res.ok) {
          const data = (await res.json()) as {
            code?: string;
            routes?: Array<{
              distance?: number;
              duration?: number;
              geometry?: { coordinates?: Array<[number, number]> };
              legs?: Array<{
                steps?: Array<{
                  distance?: number;
                  duration?: number;
                  name?: string;
                  maneuver?: {
                    type?: string;
                    modifier?: string;
                    location?: [number, number];
                  };
                }>;
              }>;
            }>;
          };
          const best = data?.routes?.[0];
          const rawCoords = best?.geometry?.coordinates;
          if (data?.code === 'Ok' && Array.isArray(rawCoords) && rawCoords.length >= 2) {
            const path: LatLng[] = rawCoords.map(([lng, lat]) => ({
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
            }));
            const totalMeters = best?.distance || 0;
            const totalSeconds = best?.duration || 0;
            const steps: NavigationStep[] = [];
            for (const leg of best?.legs || []) {
              for (const step of leg.steps || []) {
                const distM = Math.round(step.distance || 0);
                const durS = Math.round(step.duration || 0);
                const type = step.maneuver?.type || 'continue';
                const mod = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : '';
                const road = step.name ? ` onto ${step.name}` : '';
                const loc = step.maneuver?.location;
                const startLoc: LatLng = loc ? { lat: loc[1], lng: loc[0] } : origin;
                steps.push({
                  instruction: `${type.charAt(0).toUpperCase() + type.slice(1)}${mod}${road}`.trim(),
                  distanceMeters: distM,
                  distanceText: formatDistanceText(distM),
                  durationSeconds: durS,
                  durationText: formatDurationText(durS),
                  maneuver: step.maneuver?.modifier
                    ? `${type}-${step.maneuver.modifier}`
                    : type,
                  startLocation: startLoc,
                  endLocation: startLoc,
                });
              }
            }
            return {
              provider: 'osrm',
              distanceKm: Number((totalMeters / 1000).toFixed(2)),
              durationMinutes: Math.max(1, Math.round(totalSeconds / 60)),
              distanceText: formatDistanceText(totalMeters),
              durationText: formatDurationText(totalSeconds),
              encodedPolyline: encodePolyline(path),
              path,
              steps,
            };
          }
        }
      } catch {
        // Fall through to deterministic offline fallback
      } finally {
        clearTimeout(timer);
      }
    }

    const fallback = await this.calculateRoute(origin, [...waypoints, destination]);
    const path = decodePolyline(fallback.encodedPolyline);
    const totalMeters = Math.round(fallback.distanceKm * 1000);
    const totalSeconds = Math.max(60, Math.round(fallback.durationMinutes * 60));
    return {
      provider: 'fallback',
      distanceKm: fallback.distanceKm,
      durationMinutes: fallback.durationMinutes,
      distanceText: formatDistanceText(totalMeters),
      durationText: formatDurationText(totalSeconds),
      encodedPolyline: fallback.encodedPolyline,
      path: path.length >= 2 ? path : [origin, destination],
      steps: [
        {
          instruction: 'Head toward destination',
          distanceMeters: totalMeters,
          distanceText: formatDistanceText(totalMeters),
          durationSeconds: totalSeconds,
          durationText: formatDurationText(totalSeconds),
          maneuver: 'straight',
          startLocation: origin,
          endLocation: destination,
        },
      ],
    };
  }
}

/**
 * Factory creating the active MapsProvider instance.
 * Automatically uses Google Maps when API key is present, falling back to OfflineMapsProvider.
 */
export class GoogleMapsProvider implements IMapsProvider {
  private fallbackProvider = new OfflineMapsProvider();
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async autocomplete(query: string): Promise<PlacePrediction[]> {
    try {
      const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(
        query
      )}&components=country:ng&key=${this.apiKey}`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Google Places API returned HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        status: string;
        predictions?: Array<{
          place_id: string;
          description: string;
          structured_formatting?: { main_text: string; secondary_text?: string };
        }>;
      };

      if (data.status === 'OK' && data.predictions && data.predictions.length > 0) {
        // Resolve coordinates for top 3 predictions via Place Details so clients get exact lat/lng immediately
        const resolved = await Promise.all(
          data.predictions.slice(0, 6).map(async (p, idx) => {
            let lat: number | undefined;
            let lng: number | undefined;
            if (idx < 3) {
              try {
                const detailRes = await fetch(
                  `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(
                    p.place_id
                  )}&fields=geometry&key=${this.apiKey}`
                );
                if (detailRes.ok) {
                  const detailData = (await detailRes.json()) as {
                    result?: { geometry?: { location?: { lat?: number; lng?: number } } };
                  };
                  const loc = detailData.result?.geometry?.location;
                  if (typeof loc?.lat === 'number' && typeof loc?.lng === 'number') {
                    lat = loc.lat;
                    lng = loc.lng;
                  }
                }
              } catch {
                // Non-fatal
              }
            }
            return {
              placeId: p.place_id,
              description: p.description,
              mainText: p.structured_formatting?.main_text || p.description,
              secondaryText: p.structured_formatting?.secondary_text || 'Nigeria',
              ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
            };
          })
        );
        return resolved;
      }

      // Google Places may reject or miss informal street strings -> try Google Geocoding API with normalized variants
      const variants = buildNigerianQueryVariants(query);
      const housePrefix = extractNigerianHousePrefix(query);
      for (const variant of variants.slice(0, 2)) {
        try {
          const geoRes = await fetch(
            `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
              variant
            )}&components=country:NG&key=${this.apiKey}`
          );
          if (geoRes.ok) {
            const geoData = (await geoRes.json()) as {
              status: string;
              results?: Array<{
                place_id?: string;
                formatted_address?: string;
                geometry?: { location?: { lat?: number; lng?: number } };
              }>;
            };
            if (geoData.status === 'OK' && geoData.results && geoData.results.length > 0) {
              return geoData.results.slice(0, 5).map((r, idx) => {
                const formatted = r.formatted_address || variant;
                const main = formatted.split(',')[0]?.trim() || variant;
                return {
                  placeId: r.place_id || `ggeo_${idx}`,
                  description:
                    housePrefix && !formatted.toLowerCase().includes(housePrefix.toLowerCase())
                      ? `${housePrefix}, ${formatted}`
                      : formatted,
                  mainText:
                    housePrefix && !main.toLowerCase().includes(housePrefix.toLowerCase())
                      ? `${housePrefix}, ${main}`
                      : main,
                  secondaryText: formatted.split(',').slice(1, 3).join(',').trim() || 'Nigeria',
                  lat: r.geometry?.location?.lat,
                  lng: r.geometry?.location?.lng,
                };
              });
            }
          }
        } catch {
          // Fall through to Photon / Nominatim + Gazetteer
        }
      }

      return this.fallbackProvider.autocomplete(query);
    } catch {
      return this.fallbackProvider.autocomplete(query);
    }
  }

  async calculateRoute(pickup: LatLng, stops: LatLng[]): Promise<RouteCalculationResult> {
    try {
      const lastStop = stops[stops.length - 1];
      if (!lastStop) {
        return this.fallbackProvider.calculateRoute(pickup, stops);
      }
      const waypoints = stops.slice(0, -1).map((s) => `${s.lat},${s.lng}`).join('|');
      const waypointsParam = waypoints ? `&waypoints=${waypoints}` : '';
      const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${pickup.lat},${pickup.lng}&destination=${lastStop.lat},${lastStop.lng}${waypointsParam}&key=${this.apiKey}`;

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Google Directions API returned HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        status: string;
        routes?: Array<{
          overview_polyline?: { points: string };
          legs?: Array<{ distance?: { value: number }; duration?: { value: number } }>;
        }>;
      };

      if (data.status !== 'OK' || !data.routes || !data.routes[0]) {
        return this.fallbackProvider.calculateRoute(pickup, stops);
      }

      const route = data.routes[0];
      const encodedPolyline = route.overview_polyline?.points || '';
      let totalMeters = 0;
      let totalSeconds = 0;
      const legs: RouteLeg[] = [];

      let currentStart = pickup;
      for (let i = 0; i < (route.legs || []).length; i++) {
        const leg = route.legs![i]!;
        const meters = leg.distance?.value || 0;
        const seconds = leg.duration?.value || 0;
        totalMeters += meters;
        totalSeconds += seconds;

        const legEnd = stops[i] || lastStop;
        legs.push({
          distanceKm: Number((meters / 1000).toFixed(2)),
          durationMinutes: Math.round(seconds / 60),
          startLocation: currentStart,
          endLocation: legEnd,
        });
        currentStart = legEnd;
      }

      return {
        distanceKm: Number((totalMeters / 1000).toFixed(2)),
        durationMinutes: Math.round(totalSeconds / 60),
        encodedPolyline,
        legs,
      };
    } catch {
      return this.fallbackProvider.calculateRoute(pickup, stops);
    }
  }

  async getDirections(
    origin: LatLng,
    destination: LatLng,
    waypoints: LatLng[] = []
  ): Promise<NavigationDirectionsResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const wpParam =
        waypoints.length > 0
          ? `&waypoints=${waypoints.map((w) => `${w.lat},${w.lng}`).join('|')}`
          : '';
      const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}${wpParam}&mode=driving&units=metric&key=${this.apiKey}`;
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        return this.fallbackProvider.getDirections(origin, destination, waypoints);
      }

      const data = (await response.json()) as {
        status?: string;
        routes?: Array<{
          overview_polyline?: { points?: string };
          legs?: Array<{
            distance?: { value?: number; text?: string };
            duration?: { value?: number; text?: string };
            steps?: Array<{
              html_instructions?: string;
              maneuver?: string;
              distance?: { value?: number; text?: string };
              duration?: { value?: number; text?: string };
              start_location?: { lat?: number; lng?: number };
              end_location?: { lat?: number; lng?: number };
              polyline?: { points?: string };
            }>;
          }>;
        }>;
      };

      const route = data.routes?.[0];
      if (data.status !== 'OK' || !route) {
        return this.fallbackProvider.getDirections(origin, destination, waypoints);
      }

      let totalMeters = 0;
      let totalSeconds = 0;
      const steps: NavigationStep[] = [];
      const detailedPath: LatLng[] = [];

      for (const leg of route.legs || []) {
        totalMeters += leg.distance?.value || 0;
        totalSeconds += leg.duration?.value || 0;
        for (const step of leg.steps || []) {
          const stepMeters = step.distance?.value || 0;
          const stepSeconds = step.duration?.value || 0;
          const startLoc: LatLng = {
            lat: Number(step.start_location?.lat ?? origin.lat),
            lng: Number(step.start_location?.lng ?? origin.lng),
          };
          const endLoc: LatLng = {
            lat: Number(step.end_location?.lat ?? destination.lat),
            lng: Number(step.end_location?.lng ?? destination.lng),
          };
          steps.push({
            instruction: stripHtmlInstructions(step.html_instructions || 'Continue'),
            distanceMeters: stepMeters,
            distanceText: step.distance?.text || formatDistanceText(stepMeters),
            durationSeconds: stepSeconds,
            durationText: step.duration?.text || formatDurationText(stepSeconds),
            maneuver: step.maneuver,
            startLocation: startLoc,
            endLocation: endLoc,
          });
          if (step.polyline?.points) {
            appendUniquePathPoints(detailedPath, decodePolyline(step.polyline.points));
          }
        }
      }

      const overviewPoints = route.overview_polyline?.points
        ? decodePolyline(route.overview_polyline.points)
        : [];
      const path = detailedPath.length >= 2 ? detailedPath : overviewPoints;
      if (path.length < 2) {
        return this.fallbackProvider.getDirections(origin, destination, waypoints);
      }

      const encodedPolyline = route.overview_polyline?.points || encodePolyline(path);
      return {
        provider: 'google',
        distanceKm: Number((totalMeters / 1000).toFixed(2)),
        durationMinutes: Math.max(1, Math.round(totalSeconds / 60)),
        distanceText: formatDistanceText(totalMeters),
        durationText: formatDurationText(totalSeconds),
        encodedPolyline,
        path,
        steps,
      };
    } catch {
      return this.fallbackProvider.getDirections(origin, destination, waypoints);
    } finally {
      clearTimeout(timer);
    }
  }
}

let defaultMapsProvider: IMapsProvider | null = null;

export function getMapsProvider(): IMapsProvider {
  if (!defaultMapsProvider) {
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (apiKey && apiKey.trim().length > 0) {
      defaultMapsProvider = new GoogleMapsProvider(apiKey.trim());
    } else {
      defaultMapsProvider = new OfflineMapsProvider();
    }
  }
  return defaultMapsProvider;
}

