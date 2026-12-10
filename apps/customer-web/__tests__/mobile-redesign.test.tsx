import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MobileBottomNav } from '../components/MobileBottomNav';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { MobileDeliveriesView } from '../components/MobileRidesView';
import { MobilePhoneSignInView } from '../components/auth/MobilePhoneSignInView';
import { MobileVerifyOtpView } from '../components/auth/MobileVerifyOtpView';
import { PaymentSetupView } from '../components/auth/PaymentSetupView';
import { BookingForm } from '../components/BookingForm';
import { MobileCustomerMap } from '../components/MobileCustomerMap';
import { AddressPickerModal } from '../components/AddressPickerModal';
import { renderToString } from 'react-dom/server';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockPush,
    prefetch: vi.fn(),
  }),
  useSearchParams: () => ({
    get: (key: string) => {
      if (key === 'phone') return '+2349160575724';
      if (key === 'channel') return 'whatsapp';
      return null;
    },
  }),
}));

describe('Customer Web Mobile Redesign Suite (7 Reference Screens)', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  describe('1. 3-Tab Mobile Bottom Navigation', () => {
    it('renders exactly Home, Deliveries, and Account tabs and switches cleanly', () => {
      const onSelectTab = vi.fn();
      render(<MobileBottomNav activeTab="dashboard" onSelectTab={onSelectTab} />);

      const homeBtn = screen.getByRole('button', { name: /home/i });
      const deliveriesBtn = screen.getByRole('button', { name: /deliveries/i });
      const accountBtn = screen.getByRole('button', { name: /account/i });

      expect(homeBtn.getAttribute('aria-current')).toBe('page');
      expect(screen.queryByText(/rides/i)).toBeNull();
      expect(screen.queryByText(/parcels/i)).toBeNull();
      expect(screen.queryByText(/track/i)).toBeNull();

      fireEvent.click(deliveriesBtn);
      expect(onSelectTab).toHaveBeenCalledWith('active_deliveries');

      fireEvent.click(accountBtn);
      expect(onSelectTab).toHaveBeenCalledWith('profile');
    });
  });

  describe('2. Mobile Home (Map Collapsed + Expanded Dispatch Hub)', () => {
    it('renders collapsed map view with top-left map switcher, GPS recenter, Where to?, and Later pill, then expands sheet', () => {
      const onSelectDestination = vi.fn();
      const onOpenSend = vi.fn();
      const onOpenSchedule = vi.fn();

      const { container } = render(
        <MobileCustomerHome
          onSelectDestination={onSelectDestination}
          onOpenSend={onOpenSend}
          onOpenSchedule={onOpenSchedule}
        />
      );

      expect(screen.getByTestId('mobile-fallback-map')).toBeDefined();
      const bottomRightControls = screen.getByTestId('bottom-right-map-controls');
      expect(bottomRightControls.className).toContain('bottom-7');
      expect(bottomRightControls.className).toContain('right-3.5');
      expect(bottomRightControls.children[0]?.contains(screen.getByTestId('map-switcher-button'))).toBe(true);
      expect(bottomRightControls.children[1]).toBe(
        screen.getByRole('button', { name: /center map on my location/i })
      );
      expect(screen.getByText('Where to?')).toBeDefined();

      // Test bottom-right Map Switcher toggles styles (Street -> Satellite -> Dark -> Standard)
      fireEvent.click(screen.getByTestId('map-switcher-button'));
      expect(screen.getByTestId('map-style-menu')).toBeDefined();
      fireEvent.click(screen.getByRole('menuitemradio', { name: /satellite/i }));
      expect(
        container.querySelector('[data-map-style]')?.getAttribute('data-map-style')
      ).toBe('satellite');
      expect(screen.queryByTestId('map-style-menu')).toBeNull();

      fireEvent.click(screen.getByTestId('map-switcher-button'));
      fireEvent.click(screen.getByRole('menuitemradio', { name: /dark/i }));
      expect(
        container.querySelector('[data-map-style]')?.getAttribute('data-map-style')
      ).toBe('dark');

      // Expand sheet to reveal Dispatch + Schedule + Bayniks Send
      fireEvent.click(screen.getByText('Where to?'));

      expect(screen.getByText('Send a parcel reliably.')).toBeDefined();
      expect(screen.getByText('Verify your identity')).toBeDefined();
      expect(screen.getByText('This helps keep deliveries safe')).toBeDefined();
      expect(screen.getByText('Dispatch')).toBeDefined();
      expect(screen.getByText('Bayniks Send')).toBeDefined();
      expect(screen.queryByText(/^Rides$/i)).toBeNull();
      expect(screen.queryByText('Bolt Send')).toBeNull();

      expect(screen.getByTestId('recent-searches-section')).toBeDefined();
      expect(screen.getByText('Always arrive on time')).toBeDefined();

      // Dismiss identity card
      fireEvent.click(screen.getByRole('button', { name: /dismiss identity verification card/i }));
      expect(screen.queryByText('Verify your identity')).toBeNull();

      // Trigger Bayniks Send & search + select destination (persisted to Recent searches)
      fireEvent.click(screen.getByText('Bayniks Send'));
      expect(onOpenSend).toHaveBeenCalledTimes(1);

      const whereToInput = screen.getByLabelText('Where to destination search');
      fireEvent.change(whereToInput, { target: { value: 'Shoprite' } });
      fireEvent.click(screen.getByText(/Shoprite Ikeja City Mall/i));
      expect(onSelectDestination).toHaveBeenCalledWith({
        address: 'Shoprite Ikeja City Mall (ICM)',
        landmark: 'Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
        location: { lat: 6.6198, lng: 3.3587 },
      });
    });

    it('returns live Nigeria places (Nominatim + curated) when searching in MobileCustomerHome Where to? input', async () => {
      const onSelectDestination = vi.fn();
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          {
            place_id: 991234,
            lat: '6.4253',
            lon: '3.4439',
            name: 'Landmark Beach',
            display_name: 'Landmark Beach, Water Corporation Drive, Oniru, Victoria Island, Lagos, Nigeria',
            address: {
              suburb: 'Oniru',
              city: 'Lagos',
              state: 'Lagos',
            },
          },
        ],
      }) as unknown as typeof fetch;

      render(<MobileCustomerHome initialExpanded onSelectDestination={onSelectDestination} />);

      const input = screen.getByLabelText('Where to destination search');
      fireEvent.change(input, { target: { value: 'Landmark Beach' } });

      await waitFor(() => {
        expect(screen.getByText('Landmark Beach')).toBeDefined();
      });

      fireEvent.click(screen.getByText('Landmark Beach'));
      expect(onSelectDestination).toHaveBeenCalledWith({
        address: 'Landmark Beach',
        landmark: 'Water Corporation Drive, Oniru, Victoria Island',
        location: { lat: 6.4253, lng: 3.4439 },
      });
    });
  });

  describe('3. Deliveries Tab (Past & Upcoming Empty States)', () => {
    it('renders Past empty state and toggles cleanly to Upcoming Schedule CTA', () => {
      const onScheduleDelivery = vi.fn();
      render(<MobileDeliveriesView onScheduleRide={onScheduleDelivery} />);

      expect(screen.getByRole('heading', { name: 'Deliveries' })).toBeDefined();
      expect(screen.getByText("You don't have any deliveries yet")).toBeDefined();

      // Switch to Upcoming
      fireEvent.click(screen.getByRole('button', { name: 'Upcoming' }));
      expect(screen.getByText('No upcoming deliveries')).toBeDefined();
      expect(
        screen.getByText('Whatever is on your schedule, a Scheduled Delivery can get it there on time')
      ).toBeDefined();
      expect(screen.getByRole('button', { name: /learn how it works/i })).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: /schedule a delivery/i }));
      expect(onScheduleDelivery).toHaveBeenCalledTimes(1);
    });
  });

  describe('4. Mobile Auth Flow (Phone Sign In -> 4-Digit OTP -> Payment Setup)', () => {
    it('renders phone entry screen with +234 prefix, Google/Facebook buttons, and legal links', () => {
      const onSubmit = vi.fn();
      const { container } = render(<MobilePhoneSignInView onSuccessPhoneSubmit={onSubmit} />);

      expect(screen.getByRole('heading', { name: 'Enter your number' })).toBeDefined();
      expect(screen.getByText('+234')).toBeDefined();
      expect(screen.getByRole('button', { name: /sign in with google/i })).toBeDefined();
      expect(screen.getByRole('button', { name: /sign in with facebook/i })).toBeDefined();
      expect(screen.getByText('Terms & Conditions')).toBeDefined();
      expect(screen.getByText('Privacy Policy')).toBeDefined();

      // Ensure Atomic Orange CTA instead of green
      expect(container.innerHTML).not.toMatch(/\bbg-emerald-|\bbg-green-|\btext-emerald-/);

      const input = screen.getByLabelText(/mobile phone number/i);
      fireEvent.change(input, { target: { value: '08123456789' } });
      fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    });

    it('renders 4-digit WhatsApp OTP screen with Resend code and Try a different method', () => {
      const onSuccess = vi.fn();
      render(<MobileVerifyOtpView onSuccess={onSuccess} />);

      expect(screen.getByRole('heading', { name: 'Enter the code' })).toBeDefined();
      expect(screen.getByText(/a code was sent to your whatsapp/i)).toBeDefined();
      expect(screen.getByText('+2349160575724')).toBeDefined();
      expect(screen.getByRole('button', { name: /resend code/i })).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: /try a different method/i }));
      expect(screen.getByText(/a code was sent to your sms/i)).toBeDefined();
    });

    it('renders payment setup options (+ Add debit/credit card, Cash, Set up later)', () => {
      const onSelect = vi.fn();
      render(<PaymentSetupView onSelectPaymentMethod={onSelect} />);

      expect(screen.getByRole('heading', { name: 'How would you like to pay?' })).toBeDefined();
      expect(screen.getByText('Select a preferred payment method')).toBeDefined();
      expect(screen.getByText('Add debit/credit card')).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: /cash/i }));
      expect(onSelect).toHaveBeenCalledWith('cash');

      fireEvent.click(screen.getByRole('button', { name: /set up later/i }));
      expect(onSelect).toHaveBeenCalledWith('later');
    });
  });

  describe('5. Unified Mobile Typography (Plus Jakarta Sans across all mobile webpages)', () => {
    it('enforces Plus Jakarta Sans across .font-mono and interactive controls on mobile (< 1024px)', () => {
      const globalsPath = path.resolve(__dirname, '..', 'app', 'globals.css');
      const css = fs.readFileSync(globalsPath, 'utf8');
      expect(css).toContain('@media (max-width: 1023px)');
      expect(css).toContain('.font-mono');
      expect(css).toContain("var(--font-plus-jakarta), 'Plus Jakarta Sans', sans-serif !important");
    });

    it('renders Continue Payment on the booking submit button and hides desktop-only header/meta blocks on mobile', () => {
      const { container } = render(<BookingForm onRouteUpdated={vi.fn()} />);
      expect(screen.getByRole('button', { name: /continue payment/i })).toBeDefined();
      expect(screen.queryByText(/dispatch express motorcycle/i)).toBeNull();

      const headerBlock = screen.getByText('Bayniks Dispatch Console').closest('.sticky');
      expect(headerBlock?.className).toContain('hidden');
      expect(headerBlock?.className).toContain('lg:block');

      const metaBlock = container.querySelector('[data-testid="desktop-only-dispatch-meta"]');
      expect(metaBlock?.className).toContain('hidden');
      expect(metaBlock?.className).toContain('lg:block');
    });

    it('renders compact mobile Parcel Size & Payment/Fare controls on < lg while hiding desktop-only blocks', async () => {
      global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 });
      const { container } = render(<BookingForm onRouteUpdated={vi.fn()} />);

      const paymentFareBlock = container.querySelector('[data-testid="desktop-only-payment-fare"]');
      expect(paymentFareBlock?.className).toContain('hidden');
      expect(paymentFareBlock?.className).toContain('lg:block');

      const mobileSizeBlock = container.querySelector('[data-testid="mobile-package-size-selector"]');
      const mobilePayFareBlock = container.querySelector('[data-testid="mobile-payment-fare-summary"]');
      expect(mobileSizeBlock?.className).toContain('lg:hidden');
      expect(mobilePayFareBlock?.className).toContain('lg:hidden');

      const continueBtn = screen.getByRole('button', { name: /continue payment/i }) as HTMLButtonElement;
      expect(continueBtn.disabled).toBe(false);

      fireEvent.click(continueBtn);
      expect(mockPush).toHaveBeenCalledWith('/shipment/confirm');

      const stored = sessionStorage.getItem('bayniks-active-draft-shipment');
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored!);
      expect(parsed.totalFareKobo).toBeGreaterThan(0);
      expect(parsed.paymentMethod).toBe('card_bank');
      expect(parsed.packageSize).toBe('medium');
    });

    it('matches SSR initial markup in MobileCustomerMap without hydration mismatch', () => {
      const ssrHtml = renderToString(<MobileCustomerMap />);
      const { container } = render(<MobileCustomerMap />);
      expect(ssrHtml).toContain('data-testid="mobile-fallback-map"');
      expect(container.querySelector('[data-testid="mobile-fallback-map"]')).not.toBeNull();
    });

    it('pre-fills initialDropoff in BookingForm and allows live place search in BookingForm & AddressPickerModal', async () => {
      const fetchSpy = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('nominatim.openstreetmap.org')) {
          return {
            ok: true,
            json: async () => [
              {
                place_id: 55221,
                lat: '6.4472',
                lon: '3.4296',
                name: 'Bourdillon Court',
                display_name: 'Bourdillon Court, Bourdillon Road, Ikoyi, Lagos, Nigeria',
              },
            ],
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      });
      global.fetch = fetchSpy as unknown as typeof fetch;

      render(
        <BookingForm
          onRouteUpdated={vi.fn()}
          initialDropoff={{
            address: 'Falomo Bridge / Bourdillon, Ikoyi',
            landmark: 'Alfred Rewane Road, Ikoyi, Lagos',
            location: { lat: 6.4472, lng: 3.4296 },
          }}
        />
      );

      const dropoffInput = screen.getByDisplayValue('Falomo Bridge / Bourdillon, Ikoyi') as HTMLInputElement;
      expect(dropoffInput.value).toBe('Falomo Bridge / Bourdillon, Ikoyi');

      fireEvent.change(dropoffInput, { target: { value: 'Bourdillon' } });
      await waitFor(() => {
        expect(screen.getByText('Bourdillon Court')).toBeDefined();
      });

      const onConfirm = vi.fn();
      render(
        <AddressPickerModal
          isOpen
          target="dropoff"
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />
      );
      const modalSearch = screen.getByPlaceholderText(/search street, area or landmark across nigeria/i);
      fireEvent.change(modalSearch, { target: { value: 'Bourdillon' } });
      await waitFor(() => {
        expect(screen.getAllByText('Bourdillon Court').length).toBeGreaterThanOrEqual(1);
      });
    });

    it('defaults BookingForm pickup to customer exact pinpoint when searching a destination, and preserves manual edits', async () => {
      global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('nominatim.openstreetmap.org/reverse')) {
          return {
            ok: true,
            json: async () => ({
              display_name: '18 Isaac John Street, GRA, Ikeja, Lagos, Nigeria',
              address: {
                house_number: '18',
                road: 'Isaac John Street',
                suburb: 'GRA',
                city: 'Ikeja',
                state: 'Lagos',
              },
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      }) as unknown as typeof fetch;

      const { rerender } = render(
        <BookingForm
          onRouteUpdated={vi.fn()}
          initialPickup={{ location: { lat: 6.5824, lng: 3.3562 } }}
          initialDropoff={{
            address: 'Victoria Island Towers',
            landmark: 'Adeola Odeku Street, VI',
            location: { lat: 6.4281, lng: 3.4219 },
          }}
        />
      );

      await waitFor(() => {
        expect(
          (screen.getByDisplayValue('18 Isaac John Street') as HTMLInputElement).value
        ).toBe('18 Isaac John Street');
      });
      expect(screen.getByTestId('exact-pinpoint-badge')).toBeDefined();

      // Customer chooses to edit the pickup point manually
      const pickupInput = screen.getByDisplayValue('18 Isaac John Street') as HTMLInputElement;
      fireEvent.change(pickupInput, { target: { value: '22 Toyin Street, Ikeja' } });
      expect(pickupInput.value).toBe('22 Toyin Street, Ikeja');
      expect(screen.queryByTestId('exact-pinpoint-badge')).toBeNull();

      // Late parent pinpoint update must NOT overwrite customer's edited pickup
      rerender(
        <BookingForm
          onRouteUpdated={vi.fn()}
          initialPickup={{
            address: 'Late GPS Street',
            landmark: 'Ikeja',
            location: { lat: 6.591, lng: 3.351 },
          }}
          initialDropoff={{
            address: 'Victoria Island Towers',
            landmark: 'Adeola Odeku Street, VI',
            location: { lat: 6.4281, lng: 3.4219 },
          }}
        />
      );
      expect(pickupInput.value).toBe('22 Toyin Street, Ikeja');
    });

    it('rejects out-of-Nigeria IP geolocation (e.g. Cape Town) and stays centered on Lagos', async () => {
      const onLocationChange = vi.fn();
      const getCurrentPositionMock = vi.fn((success: PositionCallback) => {
        success({
          coords: {
            latitude: -33.9249,
            longitude: 18.4241,
            accuracy: 5000,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        });
      });

      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: { getCurrentPosition: getCurrentPositionMock },
      });

      render(<MobileCustomerMap onLocationChange={onLocationChange} />);

      await waitFor(() => {
        expect(screen.getByTestId('outside-nigeria-gps-notice')).toBeDefined();
      });
      expect(onLocationChange).toHaveBeenCalledWith({ lat: 6.5933, lng: 3.3421 });
    });
  });
});

