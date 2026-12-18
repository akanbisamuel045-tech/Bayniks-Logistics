'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { StyleSpecification } from 'maplibre-gl';
import { APIProvider, Map as GoogleMap, useMap } from '@vis.gl/react-google-maps';
import { Crosshair, MapPin, Layers, Map as MapIcon, Globe, Moon, Compass, Check } from 'lucide-react';
import { LatLng } from '@logistics/shared-types';
import {
  reverseGeocodeCoordinates,
  ResolvedPinAddress,
  DEFAULT_LAGOS_COORDS,
  isWithinNigeriaBounds,
  loadSavedPickupPin,
  saveCustomerPickupPin,
} from '../lib/locationSearch';
import { buildTopDownBikeDataUrl, buildTopDownBikeSvg } from '../lib/bikeMarkerIcon';
import { isUnitTestEnv, isFetchMocked } from '../lib/runtime';

export type CustomerMapStyleId = 'osm' | 'satellite' | 'dark' | 'street';

export interface MobileCustomerMapProps {
  center?: LatLng;
  onLocationChange?: (coords: LatLng) => void;
  onResolvedPinChange?: (pin: ResolvedPinAddress) => void;
  onRequestPickupSearch?: () => void;
  initialMapStyle?: CustomerMapStyleId;
  onMapStyleChange?: (styleId: CustomerMapStyleId) => void;
  isAdjustingPin?: boolean;
  onConfirmAdjustedPin?: (coords: LatLng) => void;
  onCancelAdjustPin?: () => void;
  className?: string;
}

const DEFAULT_IKEJA_CENTER: LatLng = { lat: 6.5933, lng: 3.3421 };
const MAP_STYLE_STORAGE_KEY = 'bayniks-mobile-map-style';

const OPENFREEMAP_POSITRON_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const OPENFREEMAP_DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

const OSM_LIGHT_FALLBACK_STYLE: StyleSpecification = {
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
        'raster-saturation': -0.55,
        'raster-brightness-min': 0.14,
        'raster-contrast': -0.05,
      },
    },
  ],
};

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

const MAP_STYLE_OPTIONS: Array<{
  id: CustomerMapStyleId;
  label: string;
  subtitle: string;
  swatchBg: string;
}> = [
  { id: 'osm', label: 'Standard', subtitle: 'Classic OSM', swatchBg: 'bg-[#F5F2EB]' },
  { id: 'satellite', label: 'Satellite', subtitle: 'Aerial imagery', swatchBg: 'bg-[#1E2923]' },
  { id: 'dark', label: 'Dark', subtitle: 'Night navigation', swatchBg: 'bg-[#18181B]' },
  { id: 'street', label: 'Street', subtitle: 'Clean light roads', swatchBg: 'bg-[#F2F3F5]' },
];

function rewriteShieldFilterNode(node: any): any {
  if (!Array.isArray(node)) return node;
  if (
    (node[0] === '<=' || node[0] === '<') &&
    Array.isArray(node[1]) &&
    node[1][0] === 'get' &&
    node[1][1] === 'ref_length' &&
    typeof node[2] === 'number'
  ) {
    return [
      'all',
      ['has', 'ref_length'],
      [node[0], ['to-number', ['get', 'ref_length'], 99], node[2]],
    ];
  }
  return node.map(rewriteShieldFilterNode);
}

/**
 * Normalizes OpenFreeMap shield layer filters (`ref_length`) so features missing
 * `ref_length` do not emit MapLibre console warnings ("Expected value to be of type number").
 */
export function sanitizeOpenFreeMapStyle<T extends Record<string, any>>(styleJson: T): T {
  if (!styleJson || !Array.isArray((styleJson as any).layers)) return styleJson;
  return {
    ...styleJson,
    layers: (styleJson as any).layers.map((layer: any) =>
      layer && layer.filter ? { ...layer, filter: rewriteShieldFilterNode(layer.filter) } : layer
    ),
  };
}

const sanitizedStyleCache = new Map<string, Promise<StyleSpecification>>();

async function resolveMapStyleInput(
  styleOrUrl: string | StyleSpecification,
  fallbackStyle: string | StyleSpecification
): Promise<string | StyleSpecification> {
  if (typeof styleOrUrl !== 'string') return styleOrUrl;
  let pending = sanitizedStyleCache.get(styleOrUrl);
  if (!pending) {
    pending = (async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(styleOrUrl, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        return sanitizeOpenFreeMapStyle(json) as StyleSpecification;
      } finally {
        clearTimeout(timeoutId);
      }
    })();
    sanitizedStyleCache.set(styleOrUrl, pending);
  }
  try {
    return await pending;
  } catch {
    sanitizedStyleCache.delete(styleOrUrl);
    return fallbackStyle;
  }
}

function resolvePrimaryStyle(styleId: CustomerMapStyleId): string | StyleSpecification {
  switch (styleId) {
    case 'satellite':
      return SATELLITE_STYLE;
    case 'dark':
      return DARK_RASTER_STYLE;
    case 'osm':
      return OSM_STANDARD_STYLE;
    case 'street':
    default:
      return OPENFREEMAP_POSITRON_STYLE_URL;
  }
}

function resolveFallbackStyle(styleId: CustomerMapStyleId): string | StyleSpecification {
  switch (styleId) {
    case 'satellite':
      return SATELLITE_STYLE;
    case 'dark':
      return OPENFREEMAP_DARK_STYLE_URL;
    case 'osm':
      return OSM_STANDARD_STYLE;
    case 'street':
    default:
      return OSM_LIGHT_FALLBACK_STYLE;
  }
}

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

function createCustomerBeaconElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.innerHTML = `
    <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(255,87,34,0.22);"></span>
      <span style="width:16px;height:16px;border-radius:9999px;background:#FF5722;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:block;position:relative;z-index:2;"></span>
    </div>
  `;
  return el;
}

const GOOGLE_LIGHT_STYLE: Array<Record<string, unknown>> = [
  { elementType: 'geometry', stylers: [{ color: '#f4f4f5' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#52525b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#e4e4e7' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#e4e4e7' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d4d4d8' }] },
];

const GOOGLE_DARK_STYLE: Array<Record<string, unknown>> = [
  { elementType: 'geometry', stylers: [{ color: '#18181b' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#a1a1aa' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#18181b' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#27272a' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3f3f46' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#09090b' }] },
];

interface HomeNearbyBike {
  id: string;
  lat: number;
  lng: number;
  bearing?: number;
}

const GoogleCustomerMapOverlay: React.FC<{
  userCoords: LatLng;
  nearbyBikes: HomeNearbyBike[];
  isAdjustingPin: boolean;
  googleMapRef: React.MutableRefObject<google.maps.Map | null>;
  onPinDragIdle: (coords: LatLng) => void;
}> = ({ userCoords, nearbyBikes, isAdjustingPin, googleMapRef, onPinDragIdle }) => {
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

    if (!isAdjustingPin) {
      markers.push(
        new google.maps.Marker({
          map,
          position: userCoords,
          title: 'Pickup Location',
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: '#FF5722',
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 3,
          },
        })
      );
    }

    nearbyBikes.forEach((bike) => {
      markers.push(
        new google.maps.Marker({
          map,
          position: { lat: bike.lat, lng: bike.lng },
          title: 'Available Bayniks Courier',
          icon: {
            url: buildTopDownBikeDataUrl({
              bodyColor: '#18181B',
              accentColor: '#FF5722',
              bearing: bike.bearing ?? 0,
              size: 30,
            }),
            scaledSize: new google.maps.Size(30, 30),
            anchor: new google.maps.Point(15, 15),
          },
        })
      );
    });

    return () => {
      markers.forEach((m) => m.setMap(null));
    };
  }, [map, userCoords.lat, userCoords.lng, isAdjustingPin, nearbyBikes]);

  useEffect(() => {
    if (!map || !isAdjustingPin || typeof google === 'undefined' || !google.maps) return;
    const listener = map.addListener('idle', () => {
      const c = map.getCenter();
      if (!c) return;
      onPinDragIdle({ lat: c.lat(), lng: c.lng() });
    });
    return () => {
      listener.remove();
    };
  }, [map, isAdjustingPin, onPinDragIdle]);

  return null;
};

export function MobileCustomerMap({
  center = DEFAULT_IKEJA_CENTER,
  onLocationChange,
  onResolvedPinChange,
  onRequestPickupSearch,
  initialMapStyle = 'osm',
  onMapStyleChange,
  isAdjustingPin = false,
  onConfirmAdjustedPin,
  onCancelAdjustPin,
  className = '',
}: MobileCustomerMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const googleMapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const bikeMarkersRef = useRef<maplibregl.Marker[]>([]);
  const [nearbyBikes, setNearbyBikes] = useState<HomeNearbyBike[]>([]);
  const isAdjustingPinRef = useRef<boolean>(isAdjustingPin);
  const hasSavedPinRef = useRef<boolean>(false);
  const [userCoords, setUserCoords] = useState<LatLng>(
    isWithinNigeriaBounds(center) ? center : DEFAULT_LAGOS_COORDS
  );
  const [resolvedPinLabel, setResolvedPinLabel] = useState<string | null>(null);
  const [outsideNigeriaNotice, setOutsideNigeriaNotice] = useState<string | null>(null);
  const [coarseLocationNotice, setCoarseLocationNotice] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [webglSupported, setWebglSupported] = useState<boolean>(false);
  const [clientMounted, setClientMounted] = useState<boolean>(false);
  const [googleAuthFailed, setGoogleAuthFailed] = useState<boolean>(false);
  const [mapStyle, setMapStyle] = useState<CustomerMapStyleId>(initialMapStyle);

  const googleMapsApiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();
  const useGoogleEngine = clientMounted && Boolean(googleMapsApiKey) && !googleAuthFailed;

  const panActiveMap = (coords: LatLng, zoomLevel = 15.4) => {
    if (googleMapRef.current) {
      googleMapRef.current.panTo(coords);
      googleMapRef.current.setZoom(Math.round(zoomLevel));
    }
    mapRef.current?.flyTo({
      center: [coords.lng, coords.lat],
      zoom: zoomLevel,
      duration: 500,
    });
  };
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
  const activeStyleRef = useRef<CustomerMapStyleId>(initialMapStyle);
  const onLocationChangeRef = useRef(onLocationChange);
  const onResolvedPinChangeRef = useRef(onResolvedPinChange);

  useEffect(() => {
    isAdjustingPinRef.current = isAdjustingPin;
  }, [isAdjustingPin]);

  useEffect(() => {
    onLocationChangeRef.current = onLocationChange;
    onResolvedPinChangeRef.current = onResolvedPinChange;
  }, [onLocationChange, onResolvedPinChange]);

  // Sync map marker/view if parent center prop updates from Search Pickup
  useEffect(() => {
    if (!center || !isWithinNigeriaBounds(center)) return;
    setUserCoords((prev) => {
      if (
        Math.abs(prev.lat - center.lat) < 1e-5 &&
        Math.abs(prev.lng - center.lng) < 1e-5
      ) {
        return prev;
      }
      return center;
    });
    const saved = loadSavedPickupPin();
    if (
      saved &&
      Math.abs(saved.location.lat - center.lat) < 0.0005 &&
      Math.abs(saved.location.lng - center.lng) < 0.0005
    ) {
      hasSavedPinRef.current = true;
      setResolvedPinLabel(saved.address);
      setCoarseLocationNotice(null);
    }
  }, [center?.lat, center?.lng]);

  const applyExactPinpoint = async (coords: LatLng, shouldPersist = true) => {
    if (!isWithinNigeriaBounds(coords)) {
      const safeFallback = isWithinNigeriaBounds(center) ? center : DEFAULT_LAGOS_COORDS;
      setUserCoords(safeFallback);
      setOutsideNigeriaNotice('IP GPS detected outside Nigeria; centered on Lagos.');
      onLocationChangeRef.current?.(safeFallback);
      const resolved = await reverseGeocodeCoordinates(safeFallback);
      setResolvedPinLabel(resolved.address);
      onResolvedPinChangeRef.current?.(resolved);
      return;
    }

    setOutsideNigeriaNotice(null);
    if (shouldPersist) {
      setCoarseLocationNotice(null);
      hasSavedPinRef.current = true;
    }
    setUserCoords(coords);
    onLocationChangeRef.current?.(coords);
    const resolved = await reverseGeocodeCoordinates(coords);
    setResolvedPinLabel(resolved.address);
    if (shouldPersist) {
      saveCustomerPickupPin(resolved);
    }
    onResolvedPinChangeRef.current?.(resolved);
  };

  // Detect WebGL, Google Maps readiness, saved map preference, and saved user pickup pin after mount (keeps SSR markup deterministic)
  useEffect(() => {
    setClientMounted(true);
    setWebglSupported(hasWebGLSupport());
    const prevAuthFailure = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => {
      setGoogleAuthFailed(true);
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
    };
    try {
      const savedStyle = window.localStorage?.getItem(MAP_STYLE_STORAGE_KEY) as CustomerMapStyleId | null;
      if (savedStyle && ['street', 'satellite', 'dark', 'osm'].includes(savedStyle)) {
        setMapStyle(savedStyle);
        activeStyleRef.current = savedStyle;
      }
    } catch {
      // Ignore storage access restriction
    }

    const savedPin = loadSavedPickupPin();
    if (savedPin) {
      hasSavedPinRef.current = true;
      setUserCoords(savedPin.location);
      setResolvedPinLabel(savedPin.address);
      setCoarseLocationNotice(null);
      onLocationChangeRef.current?.(savedPin.location);
      onResolvedPinChangeRef.current?.(savedPin);
    }
  }, []);

  // Attempt high-accuracy geolocation on mount, protecting saved pins from coarse desktop IP guesses
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const accuracy = typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : 9999;
        const next: LatLng = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };

        // Never overwrite a user-confirmed pickup pin with a coarse IP/cell-tower location (>250m)
        if (hasSavedPinRef.current && accuracy > 250) {
          return;
        }

        if (accuracy > 1500) {
          const approxKm = Math.max(1, Math.round(accuracy / 1000));
          setCoarseLocationNotice(
            `Approximate browser location (~${approxKm} km off). Search your exact pickup or adjust pin.`
          );
          if (hasSavedPinRef.current) return;
        } else {
          setCoarseLocationNotice(null);
        }

        void applyExactPinpoint(next, accuracy <= 250);
      },
      () => {
        // Keep Lagos/saved default silently when permission denied in browser/headless tests
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, []);

  // Initialize MapLibre vector map fallback when WebGL is available and Google Maps is inactive
  useEffect(() => {
    if (useGoogleEngine || !webglSupported || !mapContainerRef.current) return;

    maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');

    let isDisposed = false;
    let activeMap: maplibregl.Map | null = null;
    let activeMarker: maplibregl.Marker | null = null;

    const initMap = async () => {
      const styleId = activeStyleRef.current;
      const resolvedStyle = await resolveMapStyleInput(
        resolvePrimaryStyle(styleId),
        resolveFallbackStyle(styleId)
      );
      if (isDisposed || !mapContainerRef.current) return;

      let styleSwitchedToFallback = false;
      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: resolvedStyle,
        // Strict [lng, lat] GeoJSON ordering for MapLibre
        center: [userCoords.lng, userCoords.lat],
        zoom: 15.2,
        attributionControl: false,
      });

      map.on('error', () => {
        if (!styleSwitchedToFallback) {
          styleSwitchedToFallback = true;
          try {
            map.setStyle(resolveFallbackStyle(activeStyleRef.current));
          } catch {
            // Ignore transient style error
          }
        }
      });

      const marker = new maplibregl.Marker({
        element: createCustomerBeaconElement(),
        anchor: 'center',
        draggable: true,
      })
        .setLngLat([userCoords.lng, userCoords.lat])
        .addTo(map);

      marker.on('dragend', () => {
        const lngLat = marker.getLngLat();
        void applyExactPinpoint({ lat: lngLat.lat, lng: lngLat.lng });
      });

      map.on('click', (e) => {
        void applyExactPinpoint({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      });

      map.on('moveend', () => {
        if (!isAdjustingPinRef.current) return;
        const c = map.getCenter();
        void applyExactPinpoint({ lat: c.lat, lng: c.lng });
      });

      activeMap = map;
      activeMarker = marker;
      mapRef.current = map;
      markerRef.current = marker;
    };

    void initMap();

    return () => {
      isDisposed = true;
      activeMarker?.remove();
      activeMap?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Run once for lifecycle cleanup; subsequent coord changes animate smoothly via flyTo below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglSupported, useGoogleEngine]);

  // Keep marker synced when userCoords updates
  useEffect(() => {
    if (googleMapRef.current) {
      googleMapRef.current.panTo(userCoords);
    }
    if (markerRef.current) {
      markerRef.current.setLngLat([userCoords.lng, userCoords.lat]);
    }
    if (mapRef.current) {
      mapRef.current.easeTo({
        center: [userCoords.lng, userCoords.lat],
        duration: 450,
      });
    }
  }, [userCoords]);

  // Fetch anonymized nearby available bikes within 5km to render top-down bike icons on Customer Home Map
  useEffect(() => {
    if (isUnitTestEnv() && !isFetchMocked()) return;
    let active = true;
    const loadNearby = async () => {
      try {
        const res = await fetch(
          `/api/v1/maps/nearby-bikes?lat=${userCoords.lat}&lng=${userCoords.lng}&radiusKm=5`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data?.bikes)) {
          setNearbyBikes(data.bikes);
        }
      } catch {
        // Non-fatal
      }
    };
    void loadNearby();
    const timer = setInterval(loadNearby, 20000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [userCoords.lat, userCoords.lng]);

  // Sync MapLibre nearby top-down bike markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || useGoogleEngine) return;
    bikeMarkersRef.current.forEach((m) => m.remove());
    bikeMarkersRef.current = nearbyBikes.map((bike) => {
      const el = document.createElement('div');
      el.setAttribute('data-testid', 'home-nearby-bike-marker');
      el.style.width = '28px';
      el.style.height = '28px';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.innerHTML = buildTopDownBikeSvg({
        bodyColor: '#18181B',
        accentColor: '#FF5722',
        bearing: bike.bearing ?? 0,
        size: 28,
      });
      return new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([bike.lng, bike.lat])
        .addTo(map);
    });
    return () => {
      bikeMarkersRef.current.forEach((m) => m.remove());
      bikeMarkersRef.current = [];
    };
  }, [nearbyBikes, useGoogleEngine]);

  const handleRecenter = () => {
    setIsLocating(true);
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const finishFix = (pos: GeolocationPosition) => {
        const accuracy = typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : 9999;
        const raw: LatLng = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        if (accuracy > 1500) {
          const approxKm = Math.max(1, Math.round(accuracy / 1000));
          setCoarseLocationNotice(
            `Approximate browser location (~${approxKm} km off). Search your exact pickup or adjust pin.`
          );
          if (hasSavedPinRef.current) {
            panActiveMap(userCoords, 15.6);
            setIsLocating(false);
            return;
          }
        } else {
          setCoarseLocationNotice(null);
        }

        const safeTarget = isWithinNigeriaBounds(raw)
          ? raw
          : isWithinNigeriaBounds(userCoords)
          ? userCoords
          : DEFAULT_LAGOS_COORDS;
        void applyExactPinpoint(raw, true);
        panActiveMap(safeTarget, 15.6);
        setIsLocating(false);
      };

      if (typeof navigator.geolocation.watchPosition === 'function') {
        let bestPos: GeolocationPosition | null = null;
        let settled = false;
        const watchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (
              !bestPos ||
              (typeof pos.coords.accuracy === 'number' &&
                pos.coords.accuracy < (bestPos.coords.accuracy || 999999))
            ) {
              bestPos = pos;
            }
            if ((pos.coords.accuracy || 9999) <= 100 && !settled) {
              settled = true;
              navigator.geolocation.clearWatch?.(watchId);
              clearTimeout(watchTimeout);
              finishFix(bestPos);
            }
          },
          () => {
            if (!settled) {
              settled = true;
              navigator.geolocation.clearWatch?.(watchId);
              clearTimeout(watchTimeout);
              if (bestPos) {
                finishFix(bestPos);
              } else {
                panActiveMap(userCoords, 15.4);
                setIsLocating(false);
              }
            }
          },
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
        );
        const watchTimeout = setTimeout(() => {
          if (settled) return;
          settled = true;
          navigator.geolocation.clearWatch?.(watchId);
          if (bestPos) {
            finishFix(bestPos);
          } else {
            setIsLocating(false);
          }
        }, 4000);
      } else {
        navigator.geolocation.getCurrentPosition(
          finishFix,
          () => {
            panActiveMap(userCoords, 15.4);
            setIsLocating(false);
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
        );
      }
    } else {
      panActiveMap(userCoords, 15.4);
      setIsLocating(false);
    }
  };

  const handleSelectMapStyle = (nextStyle: CustomerMapStyleId) => {
    setMapStyle(nextStyle);
    activeStyleRef.current = nextStyle;
    setIsSwitcherOpen(false);
    onMapStyleChange?.(nextStyle);
    try {
      window.localStorage?.setItem(MAP_STYLE_STORAGE_KEY, nextStyle);
    } catch {
      // Ignore storage write error
    }
    if (mapRef.current) {
      void resolveMapStyleInput(
        resolvePrimaryStyle(nextStyle),
        resolveFallbackStyle(nextStyle)
      ).then((resolved) => {
        if (!mapRef.current || activeStyleRef.current !== nextStyle) return;
        try {
          mapRef.current.setStyle(resolved);
        } catch {
          // Fallback gently if primary vector style fails
          try {
            mapRef.current.setStyle(resolveFallbackStyle(nextStyle));
          } catch {
            // Ignore transient error
          }
        }
      });
    }
  };

  const fallbackPalette =
    mapStyle === 'satellite'
      ? {
          bg: '#1E2923',
          block: '#2B3A32',
          park: '#21402D',
          roadMain: '#94A3B8',
          roadArterial: '#CBD5E1',
          labelStrong: '#FFFFFF',
          labelMuted: '#CBD5E1',
        }
      : mapStyle === 'dark'
      ? {
          bg: '#18181B',
          block: '#27272A',
          park: '#1E2923',
          roadMain: '#3F3F46',
          roadArterial: '#52525B',
          labelStrong: '#FAFAFA',
          labelMuted: '#A1A1AA',
        }
      : mapStyle === 'osm'
      ? {
          bg: '#F5F2EB',
          block: '#E7E3D8',
          park: '#CBE6B8',
          roadMain: '#FFFFFF',
          roadArterial: '#FDE68A',
          labelStrong: '#18181B',
          labelMuted: '#52525B',
        }
      : {
          bg: '#F2F3F5',
          block: '#E6E8EC',
          park: '#DCECDD',
          roadMain: '#FFFFFF',
          roadArterial: '#D9DCE2',
          labelStrong: '#18181B',
          labelMuted: '#71717A',
        };

  const activeStyleOption =
    MAP_STYLE_OPTIONS.find((opt) => opt.id === mapStyle) || MAP_STYLE_OPTIONS[0]!;

  return (
    <div
      data-map-style={mapStyle}
      data-map-engine={useGoogleEngine ? 'google' : 'maplibre'}
      className={`relative w-full h-full bg-[#F3F4F6] overflow-hidden select-none ${className}`}
    >
      {useGoogleEngine ? (
        <div data-testid="mobile-google-map-canvas" className="w-full h-full">
          <APIProvider apiKey={googleMapsApiKey} onError={() => setGoogleAuthFailed(true)}>
            <GoogleMap
              defaultCenter={userCoords}
              defaultZoom={15}
              gestureHandling="greedy"
              disableDefaultUI={true}
              mapTypeId={mapStyle === 'satellite' ? 'hybrid' : 'roadmap'}
              styles={
                mapStyle === 'satellite' || mapStyle === 'osm'
                  ? undefined
                  : mapStyle === 'dark'
                  ? (GOOGLE_DARK_STYLE as any)
                  : (GOOGLE_LIGHT_STYLE as any)
              }
              className="w-full h-full"
            >
              <GoogleCustomerMapOverlay
                userCoords={userCoords}
                nearbyBikes={nearbyBikes}
                isAdjustingPin={isAdjustingPin}
                googleMapRef={googleMapRef}
                onPinDragIdle={(coords) => {
                  if (isWithinNigeriaBounds(coords)) {
                    void applyExactPinpoint(coords, false);
                  }
                }}
              />
            </GoogleMap>
          </APIProvider>
        </div>
      ) : webglSupported ? (
        <div
          ref={mapContainerRef}
          data-testid="mobile-live-map-canvas"
          className="w-full h-full"
        />
      ) : (
        /* Crisp Lagos Street / Satellite / Dark / Standard Fallback when WebGL is disabled (JSDOM / software headless) */
        <div
          data-testid="mobile-fallback-map"
          className="relative w-full h-full"
          style={{ backgroundColor: fallbackPalette.bg }}
        >
          <svg
            viewBox="0 0 412 680"
            className="w-full h-full object-cover"
            aria-label={`Lagos Computer Village ${activeStyleOption.label.toLowerCase()} map`}
          >
            {/* Subtle city blocks */}
            <rect width="412" height="680" fill={fallbackPalette.bg} />
            <rect x="24" y="420" width="96" height="84" rx="8" fill={fallbackPalette.block} />
            <rect x="285" y="120" width="94" height="110" rx="8" fill={fallbackPalette.block} />
            <rect x="315" y="385" width="76" height="65" rx="8" fill={fallbackPalette.park} />

            {/* Major Arterials */}
            <path d="M 60 0 L 175 680" stroke={fallbackPalette.roadMain} strokeWidth="14" fill="none" />
            <path d="M 0 140 L 412 105" stroke={fallbackPalette.roadMain} strokeWidth="16" fill="none" />
            <path d="M 0 385 L 412 280" stroke={fallbackPalette.roadArterial} strokeWidth="20" fill="none" />
            <path d="M 245 0 L 340 680" stroke={fallbackPalette.roadMain} strokeWidth="12" fill="none" />
            <path d="M 110 210 L 315 190" stroke={fallbackPalette.roadMain} strokeWidth="8" fill="none" />
            <path d="M 140 535 L 412 495" stroke={fallbackPalette.roadMain} strokeWidth="10" fill="none" />

            {/* District Labels */}
            <text x="58" y="136" fill={fallbackPalette.labelMuted} fontSize="11" fontWeight="600" fontFamily="var(--font-plus-jakarta), 'Plus Jakarta Sans', sans-serif">
              Ikeja Local Govt
            </text>
            <text x="245" y="114" fill={fallbackPalette.labelStrong} fontSize="12" fontWeight="700" fontFamily="var(--font-plus-jakarta), 'Plus Jakarta Sans', sans-serif">
              Obafemi Awolowo Wy
            </text>
            <text x="215" y="160" fill={fallbackPalette.labelStrong} fontSize="12" fontWeight="700" fontFamily="var(--font-plus-jakarta), 'Plus Jakarta Sans', sans-serif">
              Computer Village
            </text>
            <text x="150" y="265" fill={fallbackPalette.labelMuted} fontSize="11" fontWeight="600" fontFamily="var(--font-plus-jakarta), 'Plus Jakarta Sans', sans-serif">
              Jara Shopping Mall
            </text>
            <text x="155" y="318" fill={fallbackPalette.labelMuted} fontSize="11" fontWeight="600" fontFamily="var(--font-plus-jakarta), 'Plus Jakarta Sans', sans-serif">
              Ikeja Train Station
            </text>
            <text x="165" y="545" fill={fallbackPalette.labelMuted} fontSize="11" fontWeight="500" fontFamily="var(--font-plus-jakarta), 'Plus Jakarta Sans', sans-serif">
              Osita Okeke Drive
            </text>
          </svg>

          {/* Centered Pulsing Black + Atomic Orange User Beacon */}
          <div className="absolute top-[22%] right-[16%] -translate-x-1/2 -translate-y-1/2 pointer-events-none">
            <div className="relative w-14 h-14 flex items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-[#FF5722]/20 animate-ping" />
              <span className="w-4 h-4 rounded-full bg-[#FF5722] border-[3px] border-white shadow-md relative z-10" />
            </div>
          </div>
        </div>
      )}

      {/* Notice when desktop/VPN IP geolocation resolves outside Nigeria (e.g. Cape Town) */}
      {outsideNigeriaNotice && (
        <div
          role="status"
          data-testid="outside-nigeria-gps-notice"
          className="absolute top-3.5 left-3.5 right-3.5 max-w-xs z-20 rounded-xl bg-[#18181B]/90 text-white px-3 py-1.5 text-[11px] font-medium shadow-md"
        >
          {outsideNigeriaNotice}
        </div>
      )}

      {/* Coarse IP/tower location accuracy warning + 1-tap Set pickup action */}
      {!outsideNigeriaNotice && coarseLocationNotice && !isAdjustingPin && (
        <div
          role="status"
          data-testid="coarse-location-warning"
          className="absolute top-3.5 left-3.5 right-3.5 max-w-sm z-20 rounded-2xl bg-[#18181B]/95 text-white px-3 py-2 text-[11px] font-medium shadow-lg flex items-center justify-between gap-2"
        >
          <span className="leading-snug">{coarseLocationNotice}</span>
          {onRequestPickupSearch && (
            <button
              type="button"
              onClick={onRequestPickupSearch}
              className="px-2.5 py-1 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white text-[11px] font-bold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
            >
              Set pickup
            </button>
          )}
        </div>
      )}

      {/* Interactive Pin Adjustment Crosshair & Confirm Banner */}
      {isAdjustingPin && (
        <>
          <div
            data-testid="adjust-pin-crosshair"
            className="absolute inset-0 pointer-events-none flex items-center justify-center z-20"
          >
            <div className="relative flex flex-col items-center">
              <div className="px-2.5 py-1 rounded-full bg-[#18181B] text-white text-[10px] font-extrabold shadow-md mb-1 whitespace-nowrap">
                Move map or drag pin
              </div>
              <div className="w-8 h-8 rounded-full border-2 border-[#FF5722] bg-[#FF5722]/20 flex items-center justify-center shadow-lg">
                <div className="w-2.5 h-2.5 rounded-full bg-[#FF5722] border border-white" />
              </div>
            </div>
          </div>

          <div
            data-testid="confirm-pickup-pin-banner"
            className="absolute top-3.5 left-3.5 right-3.5 z-30 bg-white/95 backdrop-blur-md border border-zinc-200 rounded-2xl p-3 shadow-xl flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF5722] block">
                Adjust Pickup Pinpoint
              </span>
              <span className="text-xs font-bold text-[#18181B] truncate block">
                {resolvedPinLabel || `${userCoords.lat.toFixed(4)}, ${userCoords.lng.toFixed(4)}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onCancelAdjustPin && (
                <button
                  type="button"
                  onClick={onCancelAdjustPin}
                  className="px-2.5 py-2 rounded-xl bg-zinc-100 text-zinc-700 text-[11px] font-bold"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                data-testid="confirm-pickup-pin-btn"
                onClick={() => {
                  void applyExactPinpoint(userCoords, true);
                  onConfirmAdjustedPin?.(userCoords);
                }}
                className="px-3 py-2 min-h-[40px] rounded-xl bg-[#FF5722] text-white text-[11px] font-extrabold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B]"
              >
                Confirm Pickup Pin
              </button>
            </div>
          </div>
        </>
      )}

      {/* Subtle Map Attribution / Pinpoint Badge bottom-left safely above -mt-5 sheet curve */}
      <div
        data-testid="bottom-left-pin-badge"
        className="absolute bottom-7 left-3 z-10 max-w-[calc(100%-84px)] flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-[#18181B] shadow-xs border border-zinc-200 pointer-events-none"
      >
        <MapPin className="w-3 h-3 text-[#FF5722] shrink-0" />
        <span className="truncate">
          {resolvedPinLabel
            ? `Pickup Pin: ${resolvedPinLabel}`
            : `Bayniks Maps • ${activeStyleOption.label}`}
        </span>
      </div>

      {/* Bottom-Right Stacked Map Controls lifted cleanly above -mt-5 collapsed sheet */}
      <div
        data-testid="bottom-right-map-controls"
        className="absolute bottom-7 right-3.5 z-20 flex flex-col items-end gap-2.5"
      >
        {/* Map Switcher Button + Upward Popover */}
        <div className="relative flex flex-col items-end">
          {isSwitcherOpen && (
            <div
              role="menu"
              aria-label="Map styles"
              data-testid="map-style-menu"
              className="absolute bottom-full right-0 mb-2 w-52 rounded-2xl bg-white border border-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.16)] p-2 space-y-1"
            >
              <div className="px-2.5 py-1 flex items-center justify-between border-b border-zinc-100 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Map Style
                </span>
                <span className="text-[10px] font-bold text-[#FF5722]">
                  {activeStyleOption.label}
                </span>
              </div>

              {MAP_STYLE_OPTIONS.map((option) => {
                const isSelected = mapStyle === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectMapStyle(option.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition ${
                      isSelected
                        ? 'bg-[#FF5722]/10 border border-[#FF5722] text-[#18181B]'
                        : 'border border-transparent hover:bg-zinc-50 text-[#18181B]'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-zinc-200 ${option.swatchBg} ${
                        option.id === 'dark' || option.id === 'satellite'
                          ? 'text-white'
                          : 'text-[#18181B]'
                      }`}
                    >
                      {option.id === 'street' ? (
                        <MapIcon className="w-4 h-4" />
                      ) : option.id === 'satellite' ? (
                        <Globe className="w-4 h-4" />
                      ) : option.id === 'dark' ? (
                        <Moon className="w-4 h-4" />
                      ) : (
                        <Compass className="w-4 h-4" />
                      )}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold leading-tight">{option.label}</p>
                      <p className="text-[10px] text-zinc-500 truncate">{option.subtitle}</p>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#FF5722] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsSwitcherOpen((open) => !open)}
            aria-label="Switch map style"
            aria-expanded={isSwitcherOpen}
            data-testid="map-switcher-button"
            className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full shadow-[0_4px_14px_rgba(0,0,0,0.14)] border flex items-center justify-center active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] ${
              isSwitcherOpen
                ? 'bg-[#18181B] text-white border-[#18181B]'
                : 'bg-white text-[#18181B] border-zinc-100 hover:border-[#FF5722]'
            }`}
          >
            <Layers className="w-5 h-5 stroke-[2.2]" />
          </button>
        </div>

        {/* Floating Circular GPS Pinpoint Button directly below Map Switcher */}
        <button
          type="button"
          onClick={handleRecenter}
          aria-label="Center map on my location"
          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white text-[#18181B] shadow-[0_4px_14px_rgba(0,0,0,0.12)] border border-zinc-100 flex items-center justify-center active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
        >
          <Crosshair className={`w-5 h-5 stroke-[2.2] ${isLocating ? 'animate-spin text-[#FF5722]' : 'text-[#18181B]'}`} />
        </button>
      </div>
    </div>
  );
}

