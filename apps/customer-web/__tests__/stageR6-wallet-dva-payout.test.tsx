/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { WalletLedgerView } from '../components/WalletLedgerView';
import { PaymentSetupView } from '../components/auth/PaymentSetupView';
import { ThemeProvider } from '../components/ThemeProvider';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('Stage R6: Customer Wallet Live Ledger, Paystack Checkout Init & Payout Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('auth_token', 'jwt-r6-customer-token');
    localStorage.setItem('bayniks_user', JSON.stringify({ fullName: 'Adaeze Okafor' }));
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('hydrates live API transactions with group mapping, renders DVA details, and initializes Paystack topup without faking balance', async () => {
    const openedUrls: string[] = [];
    const originalOpen = window.open;
    window.open = vi.fn((url: any) => {
      openedUrls.push(String(url));
      return null;
    }) as any;

    const todayIso = new Date().toISOString();
    global.fetch = vi.fn(async (url: string) => {
      if (url === '/api/v1/wallet/me') {
        return {
          ok: true,
          json: async () => ({
            balanceKobo: 350000,
            escrowLockedKobo: 120000,
            paystackDedicatedAccountNumber: '9988776655',
            paystackBankName: 'Titan-Paystack Bank',
            accountHolderName: 'Adaeze Okafor',
            recentTransactions: [
              {
                _id: 'tx-live-r6-1',
                type: 'credit',
                amountKobo: 350000,
                reference: 'DVA-R6-1001',
                status: 'success',
                createdAt: todayIso,
                channel: 'Virtual Account',
                routeSummary: 'Dedicated Virtual Account Transfer',
                description: 'Wallet Deposit via Virtual Account',
              },
            ],
          }),
        } as any;
      }
      if (url === '/api/v1/wallet/topup/initialize') {
        return {
          ok: true,
          json: async () => ({
            reference: 'PSK-TOPUP-R6',
            authorizationUrl: 'https://checkout.paystack.com/r6livecheckout',
          }),
        } as any;
      }
      if (url === '/api/v1/payout/banks') {
        return { ok: true, json: async () => ({ banks: [] }) } as any;
      }
      if (url === '/api/v1/wallet/payouts') {
        return { ok: true, json: async () => ({ payouts: [] }) } as any;
      }
      return { ok: true, json: async () => ({}) } as any;
    }) as any;

    try {
      await act(async () => {
        render(
          <ThemeProvider>
            <WalletLedgerView initialTab="wallet" showPayoutCard />
          </ThemeProvider>
        );
      });

      await waitFor(() => {
        expect(screen.getAllByText(/₦3,500\.00/i).length).toBeGreaterThanOrEqual(1);
      });

      // Mounted WalletPayoutCard renders on wallet page section
      expect(screen.getByTestId('wallet-payout-section')).toBeDefined();

      // Virtual Account modal shows real API DVA details without hardcoded legacy data
      fireEvent.click(screen.getByRole('button', { name: /Custom Deposit \/ Virtual Account/i }));
      fireEvent.click(screen.getByRole('button', { name: /^Virtual Account$/i }));
      expect(screen.getByText('9988776655')).toBeDefined();
      expect(screen.getByText('Titan-Paystack Bank')).toBeDefined();
      expect(screen.queryByText(/8291049281/)).toBeNull();
      expect(screen.queryByText(/Kainul Stevano/i)).toBeNull();
      expect(screen.queryByText(/Monnify/i)).toBeNull();

      // Close deposit modal and trigger Quick Top-Up -> initializes Paystack checkout & preserves balance
      fireEvent.click(screen.getByRole('button', { name: /Copy Account Number/i }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /\+₦2,000/i }));
      });

      await waitFor(() => {
        expect(openedUrls).toContain('https://checkout.paystack.com/r6livecheckout');
      });
      expect(screen.getByTestId('paystack-checkout-link')).toBeDefined();
      expect(screen.getAllByText(/₦3,500\.00/i).length).toBeGreaterThanOrEqual(1);

      // Switch to Payment Ledger tab and verify live API transaction renders under TODAY group
      fireEvent.click(screen.getByRole('button', { name: /Payment Ledger/i }));
      expect(screen.getByText('TODAY')).toBeDefined();
      expect(screen.getByText('Wallet Deposit via Virtual Account')).toBeDefined();
    } finally {
      window.open = originalOpen;
    }
  });

  it('persists default payment method and card last4 in PaymentSetupView localStorage', () => {
    const onSelect = vi.fn();
    render(<PaymentSetupView onSelectPaymentMethod={onSelect} />);

    fireEvent.click(screen.getByRole('button', { name: /Add debit\/credit card/i }));
    fireEvent.change(screen.getByLabelText('Card number'), {
      target: { value: '5399111122224821' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save payment method/i }));

    expect(localStorage.getItem('bayniks_default_payment_method')).toBe('card');
    expect(localStorage.getItem('bayniks_card_last4')).toBe('4821');
    expect(onSelect).toHaveBeenCalledWith('card');
  });
});

