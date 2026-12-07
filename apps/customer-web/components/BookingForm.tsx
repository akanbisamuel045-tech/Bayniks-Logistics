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
  Bike,
  FileText,
  Package,
  Box,
  MapPin,
  Plus,
  Trash2,
  AlertCircle,
  CreditCard,
  Banknote,
  Zap,
  Crosshair,
} from 'lucide-react';

export interface BookingFormProps {
  onRouteUpdated: (
    pickup: { address: string; landmark?: string; location: LatLng },
    stops: Array<{ address: string; landmark?: string; location: LatLng; recipientName?: string }>,
    estimate?: FareEstimateResponse
  ) => void;
  onOpenQrPass?: (order: { trackingCode: string; pickupPin?: string; deliveryPin?: string }) => void;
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
  onRouteUpdated,
  onOpenQrPass,
  initialDropoff,
  initialPickup,
  initialPickupLocation,
}: BookingFormProps) {
  const router = useRouter();
  const isTest = isUnitTestEnv();
  // Vehicle Selection (Exclusively bike for parcel logistics)
  const [vehicleType] = useState<VehicleType>('bike');
  const [packageSize, setPackageSize] = useState<PackageSizeCategory>('standard');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pay_on_pickup');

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

  // Hydrate sender identity & saved default payment method in live browser
  useEffect(() => {
    if (isTest) return;
    const { user } = getStoredAuth();
    if (user?.fullName) setSenderName((prev) => prev || user.fullName || '');
    if (user?.phone) setSenderPhone((prev) => prev || user.phone || '');
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      const savedPref = localStorage.getItem('bayniks_default_payment_method');
      if (savedPref === 'card') {
        setPaymentMethod('card_bank');
      } else if (savedPref === 'cash') {
        setPaymentMethod('pay_on_pickup');
      }
    }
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

  // Acquire live GPS exact pinpoint automatically if BookingForm opens without pre-resolved address
  useEffect(() => {
    if (isTest || initialPickup?.address || hasEditedPickupRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    let cancelled = false;
    setIsLocatingPickup(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (cancelled || hasEditedPickupRef.current) {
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
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 }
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
  const [isCalculatingFare, setIsCalculatingFare] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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
    } else if (activeSearchField?.startsWith('stop-')) {
      const stopId = activeSearchField.replace('stop-', '');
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

    return computeFareEstimateFromRoute({
      vehicleType,
      distanceKm,
      durationMinutes,
      extraStopsCount: Math.max(0, stops.length - 1),
    });
  }, [pickupLocation, stops, vehicleType]);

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
    const mappedPackageSize =
      packageSize === 'document' ? 'small' : packageSize === 'bulky' ? 'large' : 'medium';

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
            packageSizeCategory: packageSize,
            paymentMethod,
            isFragile: false,
            isPriority: false,
            hasCargoCover: true,
            totalFareKobo: activeEstimate.totalFareKobo,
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

      router.push('/shipment/confirm');
    } catch {
      setFormError('Unable to proceed to payment right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white lg:border-r border-slate-200 text-slate-900 overflow-y-auto">
      {/* Header (Desktop >= lg only; hidden on mobile view) */}
      <div className="hidden lg:block p-5 border-b border-slate-200 bg-white/95 sticky top-0 z-20 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-bayniks-orange text-white flex items-center justify-center font-bold shadow-bolt-glow">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-900 tracking-tight uppercase font-mono">
                Bayniks Dispatch Console
              </h1>
              <p className="text-[11px] text-slate-500 font-medium">
                Lagos Express Motorcycle Dispatch • Sub-45 Min SLA
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-[10px] font-mono font-bold">
            ● FLEET LIVE
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmitBooking} className="p-5 space-y-5 flex-1">
        {/* Error Alert */}
        {formError && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center space-x-2 animate-shake font-medium">
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* 1 & 2. Motorcycle Dispatch Category & Package Size (Desktop >= lg only; hidden on mobile view) */}
        <div className="hidden lg:block space-y-5" data-testid="desktop-only-dispatch-meta">
          <div>
            <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-2 block">
              Fleet Dispatch Category
            </label>
            <div className="bg-orange-50/50 border border-orange-200 rounded-2xl p-4 flex items-center justify-between shadow-sm relative overflow-hidden">
              <div className="flex items-center space-x-3.5">
                <div className="w-10 h-10 rounded-xl bg-bayniks-orange/15 text-bayniks-orange flex items-center justify-center flex-shrink-0">
                  <Bike className="w-6 h-6" />
                </div>
                <div>
                  <div className="font-bold text-sm text-slate-900 flex items-center space-x-2">
                    <span>Express Dispatch Bike</span>
                    <span className="text-[10px] font-mono font-bold bg-bayniks-orange/20 text-bayniks-orange px-2 py-0.5 rounded-full border border-bayniks-orange/40">
                      PARCEL DELIVERY ONLY
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                    Max 25kg • High-Agility Two-Wheel Courier Across Lagos
                  </div>
                </div>
              </div>
              <div className="text-right hidden sm:block">
                <span className="text-[10px] uppercase font-mono text-slate-500 font-semibold block">Base Fare</span>
                <span className="text-xs font-mono font-bold text-bayniks-orange">₦1,000</span>
              </div>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-2 block">
              Parcel Weight & Envelope Size
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'document' as PackageSizeCategory, label: 'Document Pouch', desc: 'Up to 2kg', icon: FileText },
                { id: 'standard' as PackageSizeCategory, label: 'Standard Parcel', desc: 'Up to 10kg', icon: Package },
                { id: 'bulky' as PackageSizeCategory, label: 'Bulky Box', desc: 'Up to 25kg', icon: Box },
              ].map((cat) => {
                const IconComp = cat.icon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setPackageSize(cat.id)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      packageSize === cat.id
                        ? 'bg-orange-50 border-bayniks-orange text-slate-900 ring-1 ring-bayniks-orange shadow-sm'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-bayniks-orange/50'
                    }`}
                  >
                    <IconComp className="w-5 h-5 text-bayniks-orange mb-1.5" />
                    <div className="text-xs font-bold leading-tight text-slate-900">{cat.label}</div>
                    <div className="text-[10px] text-slate-500 font-mono mt-0.5">{cat.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Compact Mobile Parcel Size Selector (< lg) */}
        <div className="lg:hidden space-y-2" data-testid="mobile-package-size-selector">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Parcel Size
            </label>
            <span className="text-[11px] font-semibold text-slate-500">Express Bike</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'document' as PackageSizeCategory, label: 'Document', weight: 'Up to 2kg', icon: FileText },
              { id: 'standard' as PackageSizeCategory, label: 'Standard', weight: 'Up to 10kg', icon: Package },
              { id: 'bulky' as PackageSizeCategory, label: 'Bulky', weight: 'Up to 25kg', icon: Box },
            ].map((cat) => {
              const IconComp = cat.icon;
              const selected = packageSize === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setPackageSize(cat.id)}
                  className={`px-2.5 py-2.5 rounded-xl border text-left transition-all ${
                    selected
                      ? 'bg-orange-50 border-bayniks-orange text-slate-900 ring-1 ring-bayniks-orange shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <IconComp className="w-3.5 h-3.5 text-bayniks-orange shrink-0" />
                    <span className="text-xs font-bold leading-tight">{cat.label}</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{cat.weight}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Pickup Section */}
        <div className="clay-card rounded-2xl p-4 space-y-3 bg-white border border-slate-200 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center flex-wrap gap-1.5 text-xs font-bold text-emerald-700 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shrink-0" />
              <span className="tracking-wider uppercase font-mono whitespace-nowrap">1. PICKUP POINT</span>
              {isUsingExactPin && (
                <span
                  data-testid="exact-pinpoint-badge"
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-[#FF5722] border border-orange-200 normal-case whitespace-nowrap shrink-0"
                >
                  Exact Pinpoint
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleUseMyGpsPinpoint}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FF5722] hover:underline whitespace-nowrap shrink-0"
            >
              <Crosshair className={`w-3.5 h-3.5 ${isLocatingPickup ? 'animate-spin' : ''}`} />
              <span>{isLocatingPickup ? 'Pinpointing...' : 'Use my GPS pin'}</span>
            </button>
          </div>

          <div className="relative">
            <label className="text-[11px] text-slate-600 font-medium block mb-1">
              Pickup Address
            </label>
            <input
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
            <label className="text-[11px] text-slate-700 font-medium block mb-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-bayniks-orange" />
              <span>Landmark / Nearest Junction</span>
              <span className="text-bayniks-orange font-mono text-[10px] font-bold">*MANDATORY FOR RIDER</span>
            </label>
            <input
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
              <label className="text-[11px] text-slate-600 font-medium block mb-1">Sender Name</label>
              <input
                type="text"
                required
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-bayniks-orange focus:bg-white transition"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-600 font-medium block mb-1">Sender Phone</label>
              <input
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
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 font-mono">
              Delivery Stops ({stops.length}/5)
            </span>
            {stops.length < 5 && (
              <button
                type="button"
                onClick={handleAddStop}
                className="text-xs text-bayniks-orange hover:text-bayniks-orangeDark font-bold flex items-center gap-1"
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
                  <span className="w-5 h-5 rounded-full bg-sky-500 text-white font-mono font-bold flex items-center justify-center text-[10px]">
                    {index + 1}
                  </span>
                  <span className="font-mono uppercase tracking-wider">DROP-OFF STOP {index + 1}</span>
                </div>
                {stops.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveStop(stop.id)}
                    className="text-slate-400 hover:text-rose-600 text-xs transition-colors flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>

              <div className="relative">
                <label className="text-[11px] text-slate-600 font-medium block mb-1">Drop-off Address</label>
                <input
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
                <label className="text-[11px] text-slate-700 font-medium block mb-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-sky-600" />
                  <span>Drop-off Landmark</span>
                  <span className="text-sky-600 font-mono text-[10px] font-bold">*MANDATORY</span>
                </label>
                <input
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
                  <label className="text-[11px] text-slate-600 font-medium block mb-1">Recipient Name</label>
                  <input
                    type="text"
                    required
                    value={stop.recipientName}
                    onChange={(e) => handleUpdateStop(stop.id, 'recipientName', e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white transition"
                    placeholder="Recipient Full Name"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-600 font-medium block mb-1">Recipient Phone</label>
                  <input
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
                <label className="text-[11px] text-slate-600 font-medium block mb-1">Package Description</label>
                <input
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

        {/* 5 & 6. Payment Method & Live Fare Breakdown (Desktop >= lg only; hidden on mobile view) */}
        <div className="hidden lg:block space-y-5" data-testid="desktop-only-payment-fare">
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2 block font-mono">
              Payment & Escrow Method
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'pay_on_pickup' as PaymentMethod, name: 'Pay on Pickup', sub: 'Cash / Transfer at pickup' },
                { id: 'wallet' as PaymentMethod, name: 'Escrow Wallet', sub: 'Atomic Zero-Latency Hold' },
                { id: 'card_bank' as PaymentMethod, name: 'Card / Paystack', sub: 'Mastercard, Visa, Verve' },
                { id: 'pay_on_delivery' as PaymentMethod, name: 'Pay on Delivery', sub: 'Recipient Settles Rider' },
              ].map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setPaymentMethod(pm.id)}
                  className={`p-3 rounded-xl border text-left text-xs transition-all ${
                    paymentMethod === pm.id
                      ? 'bg-orange-50 border-bayniks-orange ring-1 ring-bayniks-orange text-slate-900 shadow-sm'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="font-bold text-slate-900">{pm.name}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{pm.sub}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="clay-card rounded-2xl p-4 space-y-2.5 bg-white border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-100 pb-2">
              <span className="font-mono font-bold uppercase text-[11px]">Guaranteed Fare Calculation</span>
              {isCalculatingFare && (
                <span className="text-bayniks-orange animate-pulse text-[11px] font-mono font-bold">
                  Routing Lagos GPS...
                </span>
              )}
            </div>

            {fareEstimate ? (
              <div className="space-y-1.5 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Base Motorcycle Fare</span>
                  <span className="font-mono font-bold text-slate-900">{formatNaira(fareEstimate.baseFareKobo)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Distance ({fareEstimate.estimatedDistanceKm} km)</span>
                  <span className="font-mono font-bold text-slate-900">{formatNaira(fareEstimate.distanceFareKobo)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Lagos Traffic & ETA (~{fareEstimate.estimatedDurationMinutes} mins)</span>
                  <span className="font-mono font-bold text-slate-900">{formatNaira(fareEstimate.durationTrafficFareKobo)}</span>
                </div>
                {fareEstimate.multiStopSurchargeKobo > 0 && (
                  <div className="flex justify-between text-sky-700 font-mono font-bold">
                    <span>Multi-Stop Surcharge ({stops.length - 1} extra stop)</span>
                    <span>+{formatNaira(fareEstimate.multiStopSurchargeKobo)}</span>
                  </div>
                )}
                <div className="h-px bg-slate-100 my-1" />
                <div className="flex justify-between items-baseline pt-1">
                  <div>
                    <span className="font-bold text-slate-900 text-sm block">Authoritative Total Fare</span>
                    <span className="text-[10px] text-slate-500 font-mono">Inclusive of 15% platform commission</span>
                  </div>
                  <span className="font-extrabold text-bayniks-orange text-xl font-mono">
                    {formatNaira(fareEstimate.totalFareKobo)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 text-center py-2 font-mono">
                Select pickup and drop-off to compute guaranteed fare
              </div>
            )}
          </div>
        </div>

        {/* Compact Mobile Payment Method & Estimated Fare (< lg) */}
        <div className="lg:hidden space-y-3" data-testid="mobile-payment-fare-summary">
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2 block">
              Payment Method
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'pay_on_pickup' as PaymentMethod, name: 'Pay on Pickup', icon: Banknote },
                { id: 'wallet' as PaymentMethod, name: 'Escrow Wallet', icon: Zap },
                { id: 'card_bank' as PaymentMethod, name: 'Card / Paystack', icon: CreditCard },
                { id: 'pay_on_delivery' as PaymentMethod, name: 'Pay on Delivery', icon: Banknote },
              ].map((pm) => {
                const IconComp = pm.icon;
                const selected = paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id)}
                    className={`px-3 py-2.5 rounded-xl border text-left text-xs transition-all flex items-center gap-2 ${
                      selected
                        ? 'bg-orange-50 border-bayniks-orange ring-1 ring-bayniks-orange text-slate-900 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <IconComp className="w-3.5 h-3.5 text-bayniks-orange shrink-0" />
                    <span className="font-bold truncate">{pm.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl px-4 py-3 bg-orange-50/70 border border-orange-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Estimated Fare
              </span>
              <span className="text-[11px] text-slate-600 font-medium">
                {isCalculatingFare
                  ? 'Calculating Lagos route...'
                  : fareEstimate
                  ? `${fareEstimate.estimatedDistanceKm} km • ~${fareEstimate.estimatedDurationMinutes} mins`
                  : 'Select locations for estimate'}
              </span>
            </div>
            <div className="text-right">
              <span className="text-lg font-extrabold text-bayniks-orange">
                {fareEstimate ? formatNaira(fareEstimate.totalFareKobo) : '₦—'}
              </span>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full h-12 md:h-14 bg-bayniks-orange hover:bg-bayniks-orangeDark text-white font-bold text-sm md:text-base rounded-2xl transition-all duration-150 shadow-bolt-glow active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
        >
          {isSubmitting ? (
            <span>Preparing Checkout...</span>
          ) : (
            <>
              <span>Continue Payment</span>
              <span>→</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
