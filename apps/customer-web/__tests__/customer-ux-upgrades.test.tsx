import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import TrackingPage from '../app/track/[trackingCode]/page';
import { BookingForm } from '../components/BookingForm';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { MobileDeliveriesView } from '../components/MobileRidesView';
import { PaymentSuccessView } from '../components/PaymentSuccessView';
import { ThemeProvider } from '../components/ThemeProvider';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockPush,
  }),
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    return function MockDynamicMap() {
      return <div data-testid="mock-live-tracking-map" />;
    };
  },
}));

vi.mock('../components/MobileCustomerMap', () => ({
  MobileCustomerMap: () => <div data-testid="mock-mobile-customer-map" />,
}));

vi.mock('socket.io-client', () => ({
  io: () => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

describe('Customer UX Upgrades: Always-Visible Ride Details, Persistent PIN, Paystack-Only & Simple Confirmation', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('auth_token', 'jwt-sender-ux-test');
    localStorage.setItem(
      'bayniks_user',
      JSON.stringify({ id: 'usr-ux-1', fullName: 'Samuel', role: 'customer' })
    );
    mockPush.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. TrackingPage always shows ride details without clicking any toggle and displays Receiver Delivery PIN to signed-in sender', async () => {
    let sentAuthHeader: string | null = null;
    global.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentAuthHeader = new Headers(init?.headers).get('Authorization');
      return new Response(
        JSON.stringify({
          orderId: 'ord-ux-1',
          trackingCode: 'LGS-UX0001',
          status: 'in_transit',
          vehicleType: 'bike',
          paymentMethod: 'card_bank',
          totalFareKobo: 220000,
          estimatedDistanceKm: 4.6,
          receiverDeliveryPin: '4426',
          pickup: {
            address: 'Adepele Street, Ikeja',
            landmark: 'Computer Village',
            location: { lat: 6.5956, lng: 3.3397 },
            contactName: 'Samuel',
          },
          stops: [
            {
              sequenceNumber: 1,
              recipientName: 'John',
              dropoffAddress: 'Shoprite Ikeja City Mall',
              dropoffLandmark: 'Obafemi Awolowo Way',
              dropoffLocation: { lat: 6.6198, lng: 3.3587 },
              packageDescription: 'Box',
              status: 'en_route',
              deliveryPin: '4426',
            },
          ],
          nearbyBikes: [],
        }),
        { status: 200 }
      );
    }) as any;

    render(
      <ThemeProvider>
        <TrackingPage params={{ trackingCode: 'LGS-UX0001' }} />
      </ThemeProvider>
    );

    const detailsCard = await screen.findByTestId('always-visible-ride-details');
    expect(detailsCard.textContent).toContain('Adepele Street, Ikeja');
    expect(detailsCard.textContent).toContain('Shoprite Ikeja City Mall');
    expect(screen.queryByRole('button', { name: /Route details/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Hide details/i })).toBeNull();

    const pinCard = screen.getByTestId('track-delivery-pin-card');
    expect(pinCard.textContent).toContain('4426');
    expect(sentAuthHeader).toBe('Bearer jwt-sender-ux-test');
  });

  it('2. BookingForm removes non-Paystack payment options and shows Paystack-only checkout', () => {
    render(<BookingForm onRouteUpdated={vi.fn()} />);

    const summary = screen.getByTestId('mobile-payment-fare-summary');
    expect(summary).toBeDefined();
    expect(summary.textContent).toContain('Paystack');
    expect(screen.queryByTestId('paystack-only-badge-desktop')).toBeNull();
    expect(screen.queryByText(/Pay on Pickup/i)).toBeNull();
    expect(screen.queryByText(/Escrow Wallet/i)).toBeNull();
    expect(screen.queryByText(/Pay on Delivery/i)).toBeNull();
  });

  it('3. MobileCustomerHome and MobileDeliveriesView expose persistent Delivery PIN for active orders', async () => {
    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          orders: [
            {
              _id: 'ord-pin-1',
              trackingCode: 'LGS-PIN101',
              status: 'searching_rider',
              paymentMethod: 'card_bank',
              totalFareKobo: 300000,
              pickup: { address: 'Adepele Street' },
              stops: [{ dropoffAddress: 'Lekki Phase 1', deliveryPin: '7741' }],
            },
          ],
        }),
        { status: 200 }
      )
    ) as any;

    const { unmount } = render(<MobileCustomerHome />);
    const homePinBadge = await screen.findByTestId('mobile-home-delivery-pin');
    expect(homePinBadge.textContent).toContain('7741');
    unmount();

    render(
      <MobileDeliveriesView
        initialSubTab="upcoming"
        upcomingRides={[
          {
            id: 'ord-pin-1',
            trackingCode: 'LGS-PIN101',
            destination: 'Lekki Phase 1',
            dateLabel: 'LGS-PIN101 • searching rider',
            fareFormatted: '₦3,000.00',
            status: 'SCHEDULED',
            rawStatus: 'searching_rider',
            deliveryPin: '7741',
          },
        ]}
      />
    );

    const ridePin = screen.getByTestId('mobile-ride-pin-LGS-PIN101');
    expect(ridePin.textContent).toContain('7741');
  });

  it('4. PaymentSuccessView uses clean Black + Orange minimal design with zero emerald/green styling', () => {
    const { container } = render(
      <ThemeProvider>
        <PaymentSuccessView />
      </ThemeProvider>
    );

    expect(screen.getByText('Payment Confirmed!')).toBeDefined();
    expect(screen.getByTestId('payment-success-pin-card')).toBeDefined();
    expect(screen.getByRole('button', { name: /Track Delivery/i })).toBeDefined();
    expect(container.innerHTML).not.toContain('emerald-');
    expect(container.innerHTML).not.toContain('bg-green-');
  });
});

