'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { isUnitTestEnv, getStoredAuth } from '../lib/runtime';
import {
  matchCuratedPlaces,
  searchCustomerLocations,
  reverseGeocodeCoordinates,
  isWithinNigeriaBounds,
  DEFAULT_LAGOS_COORDS,
  loadSavedPickupPin,
  saveCustomerPickupPin,
  saveRecentSearch,
} from '../lib/locationSearch';
import {
  VehicleType,
  PaymentMethod,
  LatLng,
  formatNaira,
  PlacePrediction,
  FareEstimateResponse,
  computeFareEstimateFromRoute,
  haversineDistanceMeters,
} from '@logistics/shared-types';
import {
  MapPin,
  Plus,
  Trash2,
  AlertCircle,
  Crosshair,
  Calendar,
  Clock,
  Search,
} from 'lucide-react';

export interface BookingFormProps {
  mode?: 'dispatch' | 'schedule';
  onRouteUpdated: (
    pickup: { address: string; landmark?: string; location: LatLng },
    stops: Array<{ address: string; landmark?: string; location: LatLng; recipientName?: string }>,
    estimate?: FareEstimateResponse
  ) => void;
  onOpenQrPass?: (order: { trackingCode: string; pickupPin?: string; pickupLocation?: LatLng; deliveryPin?: string }) => void;
  onConfirmSchedule?: (reservation: {
    id: string;
    scheduledFor: string;
    dateLabel: string;
    timeSlot: string;
    pickupAddress: string;
    pickupLandmark: string;
    dropoffAddress: string;
    dropoffLandmark: string;
    totalKobo: number;
  }) => void;
  initialDropoff?: {
    address: string;
    landmark?: string;
    location?: LatLng;
  };
  initialPickup?: {
    address?: string;
    landmark?: string;
    location: LatLng;
  };
  initialPickupLocation?: LatLng;
}

function formatDateInputValue(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildScheduleDateChips(): Array<{ label: string; isoDate: string }> {
  return [
    { label: 'Today', isoDate: formatDateInputValue(0) },
    { label: 'Tomorrow', isoDate: formatDateInputValue(1) },
    { label: '+2 Days', isoDate: formatDateInputValue(2) },
    { label: '+3 Days', isoDate: formatDateInputValue(3) },
  ];
}

interface StopFormItem {
  id: string;
  recipientName: string;
  recipientPhone: string;
  dropoffAddress: string;
  dropoffLandmark: string;
  dropoffLocation: LatLng;
  packageDescription: string;
}

export type PackageSizeCategory = 'document' | 'standard' | 'bulky';

// Preset popular Nigerian hubs for instant 1-click selection
const PRESET_HUBS: Array<{ name: string; landmark: string; location: LatLng }> = [
  { name: 'Computer Village, Ikeja', landmark: 'Otigba Street, opposite Slot', location: { lat: 6.5933, lng: 3.3421 } },
  { name: 'Allen Avenue, Ikeja', landmark: 'Opposite Oshopey Plaza', location: { lat: 6.6018, lng: 3.3515 } },
  { name: 'Yaba College of Tech, Yaba', landmark: 'Near Main Gate, Herbert Macaulay Way', location: { lat: 6.5186, lng: 3.3712 } },
  { name: 'National Stadium, Surulere', landmark: 'Western Avenue, beside Teslim Balogun', location: { lat: 6.4969, lng: 3.3615 } },
  { name: 'Adetokunbo Ademola, VI', landmark: 'Opposite Eko Hotel Roundabout', location: { lat: 6.4281, lng: 3.4219 } },
  { name: 'Admiralty Way, Lekki Phase 1', landmark: 'Near Domino Pizza & Filmhouse', location: { lat: 6.4474, lng: 3.4723 } },
];

export function BookingForm({
  mode = 'dispatch',
  onRouteUpdated,
  onOpenQrPass,
  onConfirmSchedule,
  initialDropoff,
  initialPickup,
  initialPickupLocation,
}: BookingFormProps) {
  const router = useRouter();
  const isTest = isUnitTestEnv();
  const isScheduleMode = mode === 'schedule';
  // Vehicle Selection (Exclusively bike for parcel logistics)
  const [vehicleType] = useState<VehicleType>('bike');
  const paymentMethod: PaymentMethod = 'card_bank';

  // Schedule Date & Time State (only used when mode === 'schedule')
  const [scheduledDate, setScheduledDate] = useState<string>(() => formatDateInputValue(1));
  const [scheduledTime, setScheduledTime] = useState<string>('11:00');
  const [scheduleDropoffQuery, setScheduleDropoffQuery] = useState<string>(
    initialDropoff?.address || ''
  );

  // Pickup details (uses customer's exact pinpoint when provided/resolved; editable by customer)
  const resolvedInitialCoords = initialPickup?.location || initialPickupLocation || {
    lat: 6.5933,
    lng: 3.3421,
  };
  const [pickupAddress, setPickupAddress] = useState(
    initialPickup?.address ?? (isTest ? 'Computer Village, Ikeja' : '')
  );
  const [pickupLandmark, setPickupLandmark] = useState(
    initialPickup?.landmark ?? (isTest ? 'Otigba Street, opposite Slot' : '')
  );
  const [pickupLocation, setPickupLocation] = useState<LatLng>(resolvedInitialCoords);
  const [isUsingExactPin, setIsUsingExactPin] = useState<boolean>(Boolean(initialPickup));
  const [isLocatingPickup, setIsLocatingPickup] = useState<boolean>(false);
  const hasEditedPickupRef = useRef<boolean>(false);
  const [senderName, setSenderName] = useState(isTest ? 'Adeola Balogun' : '');
  const [senderPhone, setSenderPhone] = useState(isTest ? '+2348031234567' : '');

  // Multi-stop Dropoffs
  const [stops, setStops] = useState<StopFormItem[]>([
    {
      id: 'stop-1',
      recipientName: isTest ? 'Amina Bello' : '',
      recipientPhone: isTest ? '+2348029876543' : '',
      dropoffAddress: initialDropoff?.address || (isTest ? 'Admiralty Way, Lekki Phase 1' : ''),
      dropoffLandmark:
        initialDropoff?.landmark || (isTest ? 'Beside Tastee Fried Chicken' : ''),
      dropoffLocation: initialDropoff?.location || { lat: 6.4474, lng: 3.4723 },
      packageDescription: isTest ? 'Electronics & Smartphone Accessories' : '',
    },
  ]);

  useEffect(() => {
    if (!initialDropoff?.address) return;
    setStops((prev) => {
      if (prev.length === 0) return prev;
      const first = prev[0]!;
      return [
        {
          ...first,
          dropoffAddress: initialDropoff.address,
          dropoffLandmark: initialDropoff.landmark || first.dropoffLandmark,
          dropoffLocation: initialDropoff.location || first.dropoffLocation,
        },
        ...prev.slice(1),
      ];
    });
  }, [initialDropoff?.address, initialDropoff?.landmark, initialDropoff?.location?.lat, initialDropoff?.location?.lng]);

  // Hydrate optional repeat/saved-address prefill passed via sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') return;
    try {
      const raw = sessionStorage.getItem('bayniks-prefill-shipment');
      if (!raw) return;
      const prefill = JSON.parse(raw);
      sessionStorage.removeItem('bayniks-prefill-shipment');
      if (prefill.pickup) {
        hasEditedPickupRef.current = true;
        setPickupAddress(prefill.pickup);
      }
      if (prefill.pickupLandmark) setPickupLandmark(prefill.pickupLandmark);
      if (prefill.senderName) setSenderName(prefill.senderName);
      if (prefill.senderPhone) setSenderPhone(prefill.senderPhone);
      if (prefill.dropoff || prefill.dropoffLandmark || prefill.recipientName || prefill.packageDesc) {
        setStops((prev) => {
          const first = prev[0]!;
          return [
            {
              ...first,
              dropoffAddress: prefill.dropoff || first.dropoffAddress,
              dropoffLandmark: prefill.dropoffLandmark || first.dropoffLandmark,
              recipientName: prefill.recipientName || first.recipientName,
              recipientPhone: prefill.recipientPhone || first.recipientPhone,
              packageDescription: prefill.packageDesc || first.packageDescription,
            },
            ...prev.slice(1),
          ];
        });
      }
    } catch {
      // Ignore malformed session prefill
    }
  }, []);

  // Hydrate sender identity in live browser (Paystack-only checkout)
  useEffect(() => {
    if (isTest) return;
    const { user } = getStoredAuth();
    if (user?.fullName) setSenderName((prev) => prev || user.fullName || '');
    if (user?.phone) setSenderPhone((prev) => prev || user.phone || '');
  }, [isTest]);

  // Sync exact customer pinpoint from Map/Home when user hasn't manually edited pickup
  useEffect(() => {
    if (!initialPickup || hasEditedPickupRef.current) return;
    let cancelled = false;
    setPickupLocation(initialPickup.location);
    setIsUsingExactPin(true);

    if (initialPickup.address) {
      setPickupAddress(initialPickup.address);
      if (initialPickup.landmark) {
        setPickupLandmark(initialPickup.landmark);
      }
      return;
    }

    reverseGeocodeCoordinates(initialPickup.location).then((resolved) => {
      if (cancelled || hasEditedPickupRef.current) return;
      setPickupAddress(resolved.address);
      setPickupLandmark(resolved.landmark);
    });

    return () => {
      cancelled = true;
    };
  }, [
    initialPickup?.address,
    initialPickup?.landmark,
    initialPickup?.location.lat,
    initialPickup?.location.lng,
  ]);

  // Acquire live GPS exact pinpoint automatically if BookingForm opens without pre-resolved address or saved pin
  useEffect(() => {
    if (isTest || initialPickup?.address || hasEditedPickupRef.current) return;
    const saved = loadSavedPickupPin();
    if (saved) {
      hasEditedPickupRef.current = true;
      setPickupLocation(saved.location);
      setPickupAddress(saved.address);
      setPickupLandmark(saved.landmark);
      setIsUsingExactPin(true);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    let cancelled = false;
    setIsLocatingPickup(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (cancelled || hasEditedPickupRef.current) {
          setIsLocatingPickup(false);
          return;
        }
        const accuracy = typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : 9999;
        if (accuracy > 1500) {
          setIsLocatingPickup(false);
          return;
        }
        const rawCoords: LatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const coords = isWithinNigeriaBounds(rawCoords)
          ? rawCoords
          : isWithinNigeriaBounds(pickupLocation)
          ? pickupLocation
          : DEFAULT_LAGOS_COORDS;
        setPickupLocation(coords);
        setIsUsingExactPin(true);
        const resolved = await reverseGeocodeCoordinates(coords);
        if (!cancelled && !hasEditedPickupRef.current) {
          setPickupAddress(resolved.address);
          setPickupLandmark(resolved.landmark);
        }
        setIsLocatingPickup(false);
      },
      () => {
        if (!cancelled) setIsLocatingPickup(false);
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );

    return () => {
      cancelled = true;
    };
  }, [isTest, initialPickup?.address]);

  const handleUseMyGpsPinpoint = () => {
    hasEditedPickupRef.current = false;
    const applyCoords = async (coords: LatLng) => {
      setPickupLocation(coords);
      setIsUsingExactPin(true);
      const resolved = await reverseGeocodeCoordinates(coords);
      setPickupAddress(resolved.address);
      setPickupLandmark(resolved.landmark);
      saveCustomerPickupPin(resolved);
      setIsLocatingPickup(false);
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      setIsLocatingPickup(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const rawCoords: LatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          const safeCoords = isWithinNigeriaBounds(rawCoords)
            ? rawCoords
            : initialPickup?.location && isWithinNigeriaBounds(initialPickup.location)
            ? initialPickup.location
            : DEFAULT_LAGOS_COORDS;
          void applyCoords(safeCoords);
        },
        () => {
          const fallbackCoords = initialPickup?.location || initialPickupLocation || pickupLocation;
          void applyCoords(fallbackCoords);
        },
        { enableHighAccuracy: true, timeout: 4500 }
      );
    } else {
      const fallbackCoords = initialPickup?.location || initialPickupLocation || pickupLocation;
      void applyCoords(fallbackCoords);
    }
  };

  // Pricing & Route State
  const [fareEstimate, setFareEstimate] = useState<FareEstimateResponse | null>(null);
  const [livePricingConfig, setLivePricingConfig] = useState<{
    defaultBaseFareKobo?: number;
    perKmRateKobo?: number;
    commissionPercent?: number;
    serviceAreas?: Array<{
      name: string;
      status: string;
      baseFareKobo: number;
      surgeMultiplier: number;
      center: LatLng;
      radiusKm: number;
    }>;
  } | null>(null);
  const [isCalculatingFare, setIsCalculatingFare] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isTest) return;
    let cancelled = false;
    fetch('/api/v1/pricing/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!cancelled && cfg && typeof cfg.defaultBaseFareKobo === 'number') {
          setLivePricingConfig(cfg);
        }
      })
      .catch(() => {
        // Non-fatal fallback
      });
    return () => {
      cancelled = true;
    };
  }, [isTest]);

  // Autocomplete UI state
  const [activeSearchField, setActiveSearchField] = useState<string | null>(null);
  const [autocompletePredictions, setAutocompletePredictions] = useState<PlacePrediction[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  void onOpenQrPass;

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  // Autocomplete fetcher (uses curated Nigeria landmarks immediately + live Nominatim / backend places >= 2 chars)
  const handleSearchPlaces = (fieldKey: string, query: string) => {
    setActiveSearchField(fieldKey);
    searchAbortRef.current?.abort();
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setAutocompletePredictions([]);
      setIsSearchingPlaces(false);
      return;
    }

    // Immediate local curated matches so list renders without waiting on network
    setAutocompletePredictions(matchCuratedPlaces(trimmed));
    setIsSearchingPlaces(true);

    const controller = new AbortController();
    searchAbortRef.current = controller;

    searchDebounceRef.current = setTimeout(async () => {
      try {
        const results = await searchCustomerLocations(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setAutocompletePredictions(results);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingPlaces(false);
        }
      }
    }, 220);
  };

  // Select Autocomplete Place
  const handleSelectPrediction = (prediction: PlacePrediction) => {
    const lat = prediction.lat ?? 6.5244;
    const lng = prediction.lng ?? 3.3792;
    const location: LatLng = { lat, lng };

    if (activeSearchField === 'pickup') {
      hasEditedPickupRef.current = true;
      setIsUsingExactPin(false);
      setPickupAddress(prediction.mainText);
      setPickupLandmark(prediction.secondaryText || '');
      setPickupLocation(location);
      saveCustomerPickupPin({
        address: prediction.mainText,
        landmark: prediction.secondaryText || prediction.mainText,
        location,
      });
    } else if (activeSearchField === 'schedule-dropoff' || activeSearchField?.startsWith('stop-')) {
      const stopId =
        activeSearchField === 'schedule-dropoff'
          ? stops[0]?.id || 'stop-1'
          : activeSearchField.replace('stop-', '');
      saveRecentSearch({
        mainText: prediction.mainText,
        secondaryText: prediction.secondaryText || '',
        location,
      });
      if (stopId === stops[0]?.id) {
        setScheduleDropoffQuery(prediction.mainText);
      }
      setStops((prev) =>
        prev.map((s) =>
          s.id === stopId
            ? {
                ...s,
                dropoffAddress: prediction.mainText,
                dropoffLandmark: prediction.secondaryText || s.dropoffLandmark,
                dropoffLocation: location,
              }
            : s
        )
      );
    }

    setActiveSearchField(null);
    setAutocompletePredictions([]);
  };

  // Add extra stop
  const handleAddStop = () => {
    if (stops.length >= 5) return;
    const nextIndex = stops.length + 1;
    const defaultHub = PRESET_HUBS[nextIndex % PRESET_HUBS.length]!;

    const newStop: StopFormItem = {
      id: `stop-${Date.now()}`,
      recipientName: '',
      recipientPhone: '',
      dropoffAddress: defaultHub.name,
      dropoffLandmark: defaultHub.landmark,
      dropoffLocation: defaultHub.location,
      packageDescription: '',
    };
    setStops((prev) => [...prev, newStop]);
  };

  // Remove stop
  const handleRemoveStop = (id: string) => {
    if (stops.length <= 1) return;
    setStops((prev) => prev.filter((s) => s.id !== id));
  };

  // Update specific stop field
  const handleUpdateStop = (id: string, field: keyof StopFormItem, value: any) => {
    setStops((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    );
  };

  // Compute deterministic offline fare estimate whenever pricing endpoint is unavailable
  const buildOfflineEstimate = useCallback((): FareEstimateResponse => {
    let totalRoadMeters = 0;
    let prevLoc = pickupLocation;
    for (const stop of stops) {
      totalRoadMeters += haversineDistanceMeters(prevLoc, stop.dropoffLocation) * 1.32;
      prevLoc = stop.dropoffLocation;
    }
    const distanceKm = Math.max(1, Number((totalRoadMeters / 1000).toFixed(1)));
    const durationMinutes = Math.max(5, Math.round(distanceKm * 2.5));

    let matchedZone: { baseFareKobo: number; surgeMultiplier: number } | null = null;
    if (livePricingConfig?.serviceAreas) {
      let bestDist = Infinity;
      for (const z of livePricingConfig.serviceAreas) {
        if (z.status !== 'active' || !z.center) continue;
        const d = haversineDistanceMeters(pickupLocation, z.center);
        if (d <= Math.max(1000, (z.radiusKm || 5) * 1000) && d < bestDist) {
          bestDist = d;
          matchedZone = z;
        }
      }
    }

    const baseFareOverride =
      matchedZone?.baseFareKobo ?? livePricingConfig?.defaultBaseFareKobo;
    const perKmOverride = livePricingConfig?.perKmRateKobo;

    return computeFareEstimateFromRoute({
      vehicleType,
      distanceKm,
      durationMinutes,
      extraStopsCount: Math.max(0, stops.length - 1),
      surgeMultiplier: matchedZone?.surgeMultiplier ?? 1,
      ...(vehicleType === 'bike' &&
      (baseFareOverride !== undefined || perKmOverride !== undefined)
        ? {
            rateCardOverrides: {
              ...(baseFareOverride !== undefined ? { baseFareKobo: baseFareOverride } : {}),
              ...(perKmOverride !== undefined ? { perKmKobo: perKmOverride } : {}),
            },
          }
        : {}),
      ...(typeof livePricingConfig?.commissionPercent === 'number'
        ? { commissionPercent: livePricingConfig.commissionPercent }
        : {}),
    });
  }, [pickupLocation, stops, vehicleType, livePricingConfig]);

  // Debounced Dynamic Fare Estimate Calculation
  const fetchFareEstimate = useCallback(async () => {
    if (pickupAddress.trim().length < 3 || stops.some((s) => s.dropoffAddress.trim().length < 3)) {
      return;
    }
    setIsCalculatingFare(true);
    setFormError(null);

    const payload = {
      vehicleType,
      pickup: {
        address: pickupAddress,
        landmark: pickupLandmark || pickupAddress,
        location: pickupLocation,
      },
      stops: stops.map((s) => ({
        address: s.dropoffAddress,
        landmark: s.dropoffLandmark || s.dropoffAddress,
        location: s.dropoffLocation,
      })),
    };

    try {
      const res = await fetch('/api/v1/pricing/estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      let estimateData: FareEstimateResponse | null = null;
      if (res.ok) {
        const parsed = await res.json();
        if (parsed && Number.isFinite(parsed.totalFareKobo)) {
          estimateData = parsed as FareEstimateResponse;
        }
      }
      if (!estimateData) {
        estimateData = buildOfflineEstimate();
      }

      setFareEstimate(estimateData);
      onRouteUpdated(
        { address: pickupAddress, landmark: pickupLandmark, location: pickupLocation },
        stops.map((s) => ({
          address: s.dropoffAddress,
          landmark: s.dropoffLandmark,
          location: s.dropoffLocation,
          recipientName: s.recipientName,
        })),
        estimateData
      );
    } catch {
      const mockEstimate = buildOfflineEstimate();
      setFareEstimate(mockEstimate);
      onRouteUpdated(
        { address: pickupAddress, landmark: pickupLandmark, location: pickupLocation },
        stops.map((s) => ({
          address: s.dropoffAddress,
          landmark: s.dropoffLandmark,
          location: s.dropoffLocation,
          recipientName: s.recipientName,
        })),
        mockEstimate
      );
    } finally {
      setIsCalculatingFare(false);
    }
  }, [vehicleType, pickupAddress, pickupLandmark, pickupLocation, stops, onRouteUpdated, buildOfflineEstimate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchFareEstimate();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchFareEstimate]);

  // Continue Payment / Order Checkout
  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Mandatory Nigerian Landmark & Contact Verification
    if (!pickupAddress.trim() || pickupAddress.trim().length < 3) {
      setFormError('Pickup street address is required (min 3 characters)');
      return;
    }
    if (!pickupLandmark.trim()) {
      setFormError('Pickup landmark is required for Nigerian street navigation');
      return;
    }
    if (!senderName.trim() || !senderPhone.trim()) {
      setFormError('Sender name and phone number are required');
      return;
    }

    for (let i = 0; i < stops.length; i++) {
      const s = stops[i]!;
      if (!s.dropoffAddress.trim() || s.dropoffAddress.trim().length < 3) {
        setFormError(`Drop-off street address is required for Stop ${i + 1}`);
        return;
      }
      if (!s.dropoffLandmark.trim()) {
        setFormError(`Drop-off Landmark is required for Stop ${i + 1}`);
        return;
      }
      if (!s.recipientName.trim()) {
        setFormError(`Recipient Name is required for Stop ${i + 1}`);
        return;
      }
    }

    setIsSubmitting(true);
    const activeEstimate = fareEstimate || buildOfflineEstimate();
    const firstStop = stops[0]!;
    const mappedPackageSize = 'medium';

    let scheduledForIso: string | undefined;
    if (isScheduleMode) {
      const combined = new Date(`${scheduledDate}T${scheduledTime || '11:00'}:00`);
      if (Number.isNaN(combined.getTime())) {
        setIsSubmitting(false);
        setFormError('Please select a valid delivery date and time.');
        return;
      }
      scheduledForIso = combined.toISOString();
    }

    try {
      if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(
          'bayniks-active-draft-shipment',
          JSON.stringify({
            senderName: senderName.trim(),
            senderPhone: senderPhone.trim(),
            pickupAddress: pickupAddress.trim(),
            pickupLandmark: pickupLandmark.trim(),
            pickupLocation,
            recipientName: firstStop.recipientName.trim(),
            recipientPhone: firstStop.recipientPhone.trim() || senderPhone.trim(),
            dropoffAddress: firstStop.dropoffAddress.trim(),
            dropoffLandmark: firstStop.dropoffLandmark.trim(),
            dropoffLocation: firstStop.dropoffLocation,
            deliveryNotes: stops.length > 1 ? `Multi-stop route (${stops.length} stops)` : '',
            packageDescription: firstStop.packageDescription.trim() || 'General Goods / Parcel',
            packageSize: mappedPackageSize,
            paymentMethod,
            isFragile: false,
            isPriority: false,
            hasCargoCover: true,
            totalFareKobo: activeEstimate.totalFareKobo,
            ...(scheduledForIso
              ? {
                  scheduledFor: scheduledForIso,
                  scheduledDateLabel: scheduledDate,
                  scheduledTimeLabel: scheduledTime,
                }
              : {}),
            stops: stops.map((s) => ({
              recipientName: s.recipientName.trim(),
              recipientPhone: s.recipientPhone.trim() || senderPhone.trim(),
              dropoffAddress: s.dropoffAddress.trim(),
              dropoffLandmark: s.dropoffLandmark.trim(),
              dropoffLocation: s.dropoffLocation,
              packageDescription: s.packageDescription.trim() || 'General Goods / Parcel',
            })),
          })
        );
      }

      if (isScheduleMode && onConfirmSchedule && scheduledForIso) {
        onConfirmSchedule({
          id: `SCH-${Date.now().toString().slice(-6)}`,
          scheduledFor: scheduledForIso,
          dateLabel: scheduledDate,
          timeSlot: scheduledTime,
          pickupAddress: pickupAddress.trim(),
          pickupLandmark: pickupLandmark.trim(),
          dropoffAddress: firstStop.dropoffAddress.trim(),
          dropoffLandmark: firstStop.dropoffLandmark.trim(),
          totalKobo: activeEstimate.totalFareKobo,
        });
      }

      router.push('/shipment/confirm');
    } catch {
      setFormError('Unable to proceed to payment right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white text-slate-900 overflow-y-auto">
      <form onSubmit={handleSubmitBooking} className="p-5 space-y-5 flex-1">
        {/* Error Alert */}
        {formError && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center space-x-2 animate-shake font-medium">
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Schedule Delivery Date & Time + Drop-off Search (Schedule Mode Only) */}
        {isScheduleMode && (
          <div className="space-y-4">
            <div
              data-testid="schedule-datetime-card"
              className="clay-card rounded-2xl p-4 space-y-3 bg-white border border-slate-200 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-[#18181B]">
                  <Calendar className="w-4 h-4 text-[#FF5722]" />
                  <h2 className="tracking-wider uppercase font-mono">DELIVERY DATE &amp; TIME</h2>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-[#C2410C] border border-orange-200">
                  Pre-Booked
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {buildScheduleDateChips().map((chip) => {
                  const active = scheduledDate === chip.isoDate;
                  return (
                    <button
                      key={chip.isoDate}
                      type="button"
                      onClick={() => setScheduledDate(chip.isoDate)}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-[#18181B] text-white border-[#18181B]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="schedule-delivery-date"
                    className="text-[11px] text-slate-700 font-medium block mb-1"
                  >
                    Delivery Date
                  </label>
                  <input
                    id="schedule-delivery-date"
                    aria-label="Delivery Date"
                    type="date"
                    min={formatDateInputValue(0)}
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-bayniks-orange focus:bg-white transition"
                  />
                </div>
                <div>
                  <label
                    htmlFor="schedule-delivery-time"
                    className="text-[11px] text-slate-700 font-medium block mb-1 flex items-center gap-1"
                  >
                    <Clock className="w-3 h-3 text-[#FF5722]" />
                    <span>Delivery Time</span>
                  </label>
                  <input
                    id="schedule-delivery-time"
                    aria-label="Delivery Time"
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-bayniks-orange focus:bg-white transition"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {['09:00', '12:00', '15:00', '18:00'].map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setScheduledTime(slot)}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      scheduledTime === slot
                        ? 'bg-orange-50 text-[#C2410C] border-bayniks-orange'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>

            {/* Search Delivery Drop-off Location Bar */}
            <div className="relative">
              <label
                htmlFor="schedule-dropoff-search-input"
                className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block mb-1.5"
              >
                Search Delivery Drop-off Location
              </label>
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#FF5722] absolute left-3.5 pointer-events-none" />
                <input
                  id="schedule-dropoff-search-input"
                  data-testid="schedule-dropoff-search-input"
                  type="text"
                  value={scheduleDropoffQuery}
                  onChange={(e) => {
                    setScheduleDropoffQuery(e.target.value);
                    if (stops[0]) {
                      handleUpdateStop(stops[0].id, 'dropoffAddress', e.target.value);
                    }
                    handleSearchPlaces('schedule-dropoff', e.target.value);
                  }}
                  onFocus={() => handleSearchPlaces('schedule-dropoff', scheduleDropoffQuery)}
                  onBlur={() =>
                    setTimeout(
                      () =>
                        setActiveSearchField((curr) =>
                          curr === 'schedule-dropoff' ? null : curr
                        ),
                      160
                    )
                  }
                  placeholder="Search delivery drop-off address..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-bayniks-orange focus:bg-white transition"
                />
              </div>

              {activeSearchField === 'schedule-dropoff' &&
                (isSearchingPlaces || autocompletePredictions.length > 0) && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-52 overflow-y-auto">
                    {isSearchingPlaces && autocompletePredictions.length === 0 && (
                      <div className="px-3.5 py-2.5 text-[11px] text-slate-500">
                        Searching places across Nigeria...
                      </div>
                    )}
                    {autocompletePredictions.map((p) => (
                      <button
                        key={p.placeId}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectPrediction(p);
                        }}
                        onClick={() => handleSelectPrediction(p)}
                        className="w-full text-left px-3.5 py-2 text-xs hover:bg-slate-50 border-b border-slate-100 last:border-0"
                      >
                        <div className="font-semibold text-slate-900">{p.mainText}</div>
                        <div className="text-[10px] text-slate-500">{p.secondaryText}</div>
                      </button>
                    ))}
                  </div>
                )}
            </div>
          </div>
        )}

        {/* 3. Pickup Section */}
        <div className="clay-card rounded-2xl p-4 space-y-3 bg-white border border-slate-200 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center flex-wrap gap-1.5 text-xs font-bold text-emerald-700 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shrink-0" />
              <h2 className="tracking-wider uppercase font-mono whitespace-nowrap">1. PICKUP POINT</h2>
              {isUsingExactPin && (
                <span
                  data-testid="exact-pinpoint-badge"
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-[#C2410C] border border-orange-200 normal-case whitespace-nowrap shrink-0"
                >
                  Exact Pinpoint
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleUseMyGpsPinpoint}
              className="inline-flex items-center gap-1 min-h-[44px] px-1 text-[11px] font-bold text-[#C2410C] hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded"
            >
              <Crosshair className={`w-3.5 h-3.5 ${isLocatingPickup ? 'animate-spin' : ''}`} />
              <span>{isLocatingPickup ? 'Pinpointing...' : 'Use my GPS pin'}</span>
            </button>
          </div>

          <div className="relative">
            <label htmlFor="booking-pickup-address" className="text-[11px] text-slate-700 font-medium block mb-1">
              Pickup Address
            </label>
            <input
              id="booking-pickup-address"
              name="pickupAddress"
              type="text"
              value={pickupAddress}
              onChange={(e) => {
                hasEditedPickupRef.current = true;
                setIsUsingExactPin(false);
                setPickupAddress(e.target.value);
                handleSearchPlaces('pickup', e.target.value);
              }}
              onFocus={() => handleSearchPlaces('pickup', pickupAddress)}
              onBlur={() => setTimeout(() => setActiveSearchField((curr) => (curr === 'pickup' ? null : curr)), 160)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-bayniks-orange focus:bg-white transition"
              placeholder="Exact pinpoint auto-fills or type to edit..."
            />

            {/* Autocomplete Dropdown */}
            {activeSearchField === 'pickup' && (isSearchingPlaces || autocompletePredictions.length > 0) && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-52 overflow-y-auto">
                {isSearchingPlaces && autocompletePredictions.length === 0 && (
                  <div className="px-3.5 py-2.5 text-[11px] text-slate-500">
                    Searching places across Nigeria...
                  </div>
                )}
                {autocompletePredictions.map((p) => (
                  <button
                    key={p.placeId}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectPrediction(p);
                    }}
                    onClick={() => handleSelectPrediction(p)}
                    className="w-full text-left px-3.5 py-2 text-xs hover:bg-slate-50 border-b border-slate-100 last:border-0"
                  >
                    <div className="font-semibold text-slate-900">{p.mainText}</div>
                    <div className="text-[10px] text-slate-500">{p.secondaryText}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="booking-pickup-landmark" className="text-[11px] text-slate-700 font-medium block mb-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#C2410C]" />
              <span>Landmark / Nearest Junction</span>
              <span className="text-[#C2410C] font-mono text-[10px] font-bold">*MANDATORY FOR RIDER</span>
            </label>
            <input
              id="booking-pickup-landmark"
              name="pickupLandmark"
              type="text"
              required
              value={pickupLandmark}
              onChange={(e) => {
                hasEditedPickupRef.current = true;
                setIsUsingExactPin(false);
                setPickupLandmark(e.target.value);
              }}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-bayniks-orange focus:bg-white transition"
              placeholder="e.g. Opposite Slot, beside Yellow Gate, Otigba Junction"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="booking-sender-name" className="text-[11px] text-slate-700 font-medium block mb-1">Sender Name</label>
              <input
                id="booking-sender-name"
                name="senderName"
                autoComplete="name"
                type="text"
                required
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-bayniks-orange focus:bg-white transition"
              />
            </div>
            <div>
              <label htmlFor="booking-sender-phone" className="text-[11px] text-slate-700 font-medium block mb-1">Sender Phone</label>
              <input
                id="booking-sender-phone"
                name="senderPhone"
                autoComplete="tel"
                type="text"
                required
                value={senderPhone}
                onChange={(e) => setSenderPhone(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-bayniks-orange focus:bg-white transition font-mono"
              />
            </div>
          </div>
        </div>

        {/* 4. Multi-Stop Dropoffs */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 font-mono">
              Delivery Stops ({stops.length}/5)
            </h2>
            {stops.length < 5 && (
              <button
                type="button"
                onClick={handleAddStop}
                className="min-h-[44px] px-1 text-xs text-[#C2410C] hover:text-[#9A3412] font-bold flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Another Drop-off Stop</span>
              </button>
            )}
          </div>

          {stops.map((stop, index) => (
            <div
              key={stop.id}
              className="clay-card rounded-2xl p-4 space-y-3 relative group bg-white border border-slate-200 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-bold text-sky-700">
                  <span className="w-5 h-5 rounded-full bg-sky-600 text-white font-mono font-bold flex items-center justify-center text-[10px]">
                    {index + 1}
                  </span>
                  <h3 className="font-mono uppercase tracking-wider">DROP-OFF STOP {index + 1}</h3>
                </div>
                {stops.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveStop(stop.id)}
                    className="min-h-[44px] px-2 text-slate-600 hover:text-rose-700 text-xs transition-colors flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>

              <div className="relative">
                <label htmlFor={`booking-stop-${stop.id}-address`} className="text-[11px] text-slate-700 font-medium block mb-1">Drop-off Address</label>
                <input
                  id={`booking-stop-${stop.id}-address`}
                  name={`stop-${index + 1}-dropoffAddress`}
                  type="text"
                  value={stop.dropoffAddress}
                  onChange={(e) => {
                    handleUpdateStop(stop.id, 'dropoffAddress', e.target.value);
                    handleSearchPlaces(`stop-${stop.id}`, e.target.value);
                  }}
                  onFocus={() => handleSearchPlaces(`stop-${stop.id}`, stop.dropoffAddress)}
                  onBlur={() =>
                    setTimeout(
                      () =>
                        setActiveSearchField((curr) =>
                          curr === `stop-${stop.id}` ? null : curr
                        ),
                      160
                    )
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-sky-500 focus:bg-white transition"
                  placeholder="Drop-off street, commercial tower or estate..."
                />

                {/* Stop Autocomplete Dropdown */}
                {activeSearchField === `stop-${stop.id}` &&
                  (isSearchingPlaces || autocompletePredictions.length > 0) && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-52 overflow-y-auto">
                      {isSearchingPlaces && autocompletePredictions.length === 0 && (
                        <div className="px-3.5 py-2.5 text-[11px] text-slate-500">
                          Searching places across Nigeria...
                        </div>
                      )}
                      {autocompletePredictions.map((p) => (
                        <button
                          key={p.placeId}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectPrediction(p);
                          }}
                          onClick={() => handleSelectPrediction(p)}
                          className="w-full text-left px-3.5 py-2 text-xs hover:bg-slate-50 border-b border-slate-100 last:border-0"
                        >
                          <div className="font-semibold text-slate-900">{p.mainText}</div>
                          <div className="text-[10px] text-slate-500">{p.secondaryText}</div>
                        </button>
                      ))}
                    </div>
                  )}
              </div>

              <div>
                <label htmlFor={`booking-stop-${stop.id}-landmark`} className="text-[11px] text-slate-700 font-medium block mb-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-sky-700" />
                  <span>Drop-off Landmark</span>
                  <span className="text-sky-700 font-mono text-[10px] font-bold">*MANDATORY</span>
                </label>
                <input
                  id={`booking-stop-${stop.id}-landmark`}
                  name={`stop-${index + 1}-dropoffLandmark`}
                  type="text"
                  required
                  value={stop.dropoffLandmark}
                  onChange={(e) => handleUpdateStop(stop.id, 'dropoffLandmark', e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-sky-500 focus:bg-white transition"
                  placeholder="e.g. Opposite Total Energies, 2nd floor suite 14"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor={`booking-stop-${stop.id}-recipient-name`} className="text-[11px] text-slate-700 font-medium block mb-1">Recipient Name</label>
                  <input
                    id={`booking-stop-${stop.id}-recipient-name`}
                    name={`stop-${index + 1}-recipientName`}
                    type="text"
                    required
                    value={stop.recipientName}
                    onChange={(e) => handleUpdateStop(stop.id, 'recipientName', e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white transition"
                    placeholder="Recipient Full Name"
                  />
                </div>
                <div>
                  <label htmlFor={`booking-stop-${stop.id}-recipient-phone`} className="text-[11px] text-slate-700 font-medium block mb-1">Recipient Phone</label>
                  <input
                    id={`booking-stop-${stop.id}-recipient-phone`}
                    name={`stop-${index + 1}-recipientPhone`}
                    type="text"
                    required
                    value={stop.recipientPhone}
                    onChange={(e) => handleUpdateStop(stop.id, 'recipientPhone', e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white transition font-mono"
                    placeholder="+234..."
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`booking-stop-${stop.id}-package-desc`} className="text-[11px] text-slate-700 font-medium block mb-1">Package Description</label>
                <input
                  id={`booking-stop-${stop.id}-package-desc`}
                  name={`stop-${index + 1}-packageDescription`}
                  type="text"
                  value={stop.packageDescription}
                  onChange={(e) => handleUpdateStop(stop.id, 'packageDescription', e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-sky-500 focus:bg-white transition"
                  placeholder="e.g. 2 shoe boxes, confidential files, fragile phone screen"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Estimated Fare & Paystack Note (Mobile & Tablet) */}
        <div className="space-y-3" data-testid="mobile-payment-fare-summary">
          <div className="rounded-2xl px-4 py-3 bg-orange-50/70 border border-orange-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700 block">
                Estimated Fare • Paystack
              </span>
              <span className="text-[11px] text-slate-700 font-medium">
                {isCalculatingFare
                  ? 'Calculating Lagos route...'
                  : fareEstimate
                  ? `${fareEstimate.estimatedDistanceKm} km • ~${fareEstimate.estimatedDurationMinutes} mins`
                  : 'Select locations for estimate'}
              </span>
            </div>
            <div className="text-right">
              <span className="text-lg font-extrabold text-[#C2410C]">
                {fareEstimate ? formatNaira(fareEstimate.totalFareKobo) : '₦—'}
              </span>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full h-12 md:h-14 bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-sm md:text-base rounded-2xl transition-all duration-150 shadow-bolt-glow active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
        >
          {isSubmitting ? (
            <span>Preparing Checkout...</span>
          ) : (
            <>
              <span>{isScheduleMode ? 'Continue to Scheduled Checkout' : 'Continue Payment'}</span>
              <span>→</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
