'use client';

import React, { useState, useCallback, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { LatLng, FareEstimateResponse } from '@logistics/shared-types';
import { DesktopSidebar } from '../components/DesktopSidebar';
import { MobileSidebarDrawer } from '../components/MobileSidebarDrawer';
import { DesktopHeader } from '../components/DesktopHeader';
import { BookingForm } from '../components/BookingForm';
import { QrHandoverModal } from '../components/QrHandoverModal';
import { SupportDrawer } from '../components/SupportDrawer';
import { ActiveDeliveriesDrawer } from '../components/ActiveDeliveriesDrawer';
import { MobileBottomNav } from '../components/MobileBottomNav';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { MobileRidesView } from '../components/MobileRidesView';
import { isUnitTestEnv, getStoredAuth } from '../lib/runtime';
import { CustomerDashboard } from '../components/CustomerDashboard';
import { ScheduleDeliveryView } from '../components/ScheduleDeliveryView';
import { RepeatDeliveryView } from '../components/RepeatDeliveryView';
import { ActiveDeliveriesView } from '../components/ActiveDeliveriesView';
import { ShipmentHistoryView } from '../components/ShipmentHistoryView';
import { NotificationsCenterView } from '../components/NotificationsCenterView';
import { CourierChatView } from '../components/CourierChatView';
import { SupportDeskView } from '../components/SupportDeskView';
import { ProfileSettingsView } from '../components/ProfileSettingsView';
import { SavedAddressesView } from '../components/SavedAddressesView';
import { ArrowLeft } from 'lucide-react';

// Dynamically import BookingMap with ssr: false to guarantee clean client-only hydration
const BookingMap = dynamic(
  () => import('../components/BookingMap').then((mod) => mod.BookingMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full bg-slate-100 flex items-center justify-center text-slate-500 text-xs font-mono">
        <div className="flex flex-col items-center space-y-2">
          <div className="w-6 h-6 border-2 border-[#FF6D1F] border-t-transparent rounded-full animate-spin" />
          <span>Initializing Bayniks Tactical Radar...</span>
        </div>
      </div>
    ),
  }
);

export default function BookingPage() {
  const router = useRouter();
  // Navigation & Drawer states
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileHomeExpanded, setMobileHomeExpanded] = useState(false);
  const [mobileRidesSubTab, setMobileRidesSubTab] = useState<'past' | 'upcoming'>('past');
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [isDeliveriesOpen, setIsDeliveriesOpen] = useState(false);
  const [qrActiveOrder, setQrActiveOrder] = useState<any | null>(null);
  const isTest = isUnitTestEnv();
  const [liveWalletKobo, setLiveWalletKobo] = useState<number>(isTest ? 3425000 : 0);
  const [liveActiveCount, setLiveActiveCount] = useState<number>(isTest ? 2 : 0);
  const [dashboardSearch, setDashboardSearch] = useState<string>('');

  // Hydrate real wallet & active order counts when signed in
  useEffect(() => {
    if (isTest) return;
    const { token } = getStoredAuth();
    if (!token) return;
    fetch('/api/v1/wallet/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((w) => {
        if (w && typeof w.balanceKobo === 'number') setLiveWalletKobo(w.balanceKobo);
      })
      .catch(() => {});
    fetch('/api/v1/orders/my-orders', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (Array.isArray(d?.orders)) {
          const active = d.orders.filter(
            (o: any) => o.status !== 'delivered' && o.status !== 'cancelled'
          ).length;
          setLiveActiveCount(active);
        }
      })
      .catch(() => {});
  }, [isTest]);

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

  const getTabTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return 'Dashboard';
      case 'schedule':
        return 'Schedule Delivery';
      case 'repeat':
        return 'Repeat Delivery';
      case 'new_delivery':
        return 'New Delivery';
      case 'active_deliveries':
        return 'Active Deliveries';
      case 'archive':
        return 'Delivery Archive';
      case 'notifications':
        return 'Notifications';
      case 'rider_chat':
        return 'Courier Chat';
      case 'support':
        return '24/7 Support Hub';
      case 'profile':
        return 'Account & Profile';
      case 'settings':
        return 'App Settings';
      case 'saved_addresses':
        return 'Saved Addresses';
      default:
        return 'Dashboard';
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900 font-sans">
      {/* 1. Desktop Collapsible Sidebar (Screens >= 1024px) */}
      <DesktopSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeDeliveriesCount={liveActiveCount}
        walletBalanceKobo={liveWalletKobo}
        onOpenSupport={() => setActiveTab('support')}
        onOpenDeliveries={() => setActiveTab('active_deliveries')}
      />

      {/* 2. Mobile Responsive Sidebar Drawer (Screens < 1024px) */}
      <MobileSidebarDrawer
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeDeliveriesCount={liveActiveCount}
        walletBalanceKobo={liveWalletKobo}
        onOpenSupport={() => setActiveTab('support')}
        onOpenDeliveries={() => setActiveTab('active_deliveries')}
      />

      {/* 3. Main Workstation Viewport */}
      {activeTab === 'active_deliveries' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-16 lg:pb-28 relative bg-white lg:bg-neutral-50">
          <div className="lg:hidden w-full flex-1">
            <MobileRidesView
              key={mobileRidesSubTab}
              initialSubTab={mobileRidesSubTab}
              onScheduleRide={() => setActiveTab('schedule')}
            />
          </div>
          <div className="hidden lg:block w-full">
            <ActiveDeliveriesView
              onBackClick={() => setActiveTab('dashboard')}
              onOpenChat={() => setActiveTab('rider_chat')}
            />
          </div>
        </div>
      ) : activeTab === 'schedule' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <ScheduleDeliveryView
            onBackClick={() => setActiveTab('dashboard')}
            onConfirmSchedule={() => setActiveTab('dashboard')}
          />
        </div>
      ) : activeTab === 'repeat' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <RepeatDeliveryView
            onBackClick={() => setActiveTab('dashboard')}
            onConfirmReOrder={() => setActiveTab('dashboard')}
          />
        </div>
      ) : activeTab === 'archive' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <ShipmentHistoryView
            onBackClick={() => setActiveTab('dashboard')}
            onTrackShipment={() => setActiveTab('active_deliveries')}
            onRepeatShipment={() => setActiveTab('repeat')}
          />
        </div>
      ) : activeTab === 'notifications' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <NotificationsCenterView
            onBackClick={() => setActiveTab('dashboard')}
            onTrackWaybill={() => setActiveTab('active_deliveries')}
          />
        </div>
      ) : activeTab === 'rider_chat' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <CourierChatView
            onBackClick={() => setActiveTab('dashboard')}
            onOpenLiveMap={() => setActiveTab('active_deliveries')}
          />
        </div>
      ) : activeTab === 'support' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <SupportDeskView
            onBackClick={() => setActiveTab('dashboard')}
          />
        </div>
      ) : activeTab === 'profile' || activeTab === 'settings' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <ProfileSettingsView
            initialTab={activeTab === 'settings' ? 'settings' : 'profile'}
            onBackClick={() => setActiveTab('dashboard')}
          />
        </div>
      ) : activeTab === 'saved_addresses' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-y-auto pb-28 relative bg-neutral-50">
          <SavedAddressesView
            onBackClick={() => setActiveTab('dashboard')}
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
              setActiveTab('new_delivery');
            }}
          />
        </div>
      ) : activeTab === 'dashboard' ? (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-hidden relative bg-white lg:bg-slate-50">
          {/* Mobile Bolt-Style Map + Adventure Sheet (< 1024px) */}
          <MobileCustomerHome
            key={mobileHomeExpanded ? 'expanded' : 'collapsed'}
            initialExpanded={mobileHomeExpanded}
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
              setActiveTab('new_delivery');
            }}
            onOpenSend={() => {
              setSelectedDestination(null);
              setActiveTab('new_delivery');
            }}
            onOpenSchedule={() => setActiveTab('schedule')}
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

          {/* Desktop Navigation & Workstation (>= 1024px) */}
          <div className="hidden lg:flex flex-1 flex-col h-full w-full min-w-0 overflow-hidden relative">
            <DesktopHeader
              onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
              onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
              onBookDelivery={() => setActiveTab('new_delivery')}
              onOpenQrScan={() => setIsQrModalOpen(true)}
              onOpenNotifications={() => setActiveTab('notifications')}
              onOpenProfile={() => setActiveTab('profile')}
              searchQuery={dashboardSearch}
              onSearchChange={setDashboardSearch}
              onSearchSubmit={(q) => {
                if (q.trim()) setDashboardSearch(q);
              }}
              activeTabTitle={getTabTitle()}
            />

            <main className="flex-1 w-full flex flex-col overflow-y-auto p-4 md:p-6 space-y-4 md:space-y-6 pb-32">
              <CustomerDashboard
                onNewDeliveryClick={() => setActiveTab('new_delivery')}
                onScheduleClick={() => setActiveTab('schedule')}
                onRepeatClick={() => setActiveTab('repeat')}
                onSavedAddressesClick={() => setActiveTab('saved_addresses')}
                onOrderClick={(order) => handleOpenQrForOrder(order)}
                onTopUpClick={() => router.push('/wallet')}
                walletBalanceKobo={liveWalletKobo}
                externalSearchQuery={dashboardSearch}
              />
            </main>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col h-full w-full min-w-0 overflow-hidden relative">
          {/* Top Navigation Bar (Desktop >= lg only in booking view to avoid redundant mobile header crowding) */}
          <div className="hidden lg:block">
            <DesktopHeader
              onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
              onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
              onBookDelivery={() => setActiveTab('new_delivery')}
              onOpenQrScan={() => setIsQrModalOpen(true)}
              onOpenNotifications={() => setActiveTab('notifications')}
              activeTabTitle="New Delivery"
            />
          </div>

          {/* Workstation Content Area */}
          <main className="flex-1 w-full flex flex-col overflow-y-auto px-3 py-3 md:p-6 space-y-3 md:space-y-6 pb-24 lg:pb-32">
            {/* Top Action Bar when in New Delivery / Booking view */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold text-slate-700 hover:text-slate-900 hover:border-[#FF6D1F] shadow-sm flex items-center space-x-1.5 transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <div className="text-xs font-mono text-[#FF6D1F] font-bold">
                Express Dispatch Booking
              </div>
            </div>

            {/* Dual-Column Layout on Desktop: Booking Form + Live GPS Radar (Mini map hidden on mobile under button) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6 flex-1 min-h-[600px] lg:min-h-[640px]">
              {/* Left 60%: Booking Console */}
              <div className="lg:col-span-7 lg:h-full rounded-3xl overflow-hidden border border-slate-200 shadow-sm bg-white">
                <BookingForm
                  onRouteUpdated={handleRouteUpdated}
                  onOpenQrPass={handleOpenQrForOrder}
                  initialDropoff={selectedDestination ?? undefined}
                  initialPickup={pinnedCustomerPickup ?? undefined}
                  initialPickupLocation={pickup.location}
                />
              </div>

              {/* Right 40%: Real-Time Tactical Radar Viewport (Desktop >= lg only) */}
              <div className="hidden lg:block lg:col-span-5 lg:h-full rounded-3xl overflow-hidden border border-slate-200 shadow-sm relative min-h-[360px] bg-white">
                <BookingMap
                  pickup={pickup}
                  stops={stops}
                  encodedPolyline={fareEstimate?.encodedPolyline}
                  estimatedDistanceKm={fareEstimate?.estimatedDistanceKm}
                  estimatedDurationMinutes={fareEstimate?.estimatedDurationMinutes}
                />
              </div>
            </div>
          </main>
        </div>
      )}

      {/* 4. Mobile Bottom Dock (< 1024px) */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenDeliveries={() => setActiveTab('active_deliveries')}
        onOpenCreate={() => setActiveTab('new_delivery')}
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
