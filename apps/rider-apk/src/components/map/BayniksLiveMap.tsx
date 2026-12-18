import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { APIProvider, Map as GoogleMap, useMap } from '@vis.gl/react-google-maps';
import { useRiderStore } from '../../store/riderStore';
import {
  BAYNIKS_GOOGLE_DARK_STYLE,
  BAYNIKS_GOOGLE_LIGHT_STYLE,
  buildFallbackRoutePath,
  buildRadarCircleCoordinates,
  DARK_RASTER_STYLE,
  ESRI_SATELLITE_STYLE,
  OSM_FALLBACK_STYLE,
  OSM_STANDARD_STYLE,
  fetchGoogleNavigationRoute,
  haversineMeters,
  LatLng,
  NavigationRouteData,
  OPENFREEMAP_POSITRON_STYLE_URL,
  RiderMapStyleId,
  toLngLatArray,
} from '../../utils/routeGeometry';
import {
  loadCachedMapStyle,
  loadCachedMapViewport,
  saveCachedMapStyle,
  saveCachedMapViewport,
} from '../../services/mapCache.service';

export interface BayniksLiveMapProps {
  riderLocation: LatLng;
  focusLocation?: LatLng;
  riderBearing?: number;
  riderLabel?: string;
  pickupLocation?: LatLng;
  pickupLabel?: string;
  dropoffLocation?: LatLng;
  dropoffLabel?: string;
  routeOrigin?: LatLng;
  routeTarget?: LatLng;
  showRadar?: boolean;
  radarRadiusKm?: number;
  showSurgeZones?: boolean;
  zoom?: number;
  pitch?: number;
  interactive?: boolean;
  recenterNonce?: number;
  fitRouteBounds?: boolean;
  mapStyleMode?: RiderMapStyleId;
  zoomAction?: { delta: number; nonce: number };
  googleApiKeyOverride?: string;
  apiBaseUrl?: string;
  onNavigationDataChange?: (data: NavigationRouteData | null) => void;
  className?: string;
  testId?: string;
}

const SURGE_ZONES: Array<{ id: string; label: string; location: LatLng }> = [
  { id: 'yaba', label: 'Yaba 1.4x', location: { lat: 6.5158, lng: 3.3718 } },
  { id: 'ikeja', label: 'Ikeja 1.2x', location: { lat: 6.5978, lng: 3.3442 } },
  { id: 'vi', label: 'VI 1.5x', location: { lat: 6.4281, lng: 3.4219 } },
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

export function sanitizeOpenFreeMapStyle<T extends Record<string, any>>(styleJson: T): T {
  if (!styleJson || !Array.isArray((styleJson as any).layers)) return styleJson;
  return {
    ...styleJson,
    layers: (styleJson as any).layers.map((layer: any) =>
      layer && layer.filter ? { ...layer, filter: rewriteShieldFilterNode(layer.filter) } : layer
    ),
  };
}

const sanitizedRiderStyleCache = new Map<string, Promise<any>>();

async function loadSanitizedRiderStyle(styleUrl: string): Promise<any> {
  const localCached = loadCachedMapStyle(styleUrl);
  if (localCached) {
    return localCached;
  }

  let pending = sanitizedRiderStyleCache.get(styleUrl);
  if (!pending) {
    pending = (async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(styleUrl, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const sanitized = sanitizeOpenFreeMapStyle(json);
        saveCachedMapStyle(styleUrl, sanitized);
        return sanitized;
      } finally {
        clearTimeout(timeoutId);
      }
    })();
    sanitizedRiderStyleCache.set(styleUrl, pending);
  }
  try {
    return await pending;
  } catch {
    sanitizedRiderStyleCache.delete(styleUrl);
    return OSM_FALLBACK_STYLE;
  }
}

/** Safely probes browser WebGL availability without crashing JSDOM unit tests. */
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

/** Builds clean HTML DOM pin element for MapLibre bike/pickup/dropoff markers. */
function createMarkerElement(
  kind: 'bike' | 'pickup' | 'dropoff' | 'surge',
  label?: string,
  bearing = 0
): HTMLDivElement {
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';

  if (kind === 'bike') {
    el.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;">
        <div style="transform:rotate(${Math.round(bearing)}deg);width:34px;height:34px;border-radius:10px;background:#18181B;border:2px solid #FF5722;box-shadow:0 4px 12px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#FF5722;font-weight:900;font-size:13px;font-family:sans-serif;">
          B
        </div>
        ${
          label
            ? `<span style="margin-top:4px;background:#18181B;color:#FFFFFF;font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.25);">${label}</span>`
            : ''
        }
      </div>
    `;
    return el;
  }

  if (kind === 'pickup') {
    el.innerHTML = `
      <div style="display:flex;align-items:center;gap:5px;">
        <span style="width:16px;height:16px;border-radius:999px;background:#18181B;border:3px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.3);display:block;"></span>
        ${
          label
            ? `<span style="background:#FFFFFF;color:#18181B;font-size:10px;font-weight:700;padding:2px 6px;border-radius:6px;border:1px solid #E4E4E7;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.12);">${label}</span>`
            : ''
        }
      </div>
    `;
    return el;
  }

  if (kind === 'dropoff') {
    el.innerHTML = `
      <div style="display:flex;align-items:center;gap:5px;">
        <span style="width:18px;height:18px;border-radius:999px;background:#FF5722;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(255,87,34,0.45);display:block;"></span>
        ${
          label
            ? `<span style="background:#18181B;color:#FFFFFF;font-size:10px;font-weight:700;padding:2px 6px;border-radius:6px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.2);">${label}</span>`
            : ''
        }
      </div>
    `;
    return el;
  }

  el.innerHTML = `
    <span style="background:#18181B;color:#FF5722;border:1px solid #FF5722;font-size:10px;font-weight:800;padding:3px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.25);">
      ${label || 'Surge'}
    </span>
  `;
  return el;
}

/** Google Maps Imperative Overlay syncing Polyline, Radar Circle, and Markers to `useMap()`. */
const GoogleMapsOverlays: React.FC<{
  riderLocation: LatLng;
  focusLocation?: LatLng;
  pickupLocation?: LatLng;
  dropoffLocation?: LatLng;
  routePath: LatLng[];
  showRadar: boolean;
  radarRadiusKm: number;
  zoom: number;
  recenterNonce: number;
  fitRouteBounds: boolean;
  zoomAction?: { delta: number; nonce: number };
}> = ({
  riderLocation,
  focusLocation,
  pickupLocation,
  dropoffLocation,
  routePath,
  showRadar,
  radarRadiusKm,
  zoom,
  recenterNonce,
  fitRouteBounds,
  zoomAction,
}) => {
  const map = useMap();
  const userPannedRef = useRef(false);
  const hasInitialCenteredRef = useRef(false);
  const prevRecenterNonceRef = useRef(recenterNonce);
  const prevFocusKeyRef = useRef('');
  const prevZoomActionNonceRef = useRef(zoomAction?.nonce ?? 0);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    const dragListener = map.addListener('dragstart', () => {
      userPannedRef.current = true;
    });
    const idleListener = map.addListener('idle', () => {
      const center = map.getCenter();
      const currentZoom = map.getZoom();
      if (center && typeof currentZoom === 'number') {
        saveCachedMapViewport({
          lat: center.lat(),
          lng: center.lng(),
          zoom: currentZoom,
        });
      }
    });
    return () => {
      dragListener.remove();
      idleListener.remove();
    };
  }, [map]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    const markers: google.maps.Marker[] = [];

    markers.push(
      new google.maps.Marker({
        map,
        position: riderLocation,
        title: 'Dispatch Rider',
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: '#18181B',
          fillOpacity: 1,
          strokeColor: '#FF5722',
          strokeWeight: 3,
        },
      })
    );

    if (pickupLocation) {
      markers.push(
        new google.maps.Marker({
          map,
          position: pickupLocation,
          title: 'Pickup',
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 7,
            fillColor: '#18181B',
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 2,
          },
        })
      );
    }

    if (dropoffLocation) {
      markers.push(
        new google.maps.Marker({
          map,
          position: dropoffLocation,
          title: 'Dropoff',
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#FF5722',
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 2,
          },
        })
      );
    }

    let casingLine: google.maps.Polyline | null = null;
    let routeLine: google.maps.Polyline | null = null;
    if (routePath.length >= 2) {
      casingLine = new google.maps.Polyline({
        map,
        path: routePath,
        strokeColor: '#18181B',
        strokeWeight: 7,
        strokeOpacity: 0.92,
      });
      routeLine = new google.maps.Polyline({
        map,
        path: routePath,
        strokeColor: '#FF5722',
        strokeWeight: 3.5,
        strokeOpacity: 1,
      });
    }

    let radarCircle: google.maps.Circle | null = null;
    if (showRadar) {
      radarCircle = new google.maps.Circle({
        map,
        center: riderLocation,
        radius: radarRadiusKm * 1000,
        fillColor: '#18181B',
        fillOpacity: 0.06,
        strokeColor: '#18181B',
        strokeWeight: 1.5,
        strokeOpacity: 0.45,
      });
    }

    return () => {
      markers.forEach((m) => m.setMap(null));
      casingLine?.setMap(null);
      routeLine?.setMap(null);
      radarCircle?.setMap(null);
    };
  }, [map, riderLocation, pickupLocation, dropoffLocation, routePath, showRadar, radarRadiusKm]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    const recenterRequested = recenterNonce !== prevRecenterNonceRef.current;
    const focusKey = focusLocation
      ? `${focusLocation.lat.toFixed(5)},${focusLocation.lng.toFixed(5)}`
      : '';
    const focusChanged = focusKey !== prevFocusKeyRef.current;
    prevRecenterNonceRef.current = recenterNonce;
    prevFocusKeyRef.current = focusKey;

    if (recenterRequested) {
      userPannedRef.current = false;
      map.panTo(riderLocation);
      map.setZoom(zoom);
      return;
    }

    if (fitRouteBounds && routePath.length >= 2 && (!userPannedRef.current || focusChanged)) {
      userPannedRef.current = false;
      const bounds = new google.maps.LatLngBounds();
      routePath.forEach((pt) => bounds.extend(pt));
      map.fitBounds(bounds, 42);
      return;
    }

    if (focusChanged && focusLocation) {
      userPannedRef.current = false;
      map.panTo(focusLocation);
      map.setZoom(zoom);
      return;
    }

    if (!hasInitialCenteredRef.current) {
      hasInitialCenteredRef.current = true;
      map.panTo(focusLocation || riderLocation);
      map.setZoom(zoom);
    }
  }, [map, riderLocation, focusLocation, zoom, recenterNonce, fitRouteBounds, routePath]);

  useEffect(() => {
    if (!map || !zoomAction || zoomAction.nonce === prevZoomActionNonceRef.current) return;
    prevZoomActionNonceRef.current = zoomAction.nonce;
    const currentZoom = map.getZoom() ?? zoom;
    map.setZoom(Math.max(4, Math.min(20, currentZoom + zoomAction.delta)));
  }, [map, zoomAction, zoom]);

  return null;
};

/** Interactive MapLibre GL JS Vector Map Renderer (Engine #2). */
const MapLibreVectorCanvas: React.FC<{
  riderLocation: LatLng;
  focusLocation?: LatLng;
  riderBearing: number;
  riderLabel?: string;
  pickupLocation?: LatLng;
  pickupLabel?: string;
  dropoffLocation?: LatLng;
  dropoffLabel?: string;
  routePath: LatLng[];
  showRadar: boolean;
  radarRadiusKm: number;
  showSurgeZones: boolean;
  zoom: number;
  pitch: number;
  interactive: boolean;
  recenterNonce: number;
  fitRouteBounds: boolean;
  mapStyleMode: RiderMapStyleId;
  zoomAction?: { delta: number; nonce: number };
}> = ({
  riderLocation,
  focusLocation,
  riderBearing,
  riderLabel,
  pickupLocation,
  pickupLabel,
  dropoffLocation,
  dropoffLabel,
  routePath,
  showRadar,
  radarRadiusKm,
  showSurgeZones,
  zoom,
  pitch,
  interactive,
  recenterNonce,
  fitRouteBounds,
  mapStyleMode,
  zoomAction,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [styleReady, setStyleReady] = useState(false);
  const latestFocusRef = useRef<LatLng>(focusLocation || riderLocation);
  latestFocusRef.current = focusLocation || riderLocation;
  const userPannedRef = useRef(false);
  const hasInitialCenteredRef = useRef(false);
  const prevRecenterNonceRef = useRef(recenterNonce);
  const prevFocusKeyRef = useRef('');
  const prevZoomActionNonceRef = useRef(zoomAction?.nonce ?? 0);
  const prevMapStyleModeRef = useRef<RiderMapStyleId>(mapStyleMode);

  const webGLAvailable = useMemo(() => hasWebGLSupport(), []);

  useEffect(() => {
    if (!webGLAvailable || !containerRef.current) return;

    let fellBackToOsm = false;
    let isDisposed = false;
    let loaded = false;
    let activeMap: maplibregl.Map | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const initMap = async () => {
      try {
        (maplibregl as any).setWorkerUrl?.('/maplibre-gl-worker.mjs');
      } catch {
        // Ignore if worker URL configuration is unsupported
      }
      const mode = prevMapStyleModeRef.current;
      const resolvedStyle =
        mode === 'satellite'
          ? ESRI_SATELLITE_STYLE
          : mode === 'dark'
          ? DARK_RASTER_STYLE
          : mode === 'osm'
          ? OSM_STANDARD_STYLE
          : await loadSanitizedRiderStyle(OPENFREEMAP_POSITRON_STYLE_URL);
      if (isDisposed || !containerRef.current) return;

      const cachedViewport = !focusLocation ? loadCachedMapViewport() : null;
      const initialCenter = cachedViewport
        ? { lat: cachedViewport.lat, lng: cachedViewport.lng }
        : latestFocusRef.current;

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: resolvedStyle,
        center: toLngLatArray(initialCenter),
        zoom: cachedViewport?.zoom ?? zoom,
        pitch,
        bearing: pitch > 0 ? riderBearing : 0,
        interactive,
        attributionControl: false,
        maxTileCacheSize: 256,
      });

      map.on('dragstart', (e: any) => {
        if (e?.originalEvent) {
          userPannedRef.current = true;
        }
      });
      map.on('zoomstart', (e: any) => {
        if (e?.originalEvent) {
          userPannedRef.current = true;
        }
      });
      map.on('moveend', () => {
        try {
          const c = map.getCenter();
          saveCachedMapViewport({
            lat: c.lat,
            lng: c.lng,
            zoom: map.getZoom(),
            styleMode: prevMapStyleModeRef.current,
          });
        } catch {
          // Ignore camera read errors during unmount
        }
      });

      map.on('style.load', () => {
        if (isDisposed) return;
        loaded = true;
        setStyleReady(true);
        if (!hasInitialCenteredRef.current) {
          hasInitialCenteredRef.current = true;
          try {
            map.jumpTo({
              center: toLngLatArray(latestFocusRef.current),
              zoom,
              pitch,
              bearing: pitch > 0 ? riderBearing : 0,
            });
          } catch {
            // Ignore camera sync errors
          }
        }
      });

      // Guard fallback timer in case OpenFreeMap vector style stalls
      fallbackTimer = setTimeout(() => {
        if (!loaded && !fellBackToOsm && !isDisposed) {
          fellBackToOsm = true;
          setStyleReady(false);
          try {
            map.setStyle(OSM_FALLBACK_STYLE);
          } catch {
            // Ignore teardown races
          }
        }
      }, 5500);

      map.on('error', (evt: any) => {
        if (isDisposed || fellBackToOsm || loaded) return;
        const status = evt?.error?.status;
        if (status && status >= 400 && evt?.sourceId === undefined) {
          fellBackToOsm = true;
          setStyleReady(false);
          try {
            map.setStyle(OSM_FALLBACK_STYLE);
          } catch {
            // Ignore teardown races
          }
        }
      });

      activeMap = map;
      mapRef.current = map;
    };

    void initMap();

    return () => {
      isDisposed = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      activeMap?.remove();
      mapRef.current = null;
      setStyleReady(false);
    };
  }, [webGLAvailable, interactive]);

  // Sync GeoJSON route & radar layers cleanly whenever data or style updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;

    const radarGeoJson = {
      type: 'FeatureCollection' as const,
      features: showRadar
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: {
                type: 'Polygon' as const,
                coordinates: [buildRadarCircleCoordinates(riderLocation, radarRadiusKm)],
              },
            },
          ]
        : [],
    };

    const routeGeoJson = {
      type: 'FeatureCollection' as const,
      features:
        routePath.length >= 2
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: {
                  type: 'LineString' as const,
                  coordinates: routePath.map(toLngLatArray),
                },
              },
            ]
          : [],
    };

    const upsertSourceAndLayers = () => {
      const radarSource = map.getSource('bayniks-radar') as maplibregl.GeoJSONSource | undefined;
      if (radarSource) {
        radarSource.setData(radarGeoJson);
      } else {
        map.addSource('bayniks-radar', { type: 'geojson', data: radarGeoJson });
        map.addLayer({
          id: 'bayniks-radar-fill',
          type: 'fill',
          source: 'bayniks-radar',
          paint: { 'fill-color': '#18181B', 'fill-opacity': 0.06 },
        });
        map.addLayer({
          id: 'bayniks-radar-outline',
          type: 'line',
          source: 'bayniks-radar',
          paint: {
            'line-color': '#18181B',
            'line-width': 1.6,
            'line-dasharray': [4, 3],
            'line-opacity': 0.65,
          },
        });
      }

      const routeSource = map.getSource('bayniks-route') as maplibregl.GeoJSONSource | undefined;
      if (routeSource) {
        routeSource.setData(routeGeoJson);
      } else {
        map.addSource('bayniks-route', { type: 'geojson', data: routeGeoJson });
        map.addLayer({
          id: 'bayniks-route-casing',
          type: 'line',
          source: 'bayniks-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#18181B', 'line-width': 7.5 },
        });
        map.addLayer({
          id: 'bayniks-route-line',
          type: 'line',
          source: 'bayniks-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#FF5722', 'line-width': 3.5 },
        });
      }
    };

    try {
      upsertSourceAndLayers();
    } catch {
      // Style transition timing guard
    }
  }, [styleReady, riderLocation, radarRadiusKm, showRadar, routePath]);

  // Sync DOM markers cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const nextMarkers: maplibregl.Marker[] = [];

    nextMarkers.push(
      new maplibregl.Marker({
        element: createMarkerElement('bike', riderLabel, riderBearing),
        anchor: 'center',
      })
        .setLngLat(toLngLatArray(riderLocation))
        .addTo(map)
    );

    if (pickupLocation) {
      nextMarkers.push(
        new maplibregl.Marker({
          element: createMarkerElement('pickup', pickupLabel),
          anchor: 'center',
        })
          .setLngLat(toLngLatArray(pickupLocation))
          .addTo(map)
      );
    }

    if (dropoffLocation) {
      nextMarkers.push(
        new maplibregl.Marker({
          element: createMarkerElement('dropoff', dropoffLabel),
          anchor: 'center',
        })
          .setLngLat(toLngLatArray(dropoffLocation))
          .addTo(map)
      );
    }

    if (showSurgeZones) {
      SURGE_ZONES.forEach((zone) => {
        nextMarkers.push(
          new maplibregl.Marker({
            element: createMarkerElement('surge', zone.label),
            anchor: 'center',
          })
            .setLngLat(toLngLatArray(zone.location))
            .addTo(map)
        );
      });
    }

    markersRef.current = nextMarkers;
  }, [
    webGLAvailable,
    riderLocation,
    riderBearing,
    riderLabel,
    pickupLocation,
    pickupLabel,
    dropoffLocation,
    dropoffLabel,
    showSurgeZones,
  ]);

  // Sync camera center / zoom / fitBounds cleanly without overriding user pan
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const recenterRequested = recenterNonce !== prevRecenterNonceRef.current;
    const focusKey = focusLocation
      ? `${focusLocation.lat.toFixed(5)},${focusLocation.lng.toFixed(5)}`
      : '';
    const focusChanged = focusKey !== prevFocusKeyRef.current;
    prevRecenterNonceRef.current = recenterNonce;
    prevFocusKeyRef.current = focusKey;

    try {
      if (recenterRequested) {
        userPannedRef.current = false;
        map.easeTo({
          center: toLngLatArray(riderLocation),
          zoom,
          pitch,
          bearing: pitch > 0 ? riderBearing : 0,
          duration: 350,
        });
      } else if (fitRouteBounds && routePath.length >= 2 && (!userPannedRef.current || focusChanged)) {
        userPannedRef.current = false;
        const bounds = new maplibregl.LngLatBounds();
        routePath.forEach((pt) => bounds.extend(toLngLatArray(pt)));
        map.fitBounds(bounds, { padding: 42, duration: 400 });
      } else if (focusChanged && focusLocation) {
        userPannedRef.current = false;
        map.easeTo({
          center: toLngLatArray(focusLocation),
          zoom,
          pitch,
          bearing: pitch > 0 ? riderBearing : 0,
          duration: 350,
        });
      } else if (!hasInitialCenteredRef.current) {
        hasInitialCenteredRef.current = true;
        map.easeTo({
          center: toLngLatArray(focusLocation || riderLocation),
          zoom,
          pitch,
          bearing: pitch > 0 ? riderBearing : 0,
          duration: 350,
        });
      }
    } catch {
      // Camera resize guard
    }
  }, [riderLocation, focusLocation, zoom, pitch, riderBearing, recenterNonce, fitRouteBounds, routePath]);

  // Handle explicit + / - zoom button presses around the current map center
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !zoomAction || zoomAction.nonce === prevZoomActionNonceRef.current) return;
    prevZoomActionNonceRef.current = zoomAction.nonce;
    try {
      const nextZoom = Math.max(4, Math.min(19, map.getZoom() + zoomAction.delta));
      map.zoomTo(nextZoom, { duration: 220 });
    } catch {
      // Ignore zoom guard
    }
  }, [zoomAction]);

  // Switch between Standard (Classic OSM), Satellite, Dark, and Street cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapStyleMode === prevMapStyleModeRef.current) return;
    prevMapStyleModeRef.current = mapStyleMode;
    let cancelled = false;

    const switchStyle = async () => {
      setStyleReady(false);
      try {
        const nextStyle =
          mapStyleMode === 'satellite'
            ? ESRI_SATELLITE_STYLE
            : mapStyleMode === 'dark'
            ? DARK_RASTER_STYLE
            : mapStyleMode === 'osm'
            ? OSM_STANDARD_STYLE
            : await loadSanitizedRiderStyle(OPENFREEMAP_POSITRON_STYLE_URL);
        if (!cancelled) {
          map.setStyle(nextStyle);
        }
      } catch {
        if (!cancelled && mapStyleMode === 'street') {
          map.setStyle(OSM_FALLBACK_STYLE);
        }
      }
    };

    void switchStyle();
    return () => {
      cancelled = true;
    };
  }, [mapStyleMode]);

  if (!webGLAvailable) {
    const bgFill =
      mapStyleMode === 'satellite'
        ? '#1E293B'
        : mapStyleMode === 'dark'
        ? '#18181B'
        : mapStyleMode === 'osm'
        ? '#F5F2EB'
        : '#F2F3F5';
    const roadFill =
      mapStyleMode === 'satellite'
        ? '#334155'
        : mapStyleMode === 'dark'
        ? '#3F3F46'
        : '#FFFFFF';
    return (
      <div
        className="w-full h-full bg-[#F2F3F5] relative overflow-hidden"
        data-testid="maplibre-headless-fallback"
      >
        <svg viewBox="0 0 400 260" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="400" height="260" fill={bgFill} />
          <path d="M0 70 L400 60 M0 150 L400 140 M110 0 L100 260 M280 0 L265 260" stroke={roadFill} strokeWidth="10" />
          {showRadar && (
            <circle cx="200" cy="130" r="64" fill="rgba(24,24,27,0.06)" stroke="#18181B" strokeWidth="1.5" strokeDasharray="5 4" />
          )}
          {routePath.length >= 2 && (
            <>
              <path d="M 110 175 Q 200 135 290 75" stroke="#18181B" strokeWidth="7" strokeLinecap="round" fill="none" />
              <path d="M 110 175 Q 200 135 290 75" stroke="#FF5722" strokeWidth="3" strokeLinecap="round" fill="none" />
            </>
          )}
          <circle cx="200" cy="130" r="10" fill="#18181B" stroke="#FF5722" strokeWidth="2.5" />
          {pickupLocation && <circle cx="110" cy="175" r="7" fill="#18181B" stroke="#FFFFFF" strokeWidth="2" />}
          {dropoffLocation && <circle cx="290" cy="75" r="8" fill="#FF5722" stroke="#FFFFFF" strokeWidth="2" />}
        </svg>
      </div>
    );
  }

  return <div ref={containerRef} className="w-full h-full" data-testid="maplibre-webgl-canvas" />;
};

export const BayniksLiveMap: React.FC<BayniksLiveMapProps> = ({
  riderLocation,
  focusLocation,
  riderBearing = 0,
  riderLabel,
  pickupLocation,
  pickupLabel,
  dropoffLocation,
  dropoffLabel,
  routeOrigin,
  routeTarget,
  showRadar = false,
  radarRadiusKm = 2,
  showSurgeZones = false,
  zoom = 14,
  pitch = 0,
  interactive = true,
  recenterNonce = 0,
  fitRouteBounds = false,
  mapStyleMode = 'osm',
  zoomAction,
  googleApiKeyOverride,
  apiBaseUrl = '',
  onNavigationDataChange,
  className = '',
  testId = 'bayniks-live-map',
}) => {
  const { preferredMapEngine } = useRiderStore();
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);

  const envApiKey = ((import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const envApiBaseUrl = (
    ((import.meta as any).env?.VITE_API_BASE_URL as string | undefined) || ''
  ).trim();
  const resolvedApiBaseUrl = (apiBaseUrl || envApiBaseUrl).trim();
  const googleApiKey = (googleApiKeyOverride ?? envApiKey).trim();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prevAuthFailure = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => {
      setGoogleAuthFailed(true);
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
    };
    return () => {
      (window as any).gm_authFailure = prevAuthFailure;
    };
  }, []);

  const canUseGoogle = preferredMapEngine === 'google' && Boolean(googleApiKey) && !googleAuthFailed;
  const activeEngine: 'google' | 'maplibre' = canUseGoogle ? 'google' : 'maplibre';

  const resolvedOrigin = routeOrigin || pickupLocation || riderLocation;
  const resolvedTarget = routeTarget || dropoffLocation || pickupLocation;

  const [routePath, setRoutePath] = useState<LatLng[]>(() =>
    resolvedTarget ? buildFallbackRoutePath(resolvedOrigin, resolvedTarget) : []
  );
  const lastTargetKeyRef = useRef<string>('');
  const lastFetchedOriginRef = useRef<LatLng | null>(null);
  const lastFetchAtRef = useRef<number>(0);
  const hasRealRoadRouteRef = useRef<boolean>(false);

  useEffect(() => {
    if (!resolvedTarget) {
      lastTargetKeyRef.current = '';
      lastFetchedOriginRef.current = null;
      hasRealRoadRouteRef.current = false;
      setRoutePath([]);
      onNavigationDataChange?.(null);
      return;
    }

    const targetKey = `${resolvedTarget.lat.toFixed(4)},${resolvedTarget.lng.toFixed(4)}`;
    const targetChanged = targetKey !== lastTargetKeyRef.current;

    if (targetChanged) {
      lastTargetKeyRef.current = targetKey;
      hasRealRoadRouteRef.current = false;
      setRoutePath((prev) =>
        prev.length >= 2 ? prev : buildFallbackRoutePath(resolvedOrigin, resolvedTarget)
      );
    } else if (hasRealRoadRouteRef.current && lastFetchedOriginRef.current) {
      const movedMeters = haversineMeters(lastFetchedOriginRef.current, resolvedOrigin);
      const elapsedMs = Date.now() - lastFetchAtRef.current;
      // Preserve sticky road geometry and only re-route after meaningful movement
      if (movedMeters < 45 || elapsedMs < 8000) {
        return;
      }
    }

    let cancelled = false;
    lastFetchedOriginRef.current = resolvedOrigin;
    lastFetchAtRef.current = Date.now();

    fetchGoogleNavigationRoute(resolvedOrigin, resolvedTarget, resolvedApiBaseUrl).then(
      (navData) => {
        if (cancelled) return;
        // Never overwrite an established real road polyline with a straight fallback line
        if (navData.provider === 'fallback' && hasRealRoadRouteRef.current) {
          return;
        }
        if (navData.provider !== 'fallback') {
          hasRealRoadRouteRef.current = true;
        }
        setRoutePath(navData.path);
        onNavigationDataChange?.(navData);
      }
    );

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    resolvedOrigin.lat,
    resolvedOrigin.lng,
    resolvedTarget?.lat,
    resolvedTarget?.lng,
    resolvedApiBaseUrl,
  ]);

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[#F2F3F5] ${className}`}
      data-testid={testId}
      data-map-engine={activeEngine}
      data-map-style={mapStyleMode}
      data-google-configured={Boolean(googleApiKey)}
    >
      {activeEngine === 'google' ? (
        <APIProvider apiKey={googleApiKey} onError={() => setGoogleAuthFailed(true)}>
          <GoogleMap
            defaultCenter={focusLocation || riderLocation}
            defaultZoom={zoom}
            gestureHandling={interactive ? 'greedy' : 'none'}
            disableDefaultUI={true}
            mapTypeId={mapStyleMode === 'satellite' ? 'hybrid' : 'roadmap'}
            styles={
              mapStyleMode === 'satellite' || mapStyleMode === 'osm'
                ? undefined
                : mapStyleMode === 'dark'
                ? (BAYNIKS_GOOGLE_DARK_STYLE as any)
                : (BAYNIKS_GOOGLE_LIGHT_STYLE as any)
            }
            className="w-full h-full"
          >
            <GoogleMapsOverlays
              riderLocation={riderLocation}
              focusLocation={focusLocation}
              pickupLocation={pickupLocation}
              dropoffLocation={dropoffLocation}
              routePath={routePath}
              showRadar={showRadar}
              radarRadiusKm={radarRadiusKm}
              zoom={zoom}
              recenterNonce={recenterNonce}
              fitRouteBounds={fitRouteBounds}
              zoomAction={zoomAction}
            />
          </GoogleMap>
        </APIProvider>
      ) : (
        <MapLibreVectorCanvas
          riderLocation={riderLocation}
          focusLocation={focusLocation}
          riderBearing={riderBearing}
          riderLabel={riderLabel}
          pickupLocation={pickupLocation}
          pickupLabel={pickupLabel}
          dropoffLocation={dropoffLocation}
          dropoffLabel={dropoffLabel}
          routePath={routePath}
          showRadar={showRadar}
          radarRadiusKm={radarRadiusKm}
          showSurgeZones={showSurgeZones}
          zoom={zoom}
          pitch={pitch}
          interactive={interactive}
          recenterNonce={recenterNonce}
          fitRouteBounds={fitRouteBounds}
          mapStyleMode={mapStyleMode}
          zoomAction={zoomAction}
        />
      )}
    </div>
  );
};

export default BayniksLiveMap;
