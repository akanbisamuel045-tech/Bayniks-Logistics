import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { MobileCustomerMap } from '../components/MobileCustomerMap';
import { CheckoutConfirmationView } from '../components/CheckoutConfirmationView';
import TrackingPage from '../app/track/[trackingCode]/page';
import BookingPage from '../app/page';
import { ThemeProvider } from '../components/ThemeProvider';
import {
  SAVED_PICKUP_STORAGE_KEY,
  RECENT_SEARCHES_STORAGE_KEY,
} from '../lib/locationSearch';

const mockPush = vi.fn();
const mockBack = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockPush,
    prefetch: vi.fn(),
  }),
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    return function MockDynamicMap() {
      return <div data-testid="mock-dynamic-map" />;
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

describe('Customer Location Accuracy (TA Lagbaja), Recent Searches & Previous-Page Back Navigation', () => {
  const originalFetch = global.fetch;
  const originalGeo = navigator.geolocation;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockPush.mockClear();
    mockBack.mockClear();
    window.history.pushState({}, '', '/step-prev');
    window.history.pushState({}, '', '/step-curr');
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    Object.defineProperty(navigator, 'geolocation', {
      value: originalGeo,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('1. Searches TA Lagbaja Military Cantonment, persists pickup pin, and protects against coarse IP geolocation overwrite', async () => {
    const onPickupPinChange = vi.fn();

    render(<MobileCustomerHome initialExpanded onPickupPinChange={onPickupPinChange} />);

    fireEvent.click(screen.getByTestId('search-pickup-button'));
    const pickupInput = screen.getByTestId('pickup-location-search-input');
    fireEvent.change(pickupInput, { target: { value: 'TA Lagbaja' } });

    const lagbajaResult = await screen.findByText(/TA Lagbaja Military Cantonment/i);
    fireEvent.click(lagbajaResult);

    expect(screen.getByTestId('mobile-resolved-pickup-label').textContent).toContain(
      'TA Lagbaja Military Cantonment'
    );

    const saved = JSON.parse(localStorage.getItem(SAVED_PICKUP_STORAGE_KEY) || '{}');
    expect(saved.address).toContain('TA Lagbaja');
    expect(saved.location.lat).toBeCloseTo(6.5785, 3);
    expect(saved.location.lng).toBeCloseTo(3.3568, 3);

    cleanup();

    // Simulate desktop/ISP coarse geolocation returning VI / Lagos Harbour (~15km inaccuracy)
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      writable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success({
            coords: {
              latitude: 6.4479,
              longitude: 3.3903,
              accuracy: 15000,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          } as GeolocationPosition);
        }),
      },
    });

    const onLocationChange = vi.fn();
    render(<MobileCustomerMap onLocationChange={onLocationChange} />);

    // Saved TA Lagbaja pin MUST be kept instead of overwriting with Lagos Harbour (6.4479, 3.3903)
    await waitFor(() => {
      expect(screen.getByTestId('bottom-left-pin-badge').textContent).toContain(
        'TA Lagbaja Military Cantonment'
      );
    });
    expect(onLocationChange).not.toHaveBeenCalledWith(
      expect.objectContaining({ lat: 6.4479, lng: 3.3903 })
    );
  });

  it('2. Displays accessible role="status" warning when browser GPS only resolves coarse IP coordinates', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      writable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success({
            coords: {
              latitude: 6.4479,
              longitude: 3.3903,
              accuracy: 12000,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          } as GeolocationPosition);
        }),
      },
    });

    const onRequestPickupSearch = vi.fn();
    render(<MobileCustomerMap onRequestPickupSearch={onRequestPickupSearch} />);

    const warning = await screen.findByTestId('coarse-location-warning');
    expect(warning.getAttribute('role')).toBe('status');
    expect(warning.textContent).toContain('Approximate browser location (~12 km off)');

    fireEvent.click(screen.getByRole('button', { name: /Set pickup/i }));
    expect(onRequestPickupSearch).toHaveBeenCalledTimes(1);
  });

  it('3. Displays empty recent searches state, persists destination searches, allows single delete & clear all with valid button nesting', () => {
    const onSelectDestination = vi.fn();
    const { container, rerender } = render(
      <MobileCustomerHome initialExpanded onSelectDestination={onSelectDestination} />
    );

    expect(screen.getByTestId('recent-searches-empty')).toBeDefined();

    // Search and select Allen Avenue
    const searchInput = screen.getByLabelText('Where to destination search');
    fireEvent.change(searchInput, { target: { value: 'Allen Avenue' } });
    fireEvent.click(screen.getByText('Allen Avenue, Ikeja'));

    expect(onSelectDestination).toHaveBeenCalledTimes(1);
    const stored = JSON.parse(localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].mainText).toBe('Allen Avenue, Ikeja');

    // Clear search input and verify recent search appears cleanly under search bar
    fireEvent.change(searchInput, { target: { value: '' } });
    rerender(<MobileCustomerHome initialExpanded onSelectDestination={onSelectDestination} />);

    const recentSection = screen.getByTestId('recent-searches-section');
    expect(recentSection.textContent).toContain('Allen Avenue, Ikeja');

    // Accessibility invariant: zero nested <button> elements inside <button>
    expect(container.querySelectorAll('button button').length).toBe(0);

    // Individual remove button works
    fireEvent.click(
      screen.getByRole('button', { name: /Remove Allen Avenue, Ikeja from recent searches/i })
    );
    expect(screen.getByTestId('recent-searches-empty')).toBeDefined();
  });

  it('4. Top-left Back button navigates to previous browser page on TrackingPage and CheckoutConfirmationView', async () => {
    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          orderId: 'ord-back-1',
          trackingCode: 'LGS-BACK01',
          status: 'searching_rider',
          vehicleType: 'bike',
          paymentMethod: 'card_bank',
          totalFareKobo: 220000,
          estimatedDistanceKm: 4,
          pickup: {
            address: 'TA Lagbaja Military Cantonment',
            landmark: 'Maryland Gate',
            location: { lat: 6.5785, lng: 3.3568 },
            contactName: 'Samuel',
          },
          stops: [
            {
              sequenceNumber: 1,
              recipientName: 'John',
              dropoffAddress: 'Shoprite Ikeja City Mall',
              dropoffLandmark: 'Obafemi Awolowo Way',
              dropoffLocation: { lat: 6.6198, lng: 3.3587 },
              packageDescription: 'Box',
              status: 'pending',
            },
          ],
          nearbyBikes: [],
        }),
        { status: 200 }
      )
    ) as any;

    const { unmount } = render(<TrackingPage params={{ trackingCode: 'LGS-BACK01' }} />);
    const trackBackBtn = await screen.findByTestId('track-back-btn');
    fireEvent.click(trackBackBtn);
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalledWith('/');
    unmount();

    render(
      <ThemeProvider>
        <CheckoutConfirmationView />
      </ThemeProvider>
    );
    fireEvent.click(screen.getByLabelText('Back to new shipment'));
    expect(mockBack).toHaveBeenCalledTimes(2);
    expect(mockPush).not.toHaveBeenCalledWith('/');
  });

  it('5. BookingPage top-left Back button restores the previous view and expanded search sheet instead of collapsing to map', () => {
    render(<BookingPage />);

    // Start on mobile home -> expand "Where to?" sheet -> open Bayniks Send -> Booking view
    fireEvent.click(screen.getByText('Where to?'));
    expect(screen.getByTestId('mobile-home-expanded-sheet')).toBeDefined();

    fireEvent.click(screen.getByText('Bayniks Send'));
    const backBtn = screen.getByTestId('booking-back-btn');
    fireEvent.click(backBtn);

    // Must return to the expanded destination sheet the user came from, not collapsed map!
    expect(screen.getByTestId('mobile-home-expanded-sheet')).toBeDefined();
  });
});

