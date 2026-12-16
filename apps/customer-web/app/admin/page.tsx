'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import {
  FleetBikeTelemetryItem,
  SOCKET_EVENTS,
  getAdminFleetRoom,
} from '@logistics/shared-types';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { PortalRoleGuard } from '../../components/auth/PortalRoleGuard';
import { OrderReassignModal } from '../../components/admin/OrderReassignModal';
import { AdminShell, AdminNotificationItem } from '../../components/admin/AdminShell';
import {
  AdminOverviewSection,
  AdminDeliveriesSection,
  AdminRidersSection,
  AdminCustomersSection,
  AdminServiceAreasSection,
} from '../../components/admin/AdminOperationsViews';
import {
  AdminFinanceSection,
  AdminPricingSection,
  AdminAnalyticsSection,
  AdminSupportSection,
  AdminStaffSection,
  AdminSettingsSection,
} from '../../components/admin/AdminBusinessViews';
import {
  DeliveryDetailDrawer,
  RiderProfileDrawer,
  CustomerDetailDrawer,
} from '../../components/admin/AdminDrawers';
import {
  AdminCustomerItem,
  AdminDashboardSnapshot,
  AdminDeliveryItem,
  AdminRiderItem,
  AdminSectionId,
  DateRangePreset,
  formatWatDateTime,
} from '../../components/admin/adminTypes';
import { getStoredAuth, resolveApiOrigin } from '../../lib/runtime';

const EMPTY_SNAPSHOT: AdminDashboardSnapshot = {
  generatedAt: new Date(0).toISOString(),
  range: 'all',
  summary: {
    totalDeliveries: 0,
    activeDeliveries: 0,
    completedDeliveries: 0,
    cancelledDeliveries: 0,
    unassignedDeliveries: 0,
    availableRiders: 0,
    busyRiders: 0,
    offlineRiders: 0,
    totalRiders: 0,
    pendingKycCount: 0,
    mockLocationFlaggedCount: 0,
    totalCustomers: 0,
    openDisputesCount: 0,
    grossCollectionsKobo: 0,
    netPlatformRevenueKobo: 0,
    pendingPaymentsKobo: 0,
    totalRefundsKobo: 0,
    riderPayoutsDueKobo: 0,
    totalPayoutsPaidKobo: 0,
  },
  revenueTrend: [],
  fleet: {
    onlineCount: 0,
    busyCount: 0,
    mockLocationFlaggedCount: 0,
    pendingKycCount: 0,
    bikes: [],
  },
  deliveries: [],
  riders: [],
  pendingKyc: [],
  customers: [],
  serviceAreas: [],
  finance: {
    transactions: [],
    payouts: [],
    refunds: [],
  },
  pricing: {
    defaultBaseFareKobo: 120000,
    perKmRateKobo: 15000,
    commissionPercent: 20,
    maxActiveOrdersPerRider: 3,
    weightSurcharges: [],
    promotions: [],
  },
  disputes: [],
  staff: [],
  settings: {
    general: {
      platformName: 'BAYNIKS Logistics',
      supportEmail: 'support@bayniks.com',
      supportPhone: '+234 800 229 6457',
      timezone: 'Africa/Lagos (WAT)',
    },
    business: {
      legalEntityName: 'BAYNIKS Logistics Ltd',
      currency: 'NGN (₦)',
      payoutCadence: 'Daily @ 18:00 WAT',
    },
    operations: {
      autoAssignEnabled: true,
      maxDispatchRadiusKm: 8,
      requireDeliveryPin: true,
      requirePodPhoto: true,
    },
    notifications: {
      sosAlertsEnabled: true,
      kycAlertsEnabled: true,
      disputeAlertsEnabled: true,
      emailDigestEnabled: true,
    },
    security: {
      minPasswordLength: 8,
      require2FAForAdmins: false,
      sessionTimeoutMinutes: 120,
    },
  },
  integrations: [],
};

const VALID_SECTIONS: AdminSectionId[] = [
  'overview',
  'deliveries',
  'riders',
  'customers',
  'service-areas',
  'finance',
  'pricing',
  'analytics',
  'support',
  'staff',
  'settings',
];

function AdminCommandCenterContent() {
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<AdminSectionId>('overview');
  const [financeTab, setFinanceTab] = useState<'overview' | 'transactions' | 'payouts' | 'refunds'>('overview');
  const [supportTab, setSupportTab] = useState<'overview' | 'disputes' | 'incidents'>('overview');
  const [staffTab, setStaffTab] = useState<'overview' | 'directory' | 'roles'>('overview');
  const [settingsPanel, setSettingsPanel] = useState<
    'overview' | 'general' | 'business' | 'operations' | 'notifications' | 'integrations' | 'security'
  >('overview');

  const [dateRange, setDateRange] = useState<DateRangePreset>('all');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');
  const [globalSearch, setGlobalSearch] = useState<string>('');

  const [snapshot, setSnapshot] = useState<AdminDashboardSnapshot>(EMPTY_SNAPSHOT);
  const [isLoadingSnapshot, setIsLoadingSnapshot] = useState<boolean>(false);
  const [isSavingAction, setIsSavingAction] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSocketLive, setIsSocketLive] = useState<boolean>(false);

  const [selectedDelivery, setSelectedDelivery] = useState<AdminDeliveryItem | null>(null);
  const [selectedRider, setSelectedRider] = useState<AdminRiderItem | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomerItem | null>(null);

  const [reassignModal, setReassignModal] = useState<{
    isOpen: boolean;
    orderId: string;
    trackingCode: string;
    currentRiderId: string;
  }>({
    isOpen: false,
    orderId: '',
    trackingCode: '',
    currentRiderId: '',
  });

  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [sosAlert, setSosAlert] = useState<{
    riderUserId?: string;
    riderName: string;
    trackingCode?: string;
    orderId?: string;
    message: string;
    location?: { lat: number; lng: number };
  } | null>(null);

  const [adminUser, setAdminUser] = useState<{ fullName: string; roleLabel: string }>({
    fullName: 'Admin Operator',
    roleLabel: 'Super Admin',
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = 'BAYNIKS Admin — Command Center';
    }
    const { user } = getStoredAuth();
    if (user) {
      setAdminUser({
        fullName: user.fullName || user.email || 'Admin Operator',
        roleLabel: user.role === 'fleet_owner' ? 'Fleet Owner' : 'Super Admin',
      });
    }
  }, []);

  const syncHashFromState = useCallback(
    (section: AdminSectionId, sub?: string) => {
      if (typeof window === 'undefined') return;
      const hash = sub ? `#${section}/${sub}` : `#${section}`;
      if (window.location.hash !== hash) {
        window.history.replaceState(null, '', hash);
      }
    },
    []
  );

  const applyHashToState = useCallback(() => {
    if (typeof window === 'undefined') return;
    const raw = window.location.hash.replace(/^#/, '').trim();
    if (!raw) {
      setActiveSection('overview');
      return;
    }
    const [rawSection, rawSub] = raw.split('/');
    const matched = VALID_SECTIONS.includes(rawSection as AdminSectionId)
      ? (rawSection as AdminSectionId)
      : 'overview';
    setActiveSection(matched);
    if (
      matched === 'finance' &&
      (rawSub === 'overview' || rawSub === 'transactions' || rawSub === 'payouts' || rawSub === 'refunds')
    ) {
      setFinanceTab(rawSub);
    }
    if (matched === 'support' && (rawSub === 'overview' || rawSub === 'disputes' || rawSub === 'incidents')) {
      setSupportTab(rawSub);
    }
    if (matched === 'staff' && (rawSub === 'overview' || rawSub === 'directory' || rawSub === 'roles')) {
      setStaffTab(rawSub);
    }
    if (
      matched === 'settings' &&
      (rawSub === 'overview' ||
        rawSub === 'general' ||
        rawSub === 'business' ||
        rawSub === 'operations' ||
        rawSub === 'notifications' ||
        rawSub === 'integrations' ||
        rawSub === 'security')
    ) {
      setSettingsPanel(rawSub);
    }
  }, []);

  useEffect(() => {
    applyHashToState();
    window.addEventListener('hashchange', applyHashToState);
    return () => window.removeEventListener('hashchange', applyHashToState);
  }, [applyHashToState]);

  const handleNavigateSection = useCallback(
    (section: AdminSectionId, sub?: string) => {
      setActiveSection(section);
      if (
        section === 'finance' &&
        (sub === 'overview' || sub === 'transactions' || sub === 'payouts' || sub === 'refunds')
      ) {
        setFinanceTab(sub);
      } else if (section === 'support' && (sub === 'overview' || sub === 'disputes' || sub === 'incidents')) {
        setSupportTab(sub);
      } else if (section === 'staff' && (sub === 'overview' || sub === 'directory' || sub === 'roles')) {
        setStaffTab(sub);
      } else if (
        section === 'settings' &&
        (sub === 'overview' ||
          sub === 'general' ||
          sub === 'business' ||
          sub === 'operations' ||
          sub === 'notifications' ||
          sub === 'integrations' ||
          sub === 'security')
      ) {
        setSettingsPanel(sub);
      }
      const resolvedSub =
        sub ||
        (section === 'finance'
          ? financeTab
          : section === 'support'
            ? supportTab
            : section === 'staff'
              ? staffTab
              : section === 'settings'
                ? settingsPanel
                : undefined);
      syncHashFromState(section, resolvedSub);
    },
    [financeTab, supportTab, staffTab, settingsPanel, syncHashFromState]
  );

  const fetchSnapshot = useCallback(async () => {
    if (dateRange === 'custom' && (!customFrom || !customTo)) {
      return;
    }
    setIsLoadingSnapshot(true);
    setApiError(null);
    try {
      const apiOrigin = resolveApiOrigin();
      const { token } = getStoredAuth();
      const params = new URLSearchParams();
      params.set('range', dateRange);
      if (dateRange === 'custom') {
        if (customFrom) params.set('from', customFrom);
        if (customTo) params.set('to', customTo);
      }

      const res = await fetch(`${apiOrigin}/api/v1/admin/dashboard/snapshot?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        setApiError(errBody.error || `Admin Dashboard API returned HTTP ${res.status}`);
        return;
      }

      const data = await res.json();
      const resolved = data?.success && data?.data ? data.data : data;
      if (resolved && resolved.summary && resolved.fleet) {
        setSnapshot(resolved as AdminDashboardSnapshot);
      } else {
        setApiError(data?.error || 'Admin Dashboard snapshot returned unexpected response.');
      }
    } catch (err: any) {
      setApiError(err?.message || 'Unable to connect to BAYNIKS Admin API.');
    } finally {
      setIsLoadingSnapshot(false);
    }
  }, [dateRange, customFrom, customTo]);

  const fetchSnapshotRef = useRef(fetchSnapshot);
  useEffect(() => {
    fetchSnapshotRef.current = fetchSnapshot;
  }, [fetchSnapshot]);

  useEffect(() => {
    if (dateRange === 'custom' && (!customFrom || !customTo)) {
      return;
    }
    void fetchSnapshot();
  }, [fetchSnapshot, dateRange, customFrom, customTo]);

  useEffect(() => {
    let socket: Socket | null = null;
    try {
      const apiOrigin = resolveApiOrigin();
      const { token } = getStoredAuth();
      socket = io(apiOrigin, {
        transports: ['polling', 'websocket'],
        auth: token ? { token } : undefined,
        reconnectionAttempts: 5,
      });

      socket.on('connect', () => {
        setIsSocketLive(true);
        socket?.emit(
          SOCKET_EVENTS.ROOM_JOIN_PRIVATE,
          { room: getAdminFleetRoom() },
          (ack?: { ok?: boolean }) => {
            if (ack && ack.ok === false) {
              setIsSocketLive(false);
            }
          }
        );
      });

      socket.on('connect_error', () => {
        setIsSocketLive(false);
      });

      socket.on('disconnect', () => {
        setIsSocketLive(false);
      });

      socket.on(SOCKET_EVENTS.TRACKING_UPDATE, (payload: any) => {
        const nextLat = typeof payload?.lat === 'number' ? payload.lat : payload?.location?.lat;
        const nextLng = typeof payload?.lng === 'number' ? payload.lng : payload?.location?.lng;
        if (!payload?.riderId || typeof nextLat !== 'number' || typeof nextLng !== 'number') return;
        setSnapshot((prev) => ({
          ...prev,
          fleet: {
            ...prev.fleet,
            bikes: prev.fleet.bikes.map((bike: FleetBikeTelemetryItem) =>
              bike.riderUserId === payload.riderId
                ? {
                    ...bike,
                    lat: nextLat,
                    lng: nextLng,
                    speed: payload.speed ?? bike.speed,
                    bearing: payload.bearing ?? bike.bearing,
                    updatedAt: Date.now(),
                  }
                : bike
            ),
          },
        }));
      });

      socket.on(SOCKET_EVENTS.RIDER_EMERGENCY_SOS, (alert: any) => {
        setSosAlert({
          riderUserId: alert?.riderUserId || alert?.riderId,
          riderName: alert?.riderName || alert?.fullName || 'Dispatch Courier',
          trackingCode: alert?.trackingCode,
          orderId: alert?.orderId,
          message: alert?.message || 'Courier triggered Emergency SOS alert!',
          location: alert?.location,
        });
      });

      socket.on('admin:order_reassigned', (payload: any) => {
        setNotification({
          type: 'success',
          message: `Order ${payload?.trackingCode || 'waybill'} reassigned live across fleet dispatch.`,
        });
        void fetchSnapshotRef.current();
      });
    } catch {
      // Ignore socket failures in offline test environments
    }

    return () => {
      if (socket) socket.disconnect();
      setIsSocketLive(false);
    };
  }, []);

  const callAdminPatch = useCallback(
    async (path: string, body: unknown, successMessage: string) => {
      setIsSavingAction(true);
      try {
        const apiOrigin = resolveApiOrigin();
        const { token } = getStoredAuth();
        const res = await fetch(`${apiOrigin}${path}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setNotification({
            type: 'error',
            message: data.error || `Request failed with HTTP ${res.status}`,
          });
          return false;
        }
        setNotification({ type: 'success', message: successMessage });
        await fetchSnapshot();
        return true;
      } catch (err: any) {
        setNotification({
          type: 'error',
          message: err?.message || 'Network error while saving changes.',
        });
        return false;
      } finally {
        setIsSavingAction(false);
      }
    },
    [fetchSnapshot]
  );

  const handleSaveServiceAreas = useCallback(
    async (serviceAreas: AdminDashboardSnapshot['serviceAreas']) => {
      await callAdminPatch('/api/v1/admin/config', { serviceAreas }, 'Service area configuration saved to database.');
    },
    [callAdminPatch]
  );

  const handleSavePricingAndZones = useCallback(
    async (
      pricing: AdminDashboardSnapshot['pricing'],
      serviceAreas: AdminDashboardSnapshot['serviceAreas']
    ) => {
      await callAdminPatch(
        '/api/v1/admin/config',
        { pricing, serviceAreas },
        'Pricing rules, zones, and promotions saved to database.'
      );
    },
    [callAdminPatch]
  );

  const handleSaveSettings = useCallback(
    async (
      settings: AdminDashboardSnapshot['settings'],
      maxActiveOrdersPerRider?: number
    ) => {
      const payload: Record<string, unknown> = { settings };
      if (typeof maxActiveOrdersPerRider === 'number') {
        payload.pricing = {
          ...snapshot.pricing,
          maxActiveOrdersPerRider,
        };
      }
      await callAdminPatch('/api/v1/admin/config', payload, 'Platform settings saved to database.');
    },
    [callAdminPatch, snapshot.pricing]
  );

  const handleUpdatePayoutStatus = useCallback(
    async (payoutId: string, status: 'processing' | 'success' | 'failed', failureReason?: string) => {
      await callAdminPatch(
        `/api/v1/admin/payouts/${encodeURIComponent(payoutId)}`,
        { status, failureReason },
        `Payout ${payoutId} updated to ${status}.`
      );
    },
    [callAdminPatch]
  );

  const handleResolveDispute = useCallback(
    async (orderId: string, disputeId: string) => {
      await callAdminPatch(
        `/api/v1/admin/disputes/${encodeURIComponent(orderId)}/${encodeURIComponent(disputeId)}`,
        { status: 'resolved', resolutionNotes: 'Resolved by Admin' },
        'Dispute marked as resolved.'
      );
    },
    [callAdminPatch]
  );

  const handleCancelOrder = useCallback(
    async (orderId: string, reason: string) => {
      const ok = await callAdminPatch(
        `/api/v1/admin/orders/${encodeURIComponent(orderId)}/cancel`,
        { reason },
        'Order cancelled by Admin.'
      );
      if (ok) setSelectedDelivery(null);
    },
    [callAdminPatch]
  );

  const handleToggleRiderStatus = useCallback(
    async (riderProfileId: string, nextStatus: 'available' | 'offline') => {
      const ok = await callAdminPatch(
        `/api/v1/admin/riders/${encodeURIComponent(riderProfileId)}/status`,
        { currentStatus: nextStatus },
        `Rider status updated to ${nextStatus}.`
      );
      if (ok) setSelectedRider(null);
    },
    [callAdminPatch]
  );

  const handleOpenReassign = useCallback((orderId: string, trackingCode: string, currentRiderId: string) => {
    setSelectedDelivery(null);
    setReassignModal({
      isOpen: true,
      orderId,
      trackingCode,
      currentRiderId,
    });
  }, []);

  const handleSignOut = useCallback(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('bayniks_user');
      localStorage.removeItem('bayniks_refresh_token');
    }
    router.replace('/auth/signin');
  }, [router]);

  const notifications = useMemo<AdminNotificationItem[]>(() => {
    const items: AdminNotificationItem[] = [];
    if (sosAlert) {
      items.push({
        id: 'sos-active',
        title: `Emergency SOS: ${sosAlert.riderName}`,
        subtitle: sosAlert.message,
        tone: 'danger',
        targetSection: 'overview',
      });
    }
    if (snapshot.summary.pendingKycCount > 0) {
      items.push({
        id: 'kyc-pending',
        title: `${snapshot.summary.pendingKycCount} Rider KYC waiting review`,
        subtitle: `Open Riders Management • ${formatWatDateTime(snapshot.generatedAt)}`,
        tone: 'warning',
        targetSection: 'riders',
      });
    }
    if (snapshot.summary.openDisputesCount > 0) {
      items.push({
        id: 'disputes-open',
        title: `${snapshot.summary.openDisputesCount} Open support disputes`,
        subtitle: 'Requires admin review and resolution notes',
        tone: 'warning',
        targetSection: 'support',
      });
    }
    if (snapshot.summary.mockLocationFlaggedCount > 0) {
      items.push({
        id: 'mock-gps',
        title: `${snapshot.summary.mockLocationFlaggedCount} Mock GPS flags detected`,
        subtitle: 'Inspect flagged bikes on Live Radar',
        tone: 'danger',
        targetSection: 'overview',
      });
    }
    return items;
  }, [sosAlert, snapshot]);

  const subTabLabel = useMemo(() => {
    if (activeSection === 'finance') {
      return financeTab === 'overview'
        ? 'Overview'
        : financeTab === 'transactions'
          ? 'Transactions'
          : financeTab === 'payouts'
            ? 'Rider Payouts'
            : 'Refunds';
    }
    if (activeSection === 'support') {
      return supportTab === 'overview'
        ? 'All Cases'
        : supportTab === 'disputes'
          ? 'Order Disputes'
          : 'Rider Incidents';
    }
    if (activeSection === 'staff') {
      return staffTab === 'overview'
        ? 'Overview'
        : staffTab === 'directory'
          ? 'Staff Directory'
          : 'Roles & Permissions';
    }
    if (activeSection === 'settings') {
      return settingsPanel.charAt(0).toUpperCase() + settingsPanel.slice(1);
    }
    return undefined;
  }, [activeSection, financeTab, supportTab, staffTab, settingsPanel]);

  const globalSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) {
      return { deliveries: [], riders: [], customers: [] };
    }
    return {
      deliveries: snapshot.deliveries.filter(
        (d) =>
          d.trackingCode.toLowerCase().includes(q) ||
          d.customerName.toLowerCase().includes(q) ||
          (d.riderName || '').toLowerCase().includes(q) ||
          d.pickupAddress.toLowerCase().includes(q) ||
          d.dropoffAddress.toLowerCase().includes(q)
      ),
      riders: snapshot.riders.filter(
        (r) =>
          r.fullName.toLowerCase().includes(q) ||
          r.plateNumber.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q)
      ),
      customers: snapshot.customers.filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q)
      ),
    };
  }, [globalSearch, snapshot.deliveries, snapshot.riders, snapshot.customers]);

  return (
    <AdminShell
      activeSection={activeSection}
      subTabLabel={subTabLabel}
      onSelectSection={(sec) => handleNavigateSection(sec)}
      activeDeliveriesCount={snapshot.summary.activeDeliveries}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      searchResults={globalSearchResults}
      onSelectSearchDelivery={(d) => setSelectedDelivery(d)}
      onSelectSearchRider={(r) => setSelectedRider(r)}
      onSelectSearchCustomer={(c) => setSelectedCustomer(c)}
      isSocketLive={isSocketLive}
      hasApiError={Boolean(apiError)}
      notifications={notifications}
      adminName={adminUser.fullName}
      adminRoleLabel={adminUser.roleLabel}
      onSignOut={handleSignOut}
    >
      {/* Emergency SOS Banner */}
      {sosAlert && (
        <div
          data-testid="admin-sos-alert-banner"
          className="mb-4 p-4 rounded-[12px] border border-[#D45B50]/40 bg-[#FBECEB] text-[#7D2219] text-xs flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#D45B50] shrink-0 animate-pulse" />
            <div>
              <div className="font-bold">
                EMERGENCY SOS • {sosAlert.riderName}
                {sosAlert.trackingCode ? ` (${sosAlert.trackingCode})` : ''}
              </div>
              <div className="text-[11px] font-mono">
                {sosAlert.message}
                {sosAlert.location
                  ? ` • Coords: ${sosAlert.location.lat.toFixed(4)}, ${sosAlert.location.lng.toFixed(4)}`
                  : ''}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {sosAlert.orderId && sosAlert.riderUserId && (
              <button
                type="button"
                onClick={() =>
                  handleOpenReassign(
                    sosAlert.orderId!,
                    sosAlert.trackingCode || 'SOS-ORDER',
                    sosAlert.riderUserId!
                  )
                }
                className="px-3 py-1.5 rounded-[8px] bg-[#D45B50] hover:bg-[#B8453B] text-white font-semibold text-xs"
              >
                Emergency Reassign
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss SOS alert"
              onClick={() => setSosAlert(null)}
              className="p-1 text-[#7D2219] hover:text-black"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* API Connectivity / Query Error Alert */}
      {apiError && (
        <div
          data-testid="admin-api-error-banner"
          role="alert"
          className="mb-4 p-4 rounded-[12px] border border-[#E3A33C]/40 bg-[#FDF6E9] text-[#784F0B] text-xs flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#E3A33C] shrink-0" />
            <div className="font-semibold">{apiError}</div>
          </div>
          <button
            type="button"
            onClick={() => void fetchSnapshot()}
            className="px-3 py-1.5 rounded-[8px] bg-[#C64B16] hover:bg-[#A83E12] text-white font-semibold text-xs transition"
          >
            Retry Connection
          </button>
        </div>
      )}

      {/* Toast Feedback */}
      {notification && (
        <div
          className={`mb-4 p-3.5 rounded-[12px] border text-xs flex items-center justify-between ${
            notification.type === 'success'
              ? 'bg-[#EAF7F1] border-[#269B68]/30 text-[#1E754F]'
              : 'bg-[#FBECEB] border-[#D45B50]/30 text-[#A8382F]'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#269B68] shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[#D45B50] shrink-0" />
            )}
            <span className="font-medium">{notification.message}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotification(null)}
            className="text-[#69756D] hover:text-[#202822] ml-4"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Section */}
      {activeSection === 'overview' && (
        <AdminOverviewSection
          snapshot={snapshot}
          dateRange={dateRange}
          customFrom={customFrom}
          customTo={customTo}
          onChangeDateRange={(r) => setDateRange(r)}
          onChangeCustomRange={(from, to) => {
            setCustomFrom(from);
            setCustomTo(to);
          }}
          onRefresh={() => void fetchSnapshot()}
          isRefreshing={isLoadingSnapshot}
          onNavigate={handleNavigateSection}
          onInspectDelivery={setSelectedDelivery}
          onInspectRider={setSelectedRider}
          onOpenReassign={(d) => handleOpenReassign(d.id, d.trackingCode, d.riderId || '')}
          onOpenReassignDirect={handleOpenReassign}
          globalSearch={globalSearch}
        />
      )}

      {activeSection === 'deliveries' && (
        <AdminDeliveriesSection
          snapshot={snapshot}
          globalSearch={globalSearch}
          onInspectDelivery={setSelectedDelivery}
        />
      )}

      {activeSection === 'riders' && (
        <AdminRidersSection
          snapshot={snapshot}
          pendingKyc={snapshot.pendingKyc}
          isLoadingKyc={isLoadingSnapshot}
          onRefreshKyc={() => void fetchSnapshot()}
          onInspectRider={setSelectedRider}
          globalSearch={globalSearch}
        />
      )}

      {activeSection === 'customers' && (
        <AdminCustomersSection
          snapshot={snapshot}
          globalSearch={globalSearch}
          onInspectCustomer={setSelectedCustomer}
        />
      )}

      {activeSection === 'service-areas' && (
        <AdminServiceAreasSection
          snapshot={snapshot}
          onSaveServiceAreas={handleSaveServiceAreas}
          isSaving={isSavingAction}
        />
      )}

      {activeSection === 'finance' && (
        <AdminFinanceSection
          snapshot={snapshot}
          subTab={financeTab}
          onChangeSubTab={(tab) => handleNavigateSection('finance', tab)}
          onUpdatePayoutStatus={handleUpdatePayoutStatus}
          isSaving={isSavingAction}
        />
      )}

      {activeSection === 'pricing' && (
        <AdminPricingSection
          snapshot={snapshot}
          onSavePricingAndZones={handleSavePricingAndZones}
          isSaving={isSavingAction}
        />
      )}

      {activeSection === 'analytics' && <AdminAnalyticsSection snapshot={snapshot} />}

      {activeSection === 'support' && (
        <AdminSupportSection
          snapshot={snapshot}
          subTab={supportTab}
          onChangeSubTab={(tab) => handleNavigateSection('support', tab)}
          onResolveDispute={handleResolveDispute}
          isSaving={isSavingAction}
        />
      )}

      {activeSection === 'staff' && (
        <AdminStaffSection
          snapshot={snapshot}
          subTab={staffTab}
          onChangeSubTab={(tab) => handleNavigateSection('staff', tab)}
        />
      )}

      {activeSection === 'settings' && (
        <AdminSettingsSection
          snapshot={snapshot}
          panel={settingsPanel}
          onChangePanel={(panel) => handleNavigateSection('settings', panel)}
          onSaveSettings={handleSaveSettings}
          isSaving={isSavingAction}
        />
      )}

      {/* Inspection Drawers */}
      <DeliveryDetailDrawer
        delivery={selectedDelivery}
        onClose={() => setSelectedDelivery(null)}
        onOpenReassign={(d) => handleOpenReassign(d.id, d.trackingCode, d.riderId || '')}
        onCancelOrder={(d) => void handleCancelOrder(d.id, 'Cancelled by Admin')}
        isActionPending={isSavingAction}
      />

      <RiderProfileDrawer
        rider={selectedRider}
        onClose={() => setSelectedRider(null)}
        onToggleStatus={(rider, action) =>
          void handleToggleRiderStatus(rider.profileId, action === 'activate' ? 'available' : 'offline')
        }
        isActionPending={isSavingAction}
      />

      <CustomerDetailDrawer
        customer={selectedCustomer}
        deliveries={snapshot.deliveries}
        onClose={() => setSelectedCustomer(null)}
      />

      {/* Mid-Trip Reassign / Manual Assignment Modal */}
      <OrderReassignModal
        isOpen={reassignModal.isOpen}
        orderId={reassignModal.orderId}
        trackingCode={reassignModal.trackingCode}
        currentRiderId={reassignModal.currentRiderId}
        mode={reassignModal.currentRiderId ? 'reassign' : 'assign'}
        availableBikes={snapshot.fleet.bikes}
        onClose={() =>
          setReassignModal({
            isOpen: false,
            orderId: '',
            trackingCode: '',
            currentRiderId: '',
          })
        }
        onSuccess={(updatedOrder: any) => {
          setNotification({
            type: 'success',
            message: `Order ${updatedOrder?.trackingCode || 'reassigned'} successfully transferred to replacement dispatch rider!`,
          });
          void fetchSnapshot();
        }}
      />
    </AdminShell>
  );
}

export default function AdminCommandCenterPage() {
  return (
    <PortalRoleGuard
      portalName="Command Center"
      allowedRoles={['admin', 'fleet_owner']}
      requiredHint="Sign in with an authorized Admin or Fleet Owner account to view live fleet telemetry, approve rider KYC, or reassign active orders."
    >
      <AdminCommandCenterContent />
    </PortalRoleGuard>
  );
}
