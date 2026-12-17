/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { FleetBikeTelemetryItem } from '@logistics/shared-types';

vi.mock('@vis.gl/react-google-maps', () => ({
  APIProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-google-api-provider">{children}</div>
  ),
  Map: ({ children, mapTypeId }: { children?: React.ReactNode; mapTypeId?: string }) => (
    <div data-testid="mock-google-map" data-map-type-id={mapTypeId || 'roadmap'}>
      {children}
    </div>
  ),
  useMap: () => null,
}));

import {
  GodsEyeFleetMap,
  computeSpiderfiedOffsets,
  computeGoogleSpiderfiedLatLng,
} from '../components/admin/GodsEyeFleetMap';

const sampleBikes: FleetBikeTelemetryItem[] = [
  {
    riderUserId: 'r-1',
    fullName: 'Rider One',
    phone: '+2348011111111',
    plateNumber: 'KJA-101-AA',
    status: 'available',
    kycStatus: 'approved',
    lat: 6.5244,
    lng: 3.3792,
    bearing: 90,
    speed: 0,
    isMockLocation: false,
    updatedAt: Date.now(),
  },
  {
    riderUserId: 'r-2',
    fullName: 'Rider Two',
    phone: '+2348022222222',
    plateNumber: 'KJA-202-BB',
    status: 'busy',
    kycStatus: 'approved',
    lat: 6.5244,
    lng: 3.3792,
    bearing: 180,
    speed: 0,
    isMockLocation: false,
    activeOrderId: 'ord-2',
    activeTrackingCode: 'LGS-200200',
    updatedAt: Date.now(),
  },
];

describe("God's Eye Fleet Map — Google Maps Engine", () => {
  const originalKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    if (originalKey === undefined) {
      delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    } else {
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = originalKey;
    }
  });

  it('renders Google Maps canvas and controls when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is configured', () => {
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = 'test-google-maps-key';
    render(<GodsEyeFleetMap bikes={sampleBikes} />);

    const root = screen.getByTestId('gods-eye-fleet-map');
    expect(root).toHaveAttribute('data-map-engine', 'google');
    expect(screen.getByTestId('gods-eye-google-map-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('mock-google-map')).toHaveAttribute('data-map-type-id', 'roadmap');

    fireEvent.click(screen.getByTestId('gods-eye-map-type-toggle'));
    expect(screen.getByTestId('mock-google-map')).toHaveAttribute('data-map-type-id', 'hybrid');
    expect(screen.getByTestId('gods-eye-fit-fleet-btn')).toBeInTheDocument();
  });

  it('falls back cleanly to radar when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is empty or gm_authFailure fires', () => {
    delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    const { rerender } = render(<GodsEyeFleetMap bikes={sampleBikes} />);
    expect(screen.getByTestId('gods-eye-fleet-map')).toHaveAttribute('data-map-engine', 'radar');

    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = 'test-google-maps-key';
    rerender(<GodsEyeFleetMap bikes={sampleBikes} />);
    expect(screen.getByTestId('gods-eye-fleet-map')).toHaveAttribute('data-map-engine', 'google');

    act(() => {
      (window as unknown as { gm_authFailure?: () => void }).gm_authFailure?.();
    });

    expect(screen.getByTestId('gods-eye-fleet-map')).toHaveAttribute('data-map-engine', 'radar');
  });

  it('spiderfies stacked stationary bikes into distinct { lat, lng } Google Maps coordinates', () => {
    const offsets = computeSpiderfiedOffsets(sampleBikes);
    const p1 = computeGoogleSpiderfiedLatLng(sampleBikes[0]!, offsets.get('r-1')!);
    const p2 = computeGoogleSpiderfiedLatLng(sampleBikes[1]!, offsets.get('r-2')!);

    expect(p1.lat !== p2.lat || p1.lng !== p2.lng).toBe(true);
  });
});

