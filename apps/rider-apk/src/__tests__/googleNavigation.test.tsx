// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  clearNavigationRouteCache,
  fetchGoogleNavigationRoute,
} from '../utils/routeGeometry';
import { NavigationOverlayModal } from '../components/NavigationOverlayModal';
import { useRiderStore } from '../store/riderStore';

describe('Rider App Google Maps Road Navigation', () => {
  beforeEach(() => {
    clearNavigationRouteCache();
  });

  it('fetches Google road directions from /api/v1/maps/directions and never caches fallbacks', async () => {
    const fetchMock = vi
      .fn()
      // First attempt fails -> fallback (should NOT be cached)
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      // Second attempt succeeds via backend Google Directions
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            provider: 'google',
            distanceKm: 3.4,
            durationMinutes: 9,
            distanceText: '3.4 km',
            durationText: '9 mins',
            path: [
              { lat: 6.5933, lng: 3.3421 },
              { lat: 6.5945, lng: 3.3435 },
              { lat: 6.596, lng: 3.345 },
            ],
            steps: [
              {
                instruction: 'Turn right onto Allen Avenue',
                distanceMeters: 420,
                distanceText: '420 m',
                durationSeconds: 70,
                durationText: '1 min',
                maneuver: 'turn-right',
                startLocation: { lat: 6.5933, lng: 3.3421 },
                endLocation: { lat: 6.5945, lng: 3.3435 },
              },
            ],
          }),
          { status: 200 }
        )
      );

    global.fetch = fetchMock as any;

    const origin = { lat: 6.5933, lng: 3.3421 };
    const dest = { lat: 6.596, lng: 3.345 };

    const first = await fetchGoogleNavigationRoute(origin, dest, 'https://api.example.com');
    expect(first.provider).toBe('fallback');

    const second = await fetchGoogleNavigationRoute(origin, dest, 'https://api.example.com');
    expect(second.provider).toBe('google');
    expect(second.steps[0]?.instruction).toBe('Turn right onto Allen Avenue');
    expect(second.path).toHaveLength(3);
  });

  it('renders live rider speed and Google Maps launch link inside NavigationOverlayModal', () => {
    useRiderStore.setState({ currentSpeed: 42 });

    render(
      <NavigationOverlayModal
        isOpen={true}
        onClose={vi.fn()}
        destinationAddress="Plot 4 Adeola Odeku, VI"
      />
    );

    expect(screen.getByTestId('nav-live-speed').textContent).toBe('42');
    expect(screen.getByText('Google Maps')).toBeDefined();
    expect(screen.getByLabelText('Toggle route steps')).toBeDefined();
  });
});

