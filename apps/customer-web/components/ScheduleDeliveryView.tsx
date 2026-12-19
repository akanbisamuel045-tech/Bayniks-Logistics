'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  ArrowLeft,
  ArrowUpDown,
  Plus,
  Clock,
  MapPin,
  Plane,
  ShoppingBag,
  Info,
  ChevronLeft,
  ChevronRight,
  Pencil,
} from 'lucide-react';
import {
  LatLng,
  PlacePrediction,
  formatNaira,
  computeFareEstimateFromRoute,
  haversineDistanceMeters,
} from '@logistics/shared-types';
import {
  CUSTOMER_POI_CATEGORIES,
  matchCuratedPlaces,
  searchCustomerLocations,
  loadSavedPickupPin,
  loadRecentSearches,
  saveRecentSearch,
  RecentSearchItem,
  DEFAULT_LAGOS_COORDS,
} from '../lib/locationSearch';
import { PlaceCategoryIcon, getCategoryBadgeLabel } from './PlaceCategoryIcon';
import { isUnitTestEnv, getStoredAuth } from '../lib/runtime';
import { navigateBackOrHome } from '../lib/navigation';

export interface ScheduleDeliveryViewProps {
  mode?: 'schedule' | 'dispatch';
  onBackClick?: () => void;
  onConfirmSchedule?: (reservation: ScheduledReservation) => void;
  defaultPickup?: string;
  defaultPickupLandmark?: string;
  defaultPickupLocation?: LatLng;
  defaultDropoff?: string;
  defaultDropoffLandmark?: string;
  defaultDropoffLocation?: LatLng;
}

export interface ScheduledReservation {
  id: string;
  scheduledFor?: string;
  timingMode?: 'pickup' | 'dropoff';
  dateLabel: string;
  timeSlot: string;
  isRecurring?: boolean;
  recurrenceFreq?: 'Weekly' | 'Bi-weekly' | 'Weekdays';
  pickupAddress: string;
  pickupLandmark: string;
  dropoffAddress: string;
  dropoffLandmark: string;
  packageTier?: 'small' | 'medium' | 'large';
  sendReminders?: boolean;
  totalKobo: number;
}

type ScheduleStep = 'route' | 'time' | 'details';

const MONTH_NAMES_FULL = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];
const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const WEEKDAY_HEADERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const POPULAR_SUGGESTIONS: Array<PlacePrediction & { lat: number; lng: number }> = [
  {
    placeId: 'pop_onigbongbo',
    mainText: 'Onigbongbo',
    secondaryText: 'Ikeja, Lagos',
    description: 'Onigbongbo, Ikeja, Lagos',
    lat: 6.5886,
    lng: 3.3688,
  },
  {
    placeId: 'pop_mma2',
    mainText: 'Terminal 2 Lagos Murtala Muhammed Airport',
    secondaryText: 'Airport Road, Ikeja',
    description: 'Terminal 2 Lagos Murtala Muhammed Airport, Airport Road, Ikeja',
    lat: 6.5774,
    lng: 3.3212,
  },
  {
    placeId: 'pop_icm',
    mainText: 'Shoprite Ikeja City Mall',
    secondaryText: 'Obafemi Awolowo Way, Ikeja',
    description: 'Shoprite Ikeja City Mall, Obafemi Awolowo Way, Ikeja',
    lat: 6.6198,
    lng: 3.3587,
  },
  {
    placeId: 'pop_berger',
    mainText: 'Ojodu Berger Bus Stop',
    secondaryText: 'Ikeja, Lagos',
    description: 'Ojodu Berger Bus Stop, Ikeja, Lagos',
    lat: 6.6442,
    lng: 3.3728,
  },
  {
    placeId: 'pop_eko_hotel',
    mainText: 'Eko Hotel & Suites',
    secondaryText: '1415 Adetokunbo Ademola Street, VI, Lagos',
    description: 'Eko Hotel & Suites, 1415 Adetokunbo Ademola Street, Victoria Island, Lagos',
    lat: 6.4269,
    lng: 3.4312,
  },
  {
    placeId: 'pop_lekki1',
    mainText: 'Admiralty Way, Lekki Phase 1',
    secondaryText: 'Lekki, Lagos',
    description: 'Admiralty Way, Lekki Phase 1, Lagos',
    lat: 6.4474,
    lng: 3.4723,
  },
];

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDatePillLabel(date: Date): string {
  const today = startOfDay(new Date());
  const target = startOfDay(date);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  const shortDate = `${date.getDate()} ${MONTH_NAMES_SHORT[date.getMonth()]}`;
  if (diffDays === 0) return `Today, ${shortDate}`;
  if (diffDays === 1) return `Tomorrow, ${shortDate}`;
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });
  return `${weekday}, ${shortDate}`;
}

function formatCalendarHeaderDate(date: Date): string {
  return `${MONTH_NAMES_SHORT[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function formatDistanceFromPickup(pickup: LatLng, target?: LatLng): string | null {
  if (!target) return null;
  const meters = haversineDistanceMeters(pickup, target);
  const km = meters / 1000;
  if (km < 1) return '<1 km';
  return km < 10 ? `${km.toFixed(1)} km` : `${km.toFixed(1)} km`;
}

function getPlaceIcon(text: string, isRecent = false, category?: PlacePrediction['category']): React.ReactNode {
  if (isRecent) return <Clock className="w-[18px] h-[18px] text-zinc-600" />;
  return (
    <PlaceCategoryIcon
      category={category}
      text={text}
      className="w-[18px] h-[18px] text-[#FF5722]"
    />
  );
}

function renderHighlighted(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (q.length < 2) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-[#FF5722] font-bold">{text.slice(idx, idx + q.length)}</span>
      {text.slice(idx + q.length)}
    </>
  );
}

function addMinutesToTimeStr(timeStr: string, addMinutes: number): string {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  const total = (h * 60 + m + addMinutes) % 1440;
  const outH = Math.floor(total / 60);
  const outM = total % 60;
  return `${String(outH).padStart(2, '0')}:${String(outM).padStart(2, '0')}`;
}

export function ScheduleDeliveryView({
  mode = 'schedule',
  onBackClick,
  onConfirmSchedule,
  defaultPickup,
  defaultPickupLandmark,
  defaultPickupLocation,
  defaultDropoff,
  defaultDropoffLandmark,
  defaultDropoffLocation,
}: ScheduleDeliveryViewProps) {
  const router = useRouter();
  const isTest = isUnitTestEnv();
  const isDispatchMode = mode === 'dispatch';

  // Step state: 'route' -> ('time' in schedule mode) -> 'details'
  const [step, setStep] = useState<ScheduleStep>(() =>
    isDispatchMode && defaultDropoff && defaultDropoff.trim().length > 0 ? 'details' : 'route'
  );
  const [isSwapping, setIsSwapping] = useState(false);

  // Route state
  const [pickupAddress, setPickupAddress] = useState(
    defaultPickup ?? (isTest ? 'Computer Village, Ikeja' : '')
  );
  const [pickupLandmark, setPickupLandmark] = useState(
    defaultPickupLandmark ?? (isTest ? 'Otigba Street, opposite Slot' : '')
  );
  const [pickupLocation, setPickupLocation] = useState<LatLng>(
    defaultPickupLocation ?? DEFAULT_LAGOS_COORDS
  );

  const [dropoffAddress, setDropoffAddress] = useState(defaultDropoff ?? '');
  const [dropoffLandmark, setDropoffLandmark] = useState(defaultDropoffLandmark ?? '');
  const [dropoffLocation, setDropoffLocation] = useState<LatLng>(
    defaultDropoffLocation ?? { lat: 6.4474, lng: 3.4723 }
  );

  const [activeInput, setActiveInput] = useState<'pickup' | 'dropoff'>('dropoff');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>([]);
  const dropoffInputRef = useRef<HTMLInputElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Date & Time state (custom Bolt-style Material modals)
  const [selectedDate, setSelectedDate] = useState<Date>(() => startOfDay(new Date()));
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [draftDate, setDraftDate] = useState<Date>(() => startOfDay(new Date()));

  const [isTimeModalOpen, setIsTimeModalOpen] = useState(false);
  const [activeClockField, setActiveClockField] = useState<'hour' | 'minute'>('hour');
  const [draftHour, setDraftHour] = useState('11');
  const [draftMinute, setDraftMinute] = useState('00');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [showTermsModal, setShowTermsModal] = useState(false);

  // Step 3: Recipient & Sender contact state
  const [senderName, setSenderName] = useState(isTest ? 'Bayniks Customer' : '');
  const [senderPhone, setSenderPhone] = useState(isTest ? '+2348012345678' : '');
  const [recipientName, setRecipientName] = useState(isTest ? 'Amina Bello' : '');
  const [recipientPhone, setRecipientPhone] = useState(isTest ? '+2348098765432' : '');
  const [packageDescription, setPackageDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Hydrate saved pickup pin, recent searches & user contact
  useEffect(() => {
    setRecentSearches(loadRecentSearches());
    if (!defaultPickup) {
      const saved = loadSavedPickupPin();
      if (saved) {
        setPickupAddress(saved.address);
        setPickupLandmark(saved.landmark);
        setPickupLocation(saved.location);
      }
    }
    if (!isTest) {
      const { user } = getStoredAuth();
      if (user?.fullName) setSenderName((p) => p || user.fullName || '');
      if (user?.phone) setSenderPhone((p) => p || user.phone || '');
    }
  }, [defaultPickup, isTest]);

  // Live place search for active input
  const activeQuery = activeInput === 'pickup' ? pickupAddress : dropoffAddress;
  useEffect(() => {
    searchAbortRef.current?.abort();
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }

    const trimmed = activeQuery.trim();
    if (trimmed.length < 2) {
      setPredictions([]);
      setIsSearching(false);
      return;
    }

    setPredictions(matchCuratedPlaces(trimmed));
    setIsSearching(true);

    const controller = new AbortController();
    searchAbortRef.current = controller;
    searchTimerRef.current = setTimeout(async () => {
      try {
        const results = await searchCustomerLocations(trimmed, controller.signal, {
          biasLocation: pickupLocation,
        });
        if (!controller.signal.aborted) {
          setPredictions(results);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 220);

    return () => {
      controller.abort();
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [activeQuery]);

  // Live fare & ETA estimate based on pickup -> dropoff distance
  const routeEstimate = useMemo(() => {
    const meters = haversineDistanceMeters(pickupLocation, dropoffLocation);
    const distanceKm = Math.max(1.5, Number(((meters / 1000) * 1.32).toFixed(1)));
    const durationMinutes = Math.max(10, Math.round(distanceKm * 2.5));
    return computeFareEstimateFromRoute({
      vehicleType: 'bike',
      distanceKm,
      durationMinutes,
      extraStopsCount: 0,
      surgeMultiplier: 1,
    });
  }, [pickupLocation, dropoffLocation]);

  const estimatedDropoffTime = selectedTime
    ? addMinutesToTimeStr(selectedTime, routeEstimate.estimatedDurationMinutes)
    : null;

  const handleClose = () => {
    if (onBackClick) onBackClick();
    else navigateBackOrHome(router);
  };

  const handleSwapLocations = () => {
    setIsSwapping(true);
    setTimeout(() => setIsSwapping(false), 320);
    const prevPAddr = pickupAddress;
    const prevPLand = pickupLandmark;
    const prevPLoc = pickupLocation;
    setPickupAddress(dropoffAddress);
    setPickupLandmark(dropoffLandmark);
    setPickupLocation(dropoffLocation);
    setDropoffAddress(prevPAddr);
    setDropoffLandmark(prevPLand);
    setDropoffLocation(prevPLoc);
  };

  const handleSelectPrediction = (place: PlacePrediction) => {
    const loc: LatLng = {
      lat: place.lat ?? (activeInput === 'pickup' ? 6.5933 : 6.4474),
      lng: place.lng ?? (activeInput === 'pickup' ? 3.3421 : 3.4723),
    };
    if (activeInput === 'pickup') {
      setPickupAddress(place.mainText);
      setPickupLandmark(place.secondaryText || place.mainText);
      setPickupLocation(loc);
      setActiveInput('dropoff');
      dropoffInputRef.current?.focus();
    } else {
      setDropoffAddress(place.mainText);
      setDropoffLandmark(place.secondaryText || place.mainText);
      setDropoffLocation(loc);
      setRecentSearches(
        saveRecentSearch({
          mainText: place.mainText,
          secondaryText: place.secondaryText || '',
          location: loc,
        })
      );
      // In dispatch mode, skip Select pickup time and go straight to details
      setStep(isDispatchMode ? 'details' : 'time');
    }
  };

  // Calendar builder helpers
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<Date | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    return cells;
  }, [calendarMonth]);

  const openCalendar = () => {
    setDraftDate(selectedDate);
    setCalendarMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    setIsCalendarOpen(true);
  };

  const openTimeModal = () => {
    setTimeError(null);
    if (selectedTime) {
      const [h, m] = selectedTime.split(':');
      setDraftHour(h || '11');
      setDraftMinute(m || '00');
    } else {
      const future = new Date(Date.now() + 45 * 60 * 1000);
      setDraftHour(String(future.getHours()).padStart(2, '0'));
      setDraftMinute(String(Math.floor(future.getMinutes() / 5) * 5).padStart(2, '0'));
    }
    setActiveClockField('hour');
    setIsTimeModalOpen(true);
  };

  const handleConfirmTime = () => {
    const h = Math.max(0, Math.min(23, Number(draftHour)));
    const m = Math.max(0, Math.min(59, Number(draftMinute)));
    if (!Number.isFinite(h) || !Number.isFinite(m)) {
      setTimeError('Enter a valid hour (00–23) and minute (00–59).');
      return;
    }
    const candidate = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      h,
      m,
      0
    );
    const minAllowed = Date.now() + 25 * 60 * 1000;
    if (!isTest && candidate.getTime() < minAllowed) {
      setTimeError('Select a time at least 30 minutes from now (or pick Tomorrow).');
      return;
    }
    const formatted = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    setSelectedTime(formatted);
    setTimeError(null);
    setIsTimeModalOpen(false);
  };

  const handleContinueFromTime = () => {
    if (!selectedTime) {
      openTimeModal();
      return;
    }
    setStep('details');
  };

  const handleSubmitScheduled = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!pickupAddress.trim() || !dropoffAddress.trim()) {
      setFormError('Pickup and drop-off addresses are required.');
      return;
    }
    if (!senderName.trim() || !senderPhone.trim()) {
      setFormError('Sender name and phone number are required.');
      return;
    }
    if (!recipientName.trim() || !recipientPhone.trim()) {
      setFormError('Recipient name and phone number are required.');
      return;
    }

    const timeVal = selectedTime || '11:00';
    const [h, m] = timeVal.split(':').map(Number);
    const scheduledDateObj = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      h || 11,
      m || 0,
      0
    );
    const scheduledForIso = scheduledDateObj.toISOString();
    const dateIsoLabel = formatDateInput(selectedDate);

    setIsSubmitting(true);
    try {
      if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(
          'bayniks-active-draft-shipment',
          JSON.stringify({
            senderName: senderName.trim(),
            senderPhone: senderPhone.trim(),
            pickupAddress: pickupAddress.trim(),
            pickupLandmark: (pickupLandmark || pickupAddress).trim(),
            pickupLocation,
            recipientName: recipientName.trim(),
            recipientPhone: recipientPhone.trim(),
            dropoffAddress: dropoffAddress.trim(),
            dropoffLandmark: (dropoffLandmark || dropoffAddress).trim(),
            dropoffLocation,
            deliveryNotes: '',
            packageDescription:
              packageDescription.trim() ||
              (isDispatchMode ? 'General Goods / Parcel' : 'Scheduled Parcel Delivery'),
            packageSize: 'medium',
            paymentMethod: 'card_bank',
            isFragile: false,
            isPriority: false,
            hasCargoCover: true,
            totalFareKobo: routeEstimate.totalFareKobo,
            ...(isDispatchMode
              ? {}
              : {
                  scheduledFor: scheduledForIso,
                  scheduledDateLabel: formatDatePillLabel(selectedDate),
                  scheduledTimeLabel: timeVal,
                }),
            stops: [
              {
                recipientName: recipientName.trim(),
                recipientPhone: recipientPhone.trim(),
                dropoffAddress: dropoffAddress.trim(),
                dropoffLandmark: (dropoffLandmark || dropoffAddress).trim(),
                dropoffLocation,
                packageDescription:
                  packageDescription.trim() ||
                  (isDispatchMode ? 'General Goods / Parcel' : 'Scheduled Parcel Delivery'),
              },
            ],
          })
        );
      }

      if (!isDispatchMode) {
        onConfirmSchedule?.({
          id: `SCH-${Date.now().toString().slice(-6)}`,
          scheduledFor: scheduledForIso,
          timingMode: 'pickup',
          dateLabel: dateIsoLabel,
          timeSlot: timeVal,
          pickupAddress: pickupAddress.trim(),
          pickupLandmark: (pickupLandmark || pickupAddress).trim(),
          dropoffAddress: dropoffAddress.trim(),
          dropoffLandmark: (dropoffLandmark || dropoffAddress).trim(),
          totalKobo: routeEstimate.totalFareKobo,
        });
      }

      router.push('/shipment/confirm');
    } finally {
      setIsSubmitting(false);
    }
  };

  const todayMidnight = startOfDay(new Date());
  const maxDateMidnight = new Date(todayMidnight.getTime() + 90 * 86400000);

  return (
    <div
      data-testid="schedule-delivery-view"
      className="min-h-screen w-full flex flex-col bg-white text-[#18181B] pb-28 animate-sheet-slide-up"
    >
      {/* STEP 1: SCHEDULED DELIVERY ROUTE (Exact Bolt layout in Black & Atomic Orange) */}
      {step === 'route' && (
        <div className="flex flex-col flex-1 w-full max-w-xl mx-auto animate-step-in">
          <header className="px-4 pt-4 pb-3 flex items-center gap-3 sticky top-0 bg-white z-20">
            <button
              type="button"
              data-testid="booking-back-btn"
              onClick={handleClose}
              aria-label={isDispatchMode ? 'Close dispatch route' : 'Close schedule route'}
              className="w-10 h-10 -ml-1.5 rounded-full hover:bg-zinc-100 text-[#18181B] flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <X className="w-6 h-6 stroke-[2]" />
            </button>
            <h1 className="text-[19px] font-extrabold tracking-tight text-[#18181B]">
              {isDispatchMode ? 'Dispatch delivery route' : 'Scheduled delivery route'}
            </h1>
          </header>

          {/* Signature Framed Route Input Card */}
          <div className="px-4 pb-3 sticky top-[68px] bg-white z-20">
            <div className="flex items-center gap-2.5">
              <div className="flex-1 rounded-2xl border-2 border-[#18181B] focus-within:border-[#FF5722] transition-colors bg-white px-3 py-2 flex items-stretch gap-3 shadow-xs">
                {/* Vertical connector dots */}
                <div className="flex flex-col items-center justify-between py-2.5 shrink-0">
                  <span className="w-3.5 h-3.5 rounded-full border-[3px] border-[#FF5722] bg-white" />
                  <span className="w-[1.5px] flex-1 bg-zinc-400 my-1 min-h-[18px]" />
                  <span className="w-3.5 h-3.5 rounded-full border-[3px] border-[#18181B] bg-white" />
                </div>

                {/* Pickup & Dropoff Inputs */}
                <div className="flex-1 min-w-0 divide-y divide-zinc-200">
                  <div className="flex items-center gap-2 pb-2">
                    <input
                      id="schedule-pickup-search-input"
                      data-testid="schedule-pickup-search-input"
                      type="text"
                      value={pickupAddress}
                      onFocus={() => setActiveInput('pickup')}
                      onChange={(e) => {
                        setActiveInput('pickup');
                        setPickupAddress(e.target.value);
                      }}
                      placeholder="Pickup (office, store, street...)"
                      aria-label="Pickup location"
                      className="w-full bg-transparent text-[15px] font-semibold text-[#18181B] placeholder:text-zinc-400 focus:outline-none py-1"
                    />
                    {pickupAddress && activeInput === 'pickup' && (
                      <button
                        type="button"
                        aria-label="Clear pickup"
                        onClick={() => setPickupAddress('')}
                        className="w-6 h-6 rounded-full bg-zinc-200 text-zinc-600 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <input
                      id="schedule-dropoff-search-input"
                      data-testid="schedule-dropoff-search-input"
                      ref={dropoffInputRef}
                      type="text"
                      value={dropoffAddress}
                      onFocus={() => setActiveInput('dropoff')}
                      onChange={(e) => {
                        setActiveInput('dropoff');
                        setDropoffAddress(e.target.value);
                      }}
                      placeholder="Dropoff (office, store, hospital, hotel...)"
                      aria-label="Dropoff location"
                      className="w-full bg-transparent text-[15px] font-semibold text-[#18181B] placeholder:text-zinc-400 focus:outline-none py-1"
                    />
                    {dropoffAddress && activeInput === 'dropoff' && (
                      <button
                        type="button"
                        aria-label="Clear dropoff"
                        onClick={() => setDropoffAddress('')}
                        className="w-6 h-6 rounded-full bg-zinc-200 text-zinc-600 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Pick on map"
                      onClick={() => router.push('/shipment/address-picker')}
                      className="w-8 h-8 rounded-lg bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-[#18181B] shrink-0 transition cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-[#FF5722]" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Right External Actions: + and Swap */}
              <div className="flex flex-col items-center justify-center gap-3 shrink-0">
                <button
                  type="button"
                  aria-label={
                    isDispatchMode
                      ? 'Continue to delivery details'
                      : 'Continue to select pickup time'
                  }
                  onClick={() => {
                    if (dropoffAddress.trim().length >= 2) {
                      setStep(isDispatchMode ? 'details' : 'time');
                    } else {
                      dropoffInputRef.current?.focus();
                    }
                  }}
                  className="w-9 h-9 rounded-full hover:bg-zinc-100 flex items-center justify-center text-[#18181B] transition cursor-pointer"
                >
                  <Plus className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Swap pickup and dropoff"
                  onClick={handleSwapLocations}
                  className={`w-9 h-9 rounded-full hover:bg-zinc-100 flex items-center justify-center text-[#18181B] transition-transform duration-300 cursor-pointer ${
                    isSwapping ? 'rotate-180' : ''
                  }`}
                >
                  <ArrowUpDown className="w-[18px] h-[18px]" />
                </button>
              </div>
            </div>
            {/* Quick POI Category Chips */}
            <div
              data-testid="route-poi-category-chips"
              className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
            >
              {CUSTOMER_POI_CATEGORIES.map((cat) => {
                const isActive =
                  activeQuery.trim().toLowerCase() === cat.query.toLowerCase() ||
                  activeQuery.trim().toLowerCase() === cat.label.toLowerCase();
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`route-poi-chip-${cat.id}`}
                    onClick={() => {
                      if (activeInput === 'pickup') {
                        setPickupAddress(cat.query);
                      } else {
                        setDropoffAddress(cat.query);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 border transition cursor-pointer ${
                      isActive
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-zinc-50 hover:bg-zinc-100 text-[#18181B] border-zinc-200'
                    }`}
                  >
                    <PlaceCategoryIcon
                      category={cat.id}
                      className="w-3.5 h-3.5 text-[#FF5722]"
                    />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search Shimmer Skeleton OR Live Predictions / Popular Lagos Places */}
          <div className="flex-1 px-4 divide-y divide-zinc-100" data-testid="schedule-route-suggestions">
            {activeQuery.trim().length >= 2 ? (
              <>
                {isSearching && predictions.length === 0 && (
                  <div className="py-2 space-y-4" data-testid="schedule-skeleton-loader">
                    {[0, 1, 2, 3].map((idx) => (
                      <div key={idx} className="flex items-center gap-3.5 py-1.5">
                        <div className="w-9 h-9 rounded-xl bolt-skeleton shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 w-3/4 rounded-full bolt-skeleton" />
                          <div className="h-2.5 w-1/2 rounded-full bolt-skeleton" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {predictions.map((place) => {
                  const dist =
                    place.lat !== undefined && place.lng !== undefined
                      ? formatDistanceFromPickup(pickupLocation, { lat: place.lat, lng: place.lng })
                      : null;
                  return (
                    <button
                      key={place.placeId}
                      type="button"
                      onClick={() => handleSelectPrediction(place)}
                      className="w-full py-3.5 flex items-center gap-3.5 text-left hover:bg-zinc-50 active:scale-[0.99] transition rounded-xl px-1 cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#F4F4F5] flex items-center justify-center shrink-0">
                        {getPlaceIcon(place.mainText, false, place.category)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-[14px] font-semibold text-[#18181B] leading-snug truncate">
                            {renderHighlighted(place.mainText, activeQuery)}
                          </p>
                          {getCategoryBadgeLabel(place.category) && (
                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-100 text-zinc-700 text-[10px] font-bold shrink-0">
                              {getCategoryBadgeLabel(place.category)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-500 mt-0.5 truncate">
                          {renderHighlighted(place.secondaryText, activeQuery)}
                        </p>
                      </div>
                      {dist && (
                        <span className="text-xs font-medium text-zinc-500 whitespace-nowrap shrink-0">
                          {dist}
                        </span>
                      )}
                    </button>
                  );
                })}

                {!isSearching && predictions.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeInput === 'dropoff') setStep(isDispatchMode ? 'details' : 'time');
                      else {
                        setActiveInput('dropoff');
                        dropoffInputRef.current?.focus();
                      }
                    }}
                    className="w-full py-3.5 flex items-center gap-3.5 text-left hover:bg-zinc-50 rounded-xl px-1 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#F4F4F5] flex items-center justify-center shrink-0">
                      <MapPin className="w-[18px] h-[18px] text-[#FF5722]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-[#18181B] truncate">
                        Use &ldquo;{activeQuery.trim()}&rdquo;
                      </p>
                      <p className="text-xs text-zinc-500">
                        {isDispatchMode
                          ? 'Continue to delivery details'
                          : 'Continue to select pickup time'}
                      </p>
                    </div>
                  </button>
                )}
              </>
            ) : (
              <>
                {recentSearches.map((item) => {
                  const dist = formatDistanceFromPickup(pickupLocation, item.location);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        handleSelectPrediction({
                          placeId: item.id,
                          mainText: item.mainText,
                          secondaryText: item.secondaryText || '',
                          description: `${item.mainText}, ${item.secondaryText || ''}`,
                          lat: item.location?.lat,
                          lng: item.location?.lng,
                        })
                      }
                      className="w-full py-3.5 flex items-center gap-3.5 text-left hover:bg-zinc-50 active:scale-[0.99] transition rounded-xl px-1 cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#F4F4F5] flex items-center justify-center shrink-0">
                        {getPlaceIcon(item.mainText, true)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-semibold text-[#18181B] leading-snug truncate">
                          {item.mainText}
                        </p>
                        {item.secondaryText && (
                          <p className="text-xs text-zinc-500 mt-0.5 truncate">
                            {item.secondaryText}
                          </p>
                        )}
                      </div>
                      {dist && (
                        <span className="text-xs font-medium text-zinc-500 whitespace-nowrap shrink-0">
                          {dist}
                        </span>
                      )}
                    </button>
                  );
                })}

                {POPULAR_SUGGESTIONS.map((place) => {
                  const dist = formatDistanceFromPickup(pickupLocation, {
                    lat: place.lat,
                    lng: place.lng,
                  });
                  return (
                    <button
                      key={place.placeId}
                      type="button"
                      onClick={() => handleSelectPrediction(place)}
                      className="w-full py-3.5 flex items-center gap-3.5 text-left hover:bg-zinc-50 active:scale-[0.99] transition rounded-xl px-1 cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#F4F4F5] flex items-center justify-center shrink-0">
                        {getPlaceIcon(place.mainText)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-semibold text-[#18181B] leading-snug truncate">
                          {place.mainText}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5 truncate">
                          {place.secondaryText}
                        </p>
                      </div>
                      {dist && (
                        <span className="text-xs font-medium text-zinc-500 whitespace-nowrap shrink-0">
                          {dist}
                        </span>
                      )}
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: SELECT PICKUP TIME (Schedule mode only — omitted for normal dispatch) */}
      {!isDispatchMode && step === 'time' && (
        <div
          data-testid="schedule-datetime-card"
          className="flex flex-col flex-1 w-full max-w-xl mx-auto px-5 pt-4 animate-step-in"
        >
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={() => setStep('route')}
              aria-label="Back to route selection"
              className="w-10 h-10 -ml-2 rounded-full hover:bg-zinc-100 text-[#18181B] flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-6 h-6 stroke-[2]" />
            </button>
            <button
              type="button"
              onClick={() => setStep('route')}
              className="text-xs font-bold text-zinc-500 hover:text-[#18181B] cursor-pointer"
            >
              Edit route
            </button>
          </div>

          <h1 className="text-[28px] font-extrabold tracking-tight text-[#18181B] leading-tight">
            Select pickup time
          </h1>
          <p className="text-[14px] text-zinc-500 mt-1.5">
            From 30 min to 90 days in advance
          </p>

          {/* Clean Route Summary Pill */}
          <button
            type="button"
            onClick={() => setStep('route')}
            className="mt-5 w-full text-left px-3.5 py-2.5 rounded-2xl bg-zinc-50 border border-zinc-200 flex items-center justify-between gap-3 hover:bg-zinc-100 transition cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#18181B] truncate">
                {pickupAddress || 'Selected pickup'} → {dropoffAddress || 'Destination'}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                {routeEstimate.estimatedDistanceKm} km • ~{routeEstimate.estimatedDurationMinutes} mins • {formatNaira(routeEstimate.totalFareKobo)}
              </div>
            </div>
            <span className="text-[11px] font-bold text-[#FF5722] shrink-0">Change</span>
          </button>

          {/* Date & Pickup Time Rows (exact Bolt spacing) */}
          <div className="mt-7 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-[16px] font-semibold text-[#18181B]">Date</span>
              <button
                type="button"
                data-testid="schedule-date-picker-btn"
                onClick={openCalendar}
                className="px-4 py-2 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200 text-[15px] font-semibold text-[#18181B] transition active:scale-95 cursor-pointer"
              >
                {formatDatePillLabel(selectedDate)}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[16px] font-semibold text-[#18181B]">Pickup time</span>
              <button
                type="button"
                data-testid="schedule-time-picker-btn"
                onClick={openTimeModal}
                className={
                  selectedTime
                    ? 'px-4 py-2 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200 text-[15px] font-semibold text-[#18181B] transition active:scale-95 cursor-pointer'
                    : 'px-3 py-1.5 text-[15px] font-bold text-[#FF5722] hover:bg-orange-50 rounded-xl transition active:scale-95 cursor-pointer'
                }
              >
                {selectedTime || 'Select'}
              </button>
            </div>

            {estimatedDropoffTime && (
              <div
                data-testid="schedule-estimated-dropoff"
                className="flex items-center gap-1.5 text-[14px] text-zinc-600 pt-1 animate-sheet-item"
              >
                <span>Estimated dropoff:</span>
                <span className="font-bold text-[#18181B]">{estimatedDropoffTime}</span>
                <Info className="w-4 h-4 text-zinc-400" />
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowTermsModal(true)}
              className="text-[14px] font-semibold text-[#C2410C] hover:underline cursor-pointer"
            >
              Terms of Scheduled Deliveries
            </button>
          </div>

          {/* Pinned Bottom Continue Pill Button */}
          <div className="mt-auto pt-10 pb-2">
            <button
              type="button"
              data-testid="schedule-continue-btn"
              onClick={handleContinueFromTime}
              className={`w-full h-14 rounded-full font-bold text-[16px] transition active:scale-[0.98] cursor-pointer shadow-sm ${
                selectedTime
                  ? 'bg-[#FF5722] hover:bg-[#E64A19] text-white'
                  : 'bg-[#18181B] hover:bg-zinc-800 text-white'
              }`}
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: RECIPIENT & LANDMARK DETAILS (No Parcel Size!) */}
      {step === 'details' && (
        <form
          onSubmit={handleSubmitScheduled}
          className="flex flex-col flex-1 w-full max-w-xl mx-auto px-5 pt-4 space-y-4 animate-step-in"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(isDispatchMode ? 'route' : 'time')}
              aria-label={isDispatchMode ? 'Back to route' : 'Back to pickup time'}
              className="w-10 h-10 -ml-2 rounded-full hover:bg-zinc-100 text-[#18181B] flex items-center justify-center transition cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#18181B] text-white">
              {isDispatchMode
                ? 'Instant Dispatch'
                : `${formatDatePillLabel(selectedDate)} • ${selectedTime || '11:00'}`}
            </span>
          </div>

          <div>
            <h1 className="text-[24px] font-extrabold tracking-tight text-[#18181B]">
              Confirm delivery details
            </h1>
            <p className="text-xs text-zinc-500 mt-1">
              {pickupAddress} → {dropoffAddress}
            </p>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {formError}
            </div>
          )}

          <div className="rounded-2xl border border-zinc-200 p-4 space-y-3 bg-white">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#FF5722]">
              Sender &amp; Pickup
            </div>
            <div>
              <label htmlFor="sch-pickup-landmark" className="text-xs font-semibold text-zinc-700 block mb-1">
                Pickup Landmark
              </label>
              <input
                id="sch-pickup-landmark"
                name="pickupLandmark"
                type="text"
                value={pickupLandmark}
                onChange={(e) => setPickupLandmark(e.target.value)}
                placeholder="e.g. Opposite Slot, yellow gate"
                className="w-full bg-zinc-50 border border-zinc-300 rounded-xl px-3.5 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#FF5722]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="sch-sender-name" className="text-xs font-semibold text-zinc-700 block mb-1">
                  Sender Name
                </label>
                <input
                  id="sch-sender-name"
                  name="senderName"
                  type="text"
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-300 rounded-xl px-3 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#FF5722]"
                />
              </div>
              <div>
                <label htmlFor="sch-sender-phone" className="text-xs font-semibold text-zinc-700 block mb-1">
                  Sender Phone
                </label>
                <input
                  id="sch-sender-phone"
                  name="senderPhone"
                  type="text"
                  required
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-300 rounded-xl px-3 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#FF5722]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200 p-4 space-y-3 bg-white">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#18181B]">
              Recipient &amp; Drop-off
            </div>
            <div>
              <label htmlFor="sch-dropoff-landmark" className="text-xs font-semibold text-zinc-700 block mb-1">
                Drop-off Landmark
              </label>
              <input
                id="sch-dropoff-landmark"
                name="dropoffLandmark"
                type="text"
                value={dropoffLandmark}
                onChange={(e) => setDropoffLandmark(e.target.value)}
                placeholder="e.g. Beside Zenith Bank, 2nd floor"
                className="w-full bg-zinc-50 border border-zinc-300 rounded-xl px-3.5 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#FF5722]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="sch-recipient-name" className="text-xs font-semibold text-zinc-700 block mb-1">
                  Recipient Name
                </label>
                <input
                  id="sch-recipient-name"
                  name="recipientName"
                  type="text"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-300 rounded-xl px-3 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#FF5722]"
                />
              </div>
              <div>
                <label htmlFor="sch-recipient-phone" className="text-xs font-semibold text-zinc-700 block mb-1">
                  Recipient Phone
                </label>
                <input
                  id="sch-recipient-phone"
                  name="recipientPhone"
                  type="text"
                  required
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-300 rounded-xl px-3 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#FF5722]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="sch-package-desc" className="text-xs font-semibold text-zinc-700 block mb-1">
                Package Description (optional)
              </label>
              <input
                id="sch-package-desc"
                name="packageDescription"
                type="text"
                value={packageDescription}
                onChange={(e) => setPackageDescription(e.target.value)}
                placeholder="e.g. Documents, parcel box"
                className="w-full bg-zinc-50 border border-zinc-300 rounded-xl px-3.5 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#FF5722]"
              />
            </div>
          </div>

          <div className="rounded-2xl px-4 py-3.5 bg-orange-50/70 border border-orange-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block">
                Estimated Fare • Paystack
              </span>
              <span className="text-xs text-zinc-700">
                {routeEstimate.estimatedDistanceKm} km • ~{routeEstimate.estimatedDurationMinutes} mins
              </span>
            </div>
            <span className="text-lg font-extrabold text-[#C2410C]">
              {formatNaira(routeEstimate.totalFareKobo)}
            </span>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-14 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white font-bold text-[16px] shadow-sm transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting
              ? 'Preparing Checkout...'
              : isDispatchMode
              ? 'Continue Payment →'
              : 'Continue to Scheduled Checkout →'}
          </button>
        </form>
      )}

      {/* CUSTOM MATERIAL-STYLE CALENDAR MODAL (matching Bolt video, Black + Atomic Orange) */}
      {isCalendarOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-5 animate-backdrop-fade"
          onClick={() => setIsCalendarOpen(false)}
        >
          <div
            data-testid="schedule-calendar-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Select date"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[332px] bg-white rounded-xl overflow-hidden shadow-2xl animate-modal-pop"
          >
            {/* Header Banner */}
            <div className="bg-[#18181B] text-white px-5 pt-4 pb-5">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-zinc-300">
                SELECT DATE
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-[28px] font-bold tracking-tight">
                  {formatCalendarHeaderDate(draftDate)}
                </span>
                <Pencil className="w-5 h-5 text-[#FF5722]" />
              </div>
            </div>

            {/* Month Bar */}
            <div className="px-4 pt-3 pb-2 flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-zinc-700">
                {MONTH_NAMES_FULL[calendarMonth.getMonth()]} {calendarMonth.getFullYear()}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1)
                    )
                  }
                  className="w-8 h-8 rounded-full hover:bg-zinc-100 flex items-center justify-center text-zinc-700 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1)
                    )
                  }
                  className="w-8 h-8 rounded-full hover:bg-zinc-100 flex items-center justify-center text-zinc-700 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Weekday Header & Day Grid */}
            <div className="px-3 pb-2">
              <div className="grid grid-cols-7 text-center mb-1">
                {WEEKDAY_HEADERS.map((wd, idx) => (
                  <span key={`${wd}-${idx}`} className="text-[11px] font-bold text-zinc-500 py-1.5">
                    {wd}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 text-center gap-y-1">
                {calendarDays.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} />;
                  const disabled = cell < todayMidnight || cell > maxDateMidnight;
                  const isSelected =
                    cell.getFullYear() === draftDate.getFullYear() &&
                    cell.getMonth() === draftDate.getMonth() &&
                    cell.getDate() === draftDate.getDate();
                  return (
                    <button
                      key={cell.toISOString()}
                      type="button"
                      disabled={disabled}
                      onClick={() => setDraftDate(cell)}
                      className={`w-9 h-9 mx-auto rounded-full text-xs font-semibold flex items-center justify-center transition ${
                        isSelected
                          ? 'bg-[#FF5722] text-white font-bold shadow-sm'
                          : disabled
                          ? 'text-zinc-300 cursor-not-allowed'
                          : 'text-[#18181B] hover:bg-zinc-100 cursor-pointer'
                      }`}
                    >
                      {cell.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Actions */}
            <div className="px-4 py-3 flex items-center justify-end gap-5">
              <button
                type="button"
                onClick={() => setIsCalendarOpen(false)}
                className="text-xs font-extrabold tracking-wider text-zinc-600 hover:text-[#18181B] cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="button"
                data-testid="schedule-calendar-ok"
                onClick={() => {
                  setSelectedDate(draftDate);
                  setIsCalendarOpen(false);
                }}
                className="text-xs font-extrabold tracking-wider text-[#FF5722] hover:text-[#E64A19] cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM MATERIAL-STYLE TIME PICKER MODAL (matching Bolt video, Black + Atomic Orange) */}
      {isTimeModalOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-5 animate-backdrop-fade"
          onClick={() => setIsTimeModalOpen(false)}
        >
          <div
            data-testid="schedule-time-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Select time"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[332px] bg-white rounded-xl p-5 shadow-2xl animate-modal-pop"
          >
            <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-zinc-500">
              SELECT TIME
            </div>

            <div className="mt-5 flex items-center justify-center gap-2.5">
              <div className="flex flex-col">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  aria-label="Hour"
                  data-testid="schedule-hour-input"
                  value={draftHour}
                  onFocus={() => setActiveClockField('hour')}
                  onChange={(e) =>
                    setDraftHour(e.target.value.replace(/\D/g, '').slice(0, 2))
                  }
                  className={`w-[104px] h-[76px] rounded-xl text-center text-[40px] font-bold text-[#18181B] focus:outline-none transition ${
                    activeClockField === 'hour'
                      ? 'bg-white border-2 border-[#FF5722]'
                      : 'bg-[#F4F4F5] border-2 border-transparent'
                  }`}
                />
                <span className="text-[11px] text-zinc-500 mt-1.5 ml-1">Hour</span>
              </div>

              <span className="text-[38px] font-bold text-[#18181B] -mt-5">:</span>

              <div className="flex flex-col">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  aria-label="Minute"
                  data-testid="schedule-minute-input"
                  value={draftMinute}
                  onFocus={() => setActiveClockField('minute')}
                  onChange={(e) =>
                    setDraftMinute(e.target.value.replace(/\D/g, '').slice(0, 2))
                  }
                  className={`w-[104px] h-[76px] rounded-xl text-center text-[40px] font-bold text-[#18181B] focus:outline-none transition ${
                    activeClockField === 'minute'
                      ? 'bg-white border-2 border-[#FF5722]'
                      : 'bg-[#F4F4F5] border-2 border-transparent'
                  }`}
                />
                <span className="text-[11px] text-zinc-500 mt-1.5 ml-1">Minute</span>
              </div>
            </div>

            {/* Quick 1-tap presets */}
            <div className="mt-4 flex items-center justify-center gap-1.5 flex-wrap">
              {['09:00', '11:00', '14:00', '17:00', '19:00'].map((preset) => {
                const [ph, pm] = preset.split(':');
                const active = draftHour === ph && draftMinute === pm;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setDraftHour(ph!);
                      setDraftMinute(pm!);
                      setTimeError(null);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>

            {timeError && (
              <p className="mt-3 text-[11px] font-semibold text-rose-600 text-center">
                {timeError}
              </p>
            )}

            <div className="mt-5 flex items-center justify-between">
              <Clock className="w-5 h-5 text-zinc-400" />
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => setIsTimeModalOpen(false)}
                  className="text-xs font-extrabold tracking-wider text-zinc-600 hover:text-[#18181B] cursor-pointer"
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  data-testid="schedule-time-ok"
                  onClick={handleConfirmTime}
                  className="text-xs font-extrabold tracking-wider text-[#FF5722] hover:text-[#E64A19] cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Terms Modal */}
      {showTermsModal && (
        <div
          className="fixed inset-0 z-[90] bg-black/50 flex items-center justify-center p-5 animate-backdrop-fade"
          onClick={() => setShowTermsModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Terms of Scheduled Deliveries"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-3 animate-modal-pop"
          >
            <h2 className="text-base font-extrabold text-[#18181B]">
              Terms of Scheduled Deliveries
            </h2>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Scheduled motorcycle couriers can be booked from 30 minutes to 90 days ahead.
              Your fare is locked at confirmation via Paystack, and free cancellation is available
              before a rider is dispatched.
            </p>
            <button
              type="button"
              onClick={() => setShowTermsModal(false)}
              className="w-full py-2.5 rounded-full bg-[#18181B] text-white text-xs font-bold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default ScheduleDeliveryView;
