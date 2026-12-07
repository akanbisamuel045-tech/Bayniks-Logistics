import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MobileCustomerMap } from '../components/MobileCustomerMap';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { HandoverQrView } from '../components/HandoverQrView';
import { ThemeProvider } from '../components/ThemeProvider';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockPush,
    prefetch: vi.fn(),
  }),
  useSearchParams: () => ({
    get: () => null,
  }),
}));

describe('Stage R9: Customer Mobile Map Polish, Dispatch Copy & Live QR Scanning', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockPush.mockClear();
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('lifts bottom map controls (bottom-7) above collapsed sheet and uses Carto DarkMatter primary tiles', () => {
    render(
      <MobileCustomerMap
        center={{ lat: 6.5244, lng: 3.3792 }}
        initialMapStyle="dark"
        isAdjustingPin={true}
        onConfirmAdjustedPin={vi.fn()}
      />
    );

    const leftBadge = screen.getByTestId('bottom-left-pin-badge');
    const rightControls = screen.getByTestId('bottom-right-map-controls');
    expect(leftBadge.className).toContain('bottom-7');
    expect(rightControls.className).toContain('bottom-7');
    expect(screen.getByTestId('adjust-pin-crosshair')).toBeDefined();
    expect(screen.getByTestId('confirm-pickup-pin-btn')).toBeDefined();

    const mapSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/MobileCustomerMap.tsx'),
      'utf8'
    );
    expect(mapSrc).toContain('basemaps.cartocdn.com/dark_all');
    expect(mapSrc).toContain('OPENFREEMAP_DARK_STYLE_URL');
  });

  it('preserves selected Dark map style across Adjust pin and replaces legacy airport/passenger copy', () => {
    const { container } = render(
      <MobileCustomerHome
        onSelectDestination={vi.fn()}
        onOpenSend={vi.fn()}
        onOpenSchedule={vi.fn()}
      />
    );

    // Switch map style to Dark on collapsed map
    fireEvent.click(screen.getByTestId('map-switcher-button'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /dark/i }));
    expect(container.querySelector('[data-map-style]')?.getAttribute('data-map-style')).toBe('dark');

    // Expand Where to? sheet and confirm parcel copy
    fireEvent.click(screen.getByText('Where to?'));
    expect(screen.getByText('Send a parcel reliably.')).toBeDefined();
    expect(screen.getByText('Computer Village Express Parcel Hub')).toBeDefined();
    expect(screen.getByText('Victoria Island Corporate Dispatch Desk')).toBeDefined();
    expect(screen.queryByText('Choose your adventure.')).toBeNull();
    expect(screen.queryByText(/Murtala Muhammed International Airport/i)).toBeNull();

    // Enter Adjust pin mode and verify Dark style is preserved
    fireEvent.click(screen.getByRole('button', { name: /adjust pin/i }));
    expect(screen.getByTestId('adjust-pin-crosshair')).toBeDefined();
    expect(screen.getByTestId('confirm-pickup-pin-banner')).toBeDefined();
    expect(container.querySelector('[data-map-style]')?.getAttribute('data-map-style')).toBe('dark');

    fireEvent.click(screen.getByTestId('confirm-pickup-pin-btn'));
    expect(screen.queryByTestId('adjust-pin-crosshair')).toBeNull();
    expect(screen.getByText('Send a parcel reliably.')).toBeDefined();
  });

  it('looks up scanned/entered waybill code against live GET /api/v1/orders/track/:code endpoint', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        trackingCode: 'BYN-998811',
        stops: [{ packageDescription: 'Insured Legal Parcel' }],
        assignedRider: { fullName: 'Emeka Nwosu' },
        status: 'in_transit',
        estimatedDistanceKm: 5,
      }),
    }));
    global.fetch = fetchMock as any;

    render(
      <ThemeProvider>
        <HandoverQrView initialMode="scan" />
      </ThemeProvider>
    );

    const input = screen.getByLabelText('Manual Waybill Input');
    fireEvent.change(input, { target: { value: 'BYN-998811' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/orders/track/BYN-998811')
      );
      expect(screen.getByText('#BYN-998811')).toBeDefined();
      expect(screen.getByText(/Insured Legal Parcel/i)).toBeDefined();
      expect(screen.getByText(/Emeka Nwosu/i)).toBeDefined();
    });

    const qrSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/HandoverQrView.tsx'),
      'utf8'
    );
    expect(qrSrc).toContain('BarcodeDetector');
    expect(qrSrc).toContain('/api/v1/orders/track/');
  });
});
