'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import {
  PublicTrackingResponse,
  formatNaira,
  computeRemainingDistanceAndEta,
  decodeGooglePolyline,
  LatLng,
  SOCKET_EVENTS,
} from '@logistics/shared-types';
import { OrderStatusBadge } from '@logistics/ui';
import {
  X,
  ArrowLeft,
  Plus,
  Share2,
  MessageSquare,
  AlertTriangle,
  Bike,
  Star,
  Phone,
  ShieldCheck,
  CreditCard,
  Copy,
  Check,
} from 'lucide-react';
import type { LiveTelemetryPoint } from '../../../components/LiveTrackingMap';
import { resolveApiOrigin, getStoredAuth } from '../../../lib/runtime';
import { navigateBackOrHome } from '../../../lib/navigation';
import {
  CancelDeliveryModal,
  isOrderCancellableByCustomer,
} from '../../../components/CancelDeliveryModal';

const LiveTrackingMap = dynamic(
  () => import('../../../components/LiveTrackingMap').then((mod) => mod.LiveTrackingMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[340px] bg-[#EEF2F5] flex flex-col items-center justify-center text-slate-500 text-xs font-medium space-y-2">
        <div className="w-7 h-7 border-2 border-[#FF5722] border-t-transparent rounded-full animate-spin" />
        <span>Loading street map...</span>
      </div>
    ),
  }
);

function shortenPlaceLabel(address?: string): string {
  if (!address) return 'Lagos';
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]}, ${parts[1]}`;
  return parts[0] || address;
}

function formatEtaClock(etaMinutes: number | null | undefined): string | null {
  if (typeof etaMinutes !== 'number' || !Number.isFinite(etaMinutes) || etaMinutes <= 0) {
    return null;
  }
  const target = new Date(Date.now() + etaMinutes * 60000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export default function TrackingPage({
  params,
}: {
  params: { trackingCode: string };
}) {
  const router = useRouter();
  const { trackingCode } = params;
  const [trackingData, setTrackingData] = useState<PublicTrackingResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorType, setErrorType] = useState<'not_found' | 'server_error' | null>(null);
  const [shareUrl, setShareUrl] = useState<string>(
    `https://bayniks.com/track/${trackingCode}`
  );
  const [pinCopied, setPinCopied] = useState(false);

  // Live telemetry state
  const [liveTelemetry, setLiveTelemetry] = useState<LiveTelemetryPoint | null>(null);
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const socketRef = useRef<Socket | null>(null);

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

  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);

  // Sync deterministic share URL after client mount (prevents SSR/CSR href hydration mismatch)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setShareUrl(window.location.href);
    }
  }, [trackingCode]);

  // 1. Initial & refresh REST fetch for Order, Assigned Rider, and 5km Nearby Bikes
  const fetchTracking = useCallback(
    async (showSpinner = true) => {
      try {
        if (showSpinner) setIsLoading(true);
        else setIsRefreshing(true);
        setError(null);
        setErrorType(null);

        const { token } = getStoredAuth();
        const res = await fetch(`/api/v1/orders/track/${trackingCode.toUpperCase()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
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
        setIsRefreshing(false);
      }
    },
    [trackingCode]
  );

  useEffect(() => {
    if (trackingCode) {
      void fetchTracking(true);
    }
  }, [trackingCode, fetchTracking]);

  // Periodic REST polling backup so live rider location & status stay fresh if WebSocket drops
  useEffect(() => {
    if (!trackingCode || !trackingData) return;
    const isTerminal =
      trackingData.status === 'delivered' || trackingData.status === 'cancelled';
    if (isTerminal) return;

    const interval = setInterval(() => {
      void fetchTracking(false);
    }, 5000);
    return () => clearInterval(interval);
  }, [trackingCode, trackingData?.status, fetchTracking]);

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
      if (String(update?.trackingCode || '').toUpperCase() === trackingCode.toUpperCase()) {
        setLiveTelemetry({
          lat: update.lat,
          lng: update.lng,
          bearing: update.bearing || 0,
          speed: update.speed || 0,
          accuracy: update.accuracy || 10,
          timestamp: update.updatedAt || Date.now(),
        });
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
        const mins = Math.max(3, Math.round(trackingData.estimatedDistanceKm * 2.5));
        return {
          remainingDistanceKm: trackingData.estimatedDistanceKm,
          etaMinutes: mins,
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

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Track my Bayniks express delivery live: ${shareUrl}`
  )}`;

  const activeDropoff =
    trackingData?.stops?.find((s) => s.status !== 'delivered') ||
    trackingData?.stops?.[trackingData.stops.length - 1];

  const pickupLabel = shortenPlaceLabel(trackingData?.pickup.address);
  const dropoffLabel = shortenPlaceLabel(activeDropoff?.dropoffAddress);
  const etaClock = formatEtaClock(dynamicEta?.etaMinutes);
  const nearbyBikes = trackingData?.nearbyBikes || [];
  const podStops = (trackingData?.stops || []).filter((s) => Boolean(s.proofOfDeliveryPhotoUrl));

  return (
    <div className="min-h-screen bg-[#EEF2F5] text-zinc-900 flex flex-col font-sans relative">
      {/* Keep deterministic SSR/CSR WhatsApp share link available */}
      <div className="sr-only">
        <a href={whatsappShareUrl} target="_blank" rel="noopener noreferrer">
          Share tracking link on WhatsApp
        </a>
      </div>

      {isLoading ? (
        <div className="flex-1 flex flex-col items-center justify-center space-y-3 bg-white">
          <div className="w-9 h-9 border-3 border-[#FF5722] border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-medium text-zinc-500">Loading live delivery map...</span>
        </div>
      ) : error || !trackingData ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 bg-white">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="w-8 h-8 text-rose-500" />
          </div>
          <h2 className="text-xl font-bold text-zinc-900">
            {errorType === 'server_error' ? 'Tracking Service Unavailable' : 'Waybill Not Found'}
          </h2>
          <p className="text-xs text-zinc-500 max-w-sm">
            {errorType === 'server_error' ? (
              error || 'We could not reach the live tracking server right now. Please try again.'
            ) : (
              <>
                We could not locate shipment with tracking code{' '}
                <span className="font-mono text-zinc-900 font-bold">{trackingCode}</span>. Please
                verify your waybill number.
              </>
            )}
          </p>
          <div className="flex items-center gap-3">
            {errorType === 'server_error' && (
              <button
                type="button"
                onClick={() => void fetchTracking(true)}
                className="px-5 py-2.5 bg-zinc-900 hover:bg-black text-white font-semibold text-xs rounded-full transition-all"
              >
                Retry Connection
              </button>
            )}
            <Link
              href="/"
              className="px-5 py-2.5 bg-[#18181B] hover:bg-black text-white font-semibold text-xs rounded-full transition-all"
            >
              Return Home
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-screen relative">
          {/* Map Area (Full-bleed upper canvas on mobile & tablet) */}
          <div className="relative h-[56vh] min-h-[380px]">
            {/* Floating Top Route Pill Bar (Image-2 style: [X] Pickup -> Dropoff [+]) */}
            <div className="absolute top-4 left-3 right-3 z-30 flex items-center justify-between gap-2 pointer-events-none">
              <div className="w-full max-w-xl mx-auto bg-white/95 backdrop-blur-md border border-zinc-200/90 rounded-full shadow-lg px-3 py-2 flex items-center justify-between gap-2 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => navigateBackOrHome(router)}
                  aria-label="Go back to previous page"
                  data-testid="track-back-btn"
                  className="w-9 h-9 rounded-full hover:bg-zinc-100 flex items-center justify-center text-zinc-800 shrink-0 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <div className="flex-1 min-w-0 text-center text-xs sm:text-sm font-semibold text-zinc-900 truncate px-1">
                  <span className="text-[#FF5722] font-bold">{pickupLabel}</span>
                  <span className="mx-1.5 text-zinc-400">→</span>
                  <span className="font-bold text-zinc-900">{dropoffLabel}</span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={whatsappShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Share tracking link on WhatsApp"
                    title="Share on WhatsApp"
                    className="w-8 h-8 rounded-full hover:bg-orange-50 text-zinc-800 hover:text-[#FF5722] flex items-center justify-center transition"
                  >
                    <Share2 className="w-4 h-4" />
                  </a>
                  <Link
                    href="/shipment/new"
                    aria-label="New Waybill"
                    title="New Waybill"
                    className="w-8 h-8 rounded-full hover:bg-zinc-100 text-zinc-800 flex items-center justify-center transition"
                  >
                    <Plus className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            </div>

            <LiveTrackingMap
              pickup={trackingData.pickup}
              stops={trackingData.stops}
              encodedPolyline={trackingData.encodedRoutePolyline}
              riderTelemetry={liveTelemetry}
              nearbyBikes={nearbyBikes}
              pickupEtaMinutes={dynamicEta?.etaMinutes ? Math.min(12, Math.max(3, Math.round(dynamicEta.etaMinutes / 3))) : 6}
              deliveryEtaLabel={etaClock}
              status={trackingData.status}
              className="w-full h-full"
            />
          </div>

          {/* Simple Bolt-Style Bottom Sheet (Mobile & Tablet) */}
          <div className="-mt-5 relative z-20 flex-1 bg-white rounded-t-[28px] shadow-[0_-10px_30px_rgba(0,0,0,0.08)] border-t border-zinc-100 px-4 pt-3 pb-6 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-3.5 max-w-lg w-full mx-auto">
              {/* Mobile Bottom Sheet Grabber */}
              <div className="w-10 h-1 rounded-full bg-zinc-300 mx-auto mb-1" />

              {/* Primary Card (Black border + touch of Orange) */}
              <div className="rounded-2xl border-2 border-[#18181B] bg-white p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-10 rounded-xl bg-[#18181B] flex items-center justify-center shrink-0">
                    <Bike className="w-6 h-6 text-[#FF5722]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-zinc-900 truncate">
                      {trackingData.assignedRider
                        ? trackingData.assignedRider.fullName
                        : 'Send Motorbike'}
                    </div>
                    <div className="text-xs text-zinc-500 font-medium truncate">
                      {etaClock ? `${etaClock} • ` : ''}
                      {dynamicEta ? `${dynamicEta.etaMinutes} min • ` : ''}
                      {trackingData.assignedRider
                        ? `${trackingData.assignedRider.plateNumber}`
                        : `${nearbyBikes.length} bike${nearbyBikes.length === 1 ? '' : 's'} within 5km`}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-base font-black text-zinc-900">
                    {formatNaira(trackingData.totalFareKobo)}
                  </div>
                  <div className="text-[10px] font-mono font-bold text-zinc-400 uppercase">
                    {trackingData.trackingCode}
                  </div>
                </div>
              </div>

              {/* Clean Payment / Status Row */}
              <div className="flex items-center justify-between px-1 py-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800">
                  <CreditCard className="w-4 h-4 text-[#FF5722]" />
                  <span>Paystack</span>
                  <span className="text-zinc-300">•</span>
                  <OrderStatusBadge status={trackingData.status} />
                </div>

                <span className="text-[11px] font-bold text-zinc-500">
                  Ride Details
                </span>
              </div>

              {/* Assigned Rider Quick Actions (Chat, Call, Rate, Dispute) */}
              {trackingData.assignedRider && (
                <div className="rounded-2xl bg-zinc-50 border border-zinc-200/80 p-3 flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs text-zinc-600 flex items-center gap-1.5 font-semibold">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    <span>{trackingData.assignedRider.rating.toFixed(1)}</span>
                    <span className="text-zinc-300">•</span>
                    <span className={isSocketConnected ? 'text-zinc-900' : 'text-zinc-500'}>
                      {isSocketConnected ? 'Live GPS' : 'Syncing'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href={`/chat?waybill=${encodeURIComponent(trackingData.trackingCode)}&courier=${encodeURIComponent(trackingData.assignedRider.fullName)}`}
                      data-testid="track-chat-courier-link"
                      className="px-3 py-1.5 bg-zinc-900 hover:bg-black text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat</span>
                    </Link>
                    <a
                      href={`tel:${trackingData.assignedRider.phone}`}
                      className="px-3 py-1.5 bg-[#FF5722] hover:bg-[#EA580C] text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call</span>
                    </a>
                    {trackingData.status === 'delivered' &&
                      (trackingData.riderRating?.rating ? (
                        <span
                          data-testid="submitted-rider-rating-badge"
                          className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                          <span>Rated {trackingData.riderRating.rating}/5 Stars</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRatingNotice(null);
                            setIsRateModalOpen(true);
                          }}
                          data-testid="rate-rider-trigger-btn"
                          className="px-3 py-1.5 rounded-full bg-[#FF6D1F] hover:bg-[#EA580C] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5 fill-white" />
                          <span>Rate Rider</span>
                        </button>
                      ))}
                    <button
                      type="button"
                      onClick={() => {
                        setDisputeNotice(null);
                        setIsDisputeModalOpen(true);
                      }}
                      data-testid="track-dispute-trigger-btn"
                      className="px-3 py-1.5 rounded-full bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-[#FF5722]" />
                      <span>Issue</span>
                    </button>
                  </div>
                </div>
              )}

              {disputeNotice && (
                <div
                  data-testid="track-dispute-confirmation"
                  className="p-2.5 rounded-xl bg-orange-50 border border-orange-200 text-zinc-900 text-xs font-semibold"
                >
                  {disputeNotice}
                </div>
              )}

              {(cancelNotice || trackingData.status === 'cancelled') && (
                <div
                  data-testid="track-cancel-confirmation"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold"
                >
                  {cancelNotice || 'This delivery has been cancelled.'}
                </div>
              )}

              {/* Verified Proof of Delivery Photos (always rendered when available) */}
              {podStops.map((stop) => (
                <div
                  key={stop.sequenceNumber}
                  data-testid={`pod-photo-card-${stop.sequenceNumber}`}
                  className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-900">
                      Verified Proof of Delivery Photo
                    </span>
                    <a
                      href={stop.proofOfDeliveryPhotoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-[#FF5722] hover:underline"
                    >
                      View Full
                    </a>
                  </div>
                  <img
                    src={stop.proofOfDeliveryPhotoUrl}
                    alt={`Proof of delivery for Stop ${stop.sequenceNumber}`}
                    className="w-full h-36 object-cover rounded-xl border border-zinc-200"
                  />
                </div>
              ))}

              {/* Receiver Delivery PIN Card (accessible anytime to authenticated sender) */}
              {(() => {
                const deliveryPin =
                  trackingData.receiverDeliveryPin || trackingData.stops?.[0]?.deliveryPin;
                if (
                  !deliveryPin ||
                  trackingData.status === 'delivered' ||
                  trackingData.status === 'cancelled'
                ) {
                  return null;
                }
                const pinWhatsappUrl = `https://wa.me/?text=${encodeURIComponent(
                  `Bayniks Delivery PIN for waybill #${trackingData.trackingCode}: ${deliveryPin}\nGive this 4-digit PIN to the rider only when receiving your package.\nTrack live: ${shareUrl}`
                )}`;
                return (
                  <div
                    data-testid="track-delivery-pin-card"
                    className="rounded-2xl bg-[#18181B] text-white p-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                        Receiver Delivery PIN
                      </span>
                      <div className="font-mono text-2xl font-black tracking-[0.24em] text-white mt-0.5">
                        {deliveryPin}
                      </div>
                      <p className="text-[10px] text-zinc-400 mt-0.5">
                        Share with receiver — given to rider at drop-off
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid="track-copy-pin-btn"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            navigator.clipboard.writeText(deliveryPin);
                          }
                          setPinCopied(true);
                          setTimeout(() => setPinCopied(false), 2000);
                        }}
                        className="px-3 py-1.5 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer"
                      >
                        {pinCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{pinCopied ? 'Copied' : 'Copy PIN'}</span>
                      </button>
                      <a
                        href={pinWhatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 transition"
                      >
                        <Share2 className="w-3 h-3 text-[#FF5722]" />
                        <span>Send PIN</span>
                      </a>
                    </div>
                  </div>
                );
              })()}

              {/* Always-Visible Route Waypoints & Ride Details */}
              <div
                data-testid="always-visible-ride-details"
                className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3"
              >
                <div className="space-y-3 border-l-2 border-zinc-200 ml-2 pl-4">
                  <div className="relative">
                    <div className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-[#FF5722] ring-4 ring-white" />
                    <div className="text-[10px] font-mono font-bold text-[#FF5722]">PICKUP</div>
                    <div className="text-xs font-semibold text-zinc-900">
                      {trackingData.pickup.address}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Landmark: {trackingData.pickup.landmark}
                    </div>
                  </div>

                  {trackingData.stops.map((stop) => (
                    <div key={stop.sequenceNumber} className="relative pt-1">
                      <div className="absolute -left-[21px] top-2 w-2.5 h-2.5 rounded-full bg-zinc-900 ring-4 ring-white" />
                      <div className="text-[10px] font-mono font-bold text-zinc-500">
                        STOP {stop.sequenceNumber}: {stop.recipientName}
                      </div>
                      <div className="text-xs font-semibold text-zinc-900">
                        {stop.dropoffAddress}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Landmark: {stop.dropoffLandmark}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-zinc-100 flex items-start gap-2 text-[11px] text-zinc-500">
                  <ShieldCheck className="w-4 h-4 text-[#FF5722] shrink-0 mt-0.5" />
                  <span>
                    4-digit Delivery PIN is sent to the receiver and given to the rider only before receiving the package (not used at pickup).
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Primary Pill CTA (Black + Touch of Orange) */}
            <div className="pt-4 max-w-lg w-full mx-auto space-y-2.5">
              {trackingData.status === 'cancelled' ? (
                <Link
                  href="/shipment/new"
                  className="w-full h-13 py-3.5 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-sm tracking-wide shadow-lg shadow-black/20 flex items-center justify-center gap-2 transition"
                >
                  <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
                  <span>Book New Delivery</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => void fetchTracking(false)}
                  disabled={isRefreshing}
                  className="w-full h-13 py-3.5 rounded-full bg-[#18181B] hover:bg-black active:scale-[0.98] disabled:opacity-60 text-white font-bold text-sm tracking-wide shadow-lg shadow-black/20 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
                  <span>
                    {isRefreshing
                      ? 'Refreshing nearby bikes...'
                      : trackingData.assignedRider
                      ? 'Refresh Live Location'
                      : 'Refresh Nearby Bikes (5km)'}
                  </span>
                </button>
              )}

              {isOrderCancellableByCustomer(trackingData.status) && (
                <button
                  type="button"
                  onClick={() => setIsCancelModalOpen(true)}
                  data-testid="track-cancel-delivery-btn"
                  className="w-full py-3 rounded-full border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel Delivery</span>
                </button>
              )}

              {(trackingData.status === 'in_transit' ||
                trackingData.status === 'arrived_dropoff') && (
                <p
                  data-testid="track-in-transit-cancel-note"
                  className="text-center text-[11px] text-zinc-500 px-2"
                >
                  Package is already with your rider. Need to cancel? Tap Issue above or contact your rider.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Post-Delivery Rate Rider Modal */}
      {isRateModalOpen && trackingData && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            data-testid="rate-rider-modal"
            className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4 border border-zinc-200 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-zinc-900">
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
                      : 'bg-zinc-50 text-zinc-400 border-zinc-200'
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
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs bg-zinc-50"
            />
            {ratingNotice && (
              <div className="text-xs font-semibold text-rose-600">{ratingNotice}</div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsRateModalOpen(false)}
                className="flex-1 py-2.5 rounded-full border border-zinc-200 text-xs font-bold text-zinc-700"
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
                className="flex-1 py-2.5 rounded-full bg-[#FF6D1F] text-white text-xs font-extrabold hover:bg-[#EA580C]"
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
            className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4 border border-zinc-200 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-zinc-900">
              Open Order Dispute (#{trackingData.trackingCode})
            </h3>
            <input
              type="text"
              value={disputeTopic}
              onChange={(e) => setDisputeTopic(e.target.value)}
              data-testid="track-dispute-topic-input"
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs font-semibold bg-zinc-50"
            />
            <textarea
              rows={3}
              value={disputeDetails}
              onChange={(e) => setDisputeDetails(e.target.value)}
              placeholder="Explain the delivery issue..."
              data-testid="track-dispute-details-input"
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs bg-zinc-50"
            />
            {disputeNotice && (
              <div className="text-xs font-semibold text-rose-600">{disputeNotice}</div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsDisputeModalOpen(false)}
                className="flex-1 py-2.5 rounded-full border border-zinc-200 text-xs font-bold text-zinc-700"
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
                className="flex-1 py-2.5 rounded-full bg-zinc-900 text-white text-xs font-extrabold"
              >
                {isDisputeSubmitting ? 'Filing...' : 'Submit Dispute'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Cancel Delivery Confirmation Modal */}
      {trackingData && (
        <CancelDeliveryModal
          isOpen={isCancelModalOpen}
          trackingCode={trackingData.trackingCode}
          orderIdOrCode={trackingData.trackingCode}
          paymentMethod={trackingData.paymentMethod}
          onClose={() => setIsCancelModalOpen(false)}
          onCancelled={(result) => {
            setTrackingData((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
            setCancelNotice(
              result.refunded
                ? 'Delivery cancelled. Escrow has been refunded to your Bayniks Wallet.'
                : 'Delivery cancelled successfully.'
            );
            setIsCancelModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
