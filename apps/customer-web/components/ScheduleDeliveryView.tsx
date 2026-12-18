'use client';

import React, { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Calendar } from 'lucide-react';
import { BookingForm } from './BookingForm';
import { navigateBackOrHome } from '../lib/navigation';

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

export function ScheduleDeliveryView({
  onBackClick,
  onConfirmSchedule,
  defaultPickup,
  defaultPickupLandmark,
  defaultDropoff,
  defaultDropoffLandmark,
}: ScheduleDeliveryViewProps) {
  const router = useRouter();

  const handleBack = () => {
    if (onBackClick) {
      onBackClick();
    } else {
      navigateBackOrHome(router);
    }
  };

  const handleRouteUpdated = useCallback(() => {
    // Live route & fare state handled inside unified BookingForm
  }, []);

  return (
    <div
      data-testid="schedule-delivery-view"
      className="min-h-screen w-full flex flex-col bg-white text-slate-900 pb-28"
    >
      <header className="px-4 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-900 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold text-slate-900 tracking-tight truncate">
              Schedule Delivery
            </h1>
            <p className="text-[11px] text-slate-500 truncate">
              Pick delivery date, time, and route
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#18181B] text-white text-[10px] font-bold shrink-0">
          <Calendar className="w-3 h-3 text-[#FF5722]" />
          <span>Scheduled</span>
        </span>
      </header>

      <div className="flex-1 w-full max-w-xl mx-auto">
        <BookingForm
          mode="schedule"
          onRouteUpdated={handleRouteUpdated}
          onConfirmSchedule={(res) => {
            onConfirmSchedule?.({
              ...res,
              timingMode: 'dropoff',
            });
          }}
          initialPickup={
            defaultPickup
              ? {
                  address: defaultPickup,
                  landmark: defaultPickupLandmark,
                  location: { lat: 6.5933, lng: 3.3421 },
                }
              : undefined
          }
          initialDropoff={
            defaultDropoff
              ? {
                  address: defaultDropoff,
                  landmark: defaultDropoffLandmark,
                  location: { lat: 6.4474, lng: 3.4723 },
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}

export default ScheduleDeliveryView;
