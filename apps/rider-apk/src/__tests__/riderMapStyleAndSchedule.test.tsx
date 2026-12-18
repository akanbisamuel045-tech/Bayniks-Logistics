// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RiderMapStyleSwitcher } from '../components/map/RiderMapStyleSwitcher';
import { RiderCockpitMapHome } from '../components/RiderCockpitMapHome';
import { useRiderStore } from '../store/riderStore';
import { searchMapLocations } from '../utils/locationSearch';

vi.mock('../components/map/BayniksLiveMap', () => ({
  BayniksLiveMap: ({ mapStyleMode }: { mapStyleMode?: string }) => (
    <div data-testid="cockpit-live-map" data-map-style={mapStyleMode} />
  ),
}));

const initialSnapshot = useRiderStore.getState();

describe('Rider App Map Style Switcher, Street Search & Scheduled Orders Integration', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    useRiderStore.setState({
      ...initialSnapshot,
      isLoggedIn: true,
      simulationMode: true,
      kycStatus: 'approved',
      riderStatus: 'offline',
      mapStyleMode: 'osm',
      scheduledOrders: [],
    });
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('lists all 4 map styles in exact order: Standard -> Satellite -> Dark -> Street and switches cleanly', () => {
    const onChange = vi.fn();
    render(<RiderMapStyleSwitcher value="osm" onChange={onChange} />);

    fireEvent.click(screen.getByTestId('map-switcher-button'));
    const menuItems = screen.getAllByRole('menuitemradio');
    expect(menuItems.map((el) => el.textContent)).toEqual([
      expect.stringContaining('StandardClassic OSM'),
      expect.stringContaining('SatelliteAerial imagery'),
      expect.stringContaining('DarkNight navigation'),
      expect.stringContaining('StreetClean light roads'),
    ]);

    fireEvent.click(screen.getByTestId('rider-map-style-dark'));
    expect(onChange).toHaveBeenCalledWith('dark');
  });

  it('renders live count of open scheduled orders in RiderCockpitMapHome instead of hardcoded 0', () => {
    useRiderStore.setState({
      scheduledOrders: [
        {
          orderId: 'sched-1',
          trackingCode: 'LGS-1001',
          pickupAddress: 'No 8, Ajegunle Street, Ikeja',
          dropoffAddress: 'VI Towers',
          estimatedDistanceKm: 12,
          riderEarningKobo: 320000,
          scheduledFor: new Date().toISOString(),
        },
        {
          orderId: 'sched-2',
          trackingCode: 'LGS-1002',
          pickupAddress: 'Allen Avenue, Ikeja',
          dropoffAddress: 'Lekki Phase 1',
          estimatedDistanceKm: 18,
          riderEarningKobo: 450000,
          scheduledFor: new Date().toISOString(),
        },
      ],
    });

    render(
      <RiderCockpitMapHome
        onOpenDrawer={vi.fn()}
        onOpenSafety={vi.fn()}
        onOpenFullMap={vi.fn()}
        onOpenEarnings={vi.fn()}
        onOpenScheduledOrders={vi.fn()}
      />
    );

    expect(screen.getByTestId('scheduled-orders-summary-label').textContent).toBe(
      '2 open requests available'
    );
    expect(screen.getByTestId('scheduled-orders-count-badge').textContent).toBe('2');
  });

  it('resolves house-prefixed street queries in searchMapLocations', async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v1/maps/autocomplete')) {
        return new Response(
          JSON.stringify([
            {
              placeId: 'osm_40997196',
              mainText: 'No 8, Ajegunle Street',
              secondaryText: 'Onigbongbo, Ikeja, Lagos',
              description: 'No 8, Ajegunle Street, Onigbongbo, Ikeja, Lagos',
              lat: 6.57198,
              lng: 3.36353,
            },
          ]),
          { status: 200 }
        );
      }
      return new Response('[]', { status: 200 });
    }) as any;

    const hits = await searchMapLocations('no 8, ajegunle street, onigbongbo, ikeja, lagos');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.label).toContain('Ajegunle Street');
    expect(hits[0]!.coords.lat).toBeCloseTo(6.57198, 4);
  });
});

