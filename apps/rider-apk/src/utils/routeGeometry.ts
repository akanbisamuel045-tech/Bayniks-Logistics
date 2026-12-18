import type { StyleSpecification } from 'maplibre-gl';

export interface LatLng {
  lat: number;
  lng: number;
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

export interface NavigationRouteData {
  provider: 'google' | 'osrm' | 'fallback';
  path: LatLng[];
  distanceKm: number;
  durationMinutes: number;
  distanceText: string;
  durationText: string;
  steps: NavigationStep[];
}

const navigationCache = new Map<string, NavigationRouteData>();

export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371e3;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<div[^>]*>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDistanceLabel(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
}

function formatDurationLabel(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min${mins === 1 ? '' : 's'}`;
}

export function clearNavigationRouteCache(): void {
  navigationCache.clear();
}

/** Converts explicit `{ lat, lng }` coordinates to `[lng, lat]` strictly for GeoJSON / MapLibre. */
export function toLngLatArray(point: LatLng): [number, number] {
  return [point.lng, point.lat];
}

/** Builds a closed GeoJSON `[lng, lat]` polygon approximating a circular geofence around `center`. */
export function buildRadarCircleCoordinates(
  center: LatLng,
  radiusKm: number,
  steps = 48
): [number, number][] {
  const earthRadiusKm = 6371;
  const latRad = (center.lat * Math.PI) / 180;
  const ring: [number, number][] = [];

  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = (radiusKm / earthRadiusKm) * (180 / Math.PI) * Math.sin(angle);
    const dLng =
      ((radiusKm / earthRadiusKm) * (180 / Math.PI) * Math.cos(angle)) /
      Math.max(0.15, Math.cos(latRad));
    ring.push([center.lng + dLng, center.lat + dLat]);
  }

  return ring;
}

/** Smooth 5-point curved fallback corridor when OSRM HTTP routing is offline or timed out. */
export function buildFallbackRoutePath(origin: LatLng, destination: LatLng): LatLng[] {
  const midLat = (origin.lat + destination.lat) / 2;
  const midLng = (origin.lng + destination.lng) / 2;
  const latSpan = destination.lat - origin.lat;
  const lngSpan = destination.lng - origin.lng;
  const offsetLat = -lngSpan * 0.08;
  const offsetLng = latSpan * 0.08;

  return [
    origin,
    { lat: (origin.lat + midLat) / 2 + offsetLat * 0.6, lng: (origin.lng + midLng) / 2 + offsetLng * 0.6 },
    { lat: midLat + offsetLat, lng: midLng + offsetLng },
    { lat: (midLat + destination.lat) / 2 + offsetLat * 0.6, lng: (midLng + destination.lng) / 2 + offsetLng * 0.6 },
    destination,
  ];
}

/**
 * Fetches Google Maps road-following directions + turn-by-turn steps.
 * Priority: Client Google Maps DirectionsService -> Backend /api/v1/maps/directions -> Public OSRM -> Offline fallback.
 * Never caches fallback straight lines so live road routes remain sticky.
 */
export async function fetchGoogleNavigationRoute(
  origin: LatLng,
  destination: LatLng,
  apiBaseUrl = ''
): Promise<NavigationRouteData> {
  const cacheKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
  const cached = navigationCache.get(cacheKey);
  if (cached && cached.provider !== 'fallback') {
    return cached;
  }

  // Tier 1: Client Google Maps JS DirectionsService (when loaded on screen)
  const gMaps =
    typeof window !== 'undefined' ? (window as any).google?.maps : undefined;
  if (gMaps?.DirectionsService) {
    try {
      const directionsResult = await Promise.race<any>([
        new Promise((resolve, reject) => {
          const service = new gMaps.DirectionsService();
          service.route(
            {
              origin,
              destination,
              travelMode: gMaps.TravelMode?.DRIVING ?? 'DRIVING',
            },
            (res: any, status: string) => {
              if (status === 'OK' && res?.routes?.[0]) {
                resolve(res);
              } else {
                reject(new Error(`Google Directions status: ${status}`));
              }
            }
          );
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Google Directions timeout')), 4000)),
      ]);

      const route = directionsResult?.routes?.[0];
      if (route) {
        const path: LatLng[] = [];
        const steps: NavigationStep[] = [];
        let totalMeters = 0;
        let totalSeconds = 0;

        for (const leg of route.legs || []) {
          totalMeters += leg.distance?.value || 0;
          totalSeconds += leg.duration?.value || 0;
          for (const step of leg.steps || []) {
            const sLoc = step.start_location;
            const eLoc = step.end_location;
            steps.push({
              instruction: stripHtmlTags(step.instructions || 'Continue'),
              distanceMeters: step.distance?.value || 0,
              distanceText: step.distance?.text || formatDistanceLabel(step.distance?.value || 0),
              durationSeconds: step.duration?.value || 0,
              durationText: step.duration?.text || formatDurationLabel(step.duration?.value || 0),
              maneuver: step.maneuver,
              startLocation: {
                lat: typeof sLoc?.lat === 'function' ? sLoc.lat() : origin.lat,
                lng: typeof sLoc?.lng === 'function' ? sLoc.lng() : origin.lng,
              },
              endLocation: {
                lat: typeof eLoc?.lat === 'function' ? eLoc.lat() : destination.lat,
                lng: typeof eLoc?.lng === 'function' ? eLoc.lng() : destination.lng,
              },
            });
            for (const pt of step.path || []) {
              const latVal = typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat);
              const lngVal = typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng);
              if (Number.isFinite(latVal) && Number.isFinite(lngVal)) {
                path.push({ lat: latVal, lng: lngVal });
              }
            }
          }
        }

        if (path.length < 2 && Array.isArray(route.overview_path)) {
          for (const pt of route.overview_path) {
            const latVal = typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat);
            const lngVal = typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng);
            if (Number.isFinite(latVal) && Number.isFinite(lngVal)) {
              path.push({ lat: latVal, lng: lngVal });
            }
          }
        }

        if (path.length >= 2) {
          const result: NavigationRouteData = {
            provider: 'google',
            path,
            distanceKm: Number((totalMeters / 1000).toFixed(2)),
            durationMinutes: Math.max(1, Math.round(totalSeconds / 60)),
            distanceText: formatDistanceLabel(totalMeters),
            durationText: formatDurationLabel(totalSeconds),
            steps,
          };
          navigationCache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fall through to backend Google Directions proxy / OSRM
    }
  }

  // Tier 2: Backend Google Directions API proxy (/api/v1/maps/directions)
  if (typeof fetch !== 'undefined') {
    const cleanBase = (apiBaseUrl || '').replace(/\/+$/, '');
    if (cleanBase || (typeof window !== 'undefined' && window.location?.protocol?.startsWith('http'))) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 4500) : null;
      try {
        const res = await fetch(
          `${cleanBase}/api/v1/maps/directions?originLat=${origin.lat}&originLng=${origin.lng}&destLat=${destination.lat}&destLng=${destination.lng}`,
          controller ? { signal: controller.signal } : undefined
        );
        if (res.ok) {
          const data = (await res.json()) as Partial<NavigationRouteData>;
          if (
            data &&
            data.provider !== 'fallback' &&
            Array.isArray(data.path) &&
            data.path.length >= 2
          ) {
            const result: NavigationRouteData = {
              provider: data.provider || 'google',
              path: data.path,
              distanceKm: Number(data.distanceKm ?? 0),
              durationMinutes: Number(data.durationMinutes ?? 1),
              distanceText: data.distanceText || `${data.distanceKm ?? 0} km`,
              durationText: data.durationText || `${data.durationMinutes ?? 1} min`,
              steps: Array.isArray(data.steps) ? data.steps : [],
            };
            navigationCache.set(cacheKey, result);
            return result;
          }
        }
      } catch {
        // Fall through to public OSRM
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    // Tier 3: Public OSRM with turn-by-turn steps
    const osrmController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const osrmTimer = osrmController ? setTimeout(() => osrmController.abort(), 4000) : null;
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`;
      const response = await fetch(url, osrmController ? { signal: osrmController.signal } : undefined);
      if (response.ok) {
        const payload = (await response.json()) as {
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
                maneuver?: { type?: string; modifier?: string; location?: [number, number] };
              }>;
            }>;
          }>;
        };
        const route = payload.routes?.[0];
        const coords = route?.geometry?.coordinates;
        if (payload.code === 'Ok' && Array.isArray(coords) && coords.length >= 2) {
          const converted: LatLng[] = coords.map(([lng, lat]) => ({ lat, lng }));
          const totalMeters = Math.round(route?.distance || 0);
          const totalSeconds = Math.round(route?.duration || 60);
          const steps: NavigationStep[] = [];
          for (const leg of route?.legs || []) {
            for (const step of leg.steps || []) {
              const type = step.maneuver?.type || 'continue';
              const mod = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : '';
              const road = step.name ? ` onto ${step.name}` : '';
              const loc = step.maneuver?.location;
              const startLoc: LatLng = loc ? { lat: loc[1], lng: loc[0] } : origin;
              steps.push({
                instruction: `${type.charAt(0).toUpperCase() + type.slice(1)}${mod}${road}`.trim(),
                distanceMeters: Math.round(step.distance || 0),
                distanceText: formatDistanceLabel(step.distance || 0),
                durationSeconds: Math.round(step.duration || 0),
                durationText: formatDurationLabel(step.duration || 0),
                maneuver: step.maneuver?.modifier ? `${type}-${step.maneuver.modifier}` : type,
                startLocation: startLoc,
                endLocation: startLoc,
              });
            }
          }
          const result: NavigationRouteData = {
            provider: 'osrm',
            path: converted,
            distanceKm: Number((totalMeters / 1000).toFixed(2)),
            durationMinutes: Math.max(1, Math.round(totalSeconds / 60)),
            distanceText: formatDistanceLabel(totalMeters),
            durationText: formatDurationLabel(totalSeconds),
            steps,
          };
          navigationCache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fall through to non-cached offline fallback
    } finally {
      if (osrmTimer) clearTimeout(osrmTimer);
    }
  }

  // Tier 4: Offline fallback (NOT cached, so next network tick upgrades to real road geometry)
  const fallbackDistMeters = Math.max(100, Math.round(haversineMeters(origin, destination) * 1.32));
  const fallbackDurSeconds = Math.max(60, Math.round((fallbackDistMeters / 1000 / 25) * 3600));
  return {
    provider: 'fallback',
    path: buildFallbackRoutePath(origin, destination),
    distanceKm: Number((fallbackDistMeters / 1000).toFixed(2)),
    durationMinutes: Math.max(1, Math.round(fallbackDurSeconds / 60)),
    distanceText: formatDistanceLabel(fallbackDistMeters),
    durationText: formatDurationLabel(fallbackDurSeconds),
    steps: [
      {
        instruction: 'Head toward destination',
        distanceMeters: fallbackDistMeters,
        distanceText: formatDistanceLabel(fallbackDistMeters),
        durationSeconds: fallbackDurSeconds,
        durationText: formatDurationLabel(fallbackDurSeconds),
        maneuver: 'straight',
        startLocation: origin,
        endLocation: destination,
      },
    ],
  };
}

/** Fetches road-snapped polyline coordinates via Google Directions / OSRM with fallback. */
export async function fetchRoadRoute(
  origin: LatLng,
  destination: LatLng,
  apiBaseUrl = ''
): Promise<LatLng[]> {
  const nav = await fetchGoogleNavigationRoute(origin, destination, apiBaseUrl);
  return nav.path;
}

export type RiderMapStyleId = 'osm' | 'satellite' | 'dark' | 'street';

export const RIDER_MAP_STYLE_STORAGE_KEY = 'bayniks-rider-map-style';

export const RIDER_MAP_STYLE_OPTIONS: Array<{
  id: RiderMapStyleId;
  label: string;
  subtitle: string;
  swatchBg: string;
}> = [
  { id: 'osm', label: 'Standard', subtitle: 'Classic OSM', swatchBg: 'bg-[#F5F2EB]' },
  { id: 'satellite', label: 'Satellite', subtitle: 'Aerial imagery', swatchBg: 'bg-[#1E2923]' },
  { id: 'dark', label: 'Dark', subtitle: 'Night navigation', swatchBg: 'bg-[#18181B]' },
  { id: 'street', label: 'Street', subtitle: 'Clean light roads', swatchBg: 'bg-[#F2F3F5]' },
];

/** Light monochrome Google Maps style calibrated beneath Black & Atomic Orange overlays. */
export const BAYNIKS_GOOGLE_LIGHT_STYLE: Array<Record<string, unknown>> = [
  { elementType: 'geometry', stylers: [{ color: '#f4f4f5' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#52525b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#e4e4e7' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#e4e4e7' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d4d4d8' }] },
];

/** Night navigation Google Maps style. */
export const BAYNIKS_GOOGLE_DARK_STYLE: Array<Record<string, unknown>> = [
  { elementType: 'geometry', stylers: [{ color: '#18181b' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#a1a1aa' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#18181b' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#27272a' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3f3f46' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#09090b' }] },
];

export const OPENFREEMAP_POSITRON_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

/** Classic Standard OpenStreetMap raster style for MapLibre. */
export const OSM_STANDARD_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'osm-standard-tiles': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-standard-layer',
      type: 'raster',
      source: 'osm-standard-tiles',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

/** Dark navigation raster tiles via Carto Dark Matter for MapLibre. */
export const DARK_RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'carto-dark-tiles': {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
      ],
      tileSize: 256,
      attribution: '© CARTO © OpenStreetMap',
    },
  },
  layers: [
    {
      id: 'carto-dark-layer',
      type: 'raster',
      source: 'carto-dark-tiles',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

/** Satellite imagery style using Esri World Imagery raster tiles for MapLibre. */
export const ESRI_SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'esri-satellite': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: '© Esri, Maxar, Earthstar Geographics',
    },
  },
  layers: [
    {
      id: 'esri-satellite-layer',
      type: 'raster',
      source: 'esri-satellite',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

/** Resilient key-free OpenStreetMap raster style fallback for MapLibre if OpenFreeMap vector tiles fail. */
export const OSM_FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'osm-tiles': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-tiles-layer',
      type: 'raster',
      source: 'osm-tiles',
      minzoom: 0,
      maxzoom: 19,
      paint: {
        'raster-saturation': -0.85,
        'raster-brightness-min': 0.12,
        'raster-contrast': -0.1,
      },
    },
  ],
};

