'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { StyleSpecification } from 'maplibre-gl';
import { LatLng, toGeoJsonPoint } from '@logistics/shared-types';
import { Radio, RefreshCw, Building2, Bike, Flag, Maximize2 } from 'lucide-react';

export interface VendorDispatchedOrder {
  id: string;
  trackingCode: string;
  status: string;
  totalFareKobo: number;
  pickup: {
    address: string;
    landmark: string;
    location: LatLng;
    pickupPin: string;
  };
  stops: Array<{
    id?: string;
    sequenceNumber: number;
    recipientName: string;
    recipientPhone: string;
    dropoffAddress: string;
    dropoffLandmark: string;
    dropoffLocation: LatLng;
    deliveryPin: string;
    status: string;
  }>;
  rider?: {
    id: string;
    fullName: string;
    phone: string;
    plateNumber?: string;
    currentLocation?: { lat: number; lng: number; heading?: number; speedKph?: number } | null;
  } | null;
}

export interface VendorMultiBikeMapProps {
  warehouseLocation: { address: string; landmark: string; location: LatLng };
  orders: VendorDispatchedOrder[];
  onRefresh?: () => void;
  isLoading?: boolean;
  isSocketLive?: boolean;
}

const VENDOR_MAP_STYLE: StyleSpecification = {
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

/** Projects real [lat, lng] offset from hub into calibrated radar viewport coordinates when WebGL is unavailable. */
function projectCalibratedOffset(
  target: LatLng,
  hub: LatLng,
  fallbackIndex: number,
  totalCount: number
): { x: number; y: number } {
  const deltaLat = target.lat - hub.lat;
  const deltaLng = target.lng - hub.lng;

  if (Math.abs(deltaLat) > 0.0005 || Math.abs(deltaLng) > 0.0005) {
    return {
      x: Math.max(-240, Math.min(240, deltaLng * 2200)),
      y: Math.max(-165, Math.min(165, -deltaLat * 2200)),
    };
  }

  const angle = (fallbackIndex * (360 / Math.max(totalCount, 1)) * Math.PI) / 180;
  const radius = 95 + (fallbackIndex % 3) * 35;
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
  };
}

export function VendorMultiBikeMap({
  warehouseLocation,
  orders,
  onRefresh,
  isLoading = false,
  isSocketLive = false,
}: VendorMultiBikeMapProps) {
  const activeOrders = orders.filter(
    (o) => !['delivered', 'cancelled', 'failed'].includes(o.status)
  );

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [webglSupported, setWebglSupported] = useState(false);

  useEffect(() => {
    setWebglSupported(hasWebGLSupport());
  }, []);

  // Initialize MapLibre GL JS map in WebGL-capable browsers
  useEffect(() => {
    if (!webglSupported || !mapContainerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: VENDOR_MAP_STYLE,
      // GOLDEN RULE 4: MapLibre requires strictly [lng, lat]
      center: toGeoJsonPoint(warehouseLocation.location).coordinates,
      zoom: 12.2,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [webglSupported]);

  // Synchronize hub marker + active bike coordinate markers strictly in [lng, lat] order
  useEffect(() => {
    const map = mapRef.current;
    if (!webglSupported || !map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const hubEl = document.createElement('div');
    hubEl.className = 'flex flex-col items-center';
    hubEl.innerHTML = `
      <div style="width:36px;height:36px;border-radius:12px;background:#FF5722;color:#FFFFFF;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(255,87,34,0.45);font-weight:800;font-size:13px;">HUB</div>
      <span style="margin-top:3px;padding:2px 8px;border-radius:9999px;background:#FFFFFF;border:1px solid #E2E8F0;color:#0F172A;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.12);">${warehouseLocation.landmark || 'Central Hub'}</span>
    `;
    const hubMarker = new maplibregl.Marker({ element: hubEl, anchor: 'center' })
      .setLngLat(toGeoJsonPoint(warehouseLocation.location).coordinates)
      .addTo(map);
    markersRef.current.push(hubMarker);

    activeOrders.forEach((order, idx) => {
      const targetCoords: LatLng =
        order.rider?.currentLocation &&
        typeof order.rider.currentLocation.lat === 'number' &&
        typeof order.rider.currentLocation.lng === 'number'
          ? {
              lat: order.rider.currentLocation.lat,
              lng: order.rider.currentLocation.lng,
            }
          : order.stops?.[0]?.dropoffLocation || {
              lat: warehouseLocation.location.lat + ((idx % 3) - 1) * 0.008,
              lng: warehouseLocation.location.lng + ((idx % 2) - 0.5) * 0.008,
            };

      const isAssigned = Boolean(order.rider);
      const riderName = order.rider?.fullName || 'Searching Rider';
      const plate = order.rider?.plateNumber || 'BIKE';

      const bikeEl = document.createElement('div');
      bikeEl.className = 'flex flex-col items-center cursor-pointer';
      bikeEl.setAttribute('data-testid', `vendor-bike-marker-${order.trackingCode}`);
      bikeEl.innerHTML = `
        <div style="padding:4px 8px;border-radius:10px;background:${
          isAssigned ? '#FF5722' : '#FFFFFF'
        };color:${
        isAssigned ? '#FFFFFF' : '#334155'
      };border:2px solid #FFFFFF;box-shadow:0 4px 10px rgba(0,0,0,0.2);font-size:11px;font-weight:800;white-space:nowrap;">
          ${order.trackingCode}
        </div>
        <span style="margin-top:2px;padding:1px 6px;border-radius:6px;background:rgba(255,255,255,0.95);border:1px solid #CBD5E1;color:#1E293B;font-size:9px;font-family:monospace;font-weight:700;white-space:nowrap;">
          ${riderName} (${plate})
        </span>
      `;

      const marker = new maplibregl.Marker({ element: bikeEl, anchor: 'center' })
        .setLngLat(toGeoJsonPoint(targetCoords).coordinates)
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [webglSupported, warehouseLocation, activeOrders]);

  const handleFitBounds = () => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = new maplibregl.LngLatBounds();
    bounds.extend(toGeoJsonPoint(warehouseLocation.location).coordinates);
    activeOrders.forEach((order) => {
      if (order.rider?.currentLocation) {
        bounds.extend([order.rider.currentLocation.lng, order.rider.currentLocation.lat]);
      } else if (order.stops?.[0]?.dropoffLocation) {
        bounds.extend(toGeoJsonPoint(order.stops[0].dropoffLocation).coordinates);
      }
    });
    map.fitBounds(bounds, { padding: 60, maxZoom: 13.5, duration: 500 });
  };

  return (
    <div
      data-testid="vendor-multibike-map"
      className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm flex flex-col h-[520px] text-slate-900"
    >
      {/* Map Header */}
      <div className="p-4 border-b border-slate-100 bg-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-bayniks-orange/20 border border-bayniks-orange flex items-center justify-center text-bayniks-orange">
            <Radio className="w-4 h-4 text-bayniks-orange" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Lagos Live Fleet Radar</span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
            </h3>
            <p className="text-[11px] text-slate-500 font-medium">
              Tracking {activeOrders.length} active motorcycle courier
              {activeOrders.length === 1 ? '' : 's'} across Lagos
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {webglSupported && (
            <button
              type="button"
              onClick={handleFitBounds}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 hover:text-slate-900 transition-colors text-xs font-bold flex items-center gap-1"
              title="Fit active couriers in view"
              aria-label="Fit active couriers in view"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fit All</span>
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 hover:text-slate-900 transition-colors text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh Fleet</span>
            </button>
          )}
        </div>
      </div>

      {/* Live MapLibre Canvas (WebGL) OR Calibrated Coordinate Radar (Headless/jsdom) */}
      <div className="relative flex-1 bg-slate-50 overflow-hidden flex items-center justify-center select-none">
        {webglSupported ? (
          <div ref={mapContainerRef} className="w-full h-full" data-testid="vendor-maplibre-canvas" />
        ) : (
          <>
            {/* Calibrated Concentric Radar Grid */}
            <div className="absolute inset-0 opacity-40 pointer-events-none">
              <div className="absolute inset-0 bg-[radial-gradient(#CBD5E1_1px,transparent_1px)] [background-size:24px_24px]" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[340px] h-[340px] rounded-full border border-slate-300" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full border border-slate-200" />
              <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-slate-200" />
              <div className="absolute left-0 right-0 top-1/2 h-[1px] bg-slate-200" />
            </div>

            {/* Central Warehouse Pin */}
            <div className="absolute z-10 flex flex-col items-center">
              <div className="relative">
                <div className="w-10 h-10 rounded-2xl bg-bayniks-orange border-2 border-white shadow-bolt-glow flex items-center justify-center text-lg text-white">
                  <Building2 className="w-5 h-5 text-white" />
                </div>
                <div className="absolute -inset-1 rounded-2xl bg-bayniks-orange/30 animate-ping -z-10" />
              </div>
              <div className="mt-1 px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-mono font-bold text-slate-900 text-center whitespace-nowrap shadow-md">
                {warehouseLocation.landmark || 'Warehouse Hub'}
              </div>
            </div>

            {/* Active Dispatched Couriers Projected From Real [lat, lng] Coordinates */}
            {activeOrders.map((order, idx) => {
              const targetCoords: LatLng =
                order.rider?.currentLocation &&
                typeof order.rider.currentLocation.lat === 'number' &&
                typeof order.rider.currentLocation.lng === 'number'
                  ? {
                      lat: order.rider.currentLocation.lat,
                      lng: order.rider.currentLocation.lng,
                    }
                  : order.stops?.[0]?.dropoffLocation || warehouseLocation.location;

              const { x: offsetX, y: offsetY } = projectCalibratedOffset(
                targetCoords,
                warehouseLocation.location,
                idx,
                activeOrders.length
              );

              const isAssigned = !!order.rider;
              const riderName = order.rider?.fullName || 'Searching Rider';
              const plate = order.rider?.plateNumber || 'BIKE';

              return (
                <div
                  key={order.id}
                  data-testid={`vendor-bike-marker-${order.trackingCode}`}
                  data-coords={`${targetCoords.lat.toFixed(4)},${targetCoords.lng.toFixed(4)}`}
                  style={{
                    transform: `translate(${offsetX}px, ${offsetY}px)`,
                  }}
                  className="absolute z-20 flex flex-col items-center transition-all duration-700"
                >
                  <svg
                    className="absolute pointer-events-none -z-10"
                    style={{
                      width: Math.abs(offsetX) + 20,
                      height: Math.abs(offsetY) + 20,
                      left: offsetX >= 0 ? -offsetX : 0,
                      top: offsetY >= 0 ? -offsetY : 0,
                    }}
                  >
                    <line
                      x1={offsetX >= 0 ? offsetX : 0}
                      y1={offsetY >= 0 ? offsetY : 0}
                      x2={offsetX >= 0 ? 0 : -offsetX}
                      y2={offsetY >= 0 ? 0 : -offsetY}
                      stroke={isAssigned ? '#FF6D1F' : '#94A3B8'}
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                      className="animate-pulse"
                    />
                  </svg>

                  <div className="relative group cursor-pointer">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center text-sm shadow-md transition-transform group-hover:scale-110 ${
                        isAssigned
                          ? 'bg-bayniks-orange text-white border-white shadow-bolt-glow'
                          : 'bg-white text-slate-500 border-slate-300'
                      }`}
                    >
                      <Bike className="w-5 h-5" />
                    </div>
                    {isAssigned && (
                      <div className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
                    )}

                    <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 hidden group-hover:block w-48 p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] text-slate-900 shadow-xl z-30 pointer-events-none">
                      <div className="font-mono font-bold text-bayniks-orange">
                        {order.trackingCode}
                      </div>
                      <div className="text-slate-800 font-bold truncate">
                        {riderName} ({plate})
                      </div>
                      <div className="text-slate-500 text-[10px] mt-1 font-medium">
                        GPS: {targetCoords.lat.toFixed(4)}, {targetCoords.lng.toFixed(4)} •{' '}
                        {order.status}
                      </div>
                    </div>
                  </div>

                  <div className="mt-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[9px] font-mono font-bold text-slate-700 whitespace-nowrap shadow-2xs">
                    {order.trackingCode}
                  </div>
                </div>
              );
            })}

            {activeOrders.length === 0 && (
              <div className="absolute z-20 text-center max-w-xs p-4 rounded-2xl bg-white border border-slate-200 text-slate-600 text-xs shadow-sm">
                <Flag className="w-7 h-7 text-bayniks-orange mx-auto mb-1" />
                <div className="font-bold text-slate-900">No Active Bike Runs</div>
                <p className="text-[11px] mt-1 text-slate-500 font-medium">
                  Upload a batch CSV or load the demo to dispatch express courier runs.
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Manifest Fleet Bar */}
      <div className="p-3 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-600 overflow-x-auto">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5 text-slate-900 font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-bayniks-orange inline-block shrink-0" />
            <span>Central Hub: {warehouseLocation.landmark || 'Lagos'}</span>
          </span>
          <span className="flex items-center gap-1.5 text-emerald-700 font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shrink-0" />
            <span>Active Couriers: {activeOrders.length}</span>
          </span>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
          {isSocketLive && (
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" title="Socket connected" />
          )}
          <span>Real-Time Telemetry: 5s Redis Sync</span>
        </span>
      </div>
    </div>
  );
}
