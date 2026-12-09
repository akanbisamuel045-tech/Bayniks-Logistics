'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { io, Socket } from 'socket.io-client';
import {
  PublicTrackingResponse,
  OrderStatus,
  formatNaira,
  computeRemainingDistanceAndEta,
  decodeGooglePolyline,
  LatLng,
  SOCKET_EVENTS,
} from '@logistics/shared-types';
import { OrderStatusBadge } from '@logistics/ui';
import { Zap, MessageSquare, AlertTriangle, Check, Bike, Star, Phone, ShieldCheck } from 'lucide-react';
import type { LiveTelemetryPoint } from '../../../components/LiveTrackingMap';
import { resolveApiOrigin, getStoredAuth } from '../../../lib/runtime';

const LiveTrackingMap = dynamic(
  () => import('../../../components/LiveTrackingMap').then((mod) => mod.LiveTrackingMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[320px] bg-slate-100 flex flex-col items-center justify-center text-slate-500 text-xs font-mono space-y-2">
        <div className="w-8 h-8 border-2 border-bayniks-orange border-t-transparent rounded-full animate-spin" />
        <span>Initializing Bayniks Tactical Cartography...</span>
      </div>
    ),
  }
);

export default function TrackingPage({
  params,
}: {
  params: { trackingCode: string };
}) {
  const { trackingCode } = params;
  const [trackingData, setTrackingData] = useState<PublicTrackingResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorType, setErrorType] = useState<'not_found' | 'server_error' | null>(null);
  const [shareUrl, setShareUrl] = useState<string>(
    `https://bayniks.com/track/${trackingCode}`
  );

  // Live telemetry state
  const [liveTelemetry, setLiveTelemetry] = useState<LiveTelemetryPoint | null>(null);
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  // Simulation mode state
  const [isSimulating, setIsSimulating] = useState(false);
  const simulationTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Stage R7: Post-delivery Rate Rider & Dispute states
  const [isRateModalOpen, setIsRateModalOpen] = useState(false);
  const [selectedStars, setSelectedStars] = useState<number>(5);
  const [ratingComment, setRatingComment] = useState('');
  const [isRatingSubmitting, setIsRatingSubmitting] = useState(false);
  const [ratingNotice, setRatingNotice] = useState<string | null>(null);

  const [isDisputeModalOpen, setIsDisputeModalOpen] = useState(false);
  const [disputeTopic, setDisputeTopic] = useState('Package issue');
  const [disputeDetails, setDisputeDetails] = useState('');
  const [disputeNotice, setDisputeNotice] = useState<string | null>(null);
  const [isDisputeSubmitting, setIsDisputeSubmitting] = useState(false);

  // Sync deterministic share URL after client mount (prevents SSR/CSR href hydration mismatch)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setShareUrl(window.location.href);
    }
  }, [trackingCode]);

  // 1. Initial & refresh REST fetch for Order & Assigned Rider
  const fetchTracking = useCallback(async (showSpinner = true) => {
    try {
      if (showSpinner) setIsLoading(true);
      setError(null);
      setErrorType(null);
      const res = await fetch(`/api/v1/orders/track/${trackingCode.toUpperCase()}`);
      if (!res.ok) {
        if (res.status === 404 || res.status === 400) {
          setErrorType('not_found');
          setError('Tracking code not found or invalid');
        } else {
          setErrorType('server_error');
          setError(`Tracking server error (${res.status}). Please retry shortly.`);
        }
        return;
      }
      const data: PublicTrackingResponse = await res.json();
      setTrackingData(data);
      if (data.liveTelemetry) {
        setLiveTelemetry({
          lat: data.liveTelemetry.lat,
          lng: data.liveTelemetry.lng,
          bearing: data.liveTelemetry.bearing,
          speed: data.liveTelemetry.speed,
          accuracy: data.liveTelemetry.accuracy,
          timestamp: data.liveTelemetry.updatedAt,
        });
      }
    } catch (err: any) {
      setErrorType('server_error');
      setError(err?.message || 'Unable to connect to tracking server');
    } finally {
      if (showSpinner) setIsLoading(false);
    }
  }, [trackingCode]);

  useEffect(() => {
    if (trackingCode) {
      void fetchTracking(true);
    }
  }, [trackingCode, fetchTracking]);

  // 2. Real-Time Socket.io Connection
  useEffect(() => {
    if (!trackingCode) return;

    const socketUrl = resolveApiOrigin();

    const socket = io(socketUrl, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setIsSocketConnected(true);
      socket.emit(SOCKET_EVENTS.TRACK_SUBSCRIBE, { trackingCode: trackingCode.toUpperCase() });
    });

    socket.on('disconnect', () => {
      setIsSocketConnected(false);
    });

    socket.on(SOCKET_EVENTS.TRACK_SNAPSHOT, (snapshot: any) => {
      if (snapshot.status) {
        setTrackingData((prev) => (prev ? { ...prev, status: snapshot.status } : prev));
      }
      if (snapshot.telemetry) {
        setLiveTelemetry({
          lat: snapshot.telemetry.lat,
          lng: snapshot.telemetry.lng,
          bearing: snapshot.telemetry.bearing,
          speed: snapshot.telemetry.speed,
          accuracy: snapshot.telemetry.accuracy,
          timestamp: snapshot.telemetry.timestamp,
        });
      }
    });

    socket.on(SOCKET_EVENTS.TRACKING_UPDATE, (update: any) => {
      if (update.trackingCode === trackingCode.toUpperCase()) {
        setLiveTelemetry({
          lat: update.lat,
          lng: update.lng,
          bearing: update.bearing || 0,
          speed: update.speed || 0,
          accuracy: update.accuracy || 10,
          timestamp: update.updatedAt || Date.now(),
        });
        if (update.status) {
          setTrackingData((prev) => (prev ? { ...prev, status: update.status } : prev));
        }
      }
    });

    socket.on(SOCKET_EVENTS.ORDER_STATUS_UPDATE, (update: any) => {
      if (!update) return;
      if (
        update.trackingCode &&
        String(update.trackingCode).toUpperCase() !== trackingCode.toUpperCase()
      ) {
        return;
      }
      if (update.status) {
        setTrackingData((prev) => (prev ? { ...prev, status: update.status } : prev));
      }
      if (update.status === 'rider_assigned') {
        void fetchTracking(false);
      }
    });

    return () => {
      socket.emit(SOCKET_EVENTS.TRACK_UNSUBSCRIBE, { trackingCode: trackingCode.toUpperCase() });
      socket.disconnect();
    };
  }, [trackingCode, fetchTracking]);

  // Decode route coordinates
  const routeCoordinates = useMemo(() => {
    if (trackingData?.encodedRoutePolyline) {
      try {
        return decodeGooglePolyline(trackingData.encodedRoutePolyline);
      } catch {
        return [];
      }
    }
    return [];
  }, [trackingData?.encodedRoutePolyline]);

  // Compute live remaining ETA and distance
  const dynamicEta = useMemo(() => {
    if (!liveTelemetry || routeCoordinates.length === 0) {
      if (trackingData?.estimatedDistanceKm) {
        return {
          remainingDistanceKm: trackingData.estimatedDistanceKm,
          etaMinutes: Math.round(trackingData.estimatedDistanceKm * 2.5),
        };
      }
      return null;
    }

    const currentPos: LatLng = { lat: liveTelemetry.lat, lng: liveTelemetry.lng };
    const activeStop =
      trackingData?.stops?.find((s) => s.status !== 'delivered') ||
      trackingData?.stops?.[trackingData.stops.length - 1];
    const targetPos =
      activeStop?.dropoffLocation ||
      (routeCoordinates.length > 0 ? routeCoordinates[routeCoordinates.length - 1]! : currentPos);
    return computeRemainingDistanceAndEta(currentPos, targetPos, liveTelemetry.speed || 25);
  }, [liveTelemetry, routeCoordinates, trackingData?.estimatedDistanceKm, trackingData?.stops]);

  // Local Client Simulation Mode
  const toggleSimulation = () => {
    if (isSimulating) {
      if (simulationTimerRef.current) clearInterval(simulationTimerRef.current);
      setIsSimulating(false);
      return;
    }

    if (routeCoordinates.length < 2) return;

    setIsSimulating(true);
    let stepIndex = 0;
    const totalSteps = routeCoordinates.length;

    simulationTimerRef.current = setInterval(() => {
      stepIndex = (stepIndex + 1) % totalSteps;
      const targetCoord = routeCoordinates[stepIndex]!;
      const nextCoord = routeCoordinates[(stepIndex + 1) % totalSteps]!;

      const dLat = nextCoord.lat - targetCoord.lat;
      const dLng = nextCoord.lng - targetCoord.lng;
      let calculatedBearing = (Math.atan2(dLng, dLat) * 180) / Math.PI;
      if (calculatedBearing < 0) calculatedBearing += 360;

      setLiveTelemetry({
        lat: targetCoord.lat,
        lng: targetCoord.lng,
        bearing: Math.round(calculatedBearing),
        speed: 38 + Math.sin(stepIndex) * 8,
        accuracy: 8,
        timestamp: Date.now(),
      });
    }, 1500);
  };

  useEffect(() => {
    return () => {
      if (simulationTimerRef.current) clearInterval(simulationTimerRef.current);
    };
  }, []);

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Track my Bayniks express delivery live: ${shareUrl}`
  )}`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* Top Navigation Bar */}
      <header className="h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-30 px-4 md:px-6 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <Link
            href="/"
            aria-label="Back to Bayniks Home"
            className="w-10 h-10 rounded-xl bg-bayniks-orange text-white flex items-center justify-center font-bold text-lg shadow-bolt-glow hover:scale-105 transition-transform"
          >
            <Zap className="w-5 h-5 text-white" />
          </Link>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-mono font-bold text-sm tracking-wider text-slate-900">BAYNIKS</span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-bayniks-orange/15 text-bayniks-orange border border-bayniks-orange/30 font-bold">
                LIVE GPS RADAR
              </span>
            </div>
            <div className="text-[11px] text-slate-500 font-mono">
              Waybill: {trackingCode.toUpperCase()}
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2 md:space-x-3">
          {/* WhatsApp Share Link */}
          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share tracking link on WhatsApp"
            className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center space-x-1.5 transition-all shadow-sm"
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden sm:inline">Share on WhatsApp</span>
          </a>

          {/* Socket.io Live Status Pill */}
          <div
            className={`flex items-center space-x-2 px-3 py-1 rounded-full text-xs font-mono font-bold border ${
              isSocketConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isSocketConnected ? 'bg-emerald-500 animate-ping' : 'bg-amber-500'
              }`}
            />
            <span className="hidden sm:inline">
              {isSocketConnected ? 'TELEMETRY LIVE' : 'RECONNECTING'}
            </span>
          </div>

          <Link
            href="/"
            className="text-xs text-slate-700 hover:text-slate-900 px-3 py-1.5 rounded-xl bg-white border border-slate-200 shadow-sm transition-colors font-semibold"
          >
            New Waybill
          </Link>
        </div>
      </header>

      {/* Main Content Viewport */}
      {isLoading ? (
        <div className="flex-1 flex flex-col items-center justify-center space-y-3">
          <div className="w-10 h-10 border-4 border-bayniks-orange border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-mono text-slate-500">Loading Bayniks live telemetry...</span>
        </div>
      ) : error || !trackingData ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="w-8 h-8 text-rose-500" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            {errorType === 'server_error' ? 'Tracking Service Unavailable' : 'Waybill Not Found'}
          </h2>
          <p className="text-xs text-slate-500 max-w-sm">
            {errorType === 'server_error' ? (
              error || 'We could not reach the live tracking server right now. Please try again.'
            ) : (
              <>
                We could not locate shipment with tracking code{' '}
                <span className="font-mono text-slate-900 font-bold">{trackingCode}</span>. Please
                verify your waybill number.
              </>
            )}
          </p>
          <div className="flex items-center gap-3">
            {errorType === 'server_error' && (
              <button
                type="button"
                onClick={() => void fetchTracking(true)}
                className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl transition-all"
              >
                Retry Connection
              </button>
            )}
            <Link
              href="/"
              className="px-5 py-2.5 bg-bayniks-orange hover:bg-bayniks-orangeDark text-white font-semibold text-xs rounded-xl shadow-bolt-glow transition-all"
            >
              Return to Console Home
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* Map Column (Left / Top) */}
          <div className="lg:col-span-7 h-[380px] lg:h-auto min-h-[380px] relative border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-100">
            <LiveTrackingMap
              pickup={trackingData.pickup}
              stops={trackingData.stops}
              encodedPolyline={trackingData.encodedRoutePolyline}
              riderTelemetry={liveTelemetry}
              status={trackingData.status}
              onSimulateClick={toggleSimulation}
              isSimulating={isSimulating}
              className="w-full h-full"
            />
          </div>

          {/* Details & Itinerary Drawer (Right / Bottom) */}
          <div className="lg:col-span-5 p-4 md:p-6 space-y-5 overflow-y-auto max-h-[calc(100vh-64px)] bg-slate-50">
            {/* Status & Tracking Code Card */}
            <div className="clay-card rounded-3xl p-5 shadow-sm bg-white border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block font-semibold">
                    Waybill Tracking ID
                  </span>
                  <div className="text-2xl font-black font-mono text-bayniks-orange tracking-wider mt-0.5">
                    {trackingData.trackingCode}
                  </div>
                </div>
                <OrderStatusBadge status={trackingData.status} />
              </div>

              {/* Live Distance & ETA Pills */}
              {dynamicEta && (
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200">
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-2xl">
                    <span className="text-[10px] uppercase font-mono text-slate-500 block font-semibold">
                      Estimated Arrival
                    </span>
                    <span className="text-lg font-bold text-bayniks-orange font-mono">
                      ~{dynamicEta.etaMinutes}{' '}
                      <span className="text-xs text-slate-500 font-normal">mins</span>
                    </span>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-2xl">
                    <span className="text-[10px] uppercase font-mono text-slate-500 block font-semibold">
                      Remaining Distance
                    </span>
                    <span className="text-lg font-bold text-slate-900 font-mono">
                      {dynamicEta.remainingDistanceKm}{' '}
                      <span className="text-xs text-slate-500 font-normal">km</span>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Assigned Rider Card */}
            {trackingData.assignedRider ? (
              <div className="clay-card rounded-3xl p-5 shadow-sm bg-white border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
                    Assigned Dispatch Rider
                  </span>
                  <span className="inline-flex items-center text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">
                    <Check className="w-3 h-3 mr-1" /> Verified Fleet Partner
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-bayniks-orange flex items-center justify-center text-xl font-black text-white shadow-bolt-glow">
                      {trackingData.assignedRider.fullName.slice(0, 1)}
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base leading-tight">
                        {trackingData.assignedRider.fullName}
                      </h3>
                      <div className="text-xs text-slate-500 flex items-center space-x-2 mt-0.5 font-medium">
                        <span className="capitalize flex items-center gap-1">
                          {trackingData.assignedRider.vehicleType === 'bike' ? (
                            <>
                              <Bike className="w-3.5 h-3.5 text-bayniks-orange" />
                              <span>Motorcycle</span>
                            </>
                          ) : (
                            trackingData.assignedRider.vehicleType
                          )}
                        </span>
                        {trackingData.assignedRider.plateNumber && (
                          <>
                            <span>•</span>
                            <span className="font-mono text-slate-800 font-bold uppercase">
                              {trackingData.assignedRider.plateNumber}
                            </span>
                          </>
                        )}
                        <span>•</span>
                        <span className="text-amber-500 font-bold flex items-center gap-1">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400 inline" />
                          <span>{trackingData.assignedRider.rating.toFixed(1)}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Link
                      href={`/chat?waybill=${encodeURIComponent(trackingData.trackingCode)}&courier=${encodeURIComponent(trackingData.assignedRider.fullName)}`}
                      data-testid="track-chat-courier-link"
                      className="p-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl transition-all active:scale-95 flex items-center justify-center"
                      title="Chat with courier"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </Link>
                    <a
                      href={`tel:${trackingData.assignedRider.phone}`}
                      className="p-3 bg-bayniks-orange hover:bg-bayniks-orangeDark text-white rounded-xl transition-all shadow-bolt-glow active:scale-95 flex items-center justify-center"
                      title="Direct call to rider"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  </div>
                </div>

                {/* Post-delivery Rate Rider & Order Dispute Triggers */}
                <div className="pt-3 border-t border-slate-100 flex items-center gap-2 flex-wrap">
                  {trackingData.status === 'delivered' && (
                    trackingData.riderRating?.rating ? (
                      <div
                        data-testid="submitted-rider-rating-badge"
                        className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        <span>Rated {trackingData.riderRating.rating}/5 Stars</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setRatingNotice(null);
                          setIsRateModalOpen(true);
                        }}
                        data-testid="rate-rider-trigger-btn"
                        className="px-3.5 py-2 rounded-xl bg-[#FF6D1F] hover:bg-[#EA580C] text-white text-xs font-extrabold flex items-center gap-1.5"
                      >
                        <Star className="w-3.5 h-3.5 fill-white" />
                        <span>Rate Rider</span>
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setDisputeNotice(null);
                      setIsDisputeModalOpen(true);
                    }}
                    data-testid="track-dispute-trigger-btn"
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-bayniks-orange" />
                    <span>Report Issue / Dispute</span>
                  </button>
                </div>

                {disputeNotice && (
                  <div
                    data-testid="track-dispute-confirmation"
                    className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                  >
                    {disputeNotice}
                  </div>
                )}
              </div>
            ) : (
              <div className="clay-card rounded-3xl p-4 text-center space-y-1 bg-white border border-slate-200 shadow-sm">
                <span className="text-xs font-semibold text-slate-800">Searching Dispatch Fleet</span>
                <p className="text-[11px] text-slate-500">
                  Broadcasting order to nearby qualified motorcycle couriers in Lagos...
                </p>
              </div>
            )}

            {/* Multi-Stop Itinerary Timeline */}
            <div className="clay-card rounded-3xl p-5 shadow-sm bg-white border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
                  Route Waypoints ({1 + trackingData.stops.length})
                </span>
                <span className="text-xs font-mono font-bold text-bayniks-orange">
                  {formatNaira(trackingData.totalFareKobo)}
                </span>
              </div>

              <div className="space-y-4 border-l-2 border-slate-200 ml-2.5 pl-4">
                {/* Pickup */}
                <div className="relative">
                  <div className="absolute -left-[22px] top-1 w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-white" />
                  <div className="text-[11px] font-mono font-bold text-emerald-600">PICKUP</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {trackingData.pickup.address}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Landmark: {trackingData.pickup.landmark}
                  </div>
                </div>

                {/* Dropoffs */}
                {trackingData.stops.map((stop) => {
                  const isDelivered = stop.status === 'delivered';
                  return (
                    <div key={stop.sequenceNumber} className="relative pt-2">
                      <div
                        className={`absolute -left-[22px] top-3 w-3 h-3 rounded-full ring-4 ring-white ${
                          isDelivered ? 'bg-emerald-500' : 'bg-sky-500'
                        }`}
                      />
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono font-bold text-sky-600">
                          STOP {stop.sequenceNumber}: {stop.recipientName}
                        </span>
                        <span
                          className={`text-[9px] uppercase font-mono px-2 py-0.5 rounded font-bold ${
                            isDelivered
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {stop.status}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        {stop.dropoffAddress}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Landmark: {stop.dropoffLandmark}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Package: {stop.packageDescription}
                      </div>
                      {stop.proofOfDeliveryPhotoUrl && (
                        <div
                          data-testid={`pod-photo-card-${stop.sequenceNumber}`}
                          className="mt-2.5 p-2.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-700">
                              Verified Proof of Delivery Photo
                            </span>
                            <a
                              href={stop.proofOfDeliveryPhotoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-bold text-bayniks-orange hover:underline"
                            >
                              View Full
                            </a>
                          </div>
                          <img
                            src={stop.proofOfDeliveryPhotoUrl}
                            alt={`Proof of delivery for Stop ${stop.sequenceNumber}`}
                            className="w-full h-36 object-cover rounded-xl border border-slate-200"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Anti-Fraud Security Notice */}
            <div className="clay-card rounded-2xl p-4 text-xs text-slate-600 flex items-start space-x-3 bg-white border border-slate-200 shadow-sm">
              <ShieldCheck className="w-5 h-5 text-bayniks-orange flex-shrink-0" />
              <div className="space-y-1">
                <span className="font-bold text-slate-900 block">Anti-Fraud PIN Shield</span>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Verification PINs are strictly hidden from this public link. The 4-digit pickup
                  PIN is delivered only to the sender, and the delivery PIN to the recipient via Termii DND SMS and WhatsApp.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Post-Delivery Rate Rider Modal */}
      {isRateModalOpen && trackingData && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            data-testid="rate-rider-modal"
            className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4 border border-slate-200 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-slate-900">
              Rate Your Courier ({trackingData.assignedRider?.fullName})
            </h3>
            <div className="flex items-center gap-2 justify-center py-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setSelectedStars(star)}
                  data-testid={`rate-star-${star}`}
                  aria-label={`${star} Star`}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition ${
                    selectedStars >= star
                      ? 'bg-[#FF6D1F] text-white border-[#FF6D1F]'
                      : 'bg-slate-50 text-slate-400 border-slate-200'
                  }`}
                >
                  <Star className={`w-5 h-5 ${selectedStars >= star ? 'fill-white' : ''}`} />
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={ratingComment}
              onChange={(e) => setRatingComment(e.target.value)}
              placeholder="Optional delivery feedback..."
              data-testid="rate-rider-comment-input"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs bg-slate-50"
            />
            {ratingNotice && (
              <div className="text-xs font-semibold text-rose-600">{ratingNotice}</div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsRateModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRatingSubmitting}
                data-testid="submit-rider-rating-btn"
                onClick={async () => {
                  const { token } = getStoredAuth();
                  if (!token) {
                    setRatingNotice('Please sign in as the order sender to submit a rating.');
                    return;
                  }
                  setIsRatingSubmitting(true);
                  setRatingNotice(null);
                  try {
                    const res = await fetch(
                      `/api/v1/orders/${encodeURIComponent(trackingData.trackingCode)}/rate-rider`,
                      {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                          rating: selectedStars,
                          comment: ratingComment.trim() || undefined,
                        }),
                      }
                    );
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) {
                      setRatingNotice(data.error || 'Could not submit courier rating.');
                      return;
                    }
                    setTrackingData((prev) =>
                      prev
                        ? {
                            ...prev,
                            riderRating: {
                              rating: selectedStars,
                              comment: ratingComment.trim() || undefined,
                              ratedAt: new Date().toISOString(),
                            },
                          }
                        : prev
                    );
                    setIsRateModalOpen(false);
                  } catch {
                    setRatingNotice('Network error submitting rating.');
                  } finally {
                    setIsRatingSubmitting(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#FF6D1F] text-white text-xs font-extrabold hover:bg-[#EA580C]"
              >
                {isRatingSubmitting ? 'Submitting...' : 'Submit Rating'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Dispute Modal on Tracking Page */}
      {isDisputeModalOpen && trackingData && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            data-testid="track-dispute-modal"
            className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4 border border-slate-200 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-slate-900">
              Open Order Dispute (#{trackingData.trackingCode})
            </h3>
            <input
              type="text"
              value={disputeTopic}
              onChange={(e) => setDisputeTopic(e.target.value)}
              data-testid="track-dispute-topic-input"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold bg-slate-50"
            />
            <textarea
              rows={3}
              value={disputeDetails}
              onChange={(e) => setDisputeDetails(e.target.value)}
              placeholder="Explain the delivery issue..."
              data-testid="track-dispute-details-input"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs bg-slate-50"
            />
            {disputeNotice && (
              <div className="text-xs font-semibold text-rose-600">{disputeNotice}</div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsDisputeModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDisputeSubmitting}
                data-testid="submit-track-dispute-btn"
                onClick={async () => {
                  const { token } = getStoredAuth();
                  if (!token) {
                    setDisputeNotice('Please sign in to submit an official order dispute.');
                    return;
                  }
                  setIsDisputeSubmitting(true);
                  try {
                    const res = await fetch(
                      `/api/v1/orders/${encodeURIComponent(trackingData.trackingCode)}/disputes`,
                      {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                          topic: disputeTopic.trim() || 'Delivery issue',
                          details: disputeDetails.trim() || undefined,
                        }),
                      }
                    );
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) {
                      setDisputeNotice(data.error || 'Could not submit dispute.');
                      return;
                    }
                    setDisputeNotice(`Dispute ticket ${data.ticketId || 'DIS-LOGGED'} submitted.`);
                    setIsDisputeModalOpen(false);
                    setDisputeDetails('');
                  } catch {
                    setDisputeNotice('Network error filing dispute.');
                  } finally {
                    setIsDisputeSubmitting(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold"
              >
                {isDisputeSubmitting ? 'Filing...' : 'Submit Dispute'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
