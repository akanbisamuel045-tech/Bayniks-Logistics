import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LiveTrackingMap } from '../components/LiveTrackingMap';
import { resolveApiOrigin } from '../lib/runtime';

describe('LiveTrackingMap — Classic OSM Default, Style Switcher & Full-Screen Modal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const baseProps = {
    pickup: {
      address: '12 Commercial Avenue, Yaba',
      location: { lat: 6.5186, lng: 3.3712 },
    },
    stops: [
      {
        sequenceNumber: 1,
        dropoffAddress: 'Plot 4 Adeola Odeku, VI',
        dropoffLocation: { lat: 6.4294, lng: 3.4167 },
        status: 'pending',
      },
    ],
    status: 'in_transit' as const,
  };

  it('defaults to Standard (Classic OSM) and allows switching between all 4 map styles', () => {
    render(<LiveTrackingMap {...baseProps} />);

    const mapEl = screen.getByTestId('live-tracking-map');
    expect(mapEl.getAttribute('data-map-style')).toBe('osm');

    fireEvent.click(screen.getByTestId('tracking-map-style-btn'));
    const menu = screen.getByTestId('tracking-map-style-menu');
    expect(menu.textContent).toContain('Standard');
    expect(menu.textContent).toContain('Satellite');
    expect(menu.textContent).toContain('Dark');
    expect(menu.textContent).toContain('Street');

    fireEvent.click(screen.getByTestId('tracking-map-style-option-dark'));
    expect(mapEl.getAttribute('data-map-style')).toBe('dark');
    expect(localStorage.getItem('bayniks-tracking-map-style')).toBe('dark');
  });

  it('opens and closes Full-Screen Map View when clicking expand button', () => {
    render(<LiveTrackingMap {...baseProps} />);

    expect(screen.queryByTestId('tracking-full-map-modal')).toBeNull();
    fireEvent.click(screen.getByTestId('tracking-map-expand-btn'));

    expect(screen.getByTestId('tracking-full-map-modal')).toBeDefined();
    expect(screen.getByTestId('live-tracking-fullscreen-canvas')).toBeDefined();

    fireEvent.click(screen.getByLabelText('Close full map'));
    expect(screen.queryByTestId('tracking-full-map-modal')).toBeNull();
  });

  it('resolves production Render API origin when running on public Vercel domain', () => {
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        hostname: 'baynikscourier.vercel.app',
        protocol: 'https:',
      },
    });
    const prevEnv = process.env.NEXT_PUBLIC_API_ORIGIN;
    delete process.env.NEXT_PUBLIC_API_ORIGIN;

    expect(resolveApiOrigin()).toBe('https://bayniks-logistics.onrender.com');

    if (prevEnv !== undefined) {
      process.env.NEXT_PUBLIC_API_ORIGIN = prevEnv;
    }
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });
});

