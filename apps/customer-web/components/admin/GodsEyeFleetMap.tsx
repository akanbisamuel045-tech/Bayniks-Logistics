'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { StyleSpecification } from 'maplibre-gl';
import { APIProvider, Map as GoogleMap, useMap } from '@vis.gl/react-google-maps';
import { FleetBikeTelemetryItem, toGeoJsonPoint } from '@logistics/shared-types';
import { Radio, AlertTriangle, RefreshCw, Bike, Zap, X, Layers, LocateFixed } from 'lucide-react';

export interface GodsEyeFleetMapProps {
  bikes: FleetBikeTelemetryItem[];
  onSelectBike?: (bike: FleetBikeTelemetryItem) => void;
  onInspectRider?: (bike: FleetBikeTelemetryItem) => void;
  onInspectOrder?: (orderId: string) => void;
  onReassignOrder?: (orderId: string, trackingCode: string, currentRiderId: string) => void;
  onRefresh?: () => void;
  isLoading?: boolean;
}

const LAGOS_CENTER = { lat: 6.5244, lng: 3.3792 };
const CLUSTER_SOURCE_ID = 'gods-eye-bikes-source';

const GODS_EYE_MAP_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'osm-tiles': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap contributors',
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
        'raster-saturation': -0.45,
        'raster-brightness-min': 0.1,
      },
    },
  ],
};

export interface SpiderfyOffset {
  offsetX: number;
  offsetY: number;
  clusterSize: number;
  clusterIndex: number;
}

/**
 * Spreads bikes that share identical coordinates (e.g. stationary riders at the same hub)
 * onto a deterministic elliptical ring so every marker stays visible and clickable.
 */
export function computeSpiderfiedOffsets(
  bikes: FleetBikeTelemetryItem[]
): Map<string, SpiderfyOffset> {
  const buckets = new Map<string, FleetBikeTelemetryItem[]>();
  bikes.forEach((bike) => {
    const key = `${bike.lat.toFixed(4)}:${bike.lng.toFixed(4)}`;
    const arr = buckets.get(key) || [];
    arr.push(bike);
    buckets.set(key, arr);
  });

  const result = new Map<string, SpiderfyOffset>();
  buckets.forEach((group) => {
    if (group.length === 1) {
      result.set(group[0]!.riderUserId, {
        offsetX: 0,
        offsetY: 0,
        clusterSize: 1,
        clusterIndex: 0,
      });
      return;
    }
    group.forEach((bike, idx) => {
      const ring = Math.floor(idx / 8);
      const ringSize = Math.min(8, group.length - ring * 8);
      const idxInRing = idx % 8;
      const angle = (2 * Math.PI * idxInRing) / ringSize - Math.PI / 2;
      const radiusX = (group.length === 2 ? 56 : 70) + ring * 44;
      const radiusY = (group.length === 2 ? 26 : 48) + ring * 34;
      result.set(bike.riderUserId, {
        offsetX: Math.round(Math.cos(angle) * radiusX),
        offsetY: Math.round(Math.sin(angle) * radiusY),
        clusterSize: group.length,
        clusterIndex: idx,
      });
    });
  });
  return result;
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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildGoogleBikeMarkerSvgDataUrl(
  bike: FleetBikeTelemetryItem,
  isSelected: boolean
): string {
  const bgColor = bike.isMockLocation
    ? '#E11D48'
    : bike.status === 'available'
    ? '#10B981'
    : bike.status === 'busy'
    ? '#FF5722'
    : '#475569';
  const strokeColor = isSelected ? '#0F172A' : '#FFFFFF';
  const strokeWidth = isSelected ? 2.5 : 2;
  const bearing = Number.isFinite(bike.bearing) ? bike.bearing : 0;
  const label = escapeXml(`${bike.plateNumber} (${bike.speed}km/h)`);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="56" viewBox="0 0 128 56">
    <rect x="49" y="4" width="30" height="30" rx="10" fill="${bgColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
    <g transform="translate(64 19) rotate(${bearing})">
      <path d="M0 -7 L5 5 L0 2.5 L-5 5 Z" fill="#FFFFFF"/>
    </g>
    <rect x="8" y="37" width="112" height="16" rx="5" fill="#FFFFFF" fill-opacity="0.96" stroke="#CBD5E1" stroke-width="1"/>
    <text x="64" y="48" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="9" font-weight="700" fill="#0F172A">${label}</text>
  </svg>`;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function computeGoogleSpiderfiedLatLng(
  bike: FleetBikeTelemetryItem,
  offset: SpiderfyOffset
): { lat: number; lng: number } {
  if (offset.clusterSize <= 1) {
    return { lat: bike.lat, lng: bike.lng };
  }
  return {
    lat: bike.lat - offset.offsetY * 0.000018,
    lng: bike.lng + offset.offsetX * 0.000018,
  };
}

interface GoogleFleetOverlaysProps {
  bikes: FleetBikeTelemetryItem[];
  spiderOffsets: Map<string, SpiderfyOffset>;
  selectedBike: FleetBikeTelemetryItem | null;
  onBikeClick: (bike: FleetBikeTelemetryItem) => void;
  googleMapRef: React.MutableRefObject<google.maps.Map | null>;
}

const GoogleFleetOverlays: React.FC<GoogleFleetOverlaysProps> = ({
  bikes,
  spiderOffsets,
  selectedBike,
  onBikeClick,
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

    bikes.forEach((bike) => {
      const offset = spiderOffsets.get(bike.riderUserId) || {
        offsetX: 0,
        offsetY: 0,
        clusterSize: 1,
        clusterIndex: 0,
      };
      const isSelected = selectedBike?.riderUserId === bike.riderUserId;
      const position = computeGoogleSpiderfiedLatLng(bike, offset);

      const marker = new google.maps.Marker({
        map,
        position,
        title: `${bike.fullName} • ${bike.plateNumber} (${bike.speed} km/h)`,
        zIndex: isSelected ? 50 : bike.isMockLocation ? 40 : 20,
        icon: {
          url: buildGoogleBikeMarkerSvgDataUrl(bike, isSelected),
          scaledSize: new google.maps.Size(128, 56),
          anchor: new google.maps.Point(64, 22),
        },
      });

      marker.addListener('click', () => onBikeClick(bike));
      markers.push(marker);
    });

    return () => {
      markers.forEach((m) => {
        google.maps.event?.clearInstanceListeners?.(m);
        m.setMap(null);
      });
    };
  }, [map, bikes, spiderOffsets, selectedBike, onBikeClick]);

  useEffect(() => {
    if (!map || !selectedBike) return;
    map.panTo({ lat: selectedBike.lat, lng: selectedBike.lng });
  }, [map, selectedBike]);

  return null;
};

function buildFleetGeoJson(bikes: FleetBikeTelemetryItem[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: bikes.map((bike) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        // GOLDEN RULE 4: GeoJSON strictly requires [longitude, latitude]
        coordinates: toGeoJsonPoint({ lat: bike.lat, lng: bike.lng }).coordinates,
      },
      properties: {
        riderUserId: bike.riderUserId,
        plateNumber: bike.plateNumber,
        status: bike.status,
        isMockLocation: bike.isMockLocation,
        speed: bike.speed,
        bearing: bike.bearing,
      },
    })),
  };
}

export function GodsEyeFleetMap({
  bikes,
  onSelectBike,
  onInspectRider,
  onInspectOrder,
  onReassignOrder,
  onRefresh,
  isLoading = false,
}: GodsEyeFleetMapProps) {
  const [filter, setFilter] = useState<'all' | 'available' | 'busy' | 'mock_flagged'>('all');
  const [selectedBike, setSelectedBike] = useState<FleetBikeTelemetryItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [webglSupported, setWebglSupported] = useState(false);
  const [clientMounted, setClientMounted] = useState(false);
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);
  const [googleMapType, setGoogleMapType] = useState<'roadmap' | 'hybrid'>('roadmap');

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const googleMapRef = useRef<google.maps.Map | null>(null);

  const googleMapsApiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();
  const useGoogleEngine = clientMounted && Boolean(googleMapsApiKey) && !googleAuthFailed;

  useEffect(() => {
    setClientMounted(true);
    setWebglSupported(hasWebGLSupport());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prevAuthFailure = (window as unknown as { gm_authFailure?: () => void }).gm_authFailure;
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
      setGoogleAuthFailed(true);
      if (typeof prevAuthFailure === 'function') {
        prevAuthFailure();
      }
    };
    return () => {
      (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = prevAuthFailure;
    };
  }, []);

  const filteredBikes = bikes.filter((bike) => {
    if (filter === 'available' && bike.status !== 'available') return false;
    if (filter === 'busy' && bike.status !== 'busy') return false;
    if (filter === 'mock_flagged' && !bike.isMockLocation) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = bike.fullName.toLowerCase().includes(q);
      const matchPlate = bike.plateNumber.toLowerCase().includes(q);
      const matchTrack = bike.activeTrackingCode?.toLowerCase().includes(q);
      return matchName || matchPlate || matchTrack;
    }
    return true;
  });

  const handleBikeClick = (bike: FleetBikeTelemetryItem) => {
    setSelectedBike(bike);
    if (onSelectBike) {
      onSelectBike(bike);
    }
  };

  const spiderOffsets = useMemo(() => computeSpiderfiedOffsets(filteredBikes), [filteredBikes]);

  useEffect(() => {
    if (!selectedBike) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedBike(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedBike]);

  // Initialize MapLibre GL JS with GeoJSON Clustering Source (fallback when Google Maps is unavailable)
  useEffect(() => {
    if (useGoogleEngine || !webglSupported || !mapContainerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: GODS_EYE_MAP_STYLE,
      center: toGeoJsonPoint(LAGOS_CENTER).coordinates,
      zoom: 11.4,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.on('load', () => {
      if (!map.getSource(CLUSTER_SOURCE_ID)) {
        map.addSource(CLUSTER_SOURCE_ID, {
          type: 'geojson',
          data: buildFleetGeoJson(filteredBikes),
          cluster: true,
          clusterMaxZoom: 13,
          clusterRadius: 45,
        });

        map.addLayer({
          id: 'gods-eye-clusters',
          type: 'circle',
          source: CLUSTER_SOURCE_ID,
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': '#FF5722',
            'circle-radius': ['step', ['get', 'point_count'], 18, 10, 24, 30, 30],
            'circle-stroke-width': 2,
            'circle-stroke-color': '#FFFFFF',
          },
        });

        map.addLayer({
          id: 'gods-eye-cluster-count',
          type: 'symbol',
          source: CLUSTER_SOURCE_ID,
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-size': 12,
          },
          paint: {
            'text-color': '#FFFFFF',
          },
        });

        map.on('click', 'gods-eye-clusters', async (e) => {
          const features = map.queryRenderedFeatures(e.point, { layers: ['gods-eye-clusters'] });
          const clusterFeature = features[0];
          const clusterId = clusterFeature?.properties?.cluster_id;
          const src = map.getSource(CLUSTER_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
          if (!src || !clusterFeature || clusterId === undefined) return;
          try {
            const zoom = await src.getClusterExpansionZoom(clusterId);
            const coords = (clusterFeature.geometry as GeoJSON.Point).coordinates as [number, number];
            map.easeTo({ center: coords, zoom });
          } catch {
            // Non-fatal
          }
        });
      }
    });

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [useGoogleEngine, webglSupported]);

  // Synchronize GeoJSON cluster source and individual bike DOM markers in strictly [lng, lat] order
  useEffect(() => {
    const map = mapRef.current;
    if (useGoogleEngine || !webglSupported || !map) return;

    const src = map.getSource(CLUSTER_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(buildFleetGeoJson(filteredBikes));
    }

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    filteredBikes.forEach((bike) => {
      const offset = spiderOffsets.get(bike.riderUserId) || {
        offsetX: 0,
        offsetY: 0,
        clusterSize: 1,
        clusterIndex: 0,
      };
      const el = document.createElement('button');
      el.type = 'button';
      el.className =
        'flex flex-col items-center cursor-pointer group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C64B16]';
      el.style.background = 'transparent';
      el.style.border = '0';
      el.style.padding = '0';
      el.setAttribute('data-testid', `godseye-bike-marker-${bike.plateNumber}`);
      el.setAttribute(
        'aria-label',
        `${bike.fullName}, plate ${bike.plateNumber}, ${bike.status}, ${bike.speed} km/h`
      );

      const bgColor = bike.isMockLocation
        ? '#E11D48'
        : bike.status === 'available'
        ? '#10B981'
        : bike.status === 'busy'
        ? '#FF5722'
        : '#475569';

      el.innerHTML = `
        <div style="width:30px;height:30px;border-radius:10px;background:${bgColor};color:#FFFFFF;border:2px solid #FFFFFF;box-shadow:0 3px 10px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;">
          <span style="display:inline-block;transform:rotate(${bike.bearing || 0}deg);">▲</span>
        </div>
        <div style="margin-top:2px;padding:1px 6px;border-radius:4px;background:rgba(255,255,255,0.96);border:1px solid #E2E8F0;font-size:9px;font-family:monospace;font-weight:700;color:#0F172A;white-space:nowrap;">
          ${bike.plateNumber} (${bike.speed}km/h)
        </div>
      `;

      el.addEventListener('click', () => handleBikeClick(bike));
      el.addEventListener('mouseenter', () => {
        el.style.zIndex = '40';
      });
      el.addEventListener('focus', () => {
        el.style.zIndex = '40';
      });
      el.addEventListener('mouseleave', () => {
        el.style.zIndex = '';
      });
      el.addEventListener('blur', () => {
        el.style.zIndex = '';
      });

      const marker = new maplibregl.Marker({
        element: el,
        anchor: 'center',
        offset: [offset.offsetX, offset.offsetY],
      })
        .setLngLat(toGeoJsonPoint({ lat: bike.lat, lng: bike.lng }).coordinates)
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [useGoogleEngine, webglSupported, filteredBikes, spiderOffsets]);

  const handleFitGoogleFleet = () => {
    const map = googleMapRef.current;
    if (!map) return;
    if (filteredBikes.length === 0 || typeof google === 'undefined' || !google.maps) {
      map.panTo(LAGOS_CENTER);
      map.setZoom(11.5);
      return;
    }
    if (filteredBikes.length === 1) {
      map.panTo({ lat: filteredBikes[0]!.lat, lng: filteredBikes[0]!.lng });
      map.setZoom(14);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    filteredBikes.forEach((b) => bounds.extend({ lat: b.lat, lng: b.lng }));
    map.fitBounds(bounds, 60);
  };

  return (
    <div
      data-testid="gods-eye-fleet-map"
      data-map-engine={useGoogleEngine ? 'google' : webglSupported ? 'maplibre' : 'radar'}
      className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm flex flex-col h-[600px] relative"
    >
      {/* Map Control Header */}
      <div className="p-4 border-b border-slate-200 bg-white/95 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-bayniks-orange text-sm font-bold shadow-sm">
            <Radio className="w-4 h-4 text-bayniks-orange" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>&ldquo;God&apos;s Eye&rdquo; Real-Time Fleet Radar</span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
            </h3>
            <p className="text-[11px] text-slate-500 font-mono">
              {useGoogleEngine ? 'Google Maps • ' : ''}Live Redis GPS Telemetry • {bikes.length} Total
              Registered Bike{bikes.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1 rounded-xl text-xs font-mono font-bold transition-colors ${
              filter === 'all'
                ? 'bg-bayniks-orange text-white shadow-sm'
                : 'bg-slate-50 border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-white'
            }`}
          >
            All Bikes ({bikes.length})
          </button>

          <button
            type="button"
            onClick={() => setFilter('available')}
            className={`px-3 py-1 rounded-xl text-xs font-mono font-bold transition-colors ${
              filter === 'available'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-50 border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-white'
            }`}
          >
            Available ({bikes.filter((b) => b.status === 'available').length})
          </button>

          <button
            type="button"
            onClick={() => setFilter('busy')}
            className={`px-3 py-1 rounded-xl text-xs font-mono font-bold transition-colors ${
              filter === 'busy'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-slate-50 border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-white'
            }`}
          >
            In Transit ({bikes.filter((b) => b.status === 'busy').length})
          </button>

          <button
            type="button"
            onClick={() => setFilter('mock_flagged')}
            className={`px-3 py-1 rounded-xl text-xs font-mono font-bold transition-colors flex items-center gap-1 ${
              filter === 'mock_flagged'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
            }`}
          >
            <AlertTriangle className="w-3 h-3" />
            <span>Mock GPS ({bikes.filter((b) => b.isMockLocation).length})</span>
          </button>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              title="Refresh radar"
              aria-label="Refresh fleet radar"
              className="p-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-white shadow-sm transition-colors text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-3 text-xs font-mono z-20">
        <input
          type="search"
          id="godseye-fleet-search"
          aria-label="Filter fleet map by plate, rider name, or tracking code"
          name="fleet-search-filter"
          autoComplete="off"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter by plate (KJA-XXX), rider name, or tracking code..."
          className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-bayniks-orange w-full sm:w-96 text-xs shadow-sm font-sans"
        />
        <div className="text-slate-500 text-[11px] hidden sm:block">
          Displaying {filteredBikes.length} of {bikes.length} couriers
        </div>
      </div>

      {/* Google Maps Canvas OR Clustered MapLibre GL Canvas (WebGL) OR Calibrated Radar Fallback */}
      <div className="relative flex-1 bg-slate-100 overflow-hidden flex items-center justify-center select-none">
        {useGoogleEngine ? (
          <div data-testid="gods-eye-google-map-canvas" className="w-full h-full relative">
            <APIProvider apiKey={googleMapsApiKey} onError={() => setGoogleAuthFailed(true)}>
              <GoogleMap
                defaultCenter={LAGOS_CENTER}
                defaultZoom={11.5}
                gestureHandling="greedy"
                mapTypeId={googleMapType}
                streetViewControl={false}
                mapTypeControl={false}
                fullscreenControl={false}
                className="w-full h-full"
              >
                <GoogleFleetOverlays
                  bikes={filteredBikes}
                  spiderOffsets={spiderOffsets}
                  selectedBike={selectedBike}
                  onBikeClick={handleBikeClick}
                  googleMapRef={googleMapRef}
                />
              </GoogleMap>
            </APIProvider>

            <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-1 shadow-md">
              <button
                type="button"
                aria-label="Toggle satellite view"
                data-testid="gods-eye-map-type-toggle"
                onClick={() =>
                  setGoogleMapType((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))
                }
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-bayniks-orange" />
                <span>{googleMapType === 'roadmap' ? 'Satellite' : 'Roadmap'}</span>
              </button>
              <button
                type="button"
                aria-label="Fit all bikes on map"
                data-testid="gods-eye-fit-fleet-btn"
                onClick={handleFitGoogleFleet}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5 text-slate-700" />
                <span>Fit Fleet</span>
              </button>
            </div>

            {filteredBikes.length === 0 && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-20">
                <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm text-center text-xs text-slate-500 font-mono">
                  No bikes match the current filter criteria.
                </div>
              </div>
            )}
          </div>
        ) : webglSupported ? (
          <div
            ref={mapContainerRef}
            className="w-full h-full"
            data-testid="gods-eye-maplibre-canvas"
          />
        ) : (
          <>
            <div className="absolute inset-0 opacity-40 pointer-events-none">
              <div className="absolute inset-0 bg-[radial-gradient(#CBD5E1_1px,transparent_1px)] [background-size:28px_28px]" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] h-[300px] rounded-full border border-slate-300" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[480px] h-[480px] rounded-full border border-slate-300/80" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[660px] h-[660px] rounded-full border border-slate-300/60" />
              <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-slate-300" />
              <div className="absolute left-0 right-0 top-1/2 h-[1px] bg-slate-300" />
            </div>

            <div className="absolute z-10 flex flex-col items-center pointer-events-none">
              <div className="w-8 h-8 rounded-xl bg-white border border-slate-300 flex items-center justify-center text-xs text-bayniks-orange font-bold shadow-sm">
                <svg className="w-5 h-3.5 rounded-xs overflow-hidden" viewBox="0 0 6 4" aria-hidden="true">
                  <rect width="2" height="4" fill="#008751" />
                  <rect x="2" width="2" height="4" fill="#FFFFFF" />
                  <rect x="4" width="2" height="4" fill="#008751" />
                </svg>
              </div>
              <span className="text-[9px] font-mono text-slate-500 font-bold mt-0.5">
                Lagos Fleet Hub
              </span>
            </div>

            {filteredBikes.map((bike) => {
              const deltaLat = (bike.lat - LAGOS_CENTER.lat) * 2600;
              const deltaLng = (bike.lng - LAGOS_CENTER.lng) * 2600;
              const offset = spiderOffsets.get(bike.riderUserId) || {
                offsetX: 0,
                offsetY: 0,
                clusterSize: 1,
                clusterIndex: 0,
              };
              const clampedX = Math.max(-320, Math.min(320, deltaLng + offset.offsetX));
              const clampedY = Math.max(-200, Math.min(200, -deltaLat + offset.offsetY));

              const isSelected = selectedBike?.riderUserId === bike.riderUserId;

              let markerColor = 'bg-slate-600 text-white border-slate-400';
              if (bike.isMockLocation) {
                markerColor = 'bg-rose-600 text-white border-rose-300 animate-bounce shadow-md';
              } else if (bike.status === 'available') {
                markerColor = 'bg-emerald-500 text-white border-emerald-200 shadow-md';
              } else if (bike.status === 'busy') {
                markerColor = 'bg-bayniks-orange text-white border-orange-200 shadow-bolt-glow';
              }

              return (
                <button
                  type="button"
                  key={bike.riderUserId}
                  data-testid={`godseye-bike-marker-${bike.plateNumber}`}
                  data-lnglat={`${bike.lng.toFixed(4)},${bike.lat.toFixed(4)}`}
                  data-spiderfy-offset={`${offset.offsetX},${offset.offsetY}`}
                  aria-label={`${bike.fullName}, plate ${bike.plateNumber}, ${bike.status}, ${bike.speed} km/h`}
                  style={{
                    transform: `translate(${clampedX}px, ${clampedY}px)`,
                  }}
                  onClick={() => handleBikeClick(bike)}
                  className="absolute z-20 hover:z-30 focus-visible:z-30 flex flex-col items-center cursor-pointer group transition-transform duration-300 bg-transparent border-0 p-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C64B16]"
                >
                  <div className="relative">
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center text-xs transition-transform group-hover:scale-125 ${markerColor} ${
                        isSelected ? 'ring-2 ring-slate-900 scale-110 shadow-lg' : ''
                      }`}
                    >
                      <span
                        style={{ transform: `rotate(${bike.bearing}deg)` }}
                        className="inline-block transition-transform"
                      >
                        <Bike className="w-4 h-4" />
                      </span>
                    </div>

                    {bike.isMockLocation && (
                      <span className="absolute -top-2 -right-2 text-[10px] bg-rose-600 text-white px-1 rounded-full font-bold animate-ping">
                        !
                      </span>
                    )}
                  </div>

                  <div className="mt-1 px-1.5 py-0.5 rounded bg-white/95 border border-slate-200 text-[9px] font-mono text-slate-700 whitespace-nowrap shadow-sm flex items-center gap-1 font-semibold">
                    <span className="font-bold text-slate-900">{bike.plateNumber}</span>
                    <span className="text-slate-500">({bike.speed}km/h)</span>
                  </div>
                </button>
              );
            })}

            {filteredBikes.length === 0 && (
              <div className="absolute z-20 p-4 rounded-xl bg-white border border-slate-200 shadow-sm text-center text-xs text-slate-500 font-mono">
                No bikes match the current filter criteria.
              </div>
            )}
          </>
        )}
      </div>

      {/* Selected Bike Quick Inspector Drawer */}
      {selectedBike && (
        <div
          role="region"
          aria-label="Selected bike telemetry"
          className="p-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 z-30 shadow-md"
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center text-base font-bold ${
                selectedBike.isMockLocation
                  ? 'bg-rose-50 border border-rose-200 text-rose-600'
                  : selectedBike.status === 'available'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-600'
                  : 'bg-orange-50 border border-orange-200 text-bayniks-orange'
              }`}
            >
              <Bike className="w-5 h-5" />
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 text-xs">{selectedBike.fullName}</span>
                <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700">
                  {selectedBike.plateNumber}
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                    selectedBike.status === 'available'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : selectedBike.status === 'busy'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {selectedBike.status.toUpperCase()}
                </span>
                {selectedBike.isMockLocation && (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 animate-pulse flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    <span>SPOOF DETECTED</span>
                  </span>
                )}
              </div>

              <div className="text-[11px] font-mono text-slate-500 flex items-center gap-3">
                <span>Phone: {selectedBike.phone}</span>
                <span>• Speed: {selectedBike.speed} km/h</span>
                <span>
                  • Coords: {selectedBike.lat.toFixed(4)}, {selectedBike.lng.toFixed(4)}
                </span>
                {selectedBike.activeTrackingCode && (
                  <span className="text-bayniks-orange font-bold">
                    • Order: {selectedBike.activeTrackingCode}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onInspectRider && (
              <button
                type="button"
                data-testid="radar-inspect-rider-btn"
                onClick={() => onInspectRider(selectedBike)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-all cursor-pointer"
              >
                Rider Profile
              </button>
            )}

            {selectedBike.activeOrderId && onInspectOrder && (
              <button
                type="button"
                data-testid="radar-inspect-order-btn"
                onClick={() => onInspectOrder(selectedBike.activeOrderId!)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-all cursor-pointer"
              >
                Inspect Order
              </button>
            )}

            {selectedBike.activeOrderId && onReassignOrder && (
              <button
                type="button"
                data-testid="radar-reassign-btn"
                onClick={() =>
                  onReassignOrder(
                    selectedBike.activeOrderId!,
                    selectedBike.activeTrackingCode || 'LGS-ACTIVE',
                    selectedBike.riderUserId
                  )
                }
                className="px-3 py-1.5 rounded-xl bg-bayniks-orange hover:bg-bayniks-orangeDark text-white text-xs font-semibold shadow-bolt-glow transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Emergency Reassign</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Close bike telemetry"
              data-testid="radar-close-telemetry-btn"
              onClick={() => setSelectedBike(null)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 text-xs cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
