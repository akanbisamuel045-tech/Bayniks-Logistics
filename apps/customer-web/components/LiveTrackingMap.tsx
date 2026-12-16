'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { StyleSpecification } from 'maplibre-gl';
import { APIProvider, Map as GoogleMap, useMap } from '@vis.gl/react-google-maps';
import { Crosshair } from 'lucide-react';
import {
  LatLng,
  NearbyBikeItem,
  decodeGooglePolyline,
  lerpLatLng,
  lerpBearingShortestArc,
  OrderStatus,
} from '@logistics/shared-types';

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

const OPENFREEMAP_POSITRON_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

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

/** Builds a geodesic GeoJSON polygon approximating a circle of `radiusKm` around `center`. */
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

function createBikeIconElement(isAssignedRider: boolean): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('data-testid', isAssignedRider ? 'assigned-rider-marker' : 'nearby-bike-marker');
  el.style.width = isAssignedRider ? '38px' : '30px';
  el.style.height = isAssignedRider ? '38px' : '30px';
  el.style.borderRadius = '9999px';
  el.style.background = isAssignedRider ? '#FF5722' : '#18181B';
  el.style.border = isAssignedRider ? '2.5px solid #ffffff' : '2px solid #FF5722';
  el.style.boxShadow = isAssignedRider
    ? '0 6px 16px rgba(255,87,34,0.4)'
    : '0 3px 10px rgba(24,24,27,0.28)';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';

  const strokeColor = isAssignedRider ? '#ffffff' : '#FF5722';
  el.innerHTML = `
    <svg width="${isAssignedRider ? 20 : 16}" height="${isAssignedRider ? 20 : 16}" viewBox="0 0 24 24" fill="none" stroke="${strokeColor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="18.5" cy="17.5" r="3.5"/>
      <circle cx="5.5" cy="17.5" r="3.5"/>
      <circle cx="15" cy="5" r="1"/>
      <path d="M12 17.5V14l-3-3 4-3 2 3h2"/>
    </svg>
  `;
  return el;
}

/**
 * Detects straight / linearly-interpolated polylines (like offline 5-point fallbacks)
 * so the map fetches true road-following OSRM driving geometry instead.
 */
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
            path: google.maps.SymbolPath.CIRCLE,
            scale: 6,
            fillColor: '#18181B',
            fillOpacity: 0.9,
            strokeColor: '#FF5722',
            strokeWeight: 2,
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
          path: google.maps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: '#18181B',
          fillOpacity: 1,
          strokeColor: '#FF5722',
          strokeWeight: 3,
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

export function LiveTrackingMap({
  pickup,
  stops,
  encodedPolyline,
  riderTelemetry,
  nearbyBikes = [],
  pickupEtaMinutes,
  deliveryEtaLabel,
  status,
  className = '',
}: LiveTrackingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const googleMapRef = useRef<google.maps.Map | null>(null);
  const pickupMarkerRef = useRef<maplibregl.Marker | null>(null);
  const dropoffMarkerRef = useRef<maplibregl.Marker | null>(null);
  const riderMarkerRef = useRef<maplibregl.Marker | null>(null);
  const nearbyMarkersRef = useRef<maplibregl.Marker[]>([]);
  const styleFallbackedRef = useRef(false);

  const [followRider, setFollowRider] = useState(false);
  const [roadRouteCoords, setRoadRouteCoords] = useState<LatLng[]>([]);
  const [webGlAvailable] = useState<boolean>(() => hasWebGLSupport());
  const [clientMounted, setClientMounted] = useState(false);
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);

  const googleMapsApiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();
  const useGoogleEngine = clientMounted && Boolean(googleMapsApiKey) && !googleAuthFailed;

  useEffect(() => {
    setClientMounted(true);
    const prevAuthFailure = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => {
      setGoogleAuthFailed(true);
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
    };
  }, []);

  // 1. Decode backend polyline if rich & road-following, else fall back to pickup -> stops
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

  const waypointKey = useMemo(() => {
    const pts = [pickup.location, ...stops.map((s) => s.dropoffLocation)];
    return pts.map((pt) => `${pt.lng.toFixed(5)},${pt.lat.toFixed(5)}`).join(';');
  }, [pickup.location.lat, pickup.location.lng, stops]);

  const hasTrueRoadPolyline = useMemo(
    () => baseRoutePoints.length >= 10 && !isNearlyStraightPolyline(baseRoutePoints),
    [baseRoutePoints]
  );

  // 2. Fetch real road geometry from OSRM whenever stored polyline is missing or straight
  useEffect(() => {
    if (hasTrueRoadPolyline) {
      setRoadRouteCoords(baseRoutePoints);
      return;
    }

    if (!waypointKey || !waypointKey.includes(';')) {
      setRoadRouteCoords(baseRoutePoints);
      return;
    }

    const controller = new AbortController();
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${waypointKey}?overview=full&geometries=geojson`,
      { signal: controller.signal }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const coords = data?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          setRoadRouteCoords(
            coords.map((c: [number, number]) => ({ lat: Number(c[1]), lng: Number(c[0]) }))
          );
        } else {
          setRoadRouteCoords(baseRoutePoints);
        }
      })
      .catch(() => {
        setRoadRouteCoords(baseRoutePoints);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waypointKey, hasTrueRoadPolyline]);

  const activeRoutePoints = roadRouteCoords.length >= 2 ? roadRouteCoords : baseRoutePoints;
  const activeRoutePointsRef = useRef<LatLng[]>(activeRoutePoints);
  activeRoutePointsRef.current = activeRoutePoints;

  // 3. Smooth 60fps interpolation refs for assigned rider marker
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

  // 4. Initialize real MapLibre GL JS street map fallback when Google Maps is inactive
  useEffect(() => {
    if (useGoogleEngine || !webGlAvailable || !containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OPENFREEMAP_POSITRON_STYLE_URL,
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
          id: 'delivery-route-line',
          type: 'line',
          source: 'delivery-route',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#18181B',
            'line-width': 4.5,
            'line-opacity': 0.92,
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

  // Helper to fit route + pickup + stops cleanly in view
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
        duration: 600,
      });
    } catch {
      // Ignore single-point fit failure
    }
  };

  // Update GeoJSON route/radius layers whenever route updates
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
      if (activeRoutePoints.length >= 10) {
        fitMapToBounds(map);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoutePoints]);

  // 5. Sync Pickup & Dropoff Markers with Image-2 Pill Badges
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

  // 6. Sync 5km Nearby Bikes Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    nearbyMarkersRef.current.forEach((m) => m.remove());
    nearbyMarkersRef.current = nearbyBikes.map((bike) =>
      new maplibregl.Marker({
        element: createBikeIconElement(false),
        anchor: 'center',
      })
        .setLngLat([bike.lng, bike.lat])
        .addTo(map)
    );
  }, [nearbyBikes]);

  // 7. Smooth 60fps RAF loop for live assigned rider marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !riderTelemetry) {
      riderMarkerRef.current?.remove();
      riderMarkerRef.current = null;
      return;
    }

    if (!riderMarkerRef.current) {
      riderMarkerRef.current = new maplibregl.Marker({
        element: createBikeIconElement(true),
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

  return (
    <div
      data-testid="live-tracking-map"
      data-map-engine={useGoogleEngine ? 'google' : 'maplibre'}
      className={`relative w-full h-full bg-[#EEF2F5] overflow-hidden select-none ${className}`}
    >
      {useGoogleEngine ? (
        <div data-testid="live-tracking-google-canvas" className="w-full h-full">
          <APIProvider apiKey={googleMapsApiKey} onError={() => setGoogleAuthFailed(true)}>
            <GoogleMap
              defaultCenter={pickup.location}
              defaultZoom={13}
              gestureHandling="greedy"
              disableDefaultUI={true}
              styles={TRACKING_GOOGLE_LIGHT_STYLE as any}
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

      {/* Nearby 5km Bikes Pill (bottom-left) */}
      <div
        data-testid="nearby-bikes-badge"
        className="absolute bottom-4 left-4 z-20 px-3 py-1.5 rounded-full bg-[#18181B]/95 backdrop-blur-md border border-zinc-800 shadow-sm text-[11px] font-semibold text-white flex items-center gap-1.5"
      >
        <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
        <span>
          {nearbyBikes.length > 0
            ? `${nearbyBikes.length} bike${nearbyBikes.length === 1 ? '' : 's'} within 5km`
            : '5km radius around pickup'}
        </span>
      </div>

      {/* Bottom-Right Circular GPS Recenter Button */}
      <button
        type="button"
        onClick={() => {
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
        }}
        aria-label="Recenter map"
        className={`absolute bottom-4 right-4 z-20 w-11 h-11 rounded-full shadow-md border flex items-center justify-center transition active:scale-95 cursor-pointer ${
          followRider
            ? 'bg-[#18181B] text-[#FF5722] border-[#18181B]'
            : 'bg-white text-zinc-900 border-zinc-200 hover:bg-zinc-50'
        }`}
      >
        <Crosshair className="w-5 h-5" />
      </button>
    </div>
  );
}
