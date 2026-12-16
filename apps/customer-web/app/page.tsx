'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LatLng, FareEstimateResponse } from '@logistics/shared-types';
import { BookingForm } from '../components/BookingForm';
import { QrHandoverModal } from '../components/QrHandoverModal';
import { SupportDrawer } from '../components/SupportDrawer';
import { ActiveDeliveriesDrawer } from '../components/ActiveDeliveriesDrawer';
import { MobileBottomNav } from '../components/MobileBottomNav';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { MobileRidesView } from '../components/MobileRidesView';
import { ScheduleDeliveryView } from '../components/ScheduleDeliveryView';
import { RepeatDeliveryView } from '../components/RepeatDeliveryView';
import { ShipmentHistoryView } from '../components/ShipmentHistoryView';
import { NotificationsCenterView } from '../components/NotificationsCenterView';
import { CourierChatView } from '../components/CourierChatView';
import { SupportDeskView } from '../components/SupportDeskView';
import { ProfileSettingsView } from '../components/ProfileSettingsView';
import { SavedAddressesView } from '../components/SavedAddressesView';
import { ArrowLeft } from 'lucide-react';
import { navigateBackOrHome } from '../lib/navigation';
import AdminCommandCenterPage from './admin/page';

export default function RootPage() {
  if (process.env.NEXT_PUBLIC_PORTAL_MODE === 'admin') {
    return <AdminCommandCenterPage />;
  }
  return <BookingPage />;
}

function BookingPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileHomeExpanded, setMobileHomeExpanded] = useState(false);
  const [navHistory, setNavHistory] = useState<Array<{ tab: string; expanded: boolean }>>([]);
  const [mobileRidesSubTab, setMobileRidesSubTab] = useState<'past' | 'upcoming'>('past');

  const navigateToTab = useCallback(
    (nextTab: string) => {
      setNavHistory((prev) => {
        if (nextTab === activeTab) return prev;
        return [...prev.slice(-15), { tab: activeTab, expanded: mobileHomeExpanded }];
      });
      setActiveTab(nextTab);
    },
    [activeTab, mobileHomeExpanded]
  );

  const handleGoBack = useCallback(() => {
    if (navHistory.length > 0) {
      const prevEntry = navHistory[navHistory.length - 1]!;
      setNavHistory((prev) => prev.slice(0, -1));
      setActiveTab(prevEntry.tab);
      setMobileHomeExpanded(prevEntry.expanded);
      return;
    }
    if (activeTab !== 'dashboard') {
      setActiveTab('dashboard');
      return;
    }
    navigateBackOrHome(router, '/');
  }, [navHistory, activeTab, router]);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [isDeliveriesOpen, setIsDeliveriesOpen] = useState(false);
  const [qrActiveOrder, setQrActiveOrder] = useState<any | null>(null);

  // Sync optional mobile query presets (?tab=deliveries&subtab=upcoming, ?expanded=1)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const subParam = params.get('subtab');
    const expandedParam = params.get('expanded');
    if (tabParam === 'deliveries' || tabParam === 'rides') setActiveTab('active_deliveries');
    if (tabParam === 'account') setActiveTab('profile');
    if (tabParam === 'schedule') setActiveTab('schedule');
    if (tabParam === 'saved_addresses' || tabParam === 'addresses') setActiveTab('saved_addresses');
    if (subParam === 'upcoming') setMobileRidesSubTab('upcoming');
    if (expandedParam === '1' || expandedParam === 'true') setMobileHomeExpanded(true);
  }, []);

  // Map & Route telemetry state
  const [pickup, setPickup] = useState<{ address: string; landmark?: string; location: LatLng }>({
    address: 'Computer Village, Ikeja',
    landmark: 'Otigba Street, opposite Slot',
    location: { lat: 6.5933, lng: 3.3421 },
  });

  const [stops, setStops] = useState<
    Array<{ address: string; landmark?: string; location: LatLng; recipientName?: string }>
  >([
    {
      address: 'Admiralty Way, Lekki Phase 1',
      landmark: 'Beside Tastee Fried Chicken',
      location: { lat: 6.4474, lng: 3.4723 },
      recipientName: 'Amina Bello',
    },
  ]);

  const [selectedDestination, setSelectedDestination] = useState<{
    address: string;
    landmark?: string;
    location?: LatLng;
  } | null>(null);

  const [pinnedCustomerPickup, setPinnedCustomerPickup] = useState<{
    address?: string;
    landmark?: string;
    location: LatLng;
  } | null>(null);

  const [fareEstimate, setFareEstimate] = useState<FareEstimateResponse | undefined>(undefined);

  const handleRouteUpdated = useCallback(
    (
      newPickup: { address: string; landmark?: string; location: LatLng },
      newStops: Array<{ address: string; landmark?: string; location: LatLng; recipientName?: string }>,
      estimate?: FareEstimateResponse
    ) => {
      setPickup(newPickup);
      setStops(newStops);
      if (estimate) {
        setFareEstimate(estimate);
      }
    },
    []
  );

  const handleOpenQrForOrder = (order: any) => {
    setQrActiveOrder(order);
    setIsQrModalOpen(true);
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900 font-sans">
      {/* Main Mobile & Tablet Viewport (< 1280px; desktop >= 1280px is replaced by CustomerDesktopGate) */}
      {activeTab === 'active_deliveries' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-16 relative bg-white">
          <div className="w-full flex-1 md:max-w-2xl md:mx-auto">
            <MobileRidesView
              key={mobileRidesSubTab}
              initialSubTab={mobileRidesSubTab}
              onScheduleRide={() => navigateToTab('schedule')}
            />
          </div>
        </div>
      ) : activeTab === 'schedule' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <ScheduleDeliveryView
            onBackClick={handleGoBack}
            onConfirmSchedule={() => navigateToTab('dashboard')}
          />
        </div>
      ) : activeTab === 'repeat' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <RepeatDeliveryView
            onBackClick={handleGoBack}
            onConfirmReOrder={() => navigateToTab('dashboard')}
          />
        </div>
      ) : activeTab === 'archive' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <ShipmentHistoryView
            onBackClick={handleGoBack}
            onTrackShipment={() => navigateToTab('active_deliveries')}
            onRepeatShipment={() => navigateToTab('repeat')}
          />
        </div>
      ) : activeTab === 'notifications' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <NotificationsCenterView
            onBackClick={handleGoBack}
            onTrackWaybill={() => navigateToTab('active_deliveries')}
          />
        </div>
      ) : activeTab === 'rider_chat' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <CourierChatView
            onBackClick={handleGoBack}
            onOpenLiveMap={() => navigateToTab('active_deliveries')}
          />
        </div>
      ) : activeTab === 'support' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <SupportDeskView
            onBackClick={handleGoBack}
          />
        </div>
      ) : activeTab === 'profile' || activeTab === 'settings' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <ProfileSettingsView
            initialTab={activeTab === 'settings' ? 'settings' : 'profile'}
            onBackClick={handleGoBack}
          />
        </div>
      ) : activeTab === 'saved_addresses' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <SavedAddressesView
            onBackClick={handleGoBack}
            onSelectAddressForShipment={(address, role) => {
              if (role === 'pickup') {
                setPinnedCustomerPickup({
                  address: address.address,
                  landmark: address.landmark,
                  location: { lat: 6.5244, lng: 3.3792 },
                });
                setPickup({
                  address: address.address,
                  landmark: address.landmark,
                  location: { lat: 6.5244, lng: 3.3792 },
                });
              } else {
                const destCoords = { lat: 6.4281, lng: 3.4219 };
                setSelectedDestination({
                  address: address.address,
                  landmark: address.landmark,
                  location: destCoords,
                });
                setStops([
                  {
                    address: address.address,
                    landmark: address.landmark,
                    location: destCoords,
                    recipientName: address.contactName,
                  },
                ]);
              }
              navigateToTab('new_delivery');
            }}
          />
        </div>
      ) : activeTab === 'dashboard' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-hidden relative bg-white">
          {/* Mobile & Tablet Bolt-Style Map + Sheet (< 1280px) */}
          <main className="flex-1 flex flex-col h-full w-full min-h-0">
            <MobileCustomerHome
              initialExpanded={mobileHomeExpanded}
              onExpandedChange={setMobileHomeExpanded}
              initialPickup={
                pinnedCustomerPickup?.address && pinnedCustomerPickup?.landmark
                  ? {
                      address: pinnedCustomerPickup.address,
                      landmark: pinnedCustomerPickup.landmark,
                      location: pinnedCustomerPickup.location,
                    }
                  : null
              }
              onSelectDestination={(dest) => {
                if (dest.address) {
                  const resolvedLocation = dest.location ?? { lat: 6.5774, lng: 3.3212 };
                  setSelectedDestination({
                    address: dest.address,
                    landmark: dest.landmark,
                    location: resolvedLocation,
                  });
                  setStops([
                    {
                      address: dest.address,
                      landmark: dest.landmark,
                      location: resolvedLocation,
                    },
                  ]);
                } else {
                  setSelectedDestination(null);
                }
                navigateToTab('new_delivery');
              }}
              onOpenSend={() => {
                setSelectedDestination(null);
                navigateToTab('new_delivery');
              }}
              onOpenSchedule={() => navigateToTab('schedule')}
              onOpenVerifyIdentity={() => router.push('/auth/signin')}
              onLocationUpdated={(coords) => {
                setPinnedCustomerPickup((prev) => ({
                  address: prev?.address,
                  landmark: prev?.landmark,
                  location: coords,
                }));
                setPickup((prev) => ({
                  ...prev,
                  location: coords,
                }));
              }}
              onPickupPinChange={(pin) => {
                setPinnedCustomerPickup(pin);
                setPickup(pin);
              }}
            />
          </main>
        </div>
      ) : (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-hidden relative bg-slate-50">
          {/* Mobile & Tablet Express Booking View (< 1280px) */}
          <main className="flex-1 w-full flex flex-col overflow-y-auto px-3 py-3 md:p-6 space-y-3 md:space-y-4 pb-24">
            <div className="max-w-2xl mx-auto w-full space-y-3 md:space-y-4">
              {/* Top Action Bar */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleGoBack}
                  aria-label="Go back to previous page"
                  data-testid="booking-back-btn"
                  className="px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold text-slate-700 hover:text-slate-900 hover:border-[#FF6D1F] shadow-sm flex items-center space-x-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <h1 className="text-xs font-mono text-[#C2410C] font-extrabold">
                  Express Dispatch Booking
                </h1>
              </div>

              <div className="rounded-3xl overflow-hidden border border-slate-200 shadow-sm bg-white">
                <BookingForm
                  onRouteUpdated={handleRouteUpdated}
                  onOpenQrPass={handleOpenQrForOrder}
                  initialDropoff={selectedDestination ?? undefined}
                  initialPickup={pinnedCustomerPickup ?? undefined}
                  initialPickupLocation={pickup.location}
                />
              </div>
            </div>
          </main>
        </div>
      )}

      {/* Mobile & Tablet Bottom Dock (< 1280px) */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={navigateToTab}
        onOpenDeliveries={() => navigateToTab('active_deliveries')}
        onOpenCreate={() => navigateToTab('new_delivery')}
      />

      {/* 5. Modal Drawers */}
      <QrHandoverModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        activeOrder={qrActiveOrder}
      />

      <SupportDrawer
        isOpen={isSupportOpen}
        onClose={() => setIsSupportOpen(false)}
      />

      <ActiveDeliveriesDrawer
        isOpen={isDeliveriesOpen}
        onClose={() => setIsDeliveriesOpen(false)}
        onSelectForQr={handleOpenQrForOrder}
      />
    </div>
  );
}
