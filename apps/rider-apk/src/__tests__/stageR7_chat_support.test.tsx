// @vitest-environment jsdom
import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { RiderChatSheet } from '../components/RiderChatSheet';
import { RiderSupportSheet } from '../components/RiderSupportSheet';
import { useRiderStore } from '../store/riderStore';

describe('Stage R7: Rider Live Chat Hydration, Dedup & Support Enums', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    useRiderStore.setState({
      simulationMode: false,
      authToken: 'rider-jwt-r7',
      chatMessages: [],
      plateNumber: 'LAG-R7',
      currentLocation: { lat: 6.5244, lng: 3.3792 },
      activeOrder: {
        _id: 'ord-r7-rider-1',
        trackingCode: 'BNX-R7RIDE',
        status: 'in_transit',
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        totalFareKobo: 250000,
        riderEarningKobo: 210000,
        estimatedDistanceKm: 4.2,
        pickup: {
          address: 'Yaba Hub',
          landmark: 'Ozone',
          location: { lat: 6.5162, lng: 3.3775 },
          contactName: 'Adaeze Customer',
          contactPhone: '+2348012345678',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Chidi Receiver',
            recipientPhone: '+2348087654321',
            dropoffAddress: 'VI Towers',
            dropoffLandmark: 'Civic Centre',
            dropoffLocation: { lat: 6.4281, lng: 3.4219 },
            packageDescription: 'Box',
            status: 'en_route',
          },
        ],
      },
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. RiderChatSheet hydrates live messages on open and deduplicates incoming socket messages', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v1/orders/ord-r7-rider-1/messages')) {
        return new Response(
          JSON.stringify({
            messages: [
              {
                _id: 'msg-hist-1',
                senderRole: 'customer',
                senderName: 'Adaeze Customer',
                text: 'Please call at the main gate.',
                createdAt: '2026-12-05T10:00:00.000Z',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 200 });
    });
    global.fetch = fetchMock as any;

    render(<RiderChatSheet isOpen={true} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Please call at the main gate.')).toBeDefined();
    });

    // Duplicate socket delivery with same ID should not create duplicate entry
    useRiderStore.getState().receiveChatMessage({
      id: 'msg-hist-1',
      sender: 'customer',
      text: 'Please call at the main gate.',
      time: '10:00 AM',
    });
    expect(useRiderStore.getState().chatMessages).toHaveLength(1);

    // Distinct live socket message appends cleanly
    useRiderStore.getState().receiveChatMessage({
      id: 'msg-live-2',
      sender: 'customer',
      text: 'Security guard has the code now.',
      time: '10:01 AM',
    });
    await waitFor(() => {
      expect(screen.getByText('Security guard has the code now.')).toBeDefined();
    });
  });

  it('2. RiderSupportSheet sends backend-valid severe_weather / traffic_gridlock incident enums', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ ok: true, id: 'inc-r7-1' }), { status: 201 });
    });
    global.fetch = fetchMock as any;

    render(<RiderSupportSheet isOpen={true} onClose={vi.fn()} />);

    fireEvent.click(screen.getByText(/Severe Rainstorm \/ Flooding/i));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/riders/incidents'),
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"incidentType":"severe_weather"'),
        })
      );
    });

    fireEvent.click(screen.getByText(/Highway Gridlock \/ Police Check/i));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/riders/incidents'),
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"incidentType":"traffic_gridlock"'),
        })
      );
    });
  });

  it('3. App.tsx mounts RiderSupportSheet and subscribes to CHAT_MESSAGE_RECEIVED', () => {
    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSource).toContain('<RiderSupportSheet');
    expect(appSource).toContain('SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED');
  });
});
