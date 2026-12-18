'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { StyleSpecification } from 'maplibre-gl';
import { APIProvider, Map as GoogleMap, useMap } from '@vis.gl/react-google-maps';
import {
  Check,
  Crosshair,
  Layers,
  Maximize2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import {
  LatLng,
  NearbyBikeItem,
  decodeGooglePolyline,
  lerpLatLng,
  lerpBearingShortestArc,
  OrderStatus,
  haversineDistanceMeters,
} from '@logistics/shared-types';
import { buildTopDownBikeDataUrl, buildTopDownBikeSvg } from '../lib/bikeMarkerIcon';
import { resolveApiOrigin } from '../lib/runtime';

export type TrackingMapStyleId = 'osm' | 'satellite' | 'dark' | 'street';

export interface LiveTelemetryPoint {
  lat: number;
  lng: number;
  bearing: number;
  speed: number;
  accuracy?: number;
  timestamp?: number;
}

export interface LiveTrackingMapProps {
  pickup: {
    address: string;
    landmark?: string;
    location: LatLng;
  };
  stops: Array<{
    sequenceNumber: number;
    dropoffAddress: string;
    dropoffLandmark?: string;
    dropoffLocation: LatLng;
    recipientName?: string;
    status: string;
  }>;
  encodedPolyline?: string;
  riderTelemetry?: LiveTelemetryPoint | null;
  nearbyBikes?: NearbyBikeItem[];
  pickupEtaMinutes?: number | null;
  deliveryEtaLabel?: string | null;
  status: OrderStatus;
  className?: string;
  onSimulateClick?: () => void;
  isSimulating?: boolean;
}

const TRACKING_MAP_STYLE_STORAGE_KEY = 'bayniks-tracking-map-style';
const OPENFREEMAP_POSITRON_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

const MAP_STYLE_OPTIONS: Array<{
  id: TrackingMapStyleId;
  label: string;
  subtitle: string;
  swatchBg: string;
}> = [
  { id: 'osm', label: 'Standard', subtitle: 'Classic OSM', swatchBg: 'bg-[#F5F2EB]' },
  { id: 'satellite', label: 'Satellite', subtitle: 'Aerial imagery', swatchBg: 'bg-[#1E2923]' },
  { id: 'dark', label: 'Dark', subtitle: 'Night navigation', swatchBg: 'bg-[#18181B]' },
  { id: 'street', label: 'Street', subtitle: 'Clean light roads', swatchBg: 'bg-[#F2F3F5]' },
];

const OSM_STANDARD_STYLE: StyleSpecification = {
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

const SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'esri-world-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: 'Tiles © Esri',
    },
  },
  layers: [
    {
      id: 'esri-world-imagery-layer',
      type: 'raster',
      source: 'esri-world-imagery',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

const DARK_RASTER_STYLE: StyleSpecification = {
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

const OSM_FALLBACK_STYLE: StyleSpecification = {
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
        'raster-saturation': -0.25,
        'raster-brightness-min': 0.06,
      },
    },
  ],
};

function hasWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function buildRadiusPolygon(center: LatLng, radiusKm: number, steps = 64): number[][] {
  const coords: number[][] = [];
  const earthRadiusKm = 6371;
  const latRad = (center.lat * Math.PI) / 180;
  const lngRad = (center.lng * Math.PI) / 180;
  const angularDist = radiusKm / earthRadiusKm;

  for (let i = 0; i <= steps; i++) {
    const bearing = (2 * Math.PI * i) / steps;
    const sinLat =
      Math.sin(latRad) * Math.cos(angularDist) +
      Math.cos(latRad) * Math.sin(angularDist) * Math.cos(bearing);
    const destLat = Math.asin(sinLat);
    const destLng =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDist) * Math.cos(latRad),
        Math.cos(angularDist) - Math.sin(latRad) * sinLat
      );
    coords.push([(destLng * 180) / Math.PI, (destLat * 180) / Math.PI]);
  }
  return coords;
}

function createPickupPinElement(etaLabel?: string | null): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.pointerEvents = 'none';

  wrap.innerHTML = `
    <div style="display:flex;align-items:center;gap:6px;transform:translateY(-8px);">
      <div style="width:22px;height:22px;border-radius:9999px;background:#ffffff;border:3px solid #FF5722;box-shadow:0 4px 10px rgba(0,0,0,0.18);display:flex;align-items:center;justify-content:center;">
        <div style="width:8px;height:8px;border-radius:9999px;background:#FF5722;"></div>
      </div>
      <div style="background:#FF5722;color:#ffffff;padding:4px 9px;border-radius:10px;box-shadow:0 6px 14px rgba(255,87,34,0.32);font-family:system-ui,-apple-system,sans-serif;line-height:1.1;">
        <div style="font-size:10px;font-weight:700;opacity:0.92;">Pickup</div>
        ${etaLabel ? `<div style="font-size:12px;font-weight:800;">${etaLabel}</div>` : ''}
      </div>
    </div>
  `;
  return wrap;
}

function createDeliveryPinElement(etaLabel?: string | null): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.alignItems = 'center';
  wrap.style.gap = '6px';
  wrap.style.pointerEvents = 'none';

  wrap.innerHTML = `
    <div style="background:#18181B;color:#ffffff;padding:4px 9px;border-radius:10px;box-shadow:0 6px 14px rgba(0,0,0,0.26);font-family:system-ui,-apple-system,sans-serif;line-height:1.1;">
      <div style="font-size:10px;font-weight:700;opacity:0.8;">Delivery</div>
      ${etaLabel ? `<div style="font-size:12px;font-weight:800;">${etaLabel}</div>` : ''}
    </div>
    <div style="width:22px;height:22px;border-radius:9999px;background:#ffffff;border:3px solid #18181B;box-shadow:0 4px 10px rgba(0,0,0,0.2);display:flex;align-items:center;justify-content:center;">
      <div style="width:8px;height:8px;border-radius:9999px;background:#18181B;"></div>
    </div>
  `;
  return wrap;
}

function createBikeIconElement(isAssignedRider: boolean, bearing = 0): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('data-testid', isAssignedRider ? 'assigned-rider-marker' : 'nearby-bike-marker');
  const size = isAssignedRider ? 36 : 30;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.filter = isAssignedRider
    ? 'drop-shadow(0 4px 10px rgba(255,87,34,0.42))'
    : 'drop-shadow(0 2px 6px rgba(24,24,27,0.28))';

  el.innerHTML = buildTopDownBikeSvg({
    bodyColor: '#18181B',
    accentColor: '#FF5722',
    bearing,
    size,
    haloColor: isAssignedRider ? '#FF5722' : undefined,
  });
  return el;
}

function isNearlyStraightPolyline(points: LatLng[]): boolean {
  if (points.length < 10) return true;
  const start = points[0]!;
  const end = points[points.length - 1]!;
  const dx = end.lng - start.lng;
  const dy = end.lat - start.lat;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return true;
  const len = Math.sqrt(lenSq);

  let maxDev = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const pt = points[i]!;
    const dev = Math.abs(dy * pt.lng - dx * pt.lat + end.lng * start.lat - end.lat * start.lng) / len;
    if (dev > maxDev) maxDev = dev;
  }
  return maxDev < 0.00015;
}

async function fetchTrackingRoadRoute(
  origin: LatLng,
  destination: LatLng,
  waypoints: LatLng[] = [],
  signal?: AbortSignal
): Promise<LatLng[] | null> {
  // 1. Client Google Maps JS DirectionsService if loaded
  const gMaps = typeof window !== 'undefined' ? (window as any).google?.maps : undefined;
  if (gMaps?.DirectionsService) {
    try {
      const res = await Promise.race<any>([
        new Promise((resolve, reject) => {
          const svc = new gMaps.DirectionsService();
          svc.route(
            {
              origin,
              destination,
              waypoints: waypoints.map((w) => ({ location: w, stopover: true })),
              travelMode: gMaps.TravelMode?.DRIVING ?? 'DRIVING',
            },
            (result: any, status: string) => {
              if (status === 'OK' && result?.routes?.[0]) resolve(result);
              else reject(new Error(status));
            }
          );
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500)),
      ]);
      const pts: LatLng[] = [];
      for (const leg of res?.routes?.[0]?.legs || []) {
        for (const step of leg.steps || []) {
          for (const pt of step.path || []) {
            const lat = typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat);
            const lng = typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng);
            if (Number.isFinite(lat) && Number.isFinite(lng)) pts.push({ lat, lng });
          }
        }
      }
      if (pts.length >= 2) return pts;
    } catch {
      // Fall through to backend directions endpoint
    }
  }

  // 2. Backend Google Directions API proxy (works on Standard Classic OSM too)
  try {
    const apiOrigin = resolveApiOrigin().replace(/\/+$/, '');
    const wpParam =
      waypoints.length > 0
        ? `&waypoints=${encodeURIComponent(waypoints.map((w) => `${w.lat},${w.lng}`).join('|'))}`
        : '';
    const res = await fetch(
      `${apiOrigin}/api/v1/maps/directions?originLat=${origin.lat}&originLng=${origin.lng}&destLat=${destination.lat}&destLng=${destination.lng}${wpParam}`,
      { signal }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.provider !== 'fallback' && Array.isArray(data?.path) && data.path.length >= 2) {
        return data.path;
      }
    }
  } catch {
    // Fall through to OSRM
  }

  // 3. Public OSRM fallback
  try {
    const all = [origin, ...waypoints, destination];
    const waypointKey = all.map((pt) => `${pt.lng.toFixed(5)},${pt.lat.toFixed(5)}`).join(';');
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${waypointKey}?overview=full&geometries=geojson`,
      { signal }
    );
    if (res.ok) {
      const data = await res.json();
      const coords = data?.routes?.[0]?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        return coords.map((c: [number, number]) => ({ lat: Number(c[1]), lng: Number(c[0]) }));
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

const TRACKING_GOOGLE_LIGHT_STYLE: Array<Record<string, unknown>> = [
  { elementType: 'geometry', stylers: [{ color: '#f4f4f5' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#52525b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#e4e4e7' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#e4e4e7' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d4d4d8' }] },
];

const TRACKING_GOOGLE_DARK_STYLE: Array<Record<string, unknown>> = [
  { elementType: 'geometry', stylers: [{ color: '#18181b' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#a1a1aa' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#18181b' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#27272a' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3f3f46' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#09090b' }] },
];

const GoogleTrackingOverlays: React.FC<{
  pickupLocation: LatLng;
  stops: LiveTrackingMapProps['stops'];
  routePoints: LatLng[];
  nearbyBikes: NearbyBikeItem[];
  riderTelemetry?: LiveTelemetryPoint | null;
  followRider: boolean;
  googleMapRef: React.MutableRefObject<google.maps.Map | null>;
}> = ({
  pickupLocation,
  stops,
  routePoints,
  nearbyBikes,
  riderTelemetry,
  followRider,
  googleMapRef,
}) => {
  const map = useMap();

  useEffect(() => {
    googleMapRef.current = map;
    return () => {
      if (googleMapRef.current === map) {
        googleMapRef.current = null;
      }
    };
  }, [map, googleMapRef]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    const markers: google.maps.Marker[] = [];

    const radiusCircle = new google.maps.Circle({
      map,
      center: pickupLocation,
      radius: 5000,
      fillColor: '#FF5722',
      fillOpacity: 0.06,
      strokeColor: '#FF5722',
      strokeWeight: 1.5,
      strokeOpacity: 0.5,
    });

    markers.push(
      new google.maps.Marker({
        map,
        position: pickupLocation,
        title: 'Pickup',
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#18181B',
          fillOpacity: 1,
          strokeColor: '#FFFFFF',
          strokeWeight: 2.5,
        },
      })
    );

    const activeStop = stops.find((s) => s.status !== 'delivered') || stops[stops.length - 1];
    if (activeStop) {
      markers.push(
        new google.maps.Marker({
          map,
          position: activeStop.dropoffLocation,
          title: 'Dropoff',
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#FF5722',
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 2.5,
          },
        })
      );
    }

    nearbyBikes.forEach((bike) => {
      markers.push(
        new google.maps.Marker({
          map,
          position: { lat: bike.lat, lng: bike.lng },
          title: 'Nearby Courier',
          icon: {
            url: buildTopDownBikeDataUrl({
              bodyColor: '#18181B',
              accentColor: '#FF5722',
              bearing: (bike as any).bearing ?? 0,
              size: 30,
            }),
            scaledSize: new google.maps.Size(30, 30),
            anchor: new google.maps.Point(15, 15),
          },
        })
      );
    });

    let riderMarker: google.maps.Marker | null = null;
    if (riderTelemetry) {
      riderMarker = new google.maps.Marker({
        map,
        position: { lat: riderTelemetry.lat, lng: riderTelemetry.lng },
        title: 'Assigned Courier',
        icon: {
          url: buildTopDownBikeDataUrl({
            bodyColor: '#18181B',
            accentColor: '#FF5722',
            bearing: riderTelemetry.bearing ?? 0,
            size: 38,
            haloColor: '#FF5722',
          }),
          scaledSize: new google.maps.Size(38, 38),
          anchor: new google.maps.Point(19, 19),
        },
      });
    }

    let casingLine: google.maps.Polyline | null = null;
    let routeLine: google.maps.Polyline | null = null;
    if (routePoints.length >= 2) {
      casingLine = new google.maps.Polyline({
        map,
        path: routePoints,
        strokeColor: '#18181B',
        strokeWeight: 7,
        strokeOpacity: 0.9,
      });
      routeLine = new google.maps.Polyline({
        map,
        path: routePoints,
        strokeColor: '#FF5722',
        strokeWeight: 3.5,
        strokeOpacity: 1,
      });
    }

    if (followRider && riderTelemetry) {
      map.panTo({ lat: riderTelemetry.lat, lng: riderTelemetry.lng });
      map.setZoom(15);
    } else if (routePoints.length >= 2) {
      const bounds = new google.maps.LatLngBounds();
      routePoints.forEach((pt) => bounds.extend(pt));
      if (riderTelemetry) bounds.extend({ lat: riderTelemetry.lat, lng: riderTelemetry.lng });
      map.fitBounds(bounds, 56);
    }

    return () => {
      radiusCircle.setMap(null);
      markers.forEach((m) => m.setMap(null));
      riderMarker?.setMap(null);
      casingLine?.setMap(null);
      routeLine?.setMap(null);
    };
  }, [map, pickupLocation, stops, routePoints, nearbyBikes, riderTelemetry, followRider]);

  return null;
};

interface TrackingMapViewportProps extends LiveTrackingMapProps {
  mapStyle: TrackingMapStyleId;
  onChangeMapStyle: (styleId: TrackingMapStyleId) => void;
  activeRoutePoints: LatLng[];
  isFullScreen?: boolean;
  onOpenFullScreen?: () => void;
  onCloseFullScreen?: () => void;
}

const TrackingMapViewport: React.FC<TrackingMapViewportProps> = ({
  pickup,
  stops,
  riderTelemetry,
  nearbyBikes = [],
  pickupEtaMinutes,
  deliveryEtaLabel,
  status,
  mapStyle,
  onChangeMapStyle,
  activeRoutePoints,
  isFullScreen = false,
  onOpenFullScreen,
  onCloseFullScreen,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const googleMapRef = useRef<google.maps.Map | null>(null);
  const pickupMarkerRef = useRef<maplibregl.Marker | null>(null);
  const dropoffMarkerRef = useRef<maplibregl.Marker | null>(null);
  const riderMarkerRef = useRef<maplibregl.Marker | null>(null);
  const nearbyMarkersRef = useRef<maplibregl.Marker[]>([]);
  const styleFallbackedRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const [followRider, setFollowRider] = useState(false);
  const [isStyleMenuOpen, setIsStyleMenuOpen] = useState(false);
  const [webGlAvailable] = useState<boolean>(() => hasWebGLSupport());
  const [clientMounted, setClientMounted] = useState(false);
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);

  const googleMapsApiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();
  // Classic OSM ('osm') uses real OpenStreetMap tiles; other styles use Google Maps when configured
  const useGoogleEngine =
    clientMounted &&
    mapStyle !== 'osm' &&
    Boolean(googleMapsApiKey) &&
    !googleAuthFailed;

  useEffect(() => {
    setClientMounted(true);
    const prevAuthFailure = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => {
      setGoogleAuthFailed(true);
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
    };
  }, []);

  const activeRoutePointsRef = useRef<LatLng[]>(activeRoutePoints);
  activeRoutePointsRef.current = activeRoutePoints;

  const currentRenderPosRef = useRef<LatLng>(
    riderTelemetry ? { lat: riderTelemetry.lat, lng: riderTelemetry.lng } : pickup.location
  );
  const currentRenderBearingRef = useRef<number>(riderTelemetry?.bearing ?? 0);
  const prevTelemetryRef = useRef<{ pos: LatLng; bearing: number }>({
    pos: currentRenderPosRef.current,
    bearing: currentRenderBearingRef.current,
  });
  const nextTelemetryRef = useRef<{ pos: LatLng; bearing: number }>({
    pos: currentRenderPosRef.current,
    bearing: currentRenderBearingRef.current,
  });
  const animStartRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);

  useEffect(() => {
    if (!riderTelemetry) return;
    prevTelemetryRef.current = {
      pos: currentRenderPosRef.current,
      bearing: currentRenderBearingRef.current,
    };
    nextTelemetryRef.current = {
      pos: { lat: riderTelemetry.lat, lng: riderTelemetry.lng },
      bearing: riderTelemetry.bearing,
    };
    animStartRef.current = performance.now();
  }, [riderTelemetry?.lat, riderTelemetry?.lng, riderTelemetry?.bearing]);

  const resolveMapLibreStyle = (styleId: TrackingMapStyleId): string | StyleSpecification => {
    if (styleId === 'osm') return OSM_STANDARD_STYLE;
    if (styleId === 'satellite') return SATELLITE_STYLE;
    if (styleId === 'dark') return DARK_RASTER_STYLE;
    return OPENFREEMAP_POSITRON_STYLE_URL;
  };

  const fitMapToBounds = (mapInstance?: maplibregl.Map | null) => {
    const map = mapInstance || mapRef.current;
    if (!map) return;

    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([pickup.location.lng, pickup.location.lat]);
    stops.forEach((s) => bounds.extend([s.dropoffLocation.lng, s.dropoffLocation.lat]));
    activeRoutePoints.forEach((pt) => bounds.extend([pt.lng, pt.lat]));
    nearbyBikes.slice(0, 6).forEach((b) => bounds.extend([b.lng, b.lat]));
    if (riderTelemetry) {
      bounds.extend([riderTelemetry.lng, riderTelemetry.lat]);
    }

    try {
      map.fitBounds(bounds, {
        padding: { top: 88, right: 56, bottom: 56, left: 56 },
        maxZoom: 14.5,
        duration: 550,
      });
    } catch {
      // Ignore single-point fit failure
    }
  };

  // Initialize MapLibre when active
  useEffect(() => {
    if (useGoogleEngine || !webGlAvailable || !containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: resolveMapLibreStyle(mapStyle),
      center: [pickup.location.lng, pickup.location.lat],
      zoom: 13.2,
      attributionControl: false,
    });
    mapRef.current = map;

    map.on('error', () => {
      if (!styleFallbackedRef.current) {
        styleFallbackedRef.current = true;
        try {
          map.setStyle(OSM_FALLBACK_STYLE);
        } catch {
          // Ignore
        }
      }
    });

    const syncLayers = () => {
      if (!map.isStyleLoaded()) return;

      const radiusRing = buildRadiusPolygon(pickup.location, 5);
      const radiusGeoJson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [radiusRing],
            },
          },
        ],
      };

      const pts = activeRoutePointsRef.current;
      const routeGeoJson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features:
          pts.length >= 2
            ? [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: {
                    type: 'LineString',
                    coordinates: pts.map((pt) => [pt.lng, pt.lat]),
                  },
                },
              ]
            : [],
      };

      const radiusSrc = map.getSource('pickup-radius-5km') as maplibregl.GeoJSONSource | undefined;
      if (radiusSrc) {
        radiusSrc.setData(radiusGeoJson);
      } else {
        map.addSource('pickup-radius-5km', { type: 'geojson', data: radiusGeoJson });
        map.addLayer({
          id: 'pickup-radius-5km-fill',
          type: 'fill',
          source: 'pickup-radius-5km',
          paint: {
            'fill-color': '#FF5722',
            'fill-opacity': 0.05,
          },
        });
        map.addLayer({
          id: 'pickup-radius-5km-line',
          type: 'line',
          source: 'pickup-radius-5km',
          paint: {
            'line-color': '#FF5722',
            'line-width': 1.5,
            'line-opacity': 0.35,
            'line-dasharray': [4, 3],
          },
        });
      }

      const routeSrc = map.getSource('delivery-route') as maplibregl.GeoJSONSource | undefined;
      if (routeSrc) {
        routeSrc.setData(routeGeoJson);
      } else {
        map.addSource('delivery-route', { type: 'geojson', data: routeGeoJson });
        map.addLayer({
          id: 'delivery-route-casing',
          type: 'line',
          source: 'delivery-route',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#18181B',
            'line-width': 7,
            'line-opacity': 0.9,
          },
        });
        map.addLayer({
          id: 'delivery-route-line',
          type: 'line',
          source: 'delivery-route',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#FF5722',
            'line-width': 3.5,
            'line-opacity': 1,
          },
        });
      }
    };

    map.on('styledata', syncLayers);
    map.on('load', () => {
      syncLayers();
      fitMapToBounds(map);
    });

    return () => {
      pickupMarkerRef.current?.remove();
      dropoffMarkerRef.current?.remove();
      riderMarkerRef.current?.remove();
      nearbyMarkersRef.current.forEach((m) => m.remove());
      nearbyMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webGlAvailable, useGoogleEngine]);

  // Apply MapLibre style changes live
  useEffect(() => {
    const map = mapRef.current;
    if (!map || useGoogleEngine) return;
    styleFallbackedRef.current = false;
    map.setStyle(resolveMapLibreStyle(mapStyle));
  }, [mapStyle, useGoogleEngine]);

  // Update GeoJSON route layer whenever route updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const routeSrc = map.getSource('delivery-route') as maplibregl.GeoJSONSource | undefined;
    if (routeSrc) {
      routeSrc.setData({
        type: 'FeatureCollection',
        features:
          activeRoutePoints.length >= 2
            ? [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: {
                    type: 'LineString',
                    coordinates: activeRoutePoints.map((pt) => [pt.lng, pt.lat]),
                  },
                },
              ]
            : [],
      });
      if (activeRoutePoints.length >= 10 && !followRider) {
        fitMapToBounds(map);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoutePoints]);

  // Sync Pickup & Dropoff Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    pickupMarkerRef.current?.remove();
    const pickupEta =
      typeof pickupEtaMinutes === 'number' && pickupEtaMinutes > 0
        ? `${pickupEtaMinutes} min`
        : null;
    pickupMarkerRef.current = new maplibregl.Marker({
      element: createPickupPinElement(pickupEta),
      anchor: 'left',
    })
      .setLngLat([pickup.location.lng, pickup.location.lat])
      .addTo(map);

    dropoffMarkerRef.current?.remove();
    const activeStop =
      stops.find((s) => s.status !== 'delivered') || stops[stops.length - 1];
    if (activeStop) {
      dropoffMarkerRef.current = new maplibregl.Marker({
        element: createDeliveryPinElement(deliveryEtaLabel),
        anchor: 'right',
      })
        .setLngLat([activeStop.dropoffLocation.lng, activeStop.dropoffLocation.lat])
        .addTo(map);
    }

    fitMapToBounds(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickup.location.lat, pickup.location.lng, stops, pickupEtaMinutes, deliveryEtaLabel]);

  // Sync Nearby Bikes Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    nearbyMarkersRef.current.forEach((m) => m.remove());
    nearbyMarkersRef.current = nearbyBikes.map((bike) =>
      new maplibregl.Marker({
        element: createBikeIconElement(false, (bike as any).bearing ?? 0),
        anchor: 'center',
      })
        .setLngLat([bike.lng, bike.lat])
        .addTo(map)
    );
  }, [nearbyBikes]);

  // Smooth 60fps RAF loop for live assigned rider marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !riderTelemetry) {
      riderMarkerRef.current?.remove();
      riderMarkerRef.current = null;
      return;
    }

    if (!riderMarkerRef.current) {
      riderMarkerRef.current = new maplibregl.Marker({
        element: createBikeIconElement(true, riderTelemetry.bearing ?? 0),
        anchor: 'center',
      })
        .setLngLat([riderTelemetry.lng, riderTelemetry.lat])
        .addTo(map);
    }

    let animId: number;
    const frame = (now: number) => {
      const progress = Math.min(1, (now - animStartRef.current) / 5000);
      currentRenderPosRef.current = lerpLatLng(
        prevTelemetryRef.current.pos,
        nextTelemetryRef.current.pos,
        progress
      );
      currentRenderBearingRef.current = lerpBearingShortestArc(
        prevTelemetryRef.current.bearing,
        nextTelemetryRef.current.bearing,
        progress
      );

      riderMarkerRef.current?.setLngLat([
        currentRenderPosRef.current.lng,
        currentRenderPosRef.current.lat,
      ]);

      if (followRider && mapRef.current) {
        mapRef.current.setCenter([
          currentRenderPosRef.current.lng,
          currentRenderPosRef.current.lat,
        ]);
      }

      if (progress < 1) {
        animId = requestAnimationFrame(frame);
      }
    };
    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [riderTelemetry, followRider]);

  const handleZoom = (delta: number) => {
    if (googleMapRef.current) {
      const currentZoom = googleMapRef.current.getZoom() ?? 13;
      googleMapRef.current.setZoom(currentZoom + delta);
    }
    if (mapRef.current) {
      if (delta > 0) mapRef.current.zoomIn({ duration: 250 });
      else mapRef.current.zoomOut({ duration: 250 });
    }
  };

  const handleRecenter = () => {
    if (riderTelemetry) {
      const nextFollow = !followRider;
      setFollowRider(nextFollow);
      if (!nextFollow) {
        fitMapToBounds();
      } else {
        if (googleMapRef.current) {
          googleMapRef.current.panTo({ lat: riderTelemetry.lat, lng: riderTelemetry.lng });
          googleMapRef.current.setZoom(15);
        }
        if (mapRef.current) {
          mapRef.current.flyTo({
            center: [riderTelemetry.lng, riderTelemetry.lat],
            zoom: 15,
            duration: 500,
          });
        }
      }
    } else {
      fitMapToBounds();
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isFullScreen || !onOpenFullScreen) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    const start = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (!start) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (dist < 6) {
      onOpenFullScreen();
    }
  };

  return (
    <div
      data-testid={isFullScreen ? 'live-tracking-fullscreen-canvas' : 'live-tracking-map'}
      data-map-engine={useGoogleEngine ? 'google' : 'maplibre'}
      data-map-style={mapStyle}
      onPointerDown={handleCanvasPointerDown}
      onPointerUp={handleCanvasPointerUp}
      className={`relative w-full h-full bg-[#EEF2F5] overflow-hidden select-none ${
        !isFullScreen && onOpenFullScreen ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {useGoogleEngine ? (
        <div data-testid="live-tracking-google-canvas" className="w-full h-full">
          <APIProvider apiKey={googleMapsApiKey} onError={() => setGoogleAuthFailed(true)}>
            <GoogleMap
              defaultCenter={pickup.location}
              defaultZoom={13}
              gestureHandling="greedy"
              disableDefaultUI={true}
              mapTypeId={mapStyle === 'satellite' ? 'hybrid' : 'roadmap'}
              styles={
                mapStyle === 'satellite'
                  ? undefined
                  : mapStyle === 'dark'
                  ? (TRACKING_GOOGLE_DARK_STYLE as any)
                  : (TRACKING_GOOGLE_LIGHT_STYLE as any)
              }
              className="w-full h-full"
            >
              <GoogleTrackingOverlays
                pickupLocation={pickup.location}
                stops={stops}
                routePoints={activeRoutePoints}
                nearbyBikes={nearbyBikes}
                riderTelemetry={riderTelemetry}
                followRider={followRider}
                googleMapRef={googleMapRef}
              />
            </GoogleMap>
          </APIProvider>
        </div>
      ) : webGlAvailable ? (
        <div ref={containerRef} className="w-full h-full" />
      ) : (
        <div
          data-testid="live-tracking-map-fallback"
          onClick={() => !isFullScreen && onOpenFullScreen?.()}
          className="w-full h-full flex flex-col items-center justify-center bg-[#EEF2F5] text-slate-600 text-xs font-mono p-4 text-center"
        >
          <span>
            Map Ready • Pickup ({pickup.location.lat.toFixed(4)}, {pickup.location.lng.toFixed(4)})
          </span>
          <span className="mt-1 text-[11px] text-[#FF5722] font-semibold">
            {nearbyBikes.length} bike{nearbyBikes.length === 1 ? '' : 's'} within 5km • Status: {status}
          </span>
        </div>
      )}

      {/* Top-Right Controls: Map Style Switcher & Full-Screen Expand / Close */}
      <div className="absolute top-3.5 right-3.5 z-20 flex items-center gap-2">
        <button
          type="button"
          data-testid="tracking-map-style-btn"
          aria-label="Map style options"
          onClick={(e) => {
            e.stopPropagation();
            setIsStyleMenuOpen((o) => !o);
          }}
          className="h-10 px-3 rounded-full bg-white/95 backdrop-blur-md border border-zinc-200 shadow-md text-zinc-900 text-[11px] font-bold flex items-center gap-1.5 hover:bg-zinc-50 cursor-pointer"
        >
          <Layers className="w-4 h-4 text-[#FF5722]" />
          <span>{MAP_STYLE_OPTIONS.find((m) => m.id === mapStyle)?.label || 'Standard'}</span>
        </button>

        {!isFullScreen && onOpenFullScreen && (
          <button
            type="button"
            data-testid="tracking-map-expand-btn"
            aria-label="Open full map view"
            onClick={(e) => {
              e.stopPropagation();
              onOpenFullScreen();
            }}
            className="w-10 h-10 rounded-full bg-[#18181B] text-white border border-zinc-800 shadow-md flex items-center justify-center hover:bg-zinc-800 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4 text-[#FF5722]" />
          </button>
        )}

        {isFullScreen && onCloseFullScreen && (
          <button
            type="button"
            aria-label="Close full map"
            onClick={(e) => {
              e.stopPropagation();
              onCloseFullScreen();
            }}
            className="w-10 h-10 rounded-full bg-[#18181B] text-white border border-zinc-800 shadow-md flex items-center justify-center hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* MAP STYLE Popover Menu */}
      {isStyleMenuOpen && (
        <div
          data-testid="tracking-map-style-menu"
          onClick={(e) => e.stopPropagation()}
          className="absolute top-16 right-3.5 z-30 w-60 rounded-2xl bg-white/95 backdrop-blur-md border border-zinc-200 shadow-2xl p-3 space-y-2"
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
              MAP STYLE
            </span>
            <span className="text-[11px] font-bold text-[#FF5722]">
              {MAP_STYLE_OPTIONS.find((m) => m.id === mapStyle)?.label}
            </span>
          </div>
          <div className="space-y-1.5">
            {MAP_STYLE_OPTIONS.map((opt) => {
              const selected = mapStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`tracking-map-style-option-${opt.id}`}
                  onClick={() => {
                    onChangeMapStyle(opt.id);
                    setIsStyleMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                    selected
                      ? 'bg-orange-50/70 border-[#FF5722] text-zinc-900'
                      : 'bg-white border-zinc-100 text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg border border-zinc-200 shrink-0 ${opt.swatchBg}`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight">{opt.label}</div>
                      <div className="text-[10px] text-zinc-500 truncate">{opt.subtitle}</div>
                    </div>
                  </div>
                  {selected && <Check className="w-4 h-4 text-[#FF5722] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Nearby 5km Bikes / Live Tracking Pill (bottom-left) */}
      <div
        data-testid="nearby-bikes-badge"
        className="absolute bottom-4 left-4 z-20 px-3 py-1.5 rounded-full bg-[#18181B]/95 backdrop-blur-md border border-zinc-800 shadow-sm text-[11px] font-semibold text-white flex items-center gap-1.5"
      >
        <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
        <span>
          {riderTelemetry
            ? 'Live Rider GPS • Tap map to expand'
            : nearbyBikes.length > 0
            ? `${nearbyBikes.length} bike${nearbyBikes.length === 1 ? '' : 's'} within 5km`
            : '5km radius around pickup'}
        </span>
      </div>

      {/* Bottom-Right Zoom & GPS Recenter Controls */}
      <div className="absolute bottom-4 right-4 z-20 flex flex-col items-center gap-2">
        {isFullScreen && (
          <div className="flex flex-col rounded-2xl overflow-hidden border border-zinc-200 shadow-md bg-white">
            <button
              type="button"
              aria-label="Zoom in"
              onClick={(e) => {
                e.stopPropagation();
                handleZoom(1);
              }}
              className="w-10 h-10 flex items-center justify-center text-zinc-900 hover:bg-zinc-50 border-b border-zinc-200 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={(e) => {
                e.stopPropagation();
                handleZoom(-1);
              }}
              className="w-10 h-10 flex items-center justify-center text-zinc-900 hover:bg-zinc-50 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleRecenter();
          }}
          aria-label="Recenter map"
          className={`w-11 h-11 rounded-full shadow-md border flex items-center justify-center transition active:scale-95 cursor-pointer ${
            followRider
              ? 'bg-[#18181B] text-[#FF5722] border-[#18181B]'
              : 'bg-white text-zinc-900 border-zinc-200 hover:bg-zinc-50'
          }`}
        >
          <Crosshair className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

export function LiveTrackingMap(props: LiveTrackingMapProps) {
  const { pickup, stops, encodedPolyline, riderTelemetry, status } = props;

  const [mapStyle, setMapStyle] = useState<TrackingMapStyleId>(() => {
    if (typeof window === 'undefined') return 'osm';
    try {
      const saved = localStorage.getItem(TRACKING_MAP_STYLE_STORAGE_KEY);
      if (saved === 'osm' || saved === 'satellite' || saved === 'dark' || saved === 'street') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'osm';
  });

  const [isFullScreen, setIsFullScreen] = useState(false);
  const [roadRouteCoords, setRoadRouteCoords] = useState<LatLng[]>([]);
  const lastRoutedOriginRef = useRef<LatLng | null>(null);
  const lastRoutedTargetKeyRef = useRef<string>('');
  const lastRoutedAtRef = useRef<number>(0);

  const handleStyleChange = (styleId: TrackingMapStyleId) => {
    setMapStyle(styleId);
    try {
      localStorage.setItem(TRACKING_MAP_STYLE_STORAGE_KEY, styleId);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (!isFullScreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullScreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullScreen]);

  const baseRoutePoints = useMemo(() => {
    if (encodedPolyline && encodedPolyline.trim().length > 0) {
      try {
        const pts = decodeGooglePolyline(encodedPolyline);
        if (pts.length > 0) return pts;
      } catch {
        // Fallback below
      }
    }
    return [pickup.location, ...stops.map((s) => s.dropoffLocation)];
  }, [encodedPolyline, pickup.location, stops]);

  const activeStop = useMemo(
    () => stops.find((s) => s.status !== 'delivered') || stops[stops.length - 1],
    [stops]
  );

  // Determine live route origin/destination/waypoints based on rider position & order phase
  const liveRouteEndpoints = useMemo(() => {
    const dest = activeStop?.dropoffLocation || pickup.location;
    if (riderTelemetry && (status === 'in_transit' || status === 'arrived_dropoff')) {
      return {
        origin: { lat: riderTelemetry.lat, lng: riderTelemetry.lng },
        destination: dest,
        waypoints: [] as LatLng[],
      };
    }
    if (riderTelemetry && (status === 'rider_assigned' || status === 'arrived_pickup')) {
      return {
        origin: { lat: riderTelemetry.lat, lng: riderTelemetry.lng },
        destination: dest,
        waypoints: [pickup.location],
      };
    }
    return {
      origin: pickup.location,
      destination: dest,
      waypoints: stops
        .slice(0, -1)
        .filter((s) => s.status !== 'delivered')
        .map((s) => s.dropoffLocation),
    };
  }, [riderTelemetry, status, pickup.location, activeStop, stops]);

  const hasTrueBasePolyline = useMemo(
    () =>
      !riderTelemetry &&
      baseRoutePoints.length >= 10 &&
      !isNearlyStraightPolyline(baseRoutePoints),
    [riderTelemetry, baseRoutePoints]
  );

  // Fetch true Google Maps / OSRM road route and keep previous road route sticky across live ticks
  useEffect(() => {
    if (hasTrueBasePolyline) {
      setRoadRouteCoords(baseRoutePoints);
      return;
    }

    const targetKey = `${liveRouteEndpoints.destination.lat.toFixed(4)},${liveRouteEndpoints.destination.lng.toFixed(4)}|${status}`;
    const targetChanged = targetKey !== lastRoutedTargetKeyRef.current;

    if (!targetChanged && lastRoutedOriginRef.current && roadRouteCoords.length >= 10) {
      const movedMeters = haversineDistanceMeters(
        lastRoutedOriginRef.current,
        liveRouteEndpoints.origin
      );
      const elapsed = Date.now() - lastRoutedAtRef.current;
      if (movedMeters < 60 || elapsed < 10000) {
        return;
      }
    }

    lastRoutedTargetKeyRef.current = targetKey;
    lastRoutedOriginRef.current = liveRouteEndpoints.origin;
    lastRoutedAtRef.current = Date.now();

    const controller = new AbortController();
    fetchTrackingRoadRoute(
      liveRouteEndpoints.origin,
      liveRouteEndpoints.destination,
      liveRouteEndpoints.waypoints,
      controller.signal
    ).then((pts) => {
      if (!controller.signal.aborted && pts && pts.length >= 2) {
        setRoadRouteCoords(pts);
      }
    });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hasTrueBasePolyline,
    liveRouteEndpoints.origin.lat,
    liveRouteEndpoints.origin.lng,
    liveRouteEndpoints.destination.lat,
    liveRouteEndpoints.destination.lng,
    status,
  ]);

  const activeRoutePoints = roadRouteCoords.length >= 2 ? roadRouteCoords : baseRoutePoints;

  return (
    <>
      <TrackingMapViewport
        {...props}
        mapStyle={mapStyle}
        onChangeMapStyle={handleStyleChange}
        activeRoutePoints={activeRoutePoints}
        isFullScreen={false}
        onOpenFullScreen={() => setIsFullScreen(true)}
      />

      {isFullScreen && (
        <div
          data-testid="tracking-full-map-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Full screen live delivery map"
          className="fixed inset-0 z-50 bg-white flex flex-col"
        >
          <div className="px-4 py-3 bg-[#18181B] text-white flex items-center justify-between border-b border-zinc-800 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5722] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase tracking-wider truncate">
                  Live Delivery Map
                </div>
                <div className="text-[11px] text-zinc-400 truncate">
                  {pickup.address} → {activeStop?.dropoffAddress || 'Destination'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsFullScreen(false)}
              className="px-3 py-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white cursor-pointer shrink-0"
            >
              Done
            </button>
          </div>

          <div className="flex-1 relative">
            <TrackingMapViewport
              {...props}
              className="h-full"
              mapStyle={mapStyle}
              onChangeMapStyle={handleStyleChange}
              activeRoutePoints={activeRoutePoints}
              isFullScreen={true}
              onCloseFullScreen={() => setIsFullScreen(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}
