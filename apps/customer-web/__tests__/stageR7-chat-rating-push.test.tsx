import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CourierChatView } from '../components/CourierChatView';
import { SupportDeskView } from '../components/SupportDeskView';
import { NotificationsCenterView } from '../components/NotificationsCenterView';
import TrackingPage from '../app/track/[trackingCode]/page';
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

vi.mock('socket.io-client', () => ({
  io: () => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

describe('Stage R7: Real-Time Chat, Disputes, Ratings & Web Push', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('auth_token', 'jwt-r7-customer');
    localStorage.setItem('bayniks_user', JSON.stringify({ fullName: 'Adaeze Customer' }));
    mockPush.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. CourierChatView loads live API thread and posts real message without simulated mock reply', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/track/BYN-R7CHAT')) {
        return new Response(
          JSON.stringify({
            orderId: 'ord-r7-1',
            trackingCode: 'BYN-R7CHAT',
            status: 'in_transit',
            pickup: { address: 'Yaba', landmark: 'Ozone', pickupPin: '4829' },
            stops: [{ sequenceNumber: 1, dropoffAddress: 'VI', status: 'en_route' }],
            assignedRider: {
              fullName: 'Tunde Balogun',
              phone: '+2348055511122',
              plateNumber: 'LAG-R7X',
              vehicleType: 'bike',
              rating: 4.9,
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes('/messages') && (!init || !init.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            messages: [
              {
                _id: 'msg-live-1',
                senderRole: 'rider',
                senderName: 'Tunde Balogun',
                text: 'En route via Third Mainland Bridge now.',
                createdAt: new Date().toISOString(),
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/messages') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        return new Response(
          JSON.stringify({
            chatMessage: {
              _id: 'msg-live-2',
              senderRole: 'customer',
              senderName: body.senderName,
              text: body.text,
              createdAt: new Date().toISOString(),
            },
          }),
          { status: 201 }
        );
      }
      return new Response(JSON.stringify({ orders: [] }), { status: 200 });
    });

    global.fetch = fetchMock as any;

    render(
      <ThemeProvider>
        <CourierChatView orderId="BYN-R7CHAT" />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('En route via Third Mainland Bridge now.')).toBeDefined();
    });

    const input = screen.getByPlaceholderText(/Message Tunde Balogun/i);
    fireEvent.change(input, { target: { value: 'Call me when you reach gate 2' } });
    fireEvent.click(screen.getByRole('button', { name: /Send message/i }));

    await waitFor(() => {
      expect(screen.getByText('Call me when you reach gate 2')).toBeDefined();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/orders/ord-r7-1/messages'),
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('2. SupportDeskView submits real dispute ticket to POST /api/v1/orders/:id/disputes', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/ord-sup-9/disputes') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ ticketId: 'DIS-991122', status: 'open' }),
          { status: 201 }
        );
      }
      return new Response(JSON.stringify({ orders: [] }), { status: 200 });
    });

    global.fetch = fetchMock as any;

    render(
      <ThemeProvider>
        <SupportDeskView orderId="ord-sup-9" activeWaybill="BYN-SUP-9" />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByTestId('open-dispute-modal-btn'));
    expect(screen.getByTestId('support-dispute-modal')).toBeDefined();

    fireEvent.change(screen.getByTestId('dispute-details-input'), {
      target: { value: 'Rider has not updated checkpoint for 25 minutes.' },
    });
    fireEvent.click(screen.getByTestId('submit-dispute-btn'));

    await waitFor(() => {
      expect(screen.getAllByText(/DIS-991122/i).length).toBeGreaterThan(0);
    });
  });

  it('3. TrackingPage submits post-delivery Rate Rider and Dispute tickets', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/track/BNX-R7DELIV')) {
        return new Response(
          JSON.stringify({
            orderId: 'ord-track-r7',
            trackingCode: 'BNX-R7DELIV',
            status: 'delivered',
            totalFareKobo: 200000,
            pickup: { address: 'Ikeja', landmark: 'Allen', location: { lat: 6.6, lng: 3.35 } },
            stops: [
              {
                sequenceNumber: 1,
                recipientName: 'Seyi',
                dropoffAddress: 'Lekki',
                dropoffLandmark: 'Phase 1',
                dropoffLocation: { lat: 6.44, lng: 3.47 },
                packageDescription: 'Box',
                status: 'delivered',
              },
            ],
            assignedRider: {
              fullName: 'Emeka Rider',
              phone: '+2348066677788',
              vehicleType: 'bike',
              plateNumber: 'LAG-R77',
              rating: 4.8,
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes('/rate-rider') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            riderRating: { rating: 4, comment: 'Polite courier', ratedAt: new Date().toISOString() },
            updatedRiderRating: 4.7,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/disputes') && init?.method === 'POST') {
        return new Response(JSON.stringify({ ticketId: 'DIS-554433', status: 'open' }), {
          status: 201,
        });
      }
      return new Response('{}', { status: 200 });
    });
    global.fetch = fetchMock as any;

    render(<TrackingPage params={{ trackingCode: 'BNX-R7DELIV' }} />);

    await waitFor(() => {
      expect(screen.getByTestId('rate-rider-trigger-btn')).toBeDefined();
    });

    fireEvent.click(screen.getByTestId('rate-rider-trigger-btn'));
    expect(screen.getByTestId('rate-rider-modal')).toBeDefined();
    fireEvent.click(screen.getByTestId('rate-star-4'));
    fireEvent.change(screen.getByTestId('rate-rider-comment-input'), {
      target: { value: 'Polite courier' },
    });
    fireEvent.click(screen.getByTestId('submit-rider-rating-btn'));

    await waitFor(() => {
      expect(screen.getByText(/Rated 4\/5 Stars/i)).toBeDefined();
    });

    fireEvent.click(screen.getByTestId('track-dispute-trigger-btn'));
    expect(screen.getByTestId('track-dispute-modal')).toBeDefined();
    fireEvent.change(screen.getByTestId('track-dispute-details-input'), {
      target: { value: 'Box seal slightly dented.' },
    });
    fireEvent.click(screen.getByTestId('submit-track-dispute-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('track-dispute-confirmation').textContent).toContain('DIS-554433');
    });
  });

  it('4. NotificationsCenterView fetches live feed and enables Web Push subscription', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/notifications/push-subscription') && init?.method === 'POST') {
        return new Response(JSON.stringify({ ok: true, subscribed: true }), { status: 200 });
      }
      if (url.includes('/api/v1/notifications')) {
        return new Response(
          JSON.stringify({
            notifications: [
              {
                id: 'notif-api-1',
                title: 'Live API Delivery Alert',
                message: 'Your courier is approaching Admiralty Gate.',
                type: 'delivery',
                time: 'Just now',
                group: 'TODAY',
                unread: true,
                actionType: 'track',
                actionLabel: 'Track Live',
                waybillId: 'BNX-R7LIVE',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 200 });
    });
    global.fetch = fetchMock as any;

    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: {
        permission: 'granted',
        requestPermission: vi.fn().mockResolvedValue('granted'),
      },
    });

    render(
      <ThemeProvider>
        <NotificationsCenterView />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Live API Delivery Alert')).toBeDefined();
    });
    expect(screen.queryByText(/Courier is 5 mins away!/i)).toBeNull();

    const pushBtn = screen.getByTestId('enable-web-push-btn');
    fireEvent.click(pushBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/notifications/push-subscription'),
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('5. Service worker public/sw.js registers push and notificationclick handlers', () => {
    const swPath = path.resolve(process.cwd(), 'public/sw.js');
    const swSource = fs.readFileSync(swPath, 'utf-8');
    expect(swSource).toContain("self.addEventListener('push'");
    expect(swSource).toContain('showNotification');
    expect(swSource).toContain("self.addEventListener('notificationclick'");
  });
});

