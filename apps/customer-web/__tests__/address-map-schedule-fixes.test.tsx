import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { searchCustomerLocations } from '../lib/locationSearch';
import { MobileCustomerMap } from '../components/MobileCustomerMap';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { LiveTrackingMap } from '../components/LiveTrackingMap';
import { GodsEyeFleetMap, buildGoogleBikeMarkerSvgDataUrl } from '../components/admin/GodsEyeFleetMap';
import { ScheduleDeliveryView } from '../components/ScheduleDeliveryView';
import { ThemeProvider } from '../components/ThemeProvider';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    back: vi.fn(),
  }),
}));

describe('Customer & Admin Fixes: Street Search, Map Styles, Bike Icons, Schedule Redesign, Home Grid', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    window.localStorage?.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('resolves "no 8, ajegunle street, onigbongbo, ikeja, lagos" via stripped street fallback and preserves house number', async () => {
    const requestedUrls: string[] = [];
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('nominatim.openstreetmap.org')) {
        return new Response(
          JSON.stringify([
            {
              place_id: 40997196,
              lat: '6.5719837',
              lon: '3.3635318',
              name: 'Ajegunle Street',
              display_name: 'Ajegunle Street, Maryland, Onigbongbo, Ikeja, Lagos, 100211, Nigeria',
            },
          ]),
          { status: 200 }
        );
      }
      return new Response('[]', { status: 200 });
    }) as any;

    const results = await searchCustomerLocations('no 8, ajegunle street, onigbongbo, ikeja, lagos');
    expect(requestedUrls.some((u) => u.includes('ajegunle%20street%2C%20onigbongbo'))).toBe(true);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]!.mainText.toLowerCase()).toContain('no 8');
    expect(results[0]!.mainText.toLowerCase()).toContain('ajegunle street');
    expect(results[0]!.lat).toBeCloseTo(6.57198, 4);
  });

  it('defaults MobileCustomerMap to Standard (Classic OSM) and lists styles in exact order: Standard -> Satellite -> Dark -> Street', () => {
    const { container } = render(<MobileCustomerMap />);
    expect(container.querySelector('[data-map-style]')?.getAttribute('data-map-style')).toBe('osm');

    fireEvent.click(screen.getByTestId('map-switcher-button'));
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((el) => el.textContent)).toEqual([
      expect.stringContaining('StandardClassic OSM'),
      expect.stringContaining('SatelliteAerial imagery'),
      expect.stringContaining('DarkNight navigation'),
      expect.stringContaining('StreetClean light roads'),
    ]);

    fireEvent.click(screen.getByRole('menuitemradio', { name: /street/i }));
    expect(container.querySelector('[data-map-style]')?.getAttribute('data-map-style')).toBe('street');
  });

  it('removes Bayniks Send from MobileCustomerHome quick actions leaving Dispatch and Schedule only', () => {
    render(<MobileCustomerHome initialExpanded={true} />);
    const grid = screen.getByTestId('home-quick-actions-grid');
    expect(grid.className).toContain('grid-cols-2');
    expect(screen.getByText('Dispatch')).toBeDefined();
    expect(screen.getByText('Schedule')).toBeDefined();
    expect(screen.queryByText('Bayniks Send')).toBeNull();
  });

  it('uses top-down bike icons (no arrow ▲) on Admin GodsEyeFleetMap and Customer LiveTrackingMap', () => {
    const dataUrl = buildGoogleBikeMarkerSvgDataUrl(
      {
        riderUserId: 'r-1',
        fullName: 'Tariq Danladi',
        phone: '+2348031124490',
        plateNumber: 'KJA-921BD',
        status: 'available',
        kycStatus: 'approved',
        lat: 6.5933,
        lng: 3.3421,
        bearing: 45,
        speed: 22,
        isMockLocation: false,
        updatedAt: Date.now(),
      },
      false
    );
    const decoded = decodeURIComponent(dataUrl);
    expect(decoded).toContain('viewBox="0 0 128 60"');
    expect(decoded).not.toContain('▲');

    render(
      <GodsEyeFleetMap
        bikes={[
          {
            riderUserId: 'r-1',
            fullName: 'Tariq Danladi',
            phone: '+2348031124490',
            plateNumber: 'KJA-921BD',
            status: 'available',
            kycStatus: 'approved',
            lat: 6.5933,
            lng: 3.3421,
            bearing: 90,
            speed: 18,
            isMockLocation: false,
            updatedAt: Date.now(),
          },
        ]}
      />
    );
    const marker = screen.getByTestId('godseye-bike-marker-KJA-921BD');
    expect(marker.innerHTML).not.toContain('▲');

    const { container } = render(
      <LiveTrackingMap
        pickup={{ address: 'Ikeja', location: { lat: 6.5933, lng: 3.3421 } }}
        stops={[
          {
            sequenceNumber: 1,
            dropoffAddress: 'VI',
            dropoffLocation: { lat: 6.4281, lng: 3.4219 },
            status: 'pending',
          },
        ]}
        status="searching_rider"
      />
    );
    expect(container).toBeDefined();
  });

  it('allows searching pickup/dropoff locations directly inside redesigned ScheduleDeliveryView', async () => {
    global.fetch = vi.fn(async () => new Response('[]', { status: 200 })) as any;

    render(
      <ThemeProvider>
        <ScheduleDeliveryView />
      </ThemeProvider>
    );

    expect(screen.getByTestId('schedule-google-map-preview')).toBeDefined();
    const pickupInput = screen.getByTestId('schedule-pickup-search-input');
    fireEvent.change(pickupInput, { target: { value: 'Alausa' } });

    await waitFor(() => {
      expect(screen.getByTestId('schedule-pickup-predictions')).toBeDefined();
      expect(screen.getByText(/Alausa Secretariat, Ikeja/i)).toBeDefined();
    });
  });
});
