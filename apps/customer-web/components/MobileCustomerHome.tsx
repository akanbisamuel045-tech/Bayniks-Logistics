'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  CalendarClock,
  ShieldCheck,
  X,
  Clock,
  ChevronRight,
  ChevronDown,
  MapPin,
  Loader2,
} from 'lucide-react';
import { MobileCustomerMap, CustomerMapStyleId } from './MobileCustomerMap';
import { LatLng, PlacePrediction } from '@logistics/shared-types';
import {
  matchCuratedPlaces,
  searchCustomerLocations,
  ResolvedPinAddress,
  RecentSearchItem,
  loadSavedPickupPin,
  saveCustomerPickupPin,
  loadRecentSearches,
  saveRecentSearch,
  removeRecentSearch,
  clearRecentSearches,
} from '../lib/locationSearch';
import { isUnitTestEnv, isFetchMocked, getStoredAuth } from '../lib/runtime';
import { CancelDeliveryModal, isOrderCancellableByCustomer } from './CancelDeliveryModal';

export interface MobileCustomerHomeProps {
  initialExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onSelectDestination?: (destination: {
    address: string;
    landmark?: string;
    location?: LatLng;
  }) => void;
  onOpenSend?: () => void;
  onOpenSchedule?: () => void;
  onOpenVerifyIdentity?: () => void;
  onLocationUpdated?: (coords: LatLng) => void;
  onPickupPinChange?: (pin: ResolvedPinAddress) => void;
  initialPickup?: ResolvedPinAddress | null;
}

export function MobileCustomerHome({
  initialExpanded = false,
  onExpandedChange,
  onSelectDestination,
  onOpenSend,
  onOpenSchedule,
  onOpenVerifyIdentity,
  onLocationUpdated,
  onPickupPinChange,
  initialPickup = null,
}: MobileCustomerHomeProps) {
  const [isExpanded, setIsExpanded] = useState(initialExpanded);
  const [isAdjustingPin, setIsAdjustingPin] = useState(false);
  const [selectedMapStyle, setSelectedMapStyle] = useState<CustomerMapStyleId>('street');
  const [isDesktopViewport, setIsDesktopViewport] = useState(false);

  const updateExpanded = (next: boolean) => {
    setIsExpanded(next);
    onExpandedChange?.(next);
  };

  useEffect(() => {
    setIsExpanded(initialExpanded);
  }, [initialExpanded]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1280px)');
    const syncViewport = () => setIsDesktopViewport(mq.matches);
    syncViewport();
    mq.addEventListener?.('change', syncViewport);
    return () => mq.removeEventListener?.('change', syncViewport);
  }, []);
  const [showVerifyCard, setShowVerifyCard] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlacePrediction[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>([]);
  const [isSearchingPickup, setIsSearchingPickup] = useState(false);
  const [pickupSearchQuery, setPickupSearchQuery] = useState('');
  const [pickupSearchResults, setPickupSearchResults] = useState<PlacePrediction[]>([]);
  const [isSearchingPickupPlaces, setIsSearchingPickupPlaces] = useState(false);
  const [resolvedPickup, setResolvedPickup] = useState<ResolvedPinAddress | null>(initialPickup);
  const [activeOrder, setActiveOrder] = useState<{
    trackingCode: string;
    status: string;
    dropoffAddress: string;
    paymentMethod?: string;
    deliveryPin?: string;
  } | null>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const pickupSearchInputRef = useRef<HTMLInputElement | null>(null);
  const shouldFocusSearchRef = useRef(false);
  const shouldFocusPickupSearchRef = useRef(false);

  useEffect(() => {
    setRecentSearches(loadRecentSearches());
    if (!initialPickup) {
      const savedPin = loadSavedPickupPin();
      if (savedPin) {
        setResolvedPickup(savedPin);
        onPickupPinChange?.(savedPin);
        onLocationUpdated?.(savedPin.location);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isUnitTestEnv() && !isFetchMocked()) return;
    const { token } = getStoredAuth();
    if (!token) return;

    fetch('/api/v1/orders/my-orders', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!Array.isArray(data?.orders)) return;
        const firstActive = data.orders.find(
          (o: any) => o.status !== 'delivered' && o.status !== 'cancelled'
        );
        if (firstActive) {
          setActiveOrder({
            trackingCode: firstActive.trackingCode,
            status: firstActive.status,
            dropoffAddress: firstActive.stops?.[0]?.dropoffAddress || firstActive.pickup?.address || '',
            paymentMethod: firstActive.paymentMethod,
            deliveryPin: firstActive.stops?.[0]?.deliveryPin || undefined,
          });
        } else {
          setActiveOrder(null);
        }
      })
      .catch(() => {});
  }, []);

  const trimmedQuery = searchQuery.trim();
  const isActivelySearching = trimmedQuery.length >= 2;

  useEffect(() => {
    if (isExpanded && shouldFocusSearchRef.current) {
      shouldFocusSearchRef.current = false;
      searchInputRef.current?.focus();
    }
    if (isExpanded && isSearchingPickup && shouldFocusPickupSearchRef.current) {
      shouldFocusPickupSearchRef.current = false;
      pickupSearchInputRef.current?.focus();
    }
  }, [isExpanded, isSearchingPickup]);

  const trimmedPickupQuery = pickupSearchQuery.trim();
  useEffect(() => {
    if (!isSearchingPickup || trimmedPickupQuery.length < 2) {
      setPickupSearchResults([]);
      setIsSearchingPickupPlaces(false);
      return;
    }

    setPickupSearchResults(matchCuratedPlaces(trimmedPickupQuery));
    setIsSearchingPickupPlaces(true);

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const results = await searchCustomerLocations(trimmedPickupQuery, controller.signal);
        if (!controller.signal.aborted) {
          setPickupSearchResults(results);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingPickupPlaces(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedPickupQuery, isSearchingPickup]);

  const handleChoosePickupPrediction = (place: PlacePrediction) => {
    if (place.lat === undefined || place.lng === undefined) return;
    const pin: ResolvedPinAddress = {
      address: place.mainText,
      landmark: place.secondaryText || place.description || place.mainText,
      location: { lat: place.lat, lng: place.lng },
    };
    saveCustomerPickupPin(pin);
    setResolvedPickup(pin);
    onPickupPinChange?.(pin);
    onLocationUpdated?.(pin.location);
    setIsSearchingPickup(false);
    setPickupSearchQuery('');
    setPickupSearchResults([]);
    setToastMessage(`Pickup set: ${place.mainText}`);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleChooseDestination = (dest: {
    address: string;
    landmark?: string;
    location?: LatLng;
  }) => {
    if (dest.address.trim()) {
      setRecentSearches(
        saveRecentSearch({
          mainText: dest.address.trim(),
          secondaryText: (dest.landmark || '').trim(),
          location: dest.location,
        })
      );
    }
    onSelectDestination?.(dest);
  };

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    // Populate instant curated matches immediately while fetching live Nominatim results
    setSearchResults(matchCuratedPlaces(trimmedQuery));
    setIsSearching(true);

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const results = await searchCustomerLocations(trimmedQuery, controller.signal);
        if (!controller.signal.aborted) {
          setSearchResults(results);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery]);

  return (
    <div className="relative w-full h-[calc(100dvh-64px)] bg-white overflow-hidden xl:hidden flex flex-col">
      {/* Collapsed Map Layer (Screenshot 4) */}
      {!isExpanded && (
        <>
          <div className="relative flex-1 w-full">
            {!isDesktopViewport && (
              <MobileCustomerMap
                center={resolvedPickup?.location}
                initialMapStyle={selectedMapStyle}
                onMapStyleChange={setSelectedMapStyle}
                isAdjustingPin={isAdjustingPin}
                onRequestPickupSearch={() => {
                  shouldFocusPickupSearchRef.current = true;
                  setIsSearchingPickup(true);
                  updateExpanded(true);
                }}
                onConfirmAdjustedPin={() => {
                  setIsAdjustingPin(false);
                  updateExpanded(true);
                }}
                onCancelAdjustPin={() => {
                  setIsAdjustingPin(false);
                  updateExpanded(true);
                }}
                onLocationChange={onLocationUpdated}
                onResolvedPinChange={(pin) => {
                  setResolvedPickup(pin);
                  onPickupPinChange?.(pin);
                }}
              />
            )}
          </div>

          {/* Draggable / Tap-to-Expand White Sheet (Screenshot 4 bottom) */}
          <div
            data-testid="mobile-home-collapsed-sheet"
            className="bg-white rounded-t-[24px] -mt-5 relative z-20 px-4 pt-2.5 pb-4 shadow-[0_-8px_28px_rgba(0,0,0,0.08)]"
          >
            <div className="md:max-w-xl md:mx-auto w-full">
            <h1 className="sr-only">Bayniks Express Pickup Map</h1>
            <button
              type="button"
              onClick={() => updateExpanded(true)}
              aria-label="Expand dispatch and destination menu"
              className="w-full min-h-[24px] flex justify-center items-center py-1 mb-2 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded-full"
            >
              <span className="w-10 h-1 rounded-full bg-zinc-300 group-hover:bg-[#FF5722] transition-colors" />
            </button>

            {activeOrder && (
              <div
                data-testid="mobile-home-active-order-card"
                className="mb-3 rounded-2xl bg-[#18181B] text-white p-3 flex items-center justify-between gap-2.5 shadow-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#FF5722] shrink-0" />
                    <span className="text-xs font-mono font-bold truncate">
                      {activeOrder.trackingCode}
                    </span>
                    <span className="text-[10px] text-zinc-400 uppercase font-semibold truncate">
                      • {activeOrder.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 truncate mt-0.5">
                    {activeOrder.dropoffAddress}
                  </p>
                  {activeOrder.deliveryPin && (
                    <button
                      type="button"
                      data-testid="mobile-home-delivery-pin"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeOrder.deliveryPin!);
                        setToastMessage(`Copied Delivery PIN: ${activeOrder.deliveryPin}`);
                        setTimeout(() => setToastMessage(null), 2500);
                      }}
                      className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-[10px] font-mono font-bold text-[#FF8A50] cursor-pointer"
                    >
                      <span>PIN: {activeOrder.deliveryPin}</span>
                      <span className="text-zinc-400">• Tap to copy</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => router.push(`/track/${activeOrder.trackingCode}`)}
                    className="px-2.5 py-1.5 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    Track
                  </button>
                  {isOrderCancellableByCustomer(activeOrder.status) ? (
                    <button
                      type="button"
                      onClick={() => setIsCancelModalOpen(true)}
                      data-testid={`mobile-home-cancel-btn-${activeOrder.trackingCode}`}
                      className="px-2.5 py-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-white border border-rose-400/30 text-[11px] font-bold transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  ) : (
                    <span className="text-[10px] text-zinc-400 font-medium px-1">
                      With rider
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="bg-[#F4F4F5] rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  shouldFocusSearchRef.current = true;
                  updateExpanded(true);
                }}
                className="flex items-center gap-3 flex-1 min-h-[44px] py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded-xl"
              >
                <Search className="w-5 h-5 text-[#18181B] stroke-[2.2] shrink-0" />
                <span className="text-[16px] font-bold text-[#18181B]">Where to?</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenSchedule?.()}
                className="bg-white hover:bg-zinc-50 rounded-full px-3 py-1.5 min-h-[44px] shadow-xs border border-zinc-100 flex items-center gap-1.5 text-xs font-bold text-[#18181B] shrink-0 active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
              >
                <CalendarClock className="w-4 h-4 text-[#18181B]" />
                <span>Later</span>
              </button>
            </div>
            </div>
          </div>
        </>
      )}

      {/* Expanded Sheet State (Screenshot 5: Send a parcel reliably.) */}
      {isExpanded && (
        <div
          data-testid="mobile-home-expanded-sheet"
          className="flex-1 overflow-y-auto bg-white px-4 pt-3 pb-6"
        >
          <div className="md:max-w-xl md:mx-auto w-full">
          {/* Top bar with collapse back to map control */}
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => updateExpanded(false)}
              aria-label="Back to live map"
              className="inline-flex items-center gap-1 min-h-[44px] text-xs font-bold text-zinc-700 hover:text-[#18181B] py-1.5 px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
            >
              <ChevronDown className="w-4 h-4" />
              <span>Map</span>
            </button>
            <button
              type="button"
              onClick={() => updateExpanded(false)}
              aria-label="Collapse menu"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded-full"
            >
              <span className="w-10 h-1 rounded-full bg-zinc-300" />
            </button>
            <div className="w-10" />
          </div>

          {/* Horizontal Promo Carousel (Screenshot 5 top: Verify your identity) */}
          {showVerifyCard && (
            <div className="flex items-stretch gap-3 overflow-x-auto hide-scrollbar pb-2 -mx-4 px-4">
              <div className="rounded-2xl border border-zinc-200 bg-white px-3.5 py-3 flex items-center gap-3 shrink-0 w-[86%] shadow-2xs">
                <button
                  type="button"
                  onClick={() => onOpenVerifyIdentity?.()}
                  className="flex items-center gap-3 flex-1 text-left"
                >
                  <div className="w-11 h-11 rounded-full bg-[#FF5722] flex items-center justify-center text-white shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[#18181B] leading-tight">
                      Verify your identity
                    </p>
                    <p className="text-xs text-zinc-600 mt-0.5 truncate">
                      This helps keep deliveries safe
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setShowVerifyCard(false)}
                  aria-label="Dismiss identity verification card"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-zinc-600 hover:text-[#18181B] shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Second peek card */}
              <div className="rounded-2xl border border-zinc-200 bg-white px-3.5 py-3 flex items-center gap-3 shrink-0 w-[80%] shadow-2xs">
                <div className="w-11 h-11 rounded-full bg-[#18181B] flex items-center justify-center text-[#FF5722] shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-[#18181B] leading-tight">
                    Bayniks Shield Active
                  </p>
                  <p className="text-xs text-zinc-600 mt-0.5 truncate">
                    Escrow & QR handover protected
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Heading */}
          <h1 className="text-[22px] font-extrabold tracking-tight text-[#18181B] mt-3 mb-3.5">
            Send a parcel reliably.
          </h1>

          {/* 3-Column Dispatch Grid: Dispatch | Schedule | Bayniks Send */}
          <div className="grid grid-cols-3 gap-2.5">
            {/* Tile 1: Dispatch */}
            <button
              type="button"
              onClick={() => onSelectDestination?.({ address: '' })}
              className="bg-[#F4F4F5] hover:bg-zinc-200/70 rounded-2xl px-2 py-3 flex flex-col items-center text-center transition active:scale-[0.98]"
            >
              <svg className="w-14 h-11 mb-1.5" viewBox="0 0 64 44" aria-hidden="true">
                <ellipse cx="32" cy="36" rx="22" ry="4.5" fill="#E4E4E7" />
                {/* Dispatch Motorcycle Courier (Black + Atomic Orange) */}
                <circle cx="19" cy="31" r="5" fill="#18181B" />
                <circle cx="19" cy="31" r="2.1" fill="#E4E4E7" />
                <circle cx="46" cy="31" r="5" fill="#18181B" />
                <circle cx="46" cy="31" r="2.1" fill="#E4E4E7" />
                {/* Rear delivery box */}
                <rect x="11" y="14" width="14" height="11" rx="2.5" fill="#FF5722" stroke="#18181B" strokeWidth="1.2" />
                {/* Frame & tank */}
                <path
                  d="M19 31 L27 22 L38 22 L46 31 M34 22 L39 14 H44"
                  fill="none"
                  stroke="#18181B"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="M26 21 H38 L42 25 H24 Z" fill="#18181B" />
                <circle cx="44.5" cy="17.5" r="2" fill="#FF5722" />
              </svg>
              <span className="text-[13px] font-bold text-[#18181B] leading-tight">Dispatch</span>
              <span className="text-[11px] text-zinc-600 mt-0.5 leading-tight">
                Instant pickup
              </span>
            </button>

            {/* Tile 2: Schedule */}
            <button
              type="button"
              onClick={() => onOpenSchedule?.()}
              className="bg-[#F4F4F5] hover:bg-zinc-200/70 rounded-2xl px-2 py-3 flex flex-col items-center text-center transition active:scale-[0.98]"
            >
              <svg className="w-14 h-11 mb-1.5" viewBox="0 0 64 44" aria-hidden="true">
                <ellipse cx="34" cy="36" rx="20" ry="4.5" fill="#E4E4E7" />
                {/* Scheduled parcel crate behind */}
                <rect x="30" y="16" width="22" height="17" rx="3" fill="#18181B" />
                <rect x="37" y="16" width="8" height="6" fill="#FF5722" />
                {/* Calendar block */}
                <rect x="13" y="13" width="22" height="20" rx="4" fill="#FFFFFF" stroke="#D4D4D8" />
                <rect x="13" y="13" width="22" height="6" rx="2" fill="#18181B" />
                <rect x="27" y="22" width="5" height="5" rx="1" fill="#FF5722" />
                {/* Clock badge */}
                <circle cx="15" cy="14" r="7.5" fill="#FF5722" />
                <path d="M15 10.5 V14.5 L17.8 16" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" fill="none" />
              </svg>
              <span className="text-[13px] font-bold text-[#18181B] leading-tight">Schedule</span>
              <span className="text-[11px] text-zinc-600 mt-0.5 leading-tight">Book ahead</span>
            </button>

            {/* Tile 3: Bayniks Send */}
            <button
              type="button"
              onClick={() => onOpenSend?.()}
              className="bg-[#F4F4F5] hover:bg-zinc-200/70 rounded-2xl px-2 py-3 flex flex-col items-center text-center transition active:scale-[0.98]"
            >
              <svg className="w-14 h-11 mb-1.5" viewBox="0 0 64 44" aria-hidden="true">
                <ellipse cx="32" cy="37" rx="18" ry="4" fill="#E4E4E7" />
                {/* Isometric parcel box */}
                <polygon points="32,7 48,14 32,21 16,14" fill="#FF8A50" />
                <polygon points="16,14 32,21 32,35 16,28" fill="#FF5722" />
                <polygon points="32,21 48,14 48,28 32,35" fill="#E64A19" />
                <polygon points="29,10 35,12.6 25,18 20,15.8" fill="#18181B" opacity="0.18" />
                {/* Up arrows */}
                <path d="M22 25 V21 M22 21 L20.5 22.5 M22 21 L23.5 22.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M26 26.5 V22.5 M26 22.5 L24.5 24 M26 22.5 L27.5 24" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              <span className="text-[13px] font-bold text-[#18181B] leading-tight">
                Bayniks Send
              </span>
              <span className="text-[11px] text-zinc-600 mt-0.5 leading-tight">
                Send or receive
              </span>
            </button>
          </div>

          {/* Current Exact Pinpoint Pickup Summary + Search Pickup + Adjust on Map */}
          <div
            data-testid="mobile-pickup-pin-bar"
            className="mt-4 px-3.5 py-2.5 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF5722] shrink-0" />
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block leading-none">
                    Pickup Location
                  </span>
                  <span
                    data-testid="mobile-resolved-pickup-label"
                    className="text-xs font-bold text-[#18181B] truncate block mt-0.5"
                  >
                    {resolvedPickup?.address || 'Tap Search pickup or Adjust pin'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="search-pickup-button"
                  onClick={() => {
                    const next = !isSearchingPickup;
                    setIsSearchingPickup(next);
                    if (next) {
                      shouldFocusPickupSearchRef.current = true;
                    }
                  }}
                  className="min-h-[44px] px-1.5 inline-flex items-center text-[11px] font-bold text-[#18181B] hover:text-[#C2410C] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded"
                >
                  {isSearchingPickup ? 'Close' : 'Search pickup'}
                </button>
                <button
                  type="button"
                  data-testid="adjust-pin-button"
                  onClick={() => {
                    setIsAdjustingPin(true);
                    updateExpanded(false);
                  }}
                  className="min-h-[44px] px-1.5 inline-flex items-center text-[11px] font-bold text-[#C2410C] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded"
                >
                  Adjust pin
                </button>
              </div>
            </div>

            {isSearchingPickup && (
              <div className="pt-1.5 border-t border-zinc-200/80 space-y-1.5">
                <div className="bg-white rounded-xl border border-zinc-300 px-3 py-2 flex items-center gap-2">
                  {isSearchingPickupPlaces ? (
                    <Loader2 className="w-4 h-4 text-[#FF5722] animate-spin shrink-0" />
                  ) : (
                    <MapPin className="w-4 h-4 text-[#FF5722] shrink-0" />
                  )}
                  <input
                    id="mobile-pickup-search-input"
                    name="pickupSearch"
                    ref={pickupSearchInputRef}
                    type="text"
                    value={pickupSearchQuery}
                    onChange={(e) => setPickupSearchQuery(e.target.value)}
                    placeholder="Search exact pickup (e.g. TA Lagbaja Cantonment)"
                    aria-label="Search exact pickup location"
                    data-testid="pickup-location-search-input"
                    className="w-full bg-transparent text-xs font-semibold text-[#18181B] placeholder:text-zinc-500 focus:outline-none"
                  />
                  {pickupSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setPickupSearchQuery('')}
                      aria-label="Clear pickup search"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-zinc-600 hover:text-[#18181B] rounded-full"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {pickupSearchResults.length > 0 && (
                  <div
                    data-testid="pickup-search-results"
                    className="bg-white rounded-xl border border-zinc-200 divide-y divide-zinc-100 max-h-48 overflow-y-auto shadow-sm"
                  >
                    {pickupSearchResults.map((place) => (
                      <button
                        key={place.placeId}
                        type="button"
                        onClick={() => handleChoosePickupPrediction(place)}
                        className="w-full text-left px-3 py-2 hover:bg-zinc-50 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#FF5722] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#18181B] truncate">
                            {place.mainText}
                          </p>
                          <p className="text-[10px] text-zinc-500 truncate">
                            {place.secondaryText}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Search Bar + Later Pill */}
          <div className="bg-[#F4F4F5] rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 mt-2.5">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              {isSearching ? (
                <Loader2 className="w-5 h-5 text-[#FF5722] animate-spin shrink-0" />
              ) : (
                <Search className="w-5 h-5 text-[#18181B] stroke-[2.2] shrink-0" />
              )}
              <input
                id="mobile-where-to-search-input"
                name="destinationSearch"
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && trimmedQuery) {
                    const topMatch = searchResults[0];
                    if (topMatch) {
                      handleChooseDestination({
                        address: topMatch.mainText,
                        landmark: topMatch.secondaryText,
                        location:
                          topMatch.lat !== undefined && topMatch.lng !== undefined
                            ? { lat: topMatch.lat, lng: topMatch.lng }
                            : undefined,
                      });
                    } else {
                      handleChooseDestination({ address: trimmedQuery });
                    }
                  }
                }}
                placeholder="Where to?"
                aria-label="Where to destination search"
                className="w-full bg-transparent text-[15px] font-bold text-[#18181B] placeholder:text-[#18181B] focus:outline-none py-1"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear destination search"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-zinc-600 hover:text-[#18181B] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded-full"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onOpenSchedule?.()}
              className="bg-white hover:bg-zinc-50 rounded-full px-3 py-1.5 min-h-[44px] shadow-xs border border-zinc-100 flex items-center gap-1.5 text-xs font-bold text-[#18181B] shrink-0 active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
            >
              <CalendarClock className="w-4 h-4 text-[#18181B]" />
              <span>Later</span>
            </button>
          </div>

          {/* Search Results / Recent Searches + Calendar Connection Row */}
          <div className="mt-3 divide-y divide-zinc-100" data-testid="mobile-search-results">
            {isActivelySearching ? (
              <>
                {isSearching && (
                  <div className="py-2.5 px-1 flex items-center gap-2 text-xs font-semibold text-zinc-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5722]" />
                    <span>Searching places across Nigeria...</span>
                  </div>
                )}

                {searchResults.map((place) => (
                  <button
                    key={place.placeId}
                    type="button"
                    onClick={() =>
                      handleChooseDestination({
                        address: place.mainText,
                        landmark: place.secondaryText,
                        location:
                          place.lat !== undefined && place.lng !== undefined
                            ? { lat: place.lat, lng: place.lng }
                            : undefined,
                      })
                    }
                    className="w-full py-3.5 flex items-center gap-3.5 text-left hover:bg-zinc-50/70 transition rounded-xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#F4F4F5] flex items-center justify-center text-[#FF5722] shrink-0">
                      <MapPin className="w-5 h-5 stroke-[2]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-[#18181B] leading-snug truncate">
                        {place.mainText}
                      </p>
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">
                        {place.secondaryText}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                  </button>
                ))}

                {!isSearching && searchResults.length === 0 && (
                  <button
                    type="button"
                    onClick={() => handleChooseDestination({ address: trimmedQuery })}
                    className="w-full py-3.5 flex items-center gap-3.5 text-left hover:bg-zinc-50/70 transition rounded-xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#F4F4F5] flex items-center justify-center text-[#18181B] shrink-0">
                      <MapPin className="w-5 h-5 stroke-[1.9]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-[#18181B] leading-snug truncate">
                        Use &ldquo;{trimmedQuery}&rdquo;
                      </p>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Continue with custom drop-off address
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                  </button>
                )}
              </>
            ) : (
              <div data-testid="recent-searches-section" className="py-2">
                <div className="flex items-center justify-between px-1 pb-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600">
                    Recent searches
                  </span>
                  {recentSearches.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        clearRecentSearches();
                        setRecentSearches([]);
                      }}
                      aria-label="Clear recent searches"
                      className="min-h-[44px] px-2 inline-flex items-center text-[11px] font-bold text-[#C2410C] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {recentSearches.length > 0 ? (
                  <div className="divide-y divide-zinc-100">
                    {recentSearches.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 py-2.5 px-1 rounded-xl hover:bg-zinc-50/70 transition"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            handleChooseDestination({
                              address: item.mainText,
                              landmark: item.secondaryText || item.mainText,
                              location: item.location,
                            })
                          }
                          className="flex items-center gap-3 flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] rounded-xl"
                        >
                          <div className="w-10 h-10 rounded-xl bg-[#F4F4F5] flex items-center justify-center text-[#18181B] shrink-0">
                            <Clock className="w-4 h-4 stroke-[2]" />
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
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecentSearches(removeRecentSearch(item.id))}
                          aria-label={`Remove ${item.mainText} from recent searches`}
                          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-zinc-600 hover:text-[#18181B] hover:bg-zinc-100 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    data-testid="recent-searches-empty"
                    className="py-4 px-2 flex items-center gap-3 text-left"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#F4F4F5] flex items-center justify-center text-zinc-400 shrink-0">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#18181B]">No recent searches yet</p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Previous destinations you search will appear here for quick rebooking.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Highlighted Calendar CTA Row (Screenshot 5 bottom) */}
            <button
              type="button"
              onClick={() => onOpenSchedule?.()}
              className="w-full py-3.5 flex items-center gap-3.5 text-left hover:bg-zinc-50/70 transition rounded-xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
            >
              <div className="w-10 h-10 rounded-xl bg-[#FF5722] flex items-center justify-center text-white shrink-0">
                <Clock className="w-5 h-5 stroke-[2]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-semibold text-[#C2410C] leading-snug">
                  Always arrive on time
                </p>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Schedule pickup & drop-off windows ahead
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>
          </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div
          data-testid="mobile-home-cancel-toast"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[85] bg-[#18181B] text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2"
        >
          <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {activeOrder && (
        <CancelDeliveryModal
          isOpen={isCancelModalOpen}
          trackingCode={activeOrder.trackingCode}
          orderIdOrCode={activeOrder.trackingCode}
          paymentMethod={activeOrder.paymentMethod}
          onClose={() => setIsCancelModalOpen(false)}
          onCancelled={(result) => {
            setActiveOrder(null);
            setIsCancelModalOpen(false);
            setToastMessage(
              result.refunded
                ? `Delivery ${result.trackingCode} cancelled & refunded.`
                : `Delivery ${result.trackingCode} cancelled.`
            );
            setTimeout(() => setToastMessage(null), 3500);
          }}
        />
      )}
    </div>
  );
}

