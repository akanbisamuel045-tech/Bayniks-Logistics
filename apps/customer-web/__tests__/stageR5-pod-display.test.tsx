import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import TrackingPage from '../app/track/[trackingCode]/page';
import { MobileDeliveriesView } from '../components/MobileRidesView';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  })),
}));

describe('Stage R5: Customer Verified Proof-of-Delivery Photo Display', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders proofOfDeliveryPhotoUrl thumbnail card inside /track/[trackingCode] delivered stop', async () => {
    const podUrl = 'https://cdn.bayniks.ng/pod/stop-1.jpg';
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        trackingCode: 'LGS-505101',
        status: 'delivered',
        vehicleType: 'bike',
        estimatedDistanceKm: 4.5,
        totalFareKobo: 220000,
        pickup: {
          address: 'Yaba Tech Gate',
          landmark: 'Herbert Macaulay Way',
          location: { lat: 6.5186, lng: 3.3712 },
          contactName: 'R5 Customer',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Ade Recipient',
            dropoffAddress: 'Victoria Island',
            dropoffLandmark: 'Adeola Odeku',
            dropoffLocation: { lat: 6.4294, lng: 3.4167 },
            packageDescription: 'Signed Document',
            status: 'delivered',
            proofOfDeliveryPhotoUrl: podUrl,
          },
        ],
        createdAt: new Date().toISOString(),
      }),
    }) as unknown as typeof fetch;

    render(<TrackingPage params={{ trackingCode: 'LGS-505101' }} />);

    await waitFor(() => {
      expect(screen.getByTestId('pod-photo-card-1')).toBeDefined();
    });
    const img = screen.getByAltText('Proof of delivery for Stop 1') as HTMLImageElement;
    expect(img.src).toBe(podUrl);
    expect(screen.getByText(/Verified Proof of Delivery Photo/i)).toBeDefined();
  });

  it('renders POD Photo Verified thumbnail in MobileDeliveriesView past deliveries', () => {
    render(
      <MobileDeliveriesView
        pastRides={[
          {
            id: 'ord-r5-1',
            trackingCode: 'LGS-505101',
            destination: 'Adeola Odeku, VI',
            dateLabel: 'LGS-505101 • delivered',
            fareFormatted: '₦2,200.00',
            status: 'DELIVERED',
            podPhotoUrl: 'https://cdn.bayniks.ng/pod/stop-1.jpg',
          },
        ]}
      />
    );

    const img = screen.getByAltText('POD LGS-505101') as HTMLImageElement;
    expect(img.src).toBe('https://cdn.bayniks.ng/pod/stop-1.jpg');
    expect(screen.getByText(/POD Photo Verified/i)).toBeDefined();
  });

  it('renders simple Bolt-style Send Motorbike card and nearby 5km bikes count on /track/[trackingCode]', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        trackingCode: 'LGS-124986',
        status: 'pending',
        vehicleType: 'bike',
        paymentMethod: 'pay_on_pickup',
        estimatedDistanceKm: 5.1,
        totalFareKobo: 235000,
        nearbyBikes: [
          { id: 'r1', lat: 6.595, lng: 3.344, distanceKm: 0.4, vehicleType: 'bike' },
          { id: 'r2', lat: 6.591, lng: 3.349, distanceKm: 1.1, vehicleType: 'bike' },
        ],
        pickup: {
          address: 'Adepele Street, Ikeja, Lagos',
          landmark: 'Computer Village',
          location: { lat: 6.5933, lng: 3.3421 },
          contactName: 'Sender',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Yinka',
            dropoffAddress: 'Onigbongbo, Ikeja, Lagos',
            dropoffLandmark: 'Maryland Mall',
            dropoffLocation: { lat: 6.578, lng: 3.368 },
            packageDescription: 'Parcel',
            status: 'pending',
          },
        ],
        createdAt: new Date().toISOString(),
      }),
    }) as unknown as typeof fetch;

    render(<TrackingPage params={{ trackingCode: 'LGS-124986' }} />);

    await waitFor(() => {
      expect(screen.getByText(/Send Motorbike/i)).toBeDefined();
    });
    expect(screen.getAllByText(/2 bikes within 5km/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Adepele Street, Ikeja/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Onigbongbo, Ikeja/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Paystack/i)).toBeDefined();
  });
});

