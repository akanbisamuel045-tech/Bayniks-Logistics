import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { BookingForm } from '../components/BookingForm';
import { PaymentSuccessView } from '../components/PaymentSuccessView';
import { ThemeProvider } from '../components/ThemeProvider';
import NewShipmentPage from '../app/shipment/new/page';
import StandaloneAddressPickerPage from '../app/shipment/address-picker/page';
import TrackingPage from '../app/track/[trackingCode]/page';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockPush,
  }),
}));

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  })),
}));

describe('Stage R3: Mobile Booking Parity, Paystack Unpaid Guard, Shipment Subroutes & Tracking', () => {
  beforeEach(() => {
    mockPush.mockClear();
    sessionStorage.clear();
  });

  it('renders mobile Parcel Size, Payment Method, and Fare summary on < lg and preserves choices in sessionStorage draft', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch;

    const { container } = render(
      <BookingForm
        onRouteUpdated={vi.fn()}
        initialPickup={{ location: { lat: 6.5933, lng: 3.3421 } }}
      />
    );

    const mobileSize = container.querySelector('[data-testid="mobile-package-size-selector"]');
    const mobilePayFare = container.querySelector('[data-testid="mobile-payment-fare-summary"]');
    expect(mobileSize).not.toBeNull();
    expect(mobilePayFare).not.toBeNull();
    expect(mobileSize?.className).not.toContain('lg:hidden');
    expect(mobilePayFare?.className).not.toContain('lg:hidden');

    const exactBadge = screen.getByTestId('exact-pinpoint-badge');
    expect(exactBadge.className).toContain('whitespace-nowrap');

    // Select Document parcel size; payment is locked exclusively to Paystack (card_bank)
    fireEvent.click(mobileSize!.querySelectorAll('button')[0]!);
    expect(screen.queryByText(/Pay on Pickup/i)).toBeNull();
    expect(screen.queryByText(/Escrow Wallet/i)).toBeNull();
    expect(screen.queryByText(/Pay on Delivery/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /continue payment/i }));

    expect(mockPush).toHaveBeenCalledWith('/shipment/confirm');
    const draft = JSON.parse(sessionStorage.getItem('bayniks-active-draft-shipment')!);
    expect(draft.packageSize).toBe('small');
    expect(draft.packageSizeCategory).toBe('document');
    expect(draft.paymentMethod).toBe('card_bank');
  });

  it('never displays "Payment Confirmed!" for unpaid pending or pay-on-pickup orders in PaymentSuccessView', () => {
    const { rerender } = render(
      <ThemeProvider>
        <PaymentSuccessView
          orderResult={{
            orderId: '65c0ffee0000000000000001',
            waybillId: 'LGS-100200',
            trackingCode: 'LGS-100200',
            handoverPin: '4921',
            transactionRef: 'PSK-ORD-1234',
            status: 'pending',
            paymentStatus: 'unpaid',
            paymentMethod: 'card_bank',
            courierName: 'Awaiting Payment...',
            courierRating: 5,
            courierPlate: 'Pending',
            courierVehicle: 'Express Bike',
            etaMinutes: 12,
            fareKobo: 320000,
          }}
        />
      </ThemeProvider>
    );

    expect(screen.queryByText(/Payment Confirmed!/i)).toBeNull();
    expect(screen.getByText(/Awaiting Payment Confirmation/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Verify Paystack Payment Now/i })).toBeDefined();

    rerender(
      <ThemeProvider>
        <PaymentSuccessView
          orderResult={{
            waybillId: 'LGS-100201',
            trackingCode: 'LGS-100201',
            handoverPin: '8821',
            transactionRef: 'ORD-POP-1',
            status: 'searching_rider',
            paymentStatus: 'unpaid',
            paymentMethod: 'pay_on_pickup',
            courierName: 'Matching Nearest Courier...',
            courierRating: 5,
            courierPlate: 'Live Dispatch',
            courierVehicle: 'Express Bike',
            etaMinutes: 12,
            fareKobo: 320000,
          }}
        />
      </ThemeProvider>
    );

    expect(screen.queryByText(/Payment Confirmed!/i)).toBeNull();
    expect(screen.getByText(/Order Dispatched \(Pay on Pickup\)/i)).toBeDefined();
  });

  it('persists pinned address from /shipment/address-picker and hydrates coordinates in /shipment/new', () => {
    render(
      <ThemeProvider>
        <StandaloneAddressPickerPage />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Victoria Island Towers' }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Pinned Address/i }));

    expect(mockPush).toHaveBeenCalledWith('/shipment/new');
    const saved = JSON.parse(sessionStorage.getItem('bayniks-picked-address')!);
    expect(saved.pinned.location).toEqual({ lat: 6.4281, lng: 3.4219 });

    // Mounting /shipment/new picks up saved address & preserves location coordinates
    render(
      <ThemeProvider>
        <NewShipmentPage />
      </ThemeProvider>
    );

    expect((screen.getByLabelText(/Pickup Street Address/i) as HTMLInputElement).value).toContain(
      'Adeola Odeku'
    );
  });

  it('avoids WhatsApp SSR/CSR href mismatch and distinguishes 500 server error from 404 Waybill Not Found on /track/[code]', async () => {
    const ssrHtml = renderToString(<TrackingPage params={{ trackingCode: 'LGS-555555' }} />);
    expect(ssrHtml).toContain('https://wa.me/?text=');
    expect(ssrHtml).toContain('https%3A%2F%2Fbayniks.com%2Ftrack%2FLGS-555555');

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    }) as unknown as typeof fetch;

    render(<TrackingPage params={{ trackingCode: 'LGS-555555' }} />);

    await waitFor(() => {
      expect(screen.getByText(/Tracking Service Unavailable/i)).toBeDefined();
    });
    expect(screen.queryByText(/Waybill Not Found/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Retry Connection/i })).toBeDefined();
  });
});
