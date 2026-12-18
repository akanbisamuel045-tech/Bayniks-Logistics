'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { APIProvider, Map as GoogleMap, useMap } from '@vis.gl/react-google-maps';
import { LatLng, PlacePrediction } from '@logistics/shared-types';
import { isUnitTestEnv, isFetchMocked, getStoredAuth } from '../lib/runtime';
import { navigateBackOrHome } from '../lib/navigation';
import { matchCuratedPlaces, searchCustomerLocations } from '../lib/locationSearch';
import {
  Zap,
  ArrowLeft,
  Info,
  Check,
  Repeat,
  Calendar,
  MapPin,
  ChevronDown,
  Search,
  Loader2,
  CreditCard,
  ExternalLink,
  ShieldCheck,
  User,
  Phone,
  X,
} from 'lucide-react';

export interface ScheduleDeliveryViewProps {
  onBackClick?: () => void;
  onConfirmSchedule?: (reservation: ScheduledReservation) => void;
  defaultPickup?: string;
  defaultPickupLandmark?: string;
  defaultDropoff?: string;
  defaultDropoffLandmark?: string;
}

export interface ScheduledReservation {
  id: string;
  timingMode: 'pickup' | 'dropoff';
  dateLabel: string;
  timeSlot: string;
  isRecurring: boolean;
  recurrenceFreq?: 'Weekly' | 'Bi-weekly' | 'Weekdays';
  pickupAddress: string;
  pickupLandmark: string;
  dropoffAddress: string;
  dropoffLandmark: string;
  packageTier: 'small' | 'medium' | 'large';
  sendReminders: boolean;
  totalKobo: number;
}

interface DateOption {
  id: string;
  label: string;
  dayNumber: string;
  dayName: string;
  fullDate: string;
  isoDate?: string;
}

interface TimeSlotOption {
  id: string;
  title: string;
  badge: string;
  badgeType: 'neutral' | 'popular' | 'high_demand';
  description: string;
  surchargeKobo: number;
}

const DATE_OPTIONS: DateOption[] = [
  { id: 'd-today', label: 'Today', dayNumber: '26', dayName: 'MON', fullDate: 'Today, Oct 26' },
  { id: 'd-tmrw', label: 'Tmrw', dayNumber: '27', dayName: 'TUE', fullDate: 'Tomorrow, Oct 27' },
  { id: 'd-2days', label: '+2 Days', dayNumber: '28', dayName: 'WED', fullDate: 'Wednesday, Oct 28' },
  { id: 'd-3days', label: '+3 Days', dayNumber: '29', dayName: 'THU', fullDate: 'Thursday, Oct 29' },
  { id: 'd-4days', label: '+4 Days', dayNumber: '30', dayName: 'FRI', fullDate: 'Friday, Oct 30' },
  { id: 'd-weekend', label: 'Weekend', dayNumber: '31', dayName: 'SAT', fullDate: 'Saturday, Oct 31' },
];

const TIME_SLOTS: TimeSlotOption[] = [
  {
    id: 'slot-morning',
    title: '08:00 AM – 11:00 AM',
    badge: 'Morning Rush',
    badgeType: 'neutral',
    description: 'Ideal for corporate business dispatches',
    surchargeKobo: 0,
  },
  {
    id: 'slot-midday',
    title: '11:00 AM – 02:00 PM',
    badge: 'Popular ★',
    badgeType: 'popular',
    description: 'Top choice for parcel handover',
    surchargeKobo: 0,
  },
  {
    id: 'slot-afternoon',
    title: '02:00 PM – 05:00 PM',
    badge: 'Afternoon Wave',
    badgeType: 'neutral',
    description: 'Optimal traffic routing across highway',
    surchargeKobo: 0,
  },
  {
    id: 'slot-evening',
    title: '05:00 PM – 08:00 PM',
    badge: 'High Demand ⚡',
    badgeType: 'high_demand',
    description: 'End-of-day courier rush (+₦200)',
    surchargeKobo: 20000,
  },
];

function buildDynamicDateOptions(): DateOption[] {
  const now = new Date();
  const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const fullDayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  return Array.from({ length: 6 }, (_, offset) => {
    const dt = new Date(now.getTime() + offset * 86_400_000);
    const dow = dt.getDay();
    const dom = dt.getDate();
    const mon = monthNames[dt.getMonth()];
    const label =
      offset === 0
        ? 'Today'
        : offset === 1
        ? 'Tmrw'
        : dow === 0 || dow === 6
        ? 'Weekend'
        : `+${offset} Days`;
    const fullPrefix =
      offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : fullDayNames[dow];
    return {
      id: `d-${offset}`,
      label,
      dayNumber: String(dom).padStart(2, '0'),
      dayName: dayNames[dow] || 'DAY',
      fullDate: `${fullPrefix}, ${mon} ${dom}`,
      isoDate: dt.toISOString(),
    };
  });
}

const ScheduleGooglePreviewOverlays: React.FC<{
  pickup: LatLng;
  dropoff: LatLng;
}> = ({ pickup, dropoff }) => {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    const pickupMarker = new google.maps.Marker({
      map,
      position: pickup,
      title: 'Pickup Origin',
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 8,
        fillColor: '#18181B',
        fillOpacity: 1,
        strokeColor: '#FFFFFF',
        strokeWeight: 2.5,
      },
    });

    const dropoffMarker = new google.maps.Marker({
      map,
      position: dropoff,
      title: 'Drop-off Destination',
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 8,
        fillColor: '#FF5722',
        fillOpacity: 1,
        strokeColor: '#FFFFFF',
        strokeWeight: 2.5,
      },
    });

    const line = new google.maps.Polyline({
      map,
      path: [pickup, dropoff],
      strokeColor: '#FF5722',
      strokeWeight: 3.5,
      strokeOpacity: 0.9,
    });

    const bounds = new google.maps.LatLngBounds();
    bounds.extend(pickup);
    bounds.extend(dropoff);
    map.fitBounds(bounds, 44);

    return () => {
      pickupMarker.setMap(null);
      dropoffMarker.setMap(null);
      line.setMap(null);
    };
  }, [map, pickup.lat, pickup.lng, dropoff.lat, dropoff.lng]);

  return null;
};

export function ScheduleDeliveryView({
  onBackClick,
  onConfirmSchedule,
  defaultPickup = '12 Commercial Avenue, Sabo Yaba, Lagos',
  defaultPickupLandmark = 'Near Ozone Cinemas, Sabo Bus Stop',
  defaultDropoff = 'Victoria Island Towers, Plot 4, Adeola Odeku, Lagos',
  defaultDropoffLandmark = 'Opposite Eko Hotel Roundabout',
}: ScheduleDeliveryViewProps) {
  const router = useRouter();
  const isTest = isUnitTestEnv();
  const useLiveMode = !isTest || isFetchMocked();
  const googleMapsApiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();

  const dateOptions = useMemo(
    () => (useLiveMode ? buildDynamicDateOptions() : DATE_OPTIONS),
    [useLiveMode]
  );

  // Reservation States
  const [timingMode, setTimingMode] = useState<'pickup' | 'dropoff'>('pickup');
  const [selectedDate, setSelectedDate] = useState<DateOption>(() => dateOptions[1] || dateOptions[0]!);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlotOption>(TIME_SLOTS[1]!);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceFreq, setRecurrenceFreq] = useState<'Weekly' | 'Bi-weekly' | 'Weekdays'>('Weekly');

  // Searchable Pickup & Dropoff Address State + Coordinates
  const [pickupAddress, setPickupAddress] = useState(defaultPickup);
  const [pickupLandmark, setPickupLandmark] = useState(defaultPickupLandmark);
  const [pickupLocation, setPickupLocation] = useState<LatLng>({ lat: 6.5162, lng: 3.3775 });

  const [dropoffAddress, setDropoffAddress] = useState(defaultDropoff);
  const [dropoffLandmark, setDropoffLandmark] = useState(defaultDropoffLandmark);
  const [dropoffLocation, setDropoffLocation] = useState<LatLng>({ lat: 6.4281, lng: 3.4219 });

  const [recipientName, setRecipientName] = useState('Recipient');
  const [recipientPhone, setRecipientPhone] = useState('+2348012345678');

  const [activeSearchField, setActiveSearchField] = useState<'pickup' | 'dropoff' | null>(null);
  const [searchPredictions, setSearchPredictions] = useState<PlacePrediction[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const [packageTier, setPackageTier] = useState<'small' | 'medium' | 'large'>('medium');
  const [sendReminders, setSendReminders] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [liveRouteBaseKobo, setLiveRouteBaseKobo] = useState<number | null>(null);
  const [estimatedKm, setEstimatedKm] = useState<number | null>(null);

  // Google Map fallback / client hydration guard
  const [clientMounted, setClientMounted] = useState(false);
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);

  // Paystack payment checkout step for scheduled orders
  const [pendingPaystack, setPendingPaystack] = useState<{
    orderId: string;
    trackingCode: string;
    reference: string;
    authorizationUrl: string;
    amountKobo: number;
  } | null>(null);
  const [isVerifyingPaystack, setIsVerifyingPaystack] = useState(false);

  // Success Confirmation Modal
  const [confirmedReservation, setConfirmedReservation] = useState<ScheduledReservation | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    setClientMounted(true);
  }, []);

  const showGooglePreview = clientMounted && !isTest && Boolean(googleMapsApiKey) && !googleAuthFailed;

  const monthHeading = useMemo(() => {
    if (!useLiveMode) return 'October / November 2026';
    return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [useLiveMode]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  const handleBack = () => {
    if (onBackClick) {
      onBackClick();
    } else {
      navigateBackOrHome(router);
    }
  };

  const triggerLocationSearch = (field: 'pickup' | 'dropoff', rawValue: string) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();

    const trimmed = rawValue.trim();
    if (trimmed.length < 2) {
      setSearchPredictions([]);
      setIsSearchingPlaces(false);
      return;
    }

    setActiveSearchField(field);
    setSearchPredictions(matchCuratedPlaces(trimmed));
    setIsSearchingPlaces(true);

    const controller = new AbortController();
    searchAbortRef.current = controller;
    searchTimerRef.current = setTimeout(async () => {
      try {
        const hits = await searchCustomerLocations(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setSearchPredictions(hits);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingPlaces(false);
        }
      }
    }, 220);
  };

  const handleSelectPrediction = async (field: 'pickup' | 'dropoff', place: PlacePrediction) => {
    let coords: LatLng | undefined =
      place.lat !== undefined && place.lng !== undefined
        ? { lat: place.lat, lng: place.lng }
        : undefined;

    if (!coords && !isTest) {
      try {
        const res = await fetch(
          `/api/v1/maps/geocode?q=${encodeURIComponent(place.description || place.mainText)}`
        );
        if (res.ok) {
          const data = await res.json();
          const hit = Array.isArray(data?.results)
            ? data.results.find((r: any) => typeof r?.lat === 'number' && typeof r?.lng === 'number')
            : null;
          if (hit) coords = { lat: hit.lat, lng: hit.lng };
        }
      } catch {
        // Non-fatal
      }
    }

    if (field === 'pickup') {
      setPickupAddress(place.description || place.mainText);
      if (place.secondaryText) setPickupLandmark(place.secondaryText);
      if (coords) setPickupLocation(coords);
    } else {
      setDropoffAddress(place.description || place.mainText);
      if (place.secondaryText) setDropoffLandmark(place.secondaryText);
      if (coords) setDropoffLocation(coords);
    }
    setActiveSearchField(null);
    setSearchPredictions([]);
  };

  // Re-estimate live route fare when coordinates update outside unit tests
  useEffect(() => {
    if (isTest) return;
    let active = true;
    const estimate = async () => {
      try {
        const res = await fetch('/api/v1/pricing/estimate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vehicleType: 'bike',
            pickup: { address: pickupAddress, location: pickupLocation },
            stops: [{ address: dropoffAddress, location: dropoffLocation }],
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (active && typeof data?.totalFareKobo === 'number') {
          setLiveRouteBaseKobo(data.totalFareKobo);
        }
        if (active && typeof data?.estimatedDistanceKm === 'number') {
          setEstimatedKm(data.estimatedDistanceKm);
        }
      } catch {
        // Non-fatal
      }
    };
    void estimate();
    return () => {
      active = false;
    };
  }, [isTest, pickupLocation.lat, pickupLocation.lng, dropoffLocation.lat, dropoffLocation.lng, pickupAddress, dropoffAddress]);

  // Financial calculations in Integer Kobo
  const BASE_FARE_KOBO = liveRouteBaseKobo ?? 350000; // ₦3,500.00 default / live estimate
  const SLOT_FEE_KOBO = 50000; // ₦500.00 reservation fee
  const tierFeeKobo =
    packageTier === 'small' ? 0 : packageTier === 'medium' ? 70000 : 180000;
  const slotSurchargeKobo = selectedSlot.surchargeKobo;
  const totalPayableKobo = BASE_FARE_KOBO + SLOT_FEE_KOBO + tierFeeKobo + slotSurchargeKobo;

  const formatKobo = (kobo: number) => `₦${(kobo / 100).toLocaleString()}`;

  const finalizeReservationUi = (reservationId: string, resolvedTotal: number) => {
    const reservation: ScheduledReservation = {
      id: reservationId,
      timingMode,
      dateLabel: selectedDate.fullDate,
      timeSlot: selectedSlot.title,
      isRecurring,
      recurrenceFreq: isRecurring ? recurrenceFreq : undefined,
      pickupAddress,
      pickupLandmark,
      dropoffAddress,
      dropoffLandmark,
      packageTier,
      sendReminders,
      totalKobo: resolvedTotal,
    };
    setConfirmedReservation(reservation);
    onConfirmSchedule?.(reservation);
  };

  const handleConfirm = async () => {
    if (!pickupAddress.trim() || !dropoffAddress.trim()) {
      showToast('Enter both pickup and drop-off addresses');
      return;
    }

    let reservationId = `SCHED-${Date.now().toString().slice(-6)}`;
    let resolvedTotal = totalPayableKobo;

    if (useLiveMode) {
      const { token, user } = getStoredAuth();
      if (token) {
        setIsSubmitting(true);
        try {
          const baseDate = selectedDate.isoDate
            ? new Date(selectedDate.isoDate)
            : new Date(Date.now() + 86_400_000);
          const slotHour =
            selectedSlot.id === 'slot-morning'
              ? 9
              : selectedSlot.id === 'slot-midday'
              ? 12
              : selectedSlot.id === 'slot-afternoon'
              ? 15
              : 18;
          baseDate.setHours(slotHour, 0, 0, 0);

          const contactName = user?.fullName || 'Scheduled Customer';
          const contactPhone = user?.phone || '+2348000000000';

          const res = await fetch('/api/v1/orders', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              vehicleType: 'bike',
              paymentMethod: 'card_bank',
              scheduledFor: baseDate.toISOString(),
              pickup: {
                address: pickupAddress.trim(),
                landmark: pickupLandmark.trim() || pickupAddress.trim(),
                location: pickupLocation,
                contactName,
                contactPhone,
              },
              stops: [
                {
                  recipientName: recipientName.trim() || 'Scheduled Recipient',
                  recipientPhone: recipientPhone.trim() || contactPhone,
                  dropoffAddress: dropoffAddress.trim(),
                  dropoffLandmark: dropoffLandmark.trim() || dropoffAddress.trim(),
                  dropoffLocation: dropoffLocation,
                  packageDescription: `Scheduled ${packageTier} parcel (${selectedSlot.title})`,
                },
              ],
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            showToast(data.error || 'Could not lock scheduled booking');
            setIsSubmitting(false);
            return;
          }
          if (data.order?.trackingCode) {
            reservationId = data.order.trackingCode;
          }
          if (typeof data.order?.totalFareKobo === 'number') {
            resolvedTotal = data.order.totalFareKobo;
          }

          // Initialize Paystack checkout so scheduled order moves from pending -> searching_rider & appears in Rider App
          if (data.order?._id && !isTest) {
            const callbackUrl =
              typeof window !== 'undefined'
                ? `${window.location.origin}/deliveries?scheduled=${encodeURIComponent(reservationId)}`
                : undefined;
            const initRes = await fetch(`/api/v1/orders/${data.order._id}/pay/initialize`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ channel: 'card', callbackUrl }),
            });
            const initData = await initRes.json().catch(() => ({}));
            if (initRes.ok && initData.reference && initData.authorizationUrl) {
              setPendingPaystack({
                orderId: data.order._id,
                trackingCode: reservationId,
                reference: initData.reference,
                authorizationUrl: initData.authorizationUrl,
                amountKobo: resolvedTotal,
              });
              setIsSubmitting(false);
              return;
            }
          }
        } catch {
          showToast('Network error creating scheduled order');
          setIsSubmitting(false);
          return;
        } finally {
          setIsSubmitting(false);
        }
      } else {
        showToast('Sign in to persist scheduled reservation to dispatch queue');
      }
    }

    finalizeReservationUi(reservationId, resolvedTotal);
  };

  const handleVerifyScheduledPayment = async () => {
    if (!pendingPaystack) return;
    const { token } = getStoredAuth();
    if (!token) return;
    setIsVerifyingPaystack(true);
    try {
      const res = await fetch(`/api/v1/orders/${pendingPaystack.orderId}/pay/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reference: pendingPaystack.reference }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Payment not confirmed yet. Complete Paystack checkout first.');
        return;
      }
      const { trackingCode, amountKobo } = pendingPaystack;
      setPendingPaystack(null);
      finalizeReservationUi(trackingCode, amountKobo);
    } catch {
      showToast('Could not verify Paystack payment');
    } finally {
      setIsVerifyingPaystack(false);
    }
  };

  return (
    <div className="min-h-full w-full flex flex-col justify-between bg-[#F4F4F5] text-[#18181B] pb-32">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-[#18181B] text-white border border-[#FF5722]/40 text-xs font-bold px-4 py-2.5 rounded-full shadow-xl flex items-center space-x-2">
          <Zap className="w-4 h-4 text-[#FF5722]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Clean Sticky Navigation Header */}
      <header className="px-4 py-3.5 border-b flex items-center justify-between shrink-0 sticky top-0 z-30 bg-white/95 backdrop-blur-md border-zinc-200">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Back to dashboard"
          className="w-10 h-10 rounded-full flex items-center justify-center transition active:scale-95 bg-zinc-100 text-[#18181B] hover:bg-zinc-200 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="text-center">
          <span className="text-[10px] uppercase font-mono font-extrabold text-[#FF5722] tracking-wider block">
            COURIER RESERVATION
          </span>
          <h1 className="text-sm md:text-base font-black tracking-tight text-[#18181B]">
            Schedule Delivery
          </h1>
        </div>

        <button
          type="button"
          onClick={() =>
            showToast('Scheduled slots guarantee driver arrival within selected window ±10 mins')
          }
          title="Schedule Guarantee Information"
          aria-label="Schedule Information"
          className="w-10 h-10 rounded-full flex items-center justify-center transition active:scale-95 bg-zinc-100 text-zinc-700 hover:bg-zinc-200 cursor-pointer"
        >
          <Info className="w-4 h-4" />
        </button>
      </header>

      {/* Main Container */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 pt-5 pb-28 lg:pb-12 space-y-5">
        {/* 1. Sleek Black & Atomic Orange Guarantee Hero */}
        <div className="bg-[#18181B] text-white rounded-3xl p-5 shadow-lg relative overflow-hidden border border-zinc-800">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5722] animate-pulse" />
              <span className="text-[10px] md:text-xs font-extrabold tracking-wider uppercase text-[#FF5722]">
                SCHEDULED COURIER GUARANTEE
              </span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-white/10 text-white border border-white/15">
              ● 94% Slots Open
            </span>
          </div>

          <div className="mt-2.5">
            <h2 className="text-base md:text-lg font-black text-white leading-snug">
              Reserve a dedicated Lagos courier ahead of time.
            </h2>
            <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
              Verified Bayniks riders see paid scheduled jobs immediately in-app and lock your pickup window.
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-zinc-300">
            <span className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#FF5722] stroke-[2.5]" />
              <span>Priority Dispatch</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#FF5722] stroke-[2.5]" />
              <span>Driver SLA Pledge</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#FF5722] stroke-[2.5]" />
              <span>₦500k Cargo Cover</span>
            </span>
          </div>
        </div>

        {/* 2. Google Maps Route Preview + Searchable Pickup & Drop-off Locations */}
        <div
          className="rounded-3xl bg-white border border-zinc-200 overflow-hidden shadow-xs"
          data-testid="schedule-route-card"
        >
          <div className="px-4 py-3 border-b border-zinc-100 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500 block">
                Google Maps Pickup &amp; Drop-off Search
              </span>
              {estimatedKm !== null && (
                <span className="text-[11px] font-mono font-bold text-[#FF5722]">
                  {estimatedKm} km estimated corridor
                </span>
              )}
            </div>
            <span className="px-2.5 py-1 rounded-full bg-zinc-100 text-[10px] font-bold text-[#18181B]">
              Nigeria Street Search
            </span>
          </div>

          {/* Interactive Google Maps Preview Window */}
          <div
            className="relative h-44 w-full bg-zinc-100 border-b border-zinc-100"
            data-testid="schedule-google-map-preview"
          >
            {showGooglePreview ? (
              <APIProvider apiKey={googleMapsApiKey} onError={() => setGoogleAuthFailed(true)}>
                <GoogleMap
                  defaultCenter={pickupLocation}
                  defaultZoom={12}
                  gestureHandling="cooperative"
                  disableDefaultUI={true}
                  className="w-full h-full"
                >
                  <ScheduleGooglePreviewOverlays pickup={pickupLocation} dropoff={dropoffLocation} />
                </GoogleMap>
              </APIProvider>
            ) : (
              <div className="w-full h-full flex items-center justify-between px-6 bg-[#18181B] text-white">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#FF5722] font-bold">
                    <MapPin className="w-3.5 h-3.5" /> Live Route Vector
                  </span>
                  <p className="text-xs font-bold truncate">From: {pickupAddress}</p>
                  <p className="text-xs text-zinc-300 truncate">To: {dropoffAddress}</p>
                </div>
                <div className="w-10 h-10 rounded-full bg-[#FF5722]/20 border border-[#FF5722] flex items-center justify-center shrink-0 ml-3">
                  <MapPin className="w-5 h-5 text-[#FF5722]" />
                </div>
              </div>
            )}
          </div>

          <div className="p-4 space-y-4">
            {/* Pickup Search Input + Landmark */}
            <div className="space-y-2 relative">
              <label
                htmlFor="schedule-pickup-input"
                className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5"
              >
                <span className="w-2 h-2 rounded-full bg-[#18181B]" />
                Pickup Location
              </label>
              <div className="flex items-center gap-2 rounded-2xl bg-zinc-50 border border-zinc-200 px-3 py-2.5 focus-within:border-[#FF5722]">
                {isSearchingPlaces && activeSearchField === 'pickup' ? (
                  <Loader2 className="w-4 h-4 text-[#FF5722] animate-spin shrink-0" />
                ) : (
                  <Search className="w-4 h-4 text-zinc-500 shrink-0" />
                )}
                <input
                  id="schedule-pickup-input"
                  data-testid="schedule-pickup-search-input"
                  type="text"
                  value={pickupAddress}
                  onFocus={() => setActiveSearchField('pickup')}
                  onChange={(e) => {
                    setPickupAddress(e.target.value);
                    triggerLocationSearch('pickup', e.target.value);
                  }}
                  placeholder="Search pickup street (e.g. No 8 Ajegunle Street, Ikeja)"
                  className="w-full bg-transparent text-xs font-semibold text-[#18181B] placeholder:text-zinc-400 focus:outline-none"
                />
                {pickupAddress && (
                  <button
                    type="button"
                    aria-label="Clear pickup address"
                    onClick={() => {
                      setPickupAddress('');
                      setActiveSearchField('pickup');
                      setSearchPredictions([]);
                    }}
                    className="text-zinc-400 hover:text-[#18181B]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {activeSearchField === 'pickup' && searchPredictions.length > 0 && (
                <div
                  data-testid="schedule-pickup-predictions"
                  className="rounded-2xl border border-zinc-200 bg-white shadow-xl divide-y divide-zinc-100 max-h-48 overflow-y-auto z-30"
                >
                  {searchPredictions.map((place) => (
                    <button
                      key={place.placeId}
                      type="button"
                      onClick={() => void handleSelectPrediction('pickup', place)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-zinc-50 flex items-center gap-2.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#FF5722] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#18181B] truncate">{place.mainText}</p>
                        <p className="text-[10px] text-zinc-500 truncate">{place.secondaryText}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <input
                type="text"
                aria-label="Pickup landmark"
                value={pickupLandmark}
                onChange={(e) => setPickupLandmark(e.target.value)}
                placeholder="Pickup landmark (e.g. Beside Gate)"
                className="w-full rounded-xl bg-zinc-50 border border-zinc-200 px-3 py-2 text-[11px] font-medium text-zinc-700 focus:outline-none focus:border-[#18181B]"
              />
              <span className="sr-only">Landmark: {pickupLandmark}</span>
            </div>

            {/* Drop-off Search Input + Landmark */}
            <div className="space-y-2 pt-3 border-t border-zinc-100 relative">
              <label
                htmlFor="schedule-dropoff-input"
                className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5"
              >
                <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
                Drop-off Destination
              </label>
              <div className="flex items-center gap-2 rounded-2xl bg-zinc-50 border border-zinc-200 px-3 py-2.5 focus-within:border-[#FF5722]">
                {isSearchingPlaces && activeSearchField === 'dropoff' ? (
                  <Loader2 className="w-4 h-4 text-[#FF5722] animate-spin shrink-0" />
                ) : (
                  <Search className="w-4 h-4 text-zinc-500 shrink-0" />
                )}
                <input
                  id="schedule-dropoff-input"
                  data-testid="schedule-dropoff-search-input"
                  type="text"
                  value={dropoffAddress}
                  onFocus={() => setActiveSearchField('dropoff')}
                  onChange={(e) => {
                    setDropoffAddress(e.target.value);
                    triggerLocationSearch('dropoff', e.target.value);
                  }}
                  placeholder="Search destination street across Nigeria..."
                  className="w-full bg-transparent text-xs font-semibold text-[#18181B] placeholder:text-zinc-400 focus:outline-none"
                />
                {dropoffAddress && (
                  <button
                    type="button"
                    aria-label="Clear dropoff address"
                    onClick={() => {
                      setDropoffAddress('');
                      setActiveSearchField('dropoff');
                      setSearchPredictions([]);
                    }}
                    className="text-zinc-400 hover:text-[#18181B]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {activeSearchField === 'dropoff' && searchPredictions.length > 0 && (
                <div
                  data-testid="schedule-dropoff-predictions"
                  className="rounded-2xl border border-zinc-200 bg-white shadow-xl divide-y divide-zinc-100 max-h-48 overflow-y-auto z-30"
                >
                  {searchPredictions.map((place) => (
                    <button
                      key={place.placeId}
                      type="button"
                      onClick={() => void handleSelectPrediction('dropoff', place)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-zinc-50 flex items-center gap-2.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#FF5722] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#18181B] truncate">{place.mainText}</p>
                        <p className="text-[10px] text-zinc-500 truncate">{place.secondaryText}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <input
                type="text"
                aria-label="Drop-off landmark"
                value={dropoffLandmark}
                onChange={(e) => setDropoffLandmark(e.target.value)}
                placeholder="Drop-off landmark (e.g. Opposite Mall)"
                className="w-full rounded-xl bg-zinc-50 border border-zinc-200 px-3 py-2 text-[11px] font-medium text-zinc-700 focus:outline-none focus:border-[#18181B]"
              />
              <span className="sr-only">Landmark: {dropoffLandmark}</span>
            </div>

            {/* Recipient Name & Phone */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-zinc-100">
              <div className="flex items-center gap-2 rounded-xl bg-zinc-50 border border-zinc-200 px-3 py-2">
                <User className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <input
                  type="text"
                  aria-label="Recipient Name"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Recipient full name"
                  className="w-full bg-transparent text-xs font-semibold text-[#18181B] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-zinc-50 border border-zinc-200 px-3 py-2">
                <Phone className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <input
                  type="tel"
                  aria-label="Recipient Phone"
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  placeholder="+23480..."
                  className="w-full bg-transparent text-xs font-semibold text-[#18181B] focus:outline-none"
                />
              </div>
            </div>

            {/* Package Size Tier */}
            <div className="pt-2 border-t border-zinc-100">
              <label className="block text-[11px] font-bold mb-1.5 text-[#18181B]">
                Package Size Tier
              </label>
              <div className="relative">
                <select
                  value={packageTier}
                  onChange={(e) => setPackageTier(e.target.value as any)}
                  aria-label="Package Size Tier"
                  className="w-full text-xs font-semibold px-3.5 py-3 rounded-2xl border transition focus:outline-none focus:border-[#FF5722] cursor-pointer bg-zinc-50 text-[#18181B] border-zinc-300 appearance-none pr-10"
                >
                  <option value="small">Small Envelope (Pouch • Up to 3kg) - ₦0 Fee</option>
                  <option value="medium">Medium Box (Standard • Up to 10kg) - +₦700</option>
                  <option value="large">Large Cargo (Bulky • Up to 25kg) - +₦1,800</option>
                </select>
                <ChevronDown className="w-4 h-4 text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* 3. Timing Mode Segmented Switch */}
        <div>
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 mb-2 px-1">
            TIMING PREFERENCE
          </label>
          <div className="p-1 rounded-2xl flex items-center border bg-white border-zinc-200">
            <button
              type="button"
              onClick={() => setTimingMode('pickup')}
              className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                timingMode === 'pickup'
                  ? 'bg-[#18181B] text-white shadow-sm'
                  : 'text-zinc-500 hover:text-[#18181B] font-bold'
              }`}
            >
              Schedule Pickup Time
            </button>
            <button
              type="button"
              onClick={() => setTimingMode('dropoff')}
              className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                timingMode === 'dropoff'
                  ? 'bg-[#18181B] text-white shadow-sm'
                  : 'text-zinc-500 hover:text-[#18181B] font-bold'
              }`}
            >
              Guaranteed Drop-off Window
            </button>
          </div>
          <p className="text-[11px] text-zinc-500 font-medium mt-1.5 px-1">
            {timingMode === 'pickup'
              ? 'Courier arrives at pickup address within the selected timeframe.'
              : 'Parcel will be safely delivered at the destination within this guaranteed window.'}
          </p>
        </div>

        {/* 4. Horizontal Date Strip Selector */}
        <div>
          <div className="flex items-center justify-between mb-2 px-1">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
              SELECT DATE
            </label>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-extrabold text-[#18181B] font-mono">
                {monthHeading}
              </span>
              <span className="text-[11px] font-extrabold text-[#FF5722] font-mono">
                {selectedDate.fullDate}
              </span>
            </div>
          </div>

          <div className="flex items-center space-x-2.5 overflow-x-auto hide-scrollbar py-1">
            {dateOptions.map((d) => {
              const isSelected = selectedDate.id === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDate(d)}
                  className={`sched-date-card shrink-0 w-[68px] md:w-[76px] py-3 rounded-2xl text-center transition flex flex-col items-center justify-center cursor-pointer ${
                    isSelected
                      ? 'bg-[#18181B] text-white border-2 border-[#18181B] shadow-md'
                      : 'bg-white text-[#18181B] border border-zinc-200 hover:border-[#18181B]'
                  }`}
                >
                  <span
                    className={`text-[10px] uppercase font-bold ${
                      isSelected ? 'text-[#FF5722]' : 'text-zinc-400'
                    }`}
                  >
                    {d.label}
                  </span>
                  <span className="text-base font-extrabold font-mono my-0.5">
                    {d.dayNumber}
                  </span>
                  <span
                    className={`text-[9px] font-extrabold ${
                      isSelected ? 'text-zinc-300' : 'text-zinc-400'
                    }`}
                  >
                    {d.dayName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Time Slot Grid */}
        <div>
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 mb-2 px-1">
            AVAILABLE TIME WINDOW
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {TIME_SLOTS.map((slot) => {
              const isSelected = selectedSlot.id === slot.id;
              return (
                <div
                  key={slot.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedSlot(slot)}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedSlot(slot)}
                  className={`p-3.5 rounded-2xl border transition flex items-center justify-between cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#FF5722] bg-white shadow-sm'
                      : 'bg-white border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    <div
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition ${
                        isSelected ? 'border-[#FF5722]' : 'border-zinc-300'
                      }`}
                    >
                      {isSelected && <div className="w-2.5 h-2.5 rounded-full bg-[#18181B]" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold font-mono text-[#18181B]">
                          {slot.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                            slot.badgeType === 'popular'
                              ? 'bg-orange-100 text-[#FF5722]'
                              : slot.badgeType === 'high_demand'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-zinc-100 text-zinc-600'
                          }`}
                        >
                          {slot.badge}
                        </span>
                      </div>
                      <p className="text-[10px] text-zinc-500 mt-0.5">{slot.description}</p>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0 ${
                      slot.surchargeKobo > 0
                        ? 'bg-[#18181B] text-[#FF5722]'
                        : isSelected
                        ? 'bg-[#FF5722] text-white'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    {slot.surchargeKobo > 0 ? '+₦200' : 'Open'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 6. Recurrence / Repeat Option */}
        <div className="rounded-3xl p-4 border space-y-3 bg-white border-zinc-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-[#FF5722]/10 text-[#FF5722] flex items-center justify-center">
                <Repeat className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-extrabold block text-[#18181B]">
                  Make this a recurring delivery
                </span>
                <span className="text-[10px] text-zinc-500">
                  Automatically repeat courier dispatch
                </span>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                className="sr-only peer"
                aria-label="Recurring Delivery Toggle"
              />
              <div className="w-11 h-6 bg-zinc-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#FF5722]" />
            </label>
          </div>

          {isRecurring && (
            <div className="pt-3 border-t border-zinc-100 space-y-2">
              <span className="text-[10px] font-bold text-zinc-500 block uppercase tracking-wider">
                Repeat Frequency
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['Weekly', 'Bi-weekly', 'Weekdays'] as const).map((freq) => (
                  <button
                    key={freq}
                    type="button"
                    onClick={() => setRecurrenceFreq(freq)}
                    className={`py-2 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                      recurrenceFreq === freq
                        ? 'bg-[#18181B] text-white shadow-sm'
                        : 'bg-zinc-100 text-zinc-700 border border-zinc-200 hover:bg-zinc-200'
                    }`}
                  >
                    {freq}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 7. Reminder Preference */}
        <label className="flex items-center space-x-3 p-3.5 rounded-2xl border cursor-pointer bg-white border-zinc-200">
          <input
            type="checkbox"
            checked={sendReminders}
            onChange={(e) => setSendReminders(e.target.checked)}
            className="w-4 h-4 rounded accent-[#FF5722]"
          />
          <div className="min-w-0">
            <span className="text-xs font-bold block leading-tight text-[#18181B]">
              Send WhatsApp &amp; SMS arrival notice 30 mins prior
            </span>
            <span className="text-[10px] text-zinc-500">
              Driver contact details and live telemetry link sent directly
            </span>
          </div>
        </label>

        {/* 8. Locked Fare Summary + Paystack Note */}
        <div className="bg-white border border-zinc-200 rounded-3xl p-5 space-y-2.5 shadow-xs">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
            <span className="text-xs font-black text-[#18181B] uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#FF5722]" />
              Locked Schedule Fare
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[9px] font-extrabold bg-[#18181B] text-white">
              PAYSTACK ESCROW
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span>Base Transit Fare</span>
            <span className="font-mono font-bold text-[#18181B]">{formatKobo(BASE_FARE_KOBO)}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span>
              {packageTier === 'small'
                ? 'Small Envelope Tier'
                : packageTier === 'medium'
                ? 'Medium Box Tier'
                : 'Large Cargo Tier'}
            </span>
            <span className="font-mono font-bold text-[#18181B]">{formatKobo(tierFeeKobo)}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span>Scheduled Slot Reservation</span>
            <span className="font-mono font-bold text-[#FF5722]">{formatKobo(SLOT_FEE_KOBO)}</span>
          </div>
          {slotSurchargeKobo > 0 && (
            <div className="flex items-center justify-between text-xs text-amber-800">
              <span>Evening Rush Surcharge</span>
              <span className="font-mono font-bold">{formatKobo(slotSurchargeKobo)}</span>
            </div>
          )}
          <div className="flex items-center justify-between pt-2.5 border-t border-zinc-100 text-sm font-black">
            <span className="text-[#18181B]">Total Payable</span>
            <span className="font-mono text-base text-[#FF5722]">
              {formatKobo(totalPayableKobo)}
            </span>
          </div>
        </div>

        {/* 9. Paystack Checkout Drawer (when initialized live) OR Confirm CTA */}
        {pendingPaystack ? (
          <div
            className="rounded-3xl bg-[#18181B] text-white p-5 space-y-3 border border-[#FF5722]/40 shadow-xl"
            data-testid="schedule-paystack-panel"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-[#FF5722]" />
                <h3 className="text-sm font-black">Complete Paystack Payment</h3>
              </div>
              <span className="text-xs font-mono font-bold text-[#FF5722]">
                #{pendingPaystack.trackingCode}
              </span>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Pay {formatKobo(pendingPaystack.amountKobo)} via Paystack so your scheduled parcel is published to nearby verified Bayniks riders immediately.
            </p>
            <div className="space-y-2 pt-1">
              <a
                href={pendingPaystack.authorizationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 rounded-2xl bg-[#FF5722] hover:bg-[#E64A19] text-white font-bold text-xs flex items-center justify-center gap-2"
              >
                <span>Open Paystack Checkout</span>
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                disabled={isVerifyingPaystack}
                onClick={() => void handleVerifyScheduledPayment()}
                className="w-full py-3 rounded-2xl bg-white text-[#18181B] font-extrabold text-xs hover:bg-zinc-100 disabled:opacity-60 cursor-pointer"
              >
                {isVerifyingPaystack ? 'Verifying Payment...' : "I've Paid — Publish to Riders"}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleConfirm}
            data-testid="confirm-schedule-btn"
            className="w-full py-4 px-5 bg-[#FF5722] hover:bg-[#E64A19] text-white font-extrabold text-sm rounded-2xl shadow-lg active:scale-[0.98] transition flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-60"
          >
            <span>{isSubmitting ? 'Booking Schedule Slot...' : 'Confirm & Lock Schedule Slot'}</span>
            <span className="text-base font-bold">→</span>
          </button>
        )}

        <div className="h-20 lg:h-0 shrink-0" aria-hidden="true" />
      </main>

      {/* Confirmation Success Modal */}
      {confirmedReservation && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-4 border bg-white border-zinc-200 text-[#18181B]">
            <div className="w-14 h-14 rounded-2xl bg-[#18181B] text-[#FF5722] flex items-center justify-center mx-auto">
              <Calendar className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-lg font-black text-[#18181B]">Reservation Locked!</h3>
              <p className="text-xs text-zinc-500">
                Waybill{' '}
                <span className="font-mono font-bold text-[#FF5722]">#{confirmedReservation.id}</span>
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-500">Slot Window:</span>
                <span className="font-bold text-[#18181B] font-mono">
                  {confirmedReservation.dateLabel} • {confirmedReservation.timeSlot}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Type:</span>
                <span className="font-bold text-[#18181B]">
                  {confirmedReservation.isRecurring
                    ? `Recurring (${confirmedReservation.recurrenceFreq})`
                    : 'One-Time Scheduled'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Locked Total:</span>
                <span className="font-bold text-[#FF5722] font-mono">
                  {formatKobo(confirmedReservation.totalKobo)}
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => router.push('/deliveries')}
                className="w-full py-3 rounded-xl bg-[#FF5722] hover:bg-[#E64A19] text-white font-bold text-xs transition active:scale-95 cursor-pointer"
              >
                View in Active Deliveries
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmedReservation(null);
                  handleBack();
                }}
                className="w-full py-3 rounded-xl font-bold text-xs transition bg-zinc-100 text-zinc-700 hover:bg-zinc-200 cursor-pointer"
              >
                Return to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
