import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { CheckoutConfirmationView } from '../components/CheckoutConfirmationView';
import { PaymentSuccessView } from '../components/PaymentSuccessView';
import { ThemeProvider } from '../components/ThemeProvider';

// Mock Next.js navigation
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('Stage 7: Checkout Confirmation & Payment Success Celebration', () => {
  beforeEach(() => {
    mockPush.mockClear();
    vi.useRealTimers();
  });

  describe('1. CheckoutConfirmationView Component', () => {
    it('renders corridor details and mandatory landmarks without Item & Specifications or Paystack banner', () => {
      render(
        <ThemeProvider>
          <CheckoutConfirmationView />
        </ThemeProvider>
      );

      expect(screen.getByText(/Corridor Route Details/i)).toBeDefined();
      expect(screen.getByText('12 Commercial Avenue, Sabo, Yaba, Lagos')).toBeDefined();
      expect(screen.getByText('Opposite Ozone Cinemas, Yaba')).toBeDefined();
      expect(screen.getByText('Victoria Island Towers, Plot 4, Adeola Odeku, Lagos')).toBeDefined();
      expect(screen.getByText('Beside Zenith Bank Head Office')).toBeDefined();
      expect(screen.queryByText(/Item & Specifications/i)).toBeNull();
      expect(screen.queryByTestId('checkout-paystack-only-card')).toBeNull();
      expect(screen.getByText(/Total Fare/i)).toBeDefined();
      expect(screen.queryByText(/Pay on Pickup/i)).toBeNull();
      expect(screen.queryByText(/Bayniks Escrow Wallet/i)).toBeNull();
    });

    it('uses Paystack-only checkout and calls onConfirmSuccess with waybill ID and 4-digit PIN', async () => {
      vi.useFakeTimers();
      const onConfirmSuccessMock = vi.fn();

      render(
        <ThemeProvider>
          <CheckoutConfirmationView
            walletBalanceKobo={5000000}
            onConfirmSuccess={onConfirmSuccessMock}
          />
        </ThemeProvider>
      );

      const confirmBtn = screen.getByRole('button', { name: /Pay with Paystack/i });
      fireEvent.click(confirmBtn);

      expect(screen.getByText(/Preparing Paystack Checkout\.\.\./i)).toBeDefined();

      act(() => {
        vi.advanceTimersByTime(800);
      });

      expect(onConfirmSuccessMock).toHaveBeenCalledWith(
        expect.objectContaining({
          waybillId: expect.stringMatching(/^BYN-LGS-\d{6}$/),
          handoverPin: expect.stringMatching(/^\d{4}$/),
          courierName: 'Tariq Danladi',
          courierPlate: 'LND-4912',
        })
      );
    });
  });

  describe('2. PaymentSuccessView Component (Fixes Prototype DOM Bug)', () => {
    it('renders celebration banner, 4-digit OTP, and fixes pickup/dropoff displays', () => {
      render(
        <ThemeProvider>
          <PaymentSuccessView />
        </ThemeProvider>
      );

      expect(screen.getByText(/Payment Confirmed!/i)).toBeDefined();
      expect(screen.getByText('₦4,700.00')).toBeDefined();
      expect(screen.getByText('4829')).toBeDefined(); // Receiver Delivery PIN
      expect(screen.getByText(/Receiver Delivery PIN/i)).toBeDefined();
      expect(screen.getByText(/not used at pickup/i)).toBeDefined();

      // Verify the IDs that crashed the designer prototype exist and render landmarks
      const pickupEl = document.getElementById('paySuccessPickupDisplay');
      expect(pickupEl).not.toBeNull();
      expect(pickupEl?.textContent).toContain('Sabo, Yaba');

      const dropoffEl = document.getElementById('paySuccessDropoffDisplay');
      expect(dropoffEl).not.toBeNull();
      expect(dropoffEl?.textContent).toContain('Adeola Odeku');

      expect(screen.getByTestId('payment-success-pin-card')).toBeDefined();
    });

    it('copies 4-digit OTP to clipboard on button click', () => {
      const mockClipboard = {
        writeText: vi.fn(),
      };
      Object.defineProperty(globalThis.navigator, 'clipboard', {
        value: mockClipboard,
        writable: true,
        configurable: true,
      });

      render(
        <ThemeProvider>
          <PaymentSuccessView />
        </ThemeProvider>
      );

      const copyBtn = screen.getByRole('button', { name: /Copy PIN/i });
      fireEvent.click(copyBtn);

      expect(mockClipboard.writeText).toHaveBeenCalledWith('4829');
      expect(screen.getAllByText(/Copied/i).length).toBeGreaterThanOrEqual(1);
    });

    it('opens WhatsApp share link when clicked', () => {
      const windowOpenSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

      render(
        <ThemeProvider>
          <PaymentSuccessView />
        </ThemeProvider>
      );

      const waBtn = screen.getByRole('button', { name: /WhatsApp/i });
      fireEvent.click(waBtn);

      expect(windowOpenSpy).toHaveBeenCalledWith(
        expect.stringContaining('https://wa.me/?text='),
        '_blank'
      );
    });

    it('routes to live tracking when Track Delivery button is clicked', () => {
      render(
        <ThemeProvider>
          <PaymentSuccessView />
        </ThemeProvider>
      );

      const trackBtn = screen.getByRole('button', { name: /Track Delivery/i });
      fireEvent.click(trackBtn);

      expect(mockPush).toHaveBeenCalledWith('/track/BYN-LGS-847291');
    });
  });
});

