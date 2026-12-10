import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TrackingPage from '../app/track/[trackingCode]/page';
import { MobileDeliveriesView } from '../components/MobileRidesView';
import { ActiveDeliveriesView } from '../components/ActiveDeliveriesView';
import { CustomerDashboard } from '../components/CustomerDashboard';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { ThemeProvider } from '../components/ThemeProvider';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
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

function buildTrackingPayload(status: string, extra: Record<string, any> = {}) {
  return {
    orderId: 'ord-cancel-1',
    trackingCode: 'LGS-CANCEL1',
    status,
    vehicleType: 'bike',
    paymentMethod: 'wallet',
    totalFareKobo: 290000,
    estimatedDistanceKm: 5.2,
    pickup: {
      address: 'Adepele Street, Ikeja, Lagos',
      landmark: 'Computer Village',
      location: { lat: 6.5933, lng: 3.3421 },
    },
    stops: [
      {
        sequenceNumber: 1,
        recipientName: 'Yinka Ade',
        dropoffAddress: 'Onigbongbo, Ikeja, Lagos',
        dropoffLandmark: 'Maryland Mall',
        dropoffLocation: { lat: 6.578, lng: 3.368 },
        packageDescription: 'Important parcel',
        status: status === 'delivered' ? 'delivered' : 'pending',
      },
    ],
    nearbyBikes: [
      { id: 'bike-1', lat: 6.594, lng: 3.343, distanceKm: 0.5, vehicleType: 'bike' },
    ],
    ...extra,
  };
}

describe('Customer Cancel Delivery Feature', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('auth_token', 'jwt-customer-cancel-test');
    localStorage.setItem(
      'bayniks_user',
      JSON.stringify({ id: 'usr-1', fullName: 'Test Customer', role: 'customer' })
    );
    mockPush.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. TrackingPage cancels a searching_rider delivery and displays refund notice', async () => {
    let capturedCancelRequest: { url: string; auth?: string; body?: any } | null = null;

    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/track/LGS-CANCEL1')) {
        return new Response(JSON.stringify(buildTrackingPayload('searching_rider')), {
          status: 200,
        });
      }
      if (url.includes('/api/v1/orders/LGS-CANCEL1/cancel') && init?.method === 'POST') {
        const headers = new Headers(init.headers);
        capturedCancelRequest = {
          url,
          auth: headers.get('Authorization') || undefined,
          body: JSON.parse(String(init.body || '{}')),
        };
        return new Response(
          JSON.stringify({
            ok: true,
            alreadyCancelled: false,
            order: {
              _id: 'ord-cancel-1',
              trackingCode: 'LGS-CANCEL1',
              status: 'cancelled',
              paymentStatus: 'refunded',
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as any;

    render(
      <ThemeProvider>
        <TrackingPage params={{ trackingCode: 'LGS-CANCEL1' }} />
      </ThemeProvider>
    );

    const cancelTrigger = await screen.findByTestId('track-cancel-delivery-btn');
    fireEvent.click(cancelTrigger);

    expect(screen.getByTestId('cancel-delivery-modal')).toBeDefined();

    const reasonInput = screen.getByTestId('cancel-reason-input');
    fireEvent.change(reasonInput, { target: { value: 'Sending later tomorrow' } });

    fireEvent.click(screen.getByTestId('confirm-cancel-delivery-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('track-cancel-confirmation')).toBeDefined();
    });

    expect(screen.getByTestId('track-cancel-confirmation').textContent).toContain(
      'Escrow has been refunded to your Bayniks Wallet'
    );
    expect(screen.queryByTestId('track-cancel-delivery-btn')).toBeNull();
    expect(capturedCancelRequest).toEqual({
      url: '/api/v1/orders/LGS-CANCEL1/cancel',
      auth: 'Bearer jwt-customer-cancel-test',
      body: { reason: 'Sending later tomorrow' },
    });
  });

  it('2. TrackingPage hides cancel button for in_transit and delivered orders', async () => {
    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify(
          buildTrackingPayload('in_transit', {
            assignedRider: {
              fullName: 'Tariq Danladi',
              phone: '+2348031112233',
              vehicleType: 'bike',
              plateNumber: 'LND-4912',
              rating: 4.9,
            },
          })
        ),
        { status: 200 }
      )
    ) as any;

    const { unmount } = render(
      <ThemeProvider>
        <TrackingPage params={{ trackingCode: 'LGS-CANCEL1' }} />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Tariq Danladi')).toBeDefined();
    });
    expect(screen.queryByTestId('track-cancel-delivery-btn')).toBeNull();
    unmount();

    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify(buildTrackingPayload('delivered')), { status: 200 })
    ) as any;

    render(
      <ThemeProvider>
        <TrackingPage params={{ trackingCode: 'LGS-CANCEL1' }} />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Delivered')).toBeDefined();
    });
    expect(screen.queryByTestId('track-cancel-delivery-btn')).toBeNull();
  });

  it('3. TrackingPage surfaces backend rejection cleanly when cancel fails', async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/track/LGS-CANCEL1')) {
        return new Response(JSON.stringify(buildTrackingPayload('rider_assigned')), {
          status: 200,
        });
      }
      if (url.includes('/cancel') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            error:
              'Order is already in transit and cannot be cancelled by sender without courier/admin confirmation',
            code: 'CANNOT_CANCEL_IN_TRANSIT',
          }),
          { status: 409 }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as any;

    render(
      <ThemeProvider>
        <TrackingPage params={{ trackingCode: 'LGS-CANCEL1' }} />
      </ThemeProvider>
    );

    const cancelTrigger = await screen.findByTestId('track-cancel-delivery-btn');
    fireEvent.click(cancelTrigger);
    fireEvent.click(screen.getByTestId('confirm-cancel-delivery-btn'));

    const errBanner = await screen.findByTestId('cancel-delivery-error');
    expect(errBanner.textContent).toContain('Order is already in transit');
    expect(screen.queryByTestId('track-cancel-confirmation')).toBeNull();
  });

  it('4. MobileDeliveriesView Upcoming tab cancels an active ride and moves it to Past', async () => {
    const cancelSpy = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            order: { trackingCode: 'LGS-MOB-1', status: 'cancelled', paymentStatus: 'unpaid' },
          }),
          { status: 200 }
        )
    );
    global.fetch = cancelSpy as any;

    render(
      <MobileDeliveriesView
        initialSubTab="upcoming"
        upcomingRides={[
          {
            id: 'ord-mob-1',
            trackingCode: 'LGS-MOB-1',
            destination: 'Admiralty Way, Lekki Phase 1',
            dateLabel: 'LGS-MOB-1 • searching rider',
            fareFormatted: '₦3,200.00',
            status: 'SCHEDULED',
            rawStatus: 'searching_rider',
            paymentMethod: 'pay_on_pickup',
          },
        ]}
      />
    );

    expect(screen.getByText('Admiralty Way, Lekki Phase 1')).toBeDefined();
    fireEvent.click(screen.getByTestId('mobile-cancel-ride-LGS-MOB-1'));
    fireEvent.click(screen.getByTestId('confirm-cancel-delivery-btn'));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(screen.queryByTestId('mobile-cancel-ride-LGS-MOB-1')).toBeNull();
    });

    // Switch to Past tab and confirm cancelled entry appears
    fireEvent.click(screen.getByRole('button', { name: 'Past' }));
    expect(screen.getByText('Admiralty Way, Lekki Phase 1')).toBeDefined();
    expect(screen.getByText('LGS-MOB-1 • cancelled')).toBeDefined();
  });

  it('5. ActiveDeliveriesView shows Cancel only on pre-transit orders and removes card on confirm', async () => {
    const cancelSpy = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            order: {
              trackingCode: 'BYN-LGS-482019',
              status: 'cancelled',
              paymentStatus: 'refunded',
            },
          }),
          { status: 200 }
        )
    );

    // Note: ActiveDeliveriesView enables mock data mode when fetch is not mocked;
    // when fetch is mocked, we provide my-orders payload with one in_transit and one awaiting_pickup order.
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/my-orders')) {
        return new Response(
          JSON.stringify({
            orders: [
              {
                _id: 'ord-a-1',
                trackingCode: 'BYN-INTRANSIT-1',
                status: 'in_transit',
                vehicleType: 'bike',
                paymentMethod: 'wallet',
                estimatedDistanceKm: 5,
                pickup: {
                  address: 'Yaba Hub',
                  landmark: 'Ozone',
                  location: { lat: 6.5, lng: 3.38 },
                },
                stops: [
                  {
                    recipientName: 'Mike',
                    dropoffAddress: 'VI Towers',
                    dropoffLandmark: 'Zenith',
                    packageDescription: 'Docs',
                  },
                ],
                assignedRider: {
                  fullName: 'Tariq Danladi',
                  plateNumber: 'LND-4912',
                  vehicleType: 'bike',
                  rating: 4.95,
                  phone: '+2348031112233',
                },
              },
              {
                _id: 'ord-a-2',
                trackingCode: 'BYN-LGS-482019',
                status: 'arrived_pickup',
                vehicleType: 'bike',
                paymentMethod: 'wallet',
                estimatedDistanceKm: 8,
                pickup: {
                  address: 'Computer Village, Ikeja',
                  landmark: 'Slot',
                  location: { lat: 6.59, lng: 3.34 },
                },
                stops: [
                  {
                    recipientName: 'Diego',
                    dropoffAddress: 'Lekki Phase 1',
                    dropoffLandmark: 'Tastee',
                    packageDescription: 'Gift',
                  },
                ],
                assignedRider: {
                  fullName: 'Babatunde Adeleke',
                  plateNumber: 'IKJ-8201',
                  vehicleType: 'bike',
                  rating: 4.9,
                  phone: '+2348029988776',
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v1/orders/BYN-LGS-482019/cancel') && init?.method === 'POST') {
        return cancelSpy();
      }
      return new Response(JSON.stringify({ orders: [] }), { status: 200 });
    }) as any;

    render(
      <ThemeProvider>
        <ActiveDeliveriesView />
      </ThemeProvider>
    );

    const cancelPreTransitBtn = await screen.findByTestId('active-cancel-btn-BYN-LGS-482019');
    expect(cancelPreTransitBtn).toBeDefined();
    expect(screen.queryByTestId('active-cancel-btn-BYN-INTRANSIT-1')).toBeNull();

    fireEvent.click(cancelPreTransitBtn);
    fireEvent.click(screen.getByTestId('confirm-cancel-delivery-btn'));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('6. CustomerDashboard shows Cancel only on pre-transit orders and removes cancelled card', async () => {
    const cancelSpy = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            order: {
              trackingCode: 'BYN-LGS-482019',
              status: 'cancelled',
              paymentStatus: 'refunded',
            },
          }),
          { status: 200 }
        )
    );

    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/my-orders')) {
        return new Response(
          JSON.stringify({
            orders: [
              {
                _id: 'ord-d-1',
                trackingCode: 'BYN-INTRANSIT-D1',
                status: 'in_transit',
                vehicleType: 'bike',
                paymentMethod: 'wallet',
                totalFareKobo: 300000,
                pickup: { address: 'Yaba', landmark: 'Ozone', contactName: 'Sarah' },
                stops: [
                  {
                    recipientName: 'Mike',
                    recipientPhone: '+2348011112222',
                    dropoffAddress: 'VI',
                    dropoffLandmark: 'Zenith',
                    packageDescription: 'Docs',
                    deliveryPin: '1234',
                  },
                ],
              },
              {
                _id: 'ord-d-2',
                trackingCode: 'BYN-LGS-482019',
                status: 'searching_rider',
                vehicleType: 'bike',
                paymentMethod: 'wallet',
                totalFareKobo: 290000,
                pickup: { address: 'Ikeja', landmark: 'Slot', contactName: 'Albert' },
                stops: [
                  {
                    recipientName: 'Diego',
                    recipientPhone: '+2348022223333',
                    dropoffAddress: 'Lekki',
                    dropoffLandmark: 'Tastee',
                    packageDescription: 'Gift',
                    deliveryPin: '9104',
                  },
                ],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v1/orders/BYN-LGS-482019/cancel') && init?.method === 'POST') {
        return cancelSpy();
      }
      if (url.includes('/api/v1/wallet/me')) {
        return new Response(JSON.stringify({ balanceKobo: 1500000 }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as any;

    render(
      <ThemeProvider>
        <CustomerDashboard onNewDeliveryClick={vi.fn()} />
      </ThemeProvider>
    );

    const cancelBtn = await screen.findByTestId('dashboard-cancel-btn-BYN-LGS-482019');
    expect(cancelBtn).toBeDefined();
    expect(screen.queryByTestId('dashboard-cancel-btn-BYN-INTRANSIT-D1')).toBeNull();

    fireEvent.click(cancelBtn);
    fireEvent.click(screen.getByTestId('confirm-cancel-delivery-btn'));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(screen.queryByTestId('dashboard-cancel-btn-BYN-LGS-482019')).toBeNull();
    });
  });

  it('7. MobileCustomerHome displays active order bar with Cancel button and cancels pre-transit order', async () => {
    const cancelSpy = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            order: {
              trackingCode: 'LGS-HOME1',
              status: 'cancelled',
              paymentStatus: 'paid',
            },
          }),
          { status: 200 }
        )
    );

    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/my-orders')) {
        return new Response(
          JSON.stringify({
            orders: [
              {
                _id: 'ord-h-1',
                trackingCode: 'LGS-HOME1',
                status: 'searching_rider',
                paymentMethod: 'wallet',
                pickup: { address: 'Adepele Street, Ikeja' },
                stops: [{ dropoffAddress: 'Onigbongbo, Ikeja' }],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v1/orders/LGS-HOME1/cancel') && init?.method === 'POST') {
        return cancelSpy();
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as any;

    render(<MobileCustomerHome />);

    const activeCard = await screen.findByTestId('mobile-home-active-order-card');
    expect(activeCard).toBeDefined();
    const cancelBtn = screen.getByTestId('mobile-home-cancel-btn-LGS-HOME1');
    fireEvent.click(cancelBtn);
    fireEvent.click(screen.getByTestId('confirm-cancel-delivery-btn'));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(screen.queryByTestId('mobile-home-active-order-card')).toBeNull();
    });
  });
});

