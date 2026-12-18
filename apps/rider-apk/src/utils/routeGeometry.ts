import type { StyleSpecification } from 'maplibre-gl';

export interface LatLng {
  lat: number;
  lng: number;
}

const routeCache = new Map<string, LatLng[]>();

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

/** Fetches road-snapped polyline coordinates via public OSRM API with timeout and cache. */
export async function fetchRoadRoute(origin: LatLng, destination: LatLng): Promise<LatLng[]> {
  const cacheKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached) return cached;

  if (typeof fetch === 'undefined') {
    return buildFallbackRoutePath(origin, destination);
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!response.ok) {
      throw new Error(`OSRM HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      code?: string;
      routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
    };

    const coords = payload.routes?.[0]?.geometry?.coordinates;
    if (payload.code === 'Ok' && Array.isArray(coords) && coords.length >= 2) {
      const converted: LatLng[] = coords.map(([lng, lat]) => ({ lat, lng }));
      routeCache.set(cacheKey, converted);
      return converted;
    }
  } catch {
    // Graceful corridor fallback when offline or headless
  } finally {
    if (timer) clearTimeout(timer);
  }

  const fallback = buildFallbackRoutePath(origin, destination);
  routeCache.set(cacheKey, fallback);
  return fallback;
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

