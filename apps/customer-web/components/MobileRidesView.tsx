'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Info, X, Clock, ShieldCheck } from 'lucide-react';
import { isUnitTestEnv, getStoredAuth } from '../lib/runtime';
import { CancelDeliveryModal, isOrderCancellableByCustomer } from './CancelDeliveryModal';

export type MobileDeliverySummary = MobileRideSummary;

export interface MobileRideSummary {
  id: string;
  trackingCode: string;
  destination: string;
  dateLabel: string;
  fareFormatted: string;
  status: 'DELIVERED' | 'SCHEDULED';
  rawStatus?: string;
  paymentMethod?: string;
  deliveryPin?: string;
  podPhotoUrl?: string;
}

export interface MobileRidesViewProps {
  initialSubTab?: 'past' | 'upcoming';
  pastRides?: MobileRideSummary[];
  upcomingRides?: MobileRideSummary[];
  onScheduleRide?: () => void;
}

export function MobileDeliveriesView({
  initialSubTab = 'past',
  pastRides = [],
  upcomingRides = [],
  onScheduleRide,
}: MobileRidesViewProps) {
  const router = useRouter();
  const isTest = isUnitTestEnv();
  const [subTab, setSubTab] = useState<'past' | 'upcoming'>(initialSubTab);
  const [showInfoSheet, setShowInfoSheet] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [livePastRides, setLivePastRides] = useState<MobileRideSummary[]>(pastRides);
  const [liveUpcomingRides, setLiveUpcomingRides] = useState<MobileRideSummary[]>(upcomingRides);
  const [cancelTarget, setCancelTarget] = useState<MobileRideSummary | null>(null);
  const [cancelledIds, setCancelledIds] = useState<string[]>([]);
  const [extraCancelledRides, setExtraCancelledRides] = useState<MobileRideSummary[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isTest || pastRides.length > 0 || upcomingRides.length > 0) return;
    const { token } = getStoredAuth();
    if (!token) return;

    fetch('/api/v1/orders/my-orders', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!Array.isArray(data?.orders)) return;
        const past: MobileRideSummary[] = [];
        const upcoming: MobileRideSummary[] = [];
        for (const o of data.orders) {
          const item: MobileRideSummary = {
            id: o._id || o.trackingCode,
            trackingCode: o.trackingCode,
            destination: o.stops?.[0]?.dropoffAddress || o.pickup?.address || o.trackingCode,
            dateLabel: `${o.trackingCode} • ${String(o.status || '').replace(/_/g, ' ')}`,
            fareFormatted: `₦${((o.totalFareKobo || 0) / 100).toLocaleString('en-NG', {
              minimumFractionDigits: 2,
            })}`,
            status: o.status === 'delivered' || o.status === 'cancelled' ? 'DELIVERED' : 'SCHEDULED',
            rawStatus: o.status,
            paymentMethod: o.paymentMethod,
            deliveryPin: o.stops?.[0]?.deliveryPin || undefined,
            podPhotoUrl: o.stops?.find((s: any) => Boolean(s?.proofOfDeliveryPhotoUrl))
              ?.proofOfDeliveryPhotoUrl,
          };
          if (item.status === 'DELIVERED') past.push(item);
          else upcoming.push(item);
        }
        setLivePastRides(past);
        setLiveUpcomingRides(upcoming);
      })
      .catch(() => {});
  }, [isTest, pastRides.length, upcomingRides.length]);

  const basePastRides = pastRides.length > 0 ? pastRides : livePastRides;
  const seenPastCodes = new Set(extraCancelledRides.map((r) => r.trackingCode));
  const effectivePastRides = [
    ...extraCancelledRides,
    ...basePastRides.filter((r) => !seenPastCodes.has(r.trackingCode)),
  ];

  const baseUpcomingRides = upcomingRides.length > 0 ? upcomingRides : liveUpcomingRides;
  const effectiveUpcomingRides = baseUpcomingRides.filter(
    (r) => !cancelledIds.includes(r.id) && !cancelledIds.includes(r.trackingCode)
  );

  return (
    <div className="w-full min-h-[calc(100dvh-64px)] bg-white flex flex-col lg:hidden pb-4">
      {toastMessage && (
        <div
          data-testid="mobile-deliveries-toast"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[85] bg-[#18181B] text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2"
        >
          <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
          <span>{toastMessage}</span>
        </div>
      )}
      {/* Header: Deliveries + top-right ⓘ info icon */}
      <header className="px-5 pt-5 pb-2 flex items-center justify-between bg-white shrink-0">
        <h1 className="text-[26px] font-extrabold tracking-tight text-[#18181B]">Deliveries</h1>
        <button
          type="button"
          onClick={() => setShowInfoSheet(true)}
          aria-label="Deliveries information"
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#18181B] hover:bg-zinc-100 transition"
        >
          <Info className="w-5 h-5 stroke-[2.2]" />
        </button>
      </header>

      {/* Sub-tabs: Past | Upcoming */}
      <div className="px-5 flex items-center gap-6 border-b border-zinc-100 shrink-0">
        <button
          type="button"
          onClick={() => setSubTab('past')}
          className={`py-2.5 text-sm font-bold border-b-2 transition-colors ${
            subTab === 'past'
              ? 'text-[#18181B] border-[#FF5722]'
              : 'text-zinc-500 border-transparent hover:text-[#18181B]'
          }`}
        >
          Past
        </button>
        <button
          type="button"
          onClick={() => setSubTab('upcoming')}
          className={`py-2.5 text-sm font-bold border-b-2 transition-colors ${
            subTab === 'upcoming'
              ? 'text-[#18181B] border-[#FF5722]'
              : 'text-zinc-500 border-transparent hover:text-[#18181B]'
          }`}
        >
          Upcoming
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 flex flex-col px-5">
        {subTab === 'past' ? (
          effectivePastRides.length > 0 ? (
            <div className="py-4 space-y-3">
              {effectivePastRides.map((ride) => (
                <button
                  type="button"
                  key={ride.id}
                  onClick={() => router.push(`/track/${ride.trackingCode}`)}
                  className="w-full text-left rounded-2xl border border-zinc-200 p-4 flex items-center justify-between gap-3 bg-white hover:border-[#FF5722] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {ride.podPhotoUrl && (
                      <img
                        src={ride.podPhotoUrl}
                        alt={`POD ${ride.trackingCode}`}
                        className="w-12 h-12 rounded-xl object-cover border border-zinc-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#18181B] truncate">{ride.destination}</p>
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">{ride.dateLabel}</p>
                      {ride.podPhotoUrl && (
                        <span className="inline-block mt-1 text-[10px] font-bold text-[#FF5722]">
                          POD Photo Verified
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-sm font-bold text-[#FF5722] shrink-0">{ride.fareFormatted}</span>
                </button>
              ))}
            </div>
          ) : (
            /* Past deliveries empty state with custom Black + Atomic Orange dispatch parcel illustration */
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
              <svg
                viewBox="0 0 180 160"
                className="w-40 h-36"
                aria-hidden="true"
              >
                <ellipse cx="90" cy="144" rx="52" ry="7" fill="#F4F4F5" />
                {/* Isometric Express Delivery Crate in Black + Atomic Orange */}
                <polygon points="90,26 142,48 90,70 38,48" fill="#FF8A50" />
                <polygon points="38,48 90,70 90,126 38,104" fill="#FF5722" />
                <polygon points="90,70 142,48 142,104 90,126" fill="#E64A19" />
                {/* Packing Tape Ribbon */}
                <polygon points="82,29 98,35.8 66,60 50,53" fill="#18181B" opacity="0.2" />
                <rect x="103" y="84" width="24" height="14" rx="3" fill="#FFFFFF" />
                <rect x="107" y="88" width="16" height="2.5" rx="1" fill="#18181B" />
                <rect x="107" y="92.5" width="10" height="2" rx="1" fill="#FF5722" />
                {/* Shield Seal */}
                <circle cx="90" cy="48" r="10" fill="#18181B" />
                <path d="M86 48 L89 51 L95 45" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </svg>

              <p className="text-sm font-medium text-zinc-600 mt-3">
                You don&apos;t have any deliveries yet
              </p>
            </div>
          )
        ) : effectiveUpcomingRides.length > 0 ? (
          <div className="py-4 space-y-3 flex-1">
            {effectiveUpcomingRides.map((ride) => {
              const canCancel = !ride.rawStatus || isOrderCancellableByCustomer(ride.rawStatus);
              return (
                <div
                  key={ride.id}
                  className="w-full rounded-2xl border border-zinc-200 p-4 bg-white hover:border-[#FF5722] transition space-y-3"
                >
                  <button
                    type="button"
                    onClick={() => router.push(`/track/${ride.trackingCode}`)}
                    className="w-full text-left flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#18181B] truncate">{ride.destination}</p>
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">{ride.dateLabel}</p>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#FF5722]/10 text-[#FF5722] shrink-0">
                      {ride.fareFormatted}
                    </span>
                  </button>

                  {ride.deliveryPin && (
                    <div
                      data-testid={`mobile-ride-pin-${ride.trackingCode}`}
                      className="rounded-xl bg-[#18181B] text-white px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Delivery PIN
                        </span>
                        <span className="font-mono text-sm font-black tracking-[0.2em]">
                          {ride.deliveryPin}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(ride.deliveryPin!);
                          setToastMessage(`Copied Delivery PIN: ${ride.deliveryPin}`);
                          setTimeout(() => setToastMessage(null), 2500);
                        }}
                        className="px-2.5 py-1 rounded-full bg-[#FF5722] text-white text-[10px] font-bold cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                  )}

                  {canCancel && (
                    <div className="pt-2 border-t border-zinc-100 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => router.push(`/track/${ride.trackingCode}`)}
                        className="flex-1 py-2 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold transition cursor-pointer"
                      >
                        Track
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelTarget(ride)}
                        data-testid={`mobile-cancel-ride-${ride.trackingCode}`}
                        className="flex-1 py-2 rounded-full border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer"
                      >
                        Cancel Delivery
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* Screenshot 7: Upcoming empty state + Calendar Clock SVG + bottom Schedule a ride CTA */
          <div className="flex-1 flex flex-col justify-between pt-8 pb-2">
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              {/* Calendar + Clock Badge SVG in Black #18181B + Atomic Orange #FF5722 */}
              <svg viewBox="0 0 180 140" className="w-40 h-32" aria-hidden="true">
                <ellipse cx="98" cy="128" rx="44" ry="5" fill="#F4F4F5" />
                {/* Calendar Card */}
                <rect x="64" y="26" width="76" height="94" rx="14" fill="#F4F4F5" stroke="#E4E4E7" strokeWidth="1.5" />
                <path d="M64 40 C64 32.3 70.3 26 78 26 H126 C133.7 26 140 32.3 140 40 V54 H64 Z" fill="#18181B" />
                {/* Binding Ring */}
                <circle cx="118" cy="39" r="5" fill="#FFFFFF" />
                <rect x="115.5" y="16" width="5" height="23" rx="2.5" fill="#18181B" />
                {/* Calendar Grid Squares */}
                <rect x="74" y="64" width="16" height="16" rx="4" fill="#E4E4E7" />
                <rect x="94" y="64" width="16" height="16" rx="4" fill="#E4E4E7" />
                <rect x="114" y="64" width="16" height="16" rx="4" fill="#FF5722" />
                <rect x="74" y="86" width="16" height="16" rx="4" fill="#E4E4E7" />
                <rect x="94" y="86" width="16" height="16" rx="4" fill="#E4E4E7" />
                <rect x="114" y="86" width="16" height="16" rx="4" fill="#E4E4E7" />

                {/* Floating Atomic Orange Clock Badge */}
                <circle cx="58" cy="52" r="26" fill="#FF5722" />
                <circle cx="58" cy="52" r="20" fill="#E64A19" opacity="0.35" />
                <path
                  d="M58 38 V52 L67 58"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>

              <h2 className="text-[18px] font-bold text-[#18181B] mt-3">No upcoming deliveries</h2>
              <p className="text-sm text-zinc-500 max-w-[280px] mt-1.5 leading-relaxed">
                Whatever is on your schedule, a Scheduled Delivery can get it there on time
              </p>

              <button
                type="button"
                onClick={() => setShowHowItWorks(true)}
                className="text-sm font-semibold text-[#FF5722] hover:underline mt-4"
              >
                Learn how it works
              </button>
            </div>

            <div className="pt-4">
              <button
                type="button"
                onClick={() => onScheduleRide?.()}
                className="w-full h-[52px] rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white font-bold text-[15px] active:scale-[0.99] transition shadow-xs"
              >
                Schedule a delivery
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Info Sheet Modal */}
      {showInfoSheet && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-end justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#18181B]">About Bayniks Deliveries &amp; Dispatches</h3>
              <button
                type="button"
                onClick={() => setShowInfoSheet(false)}
                aria-label="Close info modal"
                className="p-1 text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Completed and cancelled dispatches appear under <strong>Past</strong>. Pre-booked express pickups and recurring merchant drop-offs appear under <strong>Upcoming</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowInfoSheet(false)}
              className="w-full h-11 rounded-full bg-[#18181B] text-white text-sm font-bold"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Learn How It Works Modal */}
      {showHowItWorks && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-end justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#18181B]">How Scheduled Deliveries Work</h3>
              <button
                type="button"
                onClick={() => setShowHowItWorks(false)}
                aria-label="Close how it works"
                className="p-1 text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-zinc-600">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#FF5722] shrink-0 mt-0.5" />
                <p>Choose your pickup window up to 30 days ahead across Lagos corridors.</p>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#FF5722] shrink-0 mt-0.5" />
                <p>A verified Bayniks rider locks in your slot 15 minutes before pickup time.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowHowItWorks(false);
                onScheduleRide?.();
              }}
              className="w-full h-12 rounded-full bg-[#FF5722] text-white text-sm font-bold"
            >
              Schedule a delivery now
            </button>
          </div>
        </div>
      )}
      <CancelDeliveryModal
        isOpen={Boolean(cancelTarget)}
        trackingCode={cancelTarget?.trackingCode || ''}
        orderIdOrCode={cancelTarget?.trackingCode || cancelTarget?.id || ''}
        paymentMethod={cancelTarget?.paymentMethod}
        onClose={() => setCancelTarget(null)}
        onCancelled={(result) => {
          if (cancelTarget) {
            setCancelledIds((prev) => [...prev, cancelTarget.id, cancelTarget.trackingCode]);
            setExtraCancelledRides((prev) => [
              {
                ...cancelTarget,
                status: 'DELIVERED',
                rawStatus: 'cancelled',
                dateLabel: `${cancelTarget.trackingCode} • cancelled`,
              },
              ...prev,
            ]);
          }
          setCancelTarget(null);
          setToastMessage(
            result.refunded
              ? `Delivery ${result.trackingCode} cancelled & refunded.`
              : `Delivery ${result.trackingCode} cancelled.`
          );
          setTimeout(() => setToastMessage(null), 3500);
        }}
      />
    </div>
  );
}

export const MobileRidesView = MobileDeliveriesView;

