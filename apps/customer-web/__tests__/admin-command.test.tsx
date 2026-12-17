/**
 * @vitest-environment jsdom
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const adminSocketHandlers: Record<string, ((...args: any[]) => void)[]> = {};
const mockAdminSocketEmit = vi.fn();
const mockAdminSocketDisconnect = vi.fn();

vi.mock('socket.io-client', () => ({
  io: () => ({
    on: (event: string, cb: (...args: any[]) => void) => {
      if (!adminSocketHandlers[event]) adminSocketHandlers[event] = [];
      adminSocketHandlers[event].push(cb);
    },
    emit: mockAdminSocketEmit,
    disconnect: mockAdminSocketDisconnect,
  }),
}));
import { GodsEyeFleetMap } from '../components/admin/GodsEyeFleetMap';
import { OrderReassignModal } from '../components/admin/OrderReassignModal';
import { KycApprovalQueue } from '../components/admin/KycApprovalQueue';
import { DeliveryDetailDrawer, RiderProfileDrawer, CustomerDetailDrawer } from '../components/admin/AdminDrawers';
import {
  AdminDeliveriesSection,
  AdminOverviewSection,
  AdminCustomersSection,
  AdminServiceAreasSection,
} from '../components/admin/AdminOperationsViews';
import {
  AdminPricingSection,
  AdminAnalyticsSection,
  AdminStaffSection,
  AdminSettingsSection,
  AdminFinanceSection,
  AdminSupportSection,
} from '../components/admin/AdminBusinessViews';
import { CreateManualOrderModal, OnboardRiderModal } from '../components/admin/AdminActionModals';
import AdminCommandCenterPage from '../app/admin/page';
import { FleetBikeTelemetryItem } from '@logistics/shared-types';
import {
  getStoredAdminAuth,
  saveStoredAdminAuth,
  saveStoredAuth,
  clearStoredAdminAuth,
} from '../lib/runtime';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
  }),
}));

describe('Stage 18: Super-Admin & Fleet Owner Command Center UI', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(adminSocketHandlers).forEach((k) => delete adminSocketHandlers[k]);
    localStorage.clear();
  });

  const mockBikes: FleetBikeTelemetryItem[] = [
    {
      riderUserId: 'rider-1',
      fullName: 'Tariq Danladi',
      phone: '+2348011112222',
      plateNumber: 'KJA-101-AD',
      status: 'available',
      kycStatus: 'approved',
      lat: 6.5933,
      lng: 3.3421,
      bearing: 90,
      speed: 0,
      isMockLocation: false,
      updatedAt: Date.now(),
    },
    {
      riderUserId: 'rider-2',
      fullName: 'Suleiman Fast',
      phone: '+2348033334444',
      plateNumber: 'KJA-202-BF',
      status: 'busy',
      kycStatus: 'approved',
      lat: 6.4281,
      lng: 3.4219,
      bearing: 180,
      speed: 42,
      isMockLocation: false,
      activeOrderId: 'order-123',
      activeTrackingCode: 'LGS-847291',
      updatedAt: Date.now(),
    },
    {
      riderUserId: 'rider-3',
      fullName: 'Mock Location Spoofer',
      phone: '+2348055556666',
      plateNumber: 'IKJ-999-SP',
      status: 'busy',
      kycStatus: 'approved',
      lat: 6.5186,
      lng: 3.3712,
      bearing: 0,
      speed: 15,
      isMockLocation: true, // FLAG
      activeOrderId: 'order-456',
      activeTrackingCode: 'LGS-999999',
      updatedAt: Date.now(),
    },
  ];

  describe('1. GodsEyeFleetMap Component', () => {
    it('renders radar canvas, bike markers, and filter buttons', () => {
      render(<GodsEyeFleetMap bikes={mockBikes} />);

      expect(screen.getByText(/God's Eye/i)).toBeInTheDocument();
      expect(screen.getByText(/All Bikes \(3\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Available \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText(/In Transit \(2\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Mock GPS \(1\)/i)).toBeInTheDocument();

      // Verify plate numbers rendered on radar in [lng, lat] GeoJSON ordering metadata
      expect(screen.getByText('KJA-101-AD')).toBeInTheDocument();
      expect(screen.getByText('KJA-202-BF')).toBeInTheDocument();
      expect(screen.getByText('IKJ-999-SP')).toBeInTheDocument();
      expect(screen.getByTestId('godseye-bike-marker-KJA-101-AD').getAttribute('data-lnglat')).toBe(
        '3.3421,6.5933'
      );

      const mapSrc = fs.readFileSync(
        path.resolve(__dirname, '../components/admin/GodsEyeFleetMap.tsx'),
        'utf8'
      );
      expect(mapSrc).toContain('cluster: true');
      expect(mapSrc).toContain('toGeoJsonPoint');
    });

    it('filters bikes when filter pills are clicked', () => {
      render(<GodsEyeFleetMap bikes={mockBikes} />);

      // Filter available bikes only
      fireEvent.click(screen.getByText(/Available \(1\)/i));
      expect(screen.getByText('KJA-101-AD')).toBeInTheDocument();
      expect(screen.queryByText('KJA-202-BF')).not.toBeInTheDocument();

      // Filter mock GPS flagged only
      fireEvent.click(screen.getByText(/Mock GPS \(1\)/i));
      expect(screen.getByText('IKJ-999-SP')).toBeInTheDocument();
      expect(screen.queryByText('KJA-101-AD')).not.toBeInTheDocument();
    });

    it('opens quick inspector drawer when a bike marker is clicked', () => {
      const handleReassign = vi.fn();
      render(<GodsEyeFleetMap bikes={mockBikes} onReassignOrder={handleReassign} />);

      const bikeMarker = screen.getByText('KJA-202-BF');
      fireEvent.click(bikeMarker);

      // Verify quick drawer contents
      expect(screen.getByText('Suleiman Fast')).toBeInTheDocument();
      expect(screen.getByText(/Speed: 42 km\/h/i)).toBeInTheDocument();
      expect(screen.getByText(/Order: LGS-847291/i)).toBeInTheDocument();
      expect(screen.getByText(/Emergency Reassign/i)).toBeInTheDocument();

      // Trigger emergency reassign button
      fireEvent.click(screen.getByText(/Emergency Reassign/i));
      expect(handleReassign).toHaveBeenCalledWith('order-123', 'LGS-847291', 'rider-2');
    });
  });

  describe('2. OrderReassignModal Component', () => {
    it('lists available candidate couriers and submits emergency reassignment', async () => {
      const handleSuccess = vi.fn();
      const handleClose = vi.fn();

      global.fetch = vi.fn().mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              message: 'Order successfully reassigned to new rider',
              order: { _id: 'order-123', trackingCode: 'LGS-847291', riderId: 'rider-1' },
            }),
        })
      );

      render(
        <OrderReassignModal
          orderId="order-123"
          trackingCode="LGS-847291"
          currentRiderId="rider-2"
          availableBikes={mockBikes}
          isOpen={true}
          onClose={handleClose}
          onSuccess={handleSuccess}
        />
      );

      expect(screen.getByText(/Emergency Mid-Trip Reassignment/i)).toBeInTheDocument();
      expect(screen.getByText(/Waybill: LGS-847291/i)).toBeInTheDocument();

      // Rider 1 is available and approved
      expect(screen.getByText('Tariq Danladi')).toBeInTheDocument();

      // Select Rider 1
      fireEvent.click(screen.getByText('Tariq Danladi'));

      // Submit reassignment
      const confirmBtn = screen.getByRole('button', { name: /Confirm Emergency Reassignment/i });
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(handleSuccess).toHaveBeenCalledTimes(1);
        expect(handleClose).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('3. KycApprovalQueue Component', () => {
    const mockApplicants = [
      {
        id: 'prof-1',
        riderUserId: 'user-app-1',
        fullName: 'Ibrahim Olatunji',
        phone: '+2348123334444',
        email: 'ibrahim@test.com',
        plateNumber: 'APP-505-LG',
        ridersCardNumber: 'CARD-505',
        ridersCardDocumentUrl: 'https://cdn.bayniks.com/card505.pdf',
        kycStatus: 'pending',
        createdAt: new Date().toISOString(),
      },
    ];

    it('renders applicants and handles 1-click KYC approval', async () => {
      const handleSuccess = vi.fn();

      global.fetch = vi.fn().mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              message: "Rider KYC status updated to 'approved'",
              profile: { kycStatus: 'approved' },
            }),
        })
      );

      render(<KycApprovalQueue applicants={mockApplicants} onReviewSuccess={handleSuccess} />);

      expect(screen.getByText('Ibrahim Olatunji')).toBeInTheDocument();
      expect(screen.getByText('APP-505-LG')).toBeInTheDocument();
      expect(screen.getByText(/Demo Seed Doc/i)).toBeInTheDocument();

      // Click Approve
      const approveBtn = screen.getByRole('button', { name: /Approve/i });
      fireEvent.click(approveBtn);

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          '/api/v1/admin/kyc/prof-1',
          expect.objectContaining({
            method: 'PATCH',
            body: JSON.stringify({ decision: 'approved' }),
          })
        );
        expect(handleSuccess).toHaveBeenCalledTimes(1);
      });
    });

    it('opens accessible Rejection Reason modal instead of window.prompt and submits structured rejection', async () => {
      const handleSuccess = vi.fn();
      const promptSpy = vi.spyOn(window, 'prompt');

      global.fetch = vi.fn().mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              message: "Rider KYC status updated to 'rejected'",
              profile: { kycStatus: 'rejected' },
            }),
        })
      );

      render(<KycApprovalQueue applicants={mockApplicants} onReviewSuccess={handleSuccess} />);

      fireEvent.click(screen.getByRole('button', { name: /Reject/i }));
      expect(promptSpy).not.toHaveBeenCalled();

      const modal = screen.getByTestId('kyc-rejection-modal');
      expect(modal).toBeInTheDocument();

      const textarea = screen.getByTestId('kyc-rejection-reason-input');
      fireEvent.change(textarea, { target: { value: 'Expired Lagos Riders Card image' } });
      fireEvent.click(screen.getByTestId('kyc-confirm-reject-btn'));

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          '/api/v1/admin/kyc/prof-1',
          expect.objectContaining({
            method: 'PATCH',
            body: JSON.stringify({
              decision: 'rejected',
              rejectionReason: 'Expired Lagos Riders Card image',
            }),
          })
        );
        expect(handleSuccess).toHaveBeenCalledTimes(1);
      });
    });
  });

  const buildMockSnapshot = () => ({
      generatedAt: '2026-12-16T10:00:00.000Z',
      range: 'all',
      summary: {
        totalDeliveries: 14,
        activeDeliveries: 3,
        completedDeliveries: 10,
        cancelledDeliveries: 1,
        unassignedDeliveries: 1,
        availableRiders: 5,
        busyRiders: 3,
        offlineRiders: 2,
        totalRiders: 10,
        pendingKycCount: 1,
        mockLocationFlaggedCount: 1,
        totalCustomers: 42,
        openDisputesCount: 1,
        grossCollectionsKobo: 4500000,
        netPlatformRevenueKobo: 900000,
        pendingPaymentsKobo: 150000,
        totalRefundsKobo: 50000,
        riderPayoutsDueKobo: 620000,
        totalPayoutsPaidKobo: 2980000,
      },
      revenueTrend: [
        { label: 'Mon', grossKobo: 900000, netKobo: 180000, payoutKobo: 720000, count: 3 },
        { label: 'Tue', grossKobo: 1200000, netKobo: 240000, payoutKobo: 960000, count: 4 },
      ],
      fleet: {
        onlineCount: 8,
        busyCount: 3,
        mockLocationFlaggedCount: 1,
        pendingKycCount: 1,
        bikes: mockBikes,
      },
      deliveries: [
        {
          id: 'ord-1',
          trackingCode: 'LGS-555555',
          status: 'in_transit',
          vehicleType: 'bike',
          paymentMethod: 'paystack',
          paymentStatus: 'paid',
          estimatedDistanceKm: 8.4,
          totalFareKobo: 250000,
          platformCommissionKobo: 50000,
          riderEarningKobo: 200000,
          customerId: 'cust-1',
          customerName: 'Tunde Bakare',
          customerPhone: '+2348011112222',
          riderId: 'rider-1',
          riderName: 'Chinedu Express',
          riderPhone: '+2348031112222',
          riderPlate: 'KJA-101-AD',
          pickupAddress: 'Ikeja City Mall',
          pickupLandmark: 'Alausa Gate',
          dropoffAddress: 'Victoria Island',
          dropoffLandmark: 'Adeola Odeku',
          recipientName: 'Seyi',
          recipientPhone: '+2348099998888',
          stopsCount: 1,
          cancelledBy: null,
          cancellationReason: null,
          createdAt: '2026-12-16T09:00:00.000Z',
          deliveredAt: null,
          disputes: [],
          incidents: [],
        },
      ],
      riders: [
        {
          ...mockBikes[0],
          profileId: 'prof-1',
          vehicleType: 'bike',
          rating: 4.9,
          completedDeliveries: 54,
          walletBalanceKobo: 185000,
          isDebtLocked: false,
          ridersCardNumber: 'LAG-RC-9021',
          ridersCardDocumentUrl: 'https://cdn.bayniks.com/rc.jpg',
          vehiclePhotoUrl: 'https://cdn.bayniks.com/bike.jpg',
          kycRejectionReason: null,
          createdAt: '2026-12-01T08:00:00.000Z',
        },
      ],
      pendingKyc: [],
      customers: [
        {
          id: 'cust-1',
          fullName: 'Tunde Bakare',
          phone: '+2348011112222',
          email: 'tunde@example.com',
          isVerified: true,
          walletBalanceKobo: 320000,
          totalOrders: 6,
          totalSpentKobo: 1450000,
          savedAddresses: [],
          createdAt: '2026-11-15T10:00:00.000Z',
        },
      ],
      serviceAreas: [
        {
          id: 'ikeja-alausa',
          name: 'Ikeja & Alausa',
          city: 'Lagos',
          zoneType: 'Core Metro',
          status: 'active',
          surgeMultiplier: 1.0,
          baseFareKobo: 120000,
          operatingHours: '06:00 - 22:00 WAT',
          center: { lat: 6.6018, lng: 3.3515 },
          radiusKm: 7,
          activeRidersCount: 4,
          totalRidersCount: 5,
          ordersCount: 6,
        },
      ],
      finance: {
        transactions: [
          {
            id: 'tx-1',
            reference: 'PSK-1001',
            type: 'order_payment',
            amountKobo: 250000,
            status: 'success',
            userId: 'cust-1',
            userName: 'Tunde Bakare',
            userRole: 'customer',
            orderId: 'ord-1',
            createdAt: '2026-12-16T09:05:00.000Z',
          },
        ],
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
      disputes: [
        {
          id: 'dsp-1',
          orderId: 'ord-1',
          trackingCode: 'LGS-555555',
          orderStatus: 'in_transit',
          customerName: 'Tunde Bakare',
          riderName: 'Chinedu Express',
          topic: 'Delay inquiry',
          details: 'Traffic on Third Mainland Bridge',
          status: 'open',
          kind: 'dispute',
          createdAt: '2026-12-16T09:30:00.000Z',
        },
      ],
      staff: [
        {
          id: 'adm-1',
          fullName: 'Adaeze Admin',
          email: 'admin@bayniks.com',
          phone: '+2348000000001',
          role: 'admin',
          isVerified: true,
          createdAt: '2026-10-01T00:00:00.000Z',
        },
      ],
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
      integrations: [
        {
          id: 'paystack',
          name: 'Paystack',
          category: 'Payments',
          configured: true,
          details: 'Live webhook configured',
        },
      ],
    });

  describe('4. Full AdminCommandCenterPage & 11-Module Nav Integration', () => {
    it('renders Overview by default, joins admin:fleet Socket.io room, handles live tracking + SOS, and navigates all 11 modules', async () => {
      window.location.hash = '';
      localStorage.setItem('auth_token', 'admin-jwt-123');
      localStorage.setItem(
        'bayniks_user',
        JSON.stringify({ id: 'adm-1', role: 'admin', fullName: 'Adaeze Admin' })
      );

      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/v1/admin/dashboard/snapshot')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ success: true, data: buildMockSnapshot() }),
          });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
      });

      render(<AdminCommandCenterPage />);

      // Overview is the default route
      await waitFor(() => {
        expect(screen.getByTestId('admin-overview-section')).toBeInTheDocument();
        expect(screen.getByText('Active Deliveries')).toBeInTheDocument();
        expect(screen.getByText('Gross Delivery Revenue')).toBeInTheDocument();
      });

      // Emit Socket.io connect -> joins admin:fleet
      act(() => {
        adminSocketHandlers['connect']?.forEach((cb) => cb());
      });
      expect(mockAdminSocketEmit).toHaveBeenCalledWith(
        'room:join_private',
        { room: 'admin:fleet' },
        expect.any(Function)
      );

      // Simulate real-time tracking:update + rider:emergency_sos
      act(() => {
        adminSocketHandlers['tracking:update']?.forEach((cb) =>
          cb({
            riderId: 'rider-1',
            lat: 6.6001,
            lng: 3.3502,
            bearing: 45,
            speed: 33,
          })
        );
        adminSocketHandlers['rider:emergency_sos']?.forEach((cb) =>
          cb({
            riderUserId: 'rider-2',
            riderName: 'Suleiman Fast',
            trackingCode: 'LGS-847291',
            orderId: 'order-123',
            message: 'Flat tire on Third Mainland Bridge',
            location: { lat: 6.495, lng: 3.395 },
          })
        );
      });

      await waitFor(() => {
        expect(screen.getByTestId('admin-sos-alert-banner')).toBeInTheDocument();
        expect(screen.getByText(/Flat tire on Third Mainland Bridge/i)).toBeInTheDocument();
        expect(
          screen.getByTestId('godseye-bike-marker-KJA-101-AD').getAttribute('data-lnglat')
        ).toBe('3.3502,6.6001');
      });

      // Test Notifications Bell & Profile Popover
      fireEvent.click(screen.getByTestId('admin-notifications-btn'));
      expect(screen.getByTestId('admin-notifications-popover')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('admin-profile-menu-btn'));
      expect(screen.getByTestId('admin-profile-dropdown')).toBeInTheDocument();

      // Navigate across sidebar modules including Riders KYC & Settings Integrations
      fireEvent.click(screen.getByTestId('admin-nav-deliveries'));
      expect(screen.getByTestId('admin-deliveries-section')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-riders'));
      expect(screen.getByTestId('admin-riders-section')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Pending Verification \(/i }));
      expect(screen.getByText(/Verification queue clean/i)).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-customers'));
      expect(screen.getByTestId('admin-customers-section')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-service-areas'));
      expect(screen.getByTestId('admin-service-areas-section')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-finance'));
      expect(screen.getByTestId('admin-finance-section')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-pricing'));
      expect(screen.getByTestId('admin-pricing-section')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-analytics'));
      expect(screen.getByTestId('admin-analytics-section')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-support'));
      expect(screen.getByTestId('admin-support-section')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-staff'));
      expect(screen.getByTestId('admin-staff-section')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('admin-nav-settings'));
      expect(screen.getByTestId('admin-settings-section')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('settings-card-integrations'));
      expect(screen.getByText('Paystack')).toBeInTheDocument();
    });

    it('surfaces explicit retry alert banner instead of hiding 500 API errors', async () => {
      window.location.hash = '';
      localStorage.setItem('auth_token', 'mock-admin-jwt');
      localStorage.setItem('bayniks_user', JSON.stringify({ id: 'adm-1', role: 'admin', fullName: 'Admin' }));

      global.fetch = vi.fn(async () => ({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Internal Server Error' }),
      })) as any;

      render(<AdminCommandCenterPage />);

      await waitFor(() => {
        expect(screen.getByTestId('admin-api-error-banner')).toBeInTheDocument();
        expect(screen.getByText(/Internal Server Error/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Retry Connection/i })).toBeInTheDocument();
      });
    });
  });

  describe('5. Audit Bug Fixes Verification', () => {
    it('renders safe fallback instead of broken <img> for seed/PDF KYC documents and shows Assign Rider on searching_rider orders', () => {
      const { container } = render(
        <>
          <RiderProfileDrawer
            rider={{
              ...mockBikes[0]!,
              profileId: 'prof-1',
              vehicleType: 'bike',
              rating: 4.9,
              completedDeliveries: 20,
              walletBalanceKobo: 150000,
              isDebtLocked: false,
              ridersCardNumber: 'LAG-123',
              ridersCardDocumentUrl: 'https://cdn.bayniks.com/docs/lasr-kja-491.pdf',
              vehiclePhotoUrl: 'https://example.com/bike-spec.pdf',
              kycRejectionReason: null,
              createdAt: '2026-12-10T00:00:00.000Z',
            }}
            onClose={vi.fn()}
            onToggleStatus={vi.fn()}
            isActionPending={false}
          />
          <DeliveryDetailDrawer
            delivery={{
              id: 'ord-searching',
              trackingCode: 'LGS-359953',
              status: 'searching_rider',
              vehicleType: 'bike',
              paymentMethod: 'wallet',
              paymentStatus: 'paid',
              estimatedDistanceKm: 4.5,
              totalFareKobo: 180000,
              platformCommissionKobo: 36000,
              riderEarningKobo: 144000,
              customerId: 'cust-1',
              customerName: 'Akanbi Samuel',
              customerPhone: '+2348000000000',
              riderId: null,
              riderName: null,
              riderPhone: null,
              riderPlate: null,
              pickupAddress: 'Ikeja',
              pickupLandmark: 'Allen',
              dropoffAddress: 'Yaba',
              dropoffLandmark: 'Sabot',
              recipientName: 'Bola',
              recipientPhone: '+2348011111111',
              stopsCount: 1,
              cancelledBy: null,
              cancellationReason: null,
              createdAt: '2026-12-10T00:00:00.000Z',
              deliveredAt: null,
              disputes: [],
              incidents: [],
            }}
            onClose={vi.fn()}
            onOpenReassign={vi.fn()}
            onCancelOrder={vi.fn()}
            isActionPending={false}
          />
        </>
      );

      expect(container.querySelectorAll('img')).toHaveLength(0);
      expect(screen.getByTestId('rider-doc-seed-fallback')).toBeInTheDocument();
      expect(screen.getByTestId('rider-doc-pdf-card')).toBeInTheDocument();
      expect(screen.getByTestId('drawer-assign-rider-btn')).toHaveTextContent('Assign Available Rider');
    });

    it('supports Promotions CRUD in Pricing and reconciles Analytics & Staff views', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const baseSnap: any = {
        generatedAt: '2026-12-16T10:00:00.000Z',
        range: 'all',
        summary: {
          totalDeliveries: 5,
          activeDeliveries: 1,
          completedDeliveries: 4,
          cancelledDeliveries: 0,
          unassignedDeliveries: 1,
          availableRiders: 2,
          busyRiders: 1,
          offlineRiders: 0,
          totalRiders: 3,
          pendingKycCount: 0,
          mockLocationFlaggedCount: 0,
          totalCustomers: 3,
          openDisputesCount: 0,
          grossCollectionsKobo: 2990000,
          netPlatformRevenueKobo: 478500,
          pendingPaymentsKobo: 0,
          totalRefundsKobo: 3985000,
          riderPayoutsDueKobo: 0,
          totalPayoutsPaidKobo: 200000,
        },
        revenueTrend: [{ label: 'Mon', grossKobo: 2990000, netKobo: 478500, payoutKobo: 200000, count: 5 }],
        fleet: { onlineCount: 3, busyCount: 1, mockLocationFlaggedCount: 0, pendingKycCount: 0, bikes: [] },
        deliveries: [],
        riders: [],
        pendingKyc: [],
        customers: [],
        serviceAreas: [],
        finance: { transactions: [], payouts: [], refunds: [] },
        pricing: {
          defaultBaseFareKobo: 120000,
          perKmRateKobo: 15000,
          commissionPercent: 20,
          maxActiveOrdersPerRider: 3,
          weightSurcharges: [],
          promotions: [],
        },
        disputes: [],
        staff: [
          { id: '1', fullName: 'Admin One', email: 'a@bayniks.com', phone: '123', role: 'admin', isVerified: true, createdAt: '2026-12-01T00:00:00Z' },
        ],
        settings: {},
        integrations: [],
      };

      render(
        <>
          <AdminPricingSection snapshot={baseSnap} onSavePricingAndZones={onSave} isSaving={false} />
          <AdminAnalyticsSection snapshot={baseSnap} />
          <AdminStaffSection snapshot={baseSnap} subTab="overview" onChangeSubTab={vi.fn()} />
        </>
      );

      expect(screen.getByTestId('admin-promotions-section')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Promo Code'), { target: { value: 'LAGOS20' } });
      fireEvent.click(screen.getByTestId('add-promo-btn'));
      expect(screen.getByText('LAGOS20')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Save Pricing Rules/i }));
      await waitFor(() => {
        expect(onSave).toHaveBeenCalledTimes(1);
        expect(onSave.mock.calls[0]![0].promotions[0].code).toBe('LAGOS20');
      });

      expect(screen.getByTestId('cashflow-chart-legend')).toBeInTheDocument();
      expect(screen.getByText('Net Platform Commission')).toBeInTheDocument();
      expect(screen.getByText('16%')).toBeInTheDocument();
      expect(screen.getByText('84%')).toBeInTheDocument();
      expect(screen.getByTestId('staff-overview-panel')).toBeInTheDocument();
    });

    it('fixes Deliveries Payment column, pluralized policy copy, 0-dispute All Clear pill, and complete Settings fields', () => {
      const snap: any = {
        ...buildMockSnapshot(),
        summary: {
          ...buildMockSnapshot().summary,
          openDisputesCount: 0,
        },
        pricing: {
          ...buildMockSnapshot().pricing,
          maxActiveOrdersPerRider: 3,
        },
      };

      const { rerender } = render(
        <>
          <AdminOverviewSection
            snapshot={snap}
            dateRange="all"
            customFrom=""
            customTo=""
            onChangeDateRange={vi.fn()}
            onChangeCustomRange={vi.fn()}
            onRefresh={vi.fn()}
            isRefreshing={false}
            onNavigate={vi.fn()}
            onInspectDelivery={vi.fn()}
            onOpenReassign={vi.fn()}
            globalSearch=""
          />
          <AdminDeliveriesSection
            snapshot={snap}
            globalSearch=""
            onInspectDelivery={vi.fn()}
          />
          <AdminSettingsSection
            snapshot={snap}
            panel="general"
            onChangePanel={vi.fn()}
            onSaveSettings={vi.fn()}
            isSaving={false}
          />
        </>
      );

      expect(screen.getByText(/Max 3 active deliveries per rider\./i)).toBeInTheDocument();
      expect(screen.getByText('All Clear')).toBeInTheDocument();
      expect(screen.queryByText('Resolve Issue')).toBeNull();

      expect(screen.getByRole('columnheader', { name: 'Payment' })).toBeInTheDocument();
      expect(screen.getByText('paid')).toBeInTheDocument();

      // Settings General panel has Support Phone & Timezone
      expect(screen.getByLabelText('Support Phone')).toBeInTheDocument();
      expect(screen.getByLabelText('Timezone')).toBeInTheDocument();

      // Business panel has Settlement Currency & Payout Cadence <select>
      rerender(
        <AdminSettingsSection
          snapshot={snap}
          panel="business"
          onChangePanel={vi.fn()}
          onSaveSettings={vi.fn()}
          isSaving={false}
        />
      );
      expect(screen.getByLabelText('Settlement Currency')).toBeInTheDocument();
      expect(screen.getByLabelText('Payout Cadence').tagName).toBe('SELECT');

      // Operations panel has Max Active Deliveries & Require POD Photo
      rerender(
        <AdminSettingsSection
          snapshot={snap}
          panel="operations"
          onChangePanel={vi.fn()}
          onSaveSettings={vi.fn()}
          isSaving={false}
        />
      );
      expect(screen.getByLabelText('Max Active Deliveries per Rider')).toBeInTheDocument();
      expect(screen.getByLabelText('Require Proof-of-Delivery Photo')).toBeInTheDocument();

      // Notifications panel has Dispute Alerts toggle
      rerender(
        <AdminSettingsSection
          snapshot={snap}
          panel="notifications"
          onChangePanel={vi.fn()}
          onSaveSettings={vi.fn()}
          isSaving={false}
        />
      );
      expect(screen.getByLabelText(/Order Dispute & Incident Alerts/i)).toBeInTheDocument();

      // Security panel has Minimum Password Length input
      rerender(
        <AdminSettingsSection
          snapshot={snap}
          panel="security"
          onChangePanel={vi.fn()}
          onSaveSettings={vi.fn()}
          isSaving={false}
        />
      );
      expect(screen.getByLabelText('Minimum Password Length')).toBeInTheDocument();
    });

    it('defers empty Custom Range fetch, dismisses Profile menu on Search focus, shows cross-module Search Palette, and keeps BAYNIKS badge on Overview', async () => {
      window.location.hash = '';
      localStorage.setItem('auth_token', 'admin-jwt-123');
      localStorage.setItem(
        'bayniks_user',
        JSON.stringify({ id: 'adm-1', role: 'admin', fullName: 'Adaeze Admin' })
      );

      const fetchSpy = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/v1/admin/dashboard/snapshot')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(buildMockSnapshot()),
          });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
      });
      global.fetch = fetchSpy as any;

      render(<AdminCommandCenterPage />);

      await waitFor(() => {
        expect(screen.getByTestId('admin-overview-section')).toBeInTheDocument();
      });
      expect(document.title).toBe('BAYNIKS Admin — Command Center');

      const initialCalls = fetchSpy.mock.calls.length;
      fireEvent.change(screen.getByLabelText('Filter overview by date range'), {
        target: { value: 'custom' },
      });
      expect(screen.getByText('Select both dates')).toBeInTheDocument();
      // Must NOT fire empty range=custom API query before dates are set
      expect(fetchSpy.mock.calls.length).toBe(initialCalls);

      // Open Profile Menu, then focus Global Search -> Profile menu closes immediately
      fireEvent.click(screen.getByTestId('admin-profile-menu-btn'));
      expect(screen.getByTestId('admin-profile-dropdown')).toBeInTheDocument();

      const searchInput = screen.getByTestId('admin-global-search-input');
      fireEvent.focus(searchInput);
      expect(screen.queryByTestId('admin-profile-dropdown')).toBeNull();

      // Cross-module search dropdown matches delivery + customer for "Tunde"
      fireEvent.change(searchInput, { target: { value: 'Tunde' } });
      expect(screen.getByTestId('admin-global-search-results')).toBeInTheDocument();

      // Navigate to Deliveries, then click BAYNIKS brand icon -> returns to Overview (does not collapse sidebar)
      fireEvent.click(screen.getByTestId('admin-nav-deliveries'));
      expect(screen.getByTestId('admin-deliveries-section')).toBeInTheDocument();
      fireEvent.click(screen.getAllByTestId('admin-brand-home-btn')[0]!);
      expect(screen.getByTestId('admin-overview-section')).toBeInTheDocument();
    });
  });

  describe('6. Responsive Layout & Accessibility Fixes', () => {
    it('spreads stacked stationary markers, renders keyboard-accessible buttons, and closes telemetry on Escape', () => {
      const stackedBikes: FleetBikeTelemetryItem[] = Array.from({ length: 6 }, (_, i) => ({
        ...mockBikes[0]!,
        riderUserId: `stack-${i}`,
        fullName: `Stacked Rider ${i}`,
        plateNumber: `STK-00${i}-LG`,
        lat: 6.5244,
        lng: 3.3792,
        speed: 0,
      }));

      render(<GodsEyeFleetMap bikes={stackedBikes} />);

      const offsets = new Set<string>();
      stackedBikes.forEach((bike) => {
        const marker = screen.getByTestId(`godseye-bike-marker-${bike.plateNumber}`);
        expect(marker.tagName).toBe('BUTTON');
        expect(marker.getAttribute('aria-label')).toContain(bike.plateNumber);
        expect(marker.getAttribute('data-lnglat')).toBe('3.3792,6.5244');
        offsets.add(marker.getAttribute('data-spiderfy-offset') || '');
      });
      expect(offsets.size).toBe(6);

      fireEvent.click(screen.getByTestId('godseye-bike-marker-STK-002-LG'));
      const closeBtn = screen.getByTestId('radar-close-telemetry-btn');
      expect(closeBtn).toHaveAttribute('aria-label', 'Close bike telemetry');
      expect(screen.getByRole('region', { name: 'Selected bike telemetry' })).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('radar-close-telemetry-btn')).toBeNull();
    });

    it('gives OrderReassignModal dialog semantics, associated labels, radio cards, focus, and Escape-to-close', () => {
      const onClose = vi.fn();
      render(
        <OrderReassignModal
          orderId="order-123"
          trackingCode="LGS-847291"
          currentRiderId="rider-2"
          availableBikes={mockBikes}
          isOpen={true}
          onClose={onClose}
          onSuccess={vi.fn()}
        />
      );

      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog.contains(document.activeElement)).toBe(true);
      expect(screen.getByTestId('reassign-modal-close-btn')).toHaveAttribute(
        'aria-label',
        'Close reassignment modal'
      );

      const reasonInput = screen.getByLabelText('Incident / Reassignment Reason');
      expect(reasonInput).toHaveAttribute('id', 'reassign-reason-input');
      expect(reasonInput).toHaveAttribute('name', 'reassignmentReason');

      const radios = screen.getAllByRole('radio');
      expect(radios).toHaveLength(1);
      fireEvent.click(radios[0]!);
      expect(radios[0]).toBeChecked();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('gives Delivery, Rider, and Customer drawers dialog semantics, initial focus, and Escape-to-close', () => {
      const snap: any = buildMockSnapshot();
      const onCloseDelivery = vi.fn();
      const onCloseRider = vi.fn();
      const onCloseCustomer = vi.fn();

      const { unmount: unmountDelivery } = render(
        <DeliveryDetailDrawer
          delivery={snap.deliveries[0]}
          onClose={onCloseDelivery}
          onOpenReassign={vi.fn()}
          onCancelOrder={vi.fn()}
          isActionPending={false}
        />
      );
      let dialog = screen.getByRole('dialog', { name: /LGS-555555/ });
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog.contains(document.activeElement)).toBe(true);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onCloseDelivery).toHaveBeenCalledTimes(1);
      unmountDelivery();

      const { unmount: unmountRider } = render(
        <RiderProfileDrawer
          rider={snap.riders[0]}
          onClose={onCloseRider}
          onToggleStatus={vi.fn()}
          isActionPending={false}
        />
      );
      dialog = screen.getByRole('dialog', { name: /Tariq Danladi/ });
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog.contains(document.activeElement)).toBe(true);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onCloseRider).toHaveBeenCalledTimes(1);
      unmountRider();

      render(
        <CustomerDetailDrawer
          customer={snap.customers[0]}
          deliveries={snap.deliveries}
          onClose={onCloseCustomer}
        />
      );
      dialog = screen.getByRole('dialog', { name: /Tunde Bakare/ });
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog.contains(document.activeElement)).toBe(true);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onCloseCustomer).toHaveBeenCalledTimes(1);
    });

    it('names each Settings hub button and Pricing surge input distinctly', () => {
      const snap: any = buildMockSnapshot();
      const { unmount } = render(
        <AdminSettingsSection
          snapshot={snap}
          panel="overview"
          onChangePanel={vi.fn()}
          onSaveSettings={vi.fn()}
          isSaving={false}
        />
      );

      [
        'Review General \u2192',
        'Review Business Profile \u2192',
        'Review Operations \u2192',
        'Review Notifications \u2192',
        'Review Security \u2192',
        'Review Integrations \u2192',
      ].forEach((name) => {
        expect(screen.getByRole('button', { name })).toBeInTheDocument();
      });
      expect(screen.queryByText('Review area \u2192')).toBeNull();
      unmount();

      render(<AdminPricingSection snapshot={snap} onSavePricingAndZones={vi.fn()} isSaving={false} />);
      expect(
        screen.getByRole('spinbutton', { name: 'Surge Multiplier (Ikeja & Alausa)' })
      ).toHaveAttribute('name', 'surgeMultiplier-ikeja-alausa');
    });

    it('keeps Overview header controls on one row and truncates Deliveries ledger columns', () => {
      const snap: any = buildMockSnapshot();
      const overviewProps = {
        snapshot: snap,
        customFrom: '',
        customTo: '',
        onChangeDateRange: vi.fn(),
        onChangeCustomRange: vi.fn(),
        onRefresh: vi.fn(),
        isRefreshing: false,
        onNavigate: vi.fn(),
        onInspectDelivery: vi.fn(),
        onOpenReassign: vi.fn(),
        globalSearch: '',
      };

      const { rerender } = render(<AdminOverviewSection {...overviewProps} dateRange="all" />);
      expect(screen.getByTestId('overview-header-controls').className).toContain('flex-nowrap');
      rerender(<AdminOverviewSection {...overviewProps} dateRange="custom" />);
      expect(screen.getByTestId('overview-header-controls').className).toContain('flex-wrap');
      cleanup();

      render(<AdminDeliveriesSection snapshot={snap} globalSearch="" onInspectDelivery={vi.fn()} />);
      expect(screen.getByTestId('deliveries-ledger-table')).toBeInTheDocument();
      const routeCell = screen.getByTitle('Ikeja City Mall \u2192 Victoria Island');
      expect(routeCell.className).toContain('truncate');
    });
  });

  describe('7. Section 4 Full Feature Suite', () => {
    it('supports Deliveries sorting, pagination, Manual Order modal, and DeliveryDetailDrawer timeline/PIN/refund', async () => {
      const snap: any = {
        ...buildMockSnapshot(),
        deliveries: [
          ...buildMockSnapshot().deliveries.map((d: any) => ({
            ...d,
            deliveryPin: '4821',
            pickupPin: '1290',
            proofOfDeliveryPhotoUrl: 'https://cdn.example.com/pod.jpg',
          })),
        ],
      };

      const onOpenManualOrder = vi.fn();
      const onRefundOrder = vi.fn().mockResolvedValue(undefined);
      const onSubmitManual = vi.fn().mockResolvedValue(undefined);

      render(
        <>
          <AdminDeliveriesSection
            snapshot={snap}
            globalSearch=""
            onInspectDelivery={vi.fn()}
            onOpenManualOrder={onOpenManualOrder}
          />
          <DeliveryDetailDrawer
            delivery={snap.deliveries[0]}
            onClose={vi.fn()}
            onOpenReassign={vi.fn()}
            onCancelOrder={vi.fn()}
            onRefundOrder={onRefundOrder}
            isActionPending={false}
          />
        </>
      );

      expect(screen.getByTestId('deliveries-pagination')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('create-manual-order-btn'));
      expect(onOpenManualOrder).toHaveBeenCalledTimes(1);

      expect(screen.getByTestId('delivery-timeline')).toBeInTheDocument();
      expect(screen.getByText('4821')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('drawer-refund-order-btn'));
      fireEvent.click(screen.getByTestId('confirm-drawer-refund-btn'));
      await waitFor(() => expect(onRefundOrder).toHaveBeenCalledTimes(1));

      cleanup();
      render(
        <CreateManualOrderModal
          isOpen={true}
          riders={snap.riders}
          customers={snap.customers}
          defaultFareKobo={150000}
          isSaving={false}
          onClose={vi.fn()}
          onSubmit={onSubmitManual}
        />
      );
      fireEvent.change(screen.getByLabelText('Sender Name'), { target: { value: 'Phone Customer' } });
      fireEvent.change(screen.getByLabelText('Sender Phone'), { target: { value: '+2348011110000' } });
      fireEvent.change(screen.getByLabelText('Pickup Address'), { target: { value: 'Yaba' } });
      fireEvent.change(screen.getByLabelText('Pickup Landmark'), { target: { value: 'Tejuosho' } });
      fireEvent.change(screen.getByLabelText('Drop-off Address'), { target: { value: 'Ikoyi' } });
      fireEvent.change(screen.getByLabelText('Drop-off Landmark'), { target: { value: 'Awolowo Rd' } });
      fireEvent.change(screen.getByLabelText('Recipient Name'), { target: { value: 'Ade' } });
      fireEvent.change(screen.getByLabelText('Recipient Phone'), { target: { value: '+2348022220000' } });
      fireEvent.click(screen.getByTestId('submit-manual-order-btn'));
      await waitFor(() => expect(onSubmitManual).toHaveBeenCalledTimes(1));
    });

    it('supports Rider Force Offline, Debt Lock, Wallet Adjust, Add Rider modal, and Customer controls', async () => {
      const snap: any = buildMockSnapshot();
      const onForceOffline = vi.fn();
      const onToggleDebtLock = vi.fn();
      const onAdjustWallet = vi.fn().mockResolvedValue(undefined);
      const onUpdateCustomerStatus = vi.fn().mockResolvedValue(undefined);
      const onSubmitRider = vi.fn().mockResolvedValue(undefined);

      render(
        <>
          <RiderProfileDrawer
            rider={{ ...snap.riders[0], isDebtLocked: true }}
            deliveries={snap.deliveries}
            transactions={snap.finance.transactions}
            onClose={vi.fn()}
            onToggleStatus={vi.fn()}
            onForceOffline={onForceOffline}
            onToggleDebtLock={onToggleDebtLock}
            onAdjustWallet={onAdjustWallet}
            isActionPending={false}
          />
          <AdminCustomersSection snapshot={snap} globalSearch="" onInspectCustomer={vi.fn()} />
        </>
      );

      fireEvent.click(screen.getByTestId('rider-force-offline-btn'));
      expect(onForceOffline).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByTestId('rider-debt-lock-btn'));
      expect(onToggleDebtLock).toHaveBeenCalledWith(expect.any(Object), false);

      fireEvent.change(screen.getByLabelText('Rider wallet adjustment reason'), {
        target: { value: 'Weekly bonus' },
      });
      fireEvent.click(screen.getByTestId('rider-wallet-adjust-submit'));
      await waitFor(() => expect(onAdjustWallet).toHaveBeenCalledTimes(1));

      expect(screen.getByTestId('customers-filter-vendor')).toBeInTheDocument();
      expect(screen.getByTestId('customers-filter-suspended')).toBeInTheDocument();

      cleanup();
      render(
        <>
          <CustomerDetailDrawer
            customer={snap.customers[0]}
            deliveries={snap.deliveries}
            onClose={vi.fn()}
            onUpdateStatus={onUpdateCustomerStatus}
            onAdjustWallet={onAdjustWallet}
          />
          <OnboardRiderModal
            isOpen={true}
            isSaving={false}
            onClose={vi.fn()}
            onSubmit={onSubmitRider}
          />
        </>
      );
      fireEvent.click(screen.getByTestId('customer-suspend-toggle-btn'));
      await waitFor(() => expect(onUpdateCustomerStatus).toHaveBeenCalledWith('cust-1', { isSuspended: true }));
    });

    it('supports Service Zone Edit/Delete + Map, Finance Payouts/Receipts, Analytics SLA, Support Notes, and Staff Audit Logs', async () => {
      const snap: any = {
        ...buildMockSnapshot(),
        finance: {
          transactions: buildMockSnapshot().finance.transactions,
          payouts: [
            {
              id: 'p-1',
              payoutId: 'PAY-ADM-101',
              riderUserId: 'rider-1',
              riderName: 'Tariq Danladi',
              riderPhone: '+2348011112222',
              bankName: 'GTBank',
              accountNumber: '0123456789',
              amountKobo: 150000,
              status: 'processing',
              paystackTransferReference: 'TRF-101',
              failureReason: null,
              createdAt: '2026-12-16T10:00:00.000Z',
            },
          ],
          refunds: [],
        },
        analytics: {
          sla: { avgDeliveryMinutes: 28, medianDeliveryMinutes: 25, completionRatePct: 92, onTimeRatePct: 95 },
          topCorridors: [{ corridor: 'Ikeja → Victoria Island', ordersCount: 4, revenueKobo: 1000000 }],
          riderLeaderboard: [
            {
              riderUserId: 'rider-1',
              fullName: 'Tariq Danladi',
              plateNumber: 'KJA-101-AD',
              completedDeliveries: 54,
              rating: 4.9,
              earningsKobo: 800000,
            },
          ],
          cancellationBreakdown: [{ reason: 'Customer unreachable', cancelledBy: 'admin', count: 1 }],
        },
        auditLogs: [
          {
            id: 'log-1',
            actorName: 'Adaeze Admin',
            actorRole: 'admin',
            action: 'manual_order_created',
            targetType: 'order',
            targetId: 'ord-1',
            summary: 'Created manual dispatch LGS-555555',
            createdAt: '2026-12-16T10:00:00.000Z',
          },
        ],
      };

      const onSaveZones = vi.fn().mockResolvedValue(undefined);
      render(
        <>
          <AdminServiceAreasSection snapshot={snap} onSaveServiceAreas={onSaveZones} isSaving={false} />
          <AdminFinanceSection
            snapshot={snap}
            subTab="payouts"
            onChangeSubTab={vi.fn()}
            onUpdatePayoutStatus={vi.fn().mockResolvedValue(undefined)}
            onInitiatePayout={vi.fn().mockResolvedValue(undefined)}
            isSaving={false}
          />
          <AdminAnalyticsSection snapshot={snap} onChangeDateRange={vi.fn()} />
          <AdminSupportSection
            snapshot={snap}
            subTab="overview"
            onChangeSubTab={vi.fn()}
            onResolveDispute={vi.fn().mockResolvedValue(undefined)}
            onCreateTicket={vi.fn().mockResolvedValue(undefined)}
            onAddCaseNote={vi.fn().mockResolvedValue(undefined)}
            isSaving={false}
          />
          <AdminStaffSection
            snapshot={snap}
            subTab="audit-logs"
            onChangeSubTab={vi.fn()}
            onInviteStaff={vi.fn().mockResolvedValue(undefined)}
            onUpdateStaff={vi.fn().mockResolvedValue(undefined)}
          />
        </>
      );

      expect(screen.getByTestId('service-areas-coverage-map')).toBeInTheDocument();
      expect(screen.getByTestId('edit-zone-ikeja-alausa')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('delete-zone-ikeja-alausa'));
      await waitFor(() => expect(onSaveZones).toHaveBeenCalledWith([]));

      expect(screen.getByTestId('open-initiate-payout-btn')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('payout-receipt-btn-PAY-ADM-101'));
      expect(screen.getByTestId('payout-receipt-modal')).toBeInTheDocument();

      expect(screen.getByTestId('analytics-sla-grid')).toBeInTheDocument();
      expect(screen.getByTestId('analytics-top-corridors')).toBeInTheDocument();
      expect(screen.getByTestId('analytics-rider-leaderboard')).toBeInTheDocument();
      expect(screen.getByTestId('analytics-cancellation-breakdown')).toBeInTheDocument();

      expect(screen.getByTestId('open-log-ticket-btn')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('case-notes-btn-dsp-1'));
      expect(screen.getByTestId('support-case-detail-modal')).toBeInTheDocument();

      expect(screen.getByTestId('staff-audit-logs-panel')).toBeInTheDocument();
      expect(screen.getByText('Created manual dispatch LGS-555555')).toBeInTheDocument();
    });

    it('isolates admin auth storage from customer login and supports 7-document KYC review modal', () => {
      saveStoredAdminAuth('admin-jwt-123', { id: 'adm-1', role: 'admin', fullName: 'Super Admin' }, 'adm-ref');
      saveStoredAuth('cust-jwt-999', { id: 'cust-1', role: 'customer', fullName: 'Customer' }, 'cust-ref');

      const adminAuth = getStoredAdminAuth();
      expect(adminAuth.token).toBe('admin-jwt-123');
      expect(adminAuth.user?.role).toBe('admin');

      clearStoredAdminAuth();
      expect(localStorage.getItem('auth_token')).toBe('cust-jwt-999');

      render(
        <KycApprovalQueue
          applicants={[
            {
              id: 'prof-kyc-1',
              riderUserId: 'usr-kyc-1',
              fullName: 'Emeka Rider',
              phone: '+2348012345678',
              email: 'emeka@bayniks.com',
              plateNumber: 'KJA-888-KY',
              ridersCardNumber: 'LASR-888',
              ridersCardDocumentUrl: 'https://api.bayniks.test/uploads/file/card.jpg',
              vehiclePhotoUrl: 'https://api.bayniks.test/uploads/file/bike.jpg',
              kycDocuments: {
                nin: '12345678901',
                ninDocumentUrl: 'https://api.bayniks.test/uploads/file/nin.jpg',
                profilePhotoUrl: 'https://api.bayniks.test/uploads/file/selfie.jpg',
                insuranceDocumentUrl: 'https://api.bayniks.test/uploads/file/ins.jpg',
                lasdriDocumentUrl: 'https://api.bayniks.test/uploads/file/lasdri.jpg',
                hackneyPermitUrl: 'https://api.bayniks.test/uploads/file/hackney.jpg',
                residentialAddress: '10 Allen Ave, Ikeja',
              },
              kycStatus: 'pending_review',
              createdAt: '2026-12-17T10:00:00.000Z',
            },
          ]}
          onReviewSuccess={vi.fn()}
        />
      );

      const reviewBtn = screen.getByTestId('kyc-review-docs-btn-prof-kyc-1');
      expect(reviewBtn).toHaveTextContent('Review Docs (7)');
      fireEvent.click(reviewBtn);

      const modal = screen.getByTestId('kyc-document-review-modal');
      expect(modal).toBeInTheDocument();
      expect(modal).toHaveTextContent('12345678901');
      expect(modal).toHaveTextContent('10 Allen Ave, Ikeja');
      expect(screen.getByTestId('kyc-modal-approve-btn')).toBeInTheDocument();
    });
  });
});

