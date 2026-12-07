// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { useRiderStore } from '../store/riderStore';
import { RiderEarningsSheet } from '../components/RiderEarningsSheet';
import { VirtualDebtTopUpModal } from '../components/sheets/VirtualDebtTopUpModal';
import { RiderEarningsDualScreen } from '../components/RiderEarningsDualScreen';
import { CenterMissionCard } from '../components/CenterMissionCard';
import { ConfirmPriceModal } from '../components/sheets/ConfirmPriceModal';

describe('Stage R6: Rider Cashout Error Guard, Live Paystack Top-Up, COD Modal & Ledger Accuracy', () => {
  const originalFetch = globalThis.fetch;
  const originalOpen = window.open;

  beforeEach(() => {
    vi.clearAllMocks();
    useRiderStore.setState({
      simulationMode: false,
      authToken: 'jwt-rider-r6-live',
      riderName: 'Tunde Bakare',
      walletBalanceKobo: 400000,
      todayEarningsKobo: 250000,
      isDebtLocked: false,
      riderStatus: 'available',
      bankDetails: {
        bankCode: '058',
        bankName: 'Guaranty Trust Bank',
        accountNumber: '0123456789',
        accountName: 'Tunde Bakare',
      },
      toastMessage: null,
      liveEarningsPeriods: null,
      liveDailyPeriods: null,
      liveMonthlyPeriods: null,
      todayBreakdown: null,
      balanceSummary: null,
      recentPayouts: [],
    });
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    window.open = originalOpen;
    useRiderStore.setState({
      simulationMode: true,
      bankDetails: {
        bankCode: '058',
        bankName: 'Guaranty Trust Bank',
        accountNumber: '0148298291',
        accountName: 'Courier Rider',
      },
      activeOrder: null,
      tripPhase: 'idle',
    });
  });

  it('returns failure from requestInstantCashout when /riders/cashout responds non-2xx and surfaces error in RiderEarningsSheet', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 402,
      json: async () => ({ error: 'Insufficient wallet balance for withdrawal' }),
    })) as any;

    const res = await useRiderStore.getState().requestInstantCashout(900000, 'http://localhost:4000');
    expect(res.success).toBe(false);
    expect(res.message).toContain('Insufficient wallet balance');
    expect(useRiderStore.getState().walletBalanceKobo).toBe(400000);

    render(<RiderEarningsSheet isOpen={true} onClose={vi.fn()} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('earnings-sheet-cashout-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('earnings-cashout-error').textContent).toContain('Insufficient wallet balance');
    });
  });

  it('opens authorizationUrl in VirtualDebtTopUpModal and refreshes server balance without locally adding credit', async () => {
    useRiderStore.setState({
      walletBalanceKobo: -550000,
      isDebtLocked: true,
      riderStatus: 'offline',
    });

    const openedUrls: string[] = [];
    window.open = vi.fn((url: any) => {
      openedUrls.push(String(url));
      return null;
    }) as any;

    let walletFetchBalance = -550000;
    globalThis.fetch = vi.fn(async (url: string) => {
      if (url.includes('/wallet/topup/initialize')) {
        return {
          ok: true,
          json: async () => ({
            reference: 'PSK-DEBT-R6',
            authorizationUrl: 'https://checkout.paystack.com/debtclear-r6',
          }),
        } as any;
      }
      if (url.includes('/wallet/me')) {
        return {
          ok: true,
          json: async () => ({
            balanceKobo: walletFetchBalance,
            isDebtLocked: walletFetchBalance <= -500000,
          }),
        } as any;
      }
      if (url.includes('/riders/shift-summary')) {
        return {
          ok: true,
          json: async () => ({ walletBalanceKobo: walletFetchBalance, isDebtLocked: walletFetchBalance <= -500000 }),
        } as any;
      }
      return { ok: true, json: async () => ({}) } as any;
    }) as any;

    render(
      <VirtualDebtTopUpModal
        isOpen={true}
        onClose={vi.fn()}
        currentBalanceKobo={-550000}
        onTopUpSuccess={async (amountKobo, ref) => {
          await useRiderStore.getState().topUpWallet(amountKobo, ref, 'http://localhost:4000');
        }}
      />
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-execute-topup'));
    });

    expect(openedUrls).toContain('https://checkout.paystack.com/debtclear-r6');
    expect(screen.getByTestId('paystack-awaiting-panel')).toBeDefined();
    // Wallet must STILL be -550000 until webhook actually settles
    expect(useRiderStore.getState().walletBalanceKobo).toBe(-550000);
    expect(useRiderStore.getState().isDebtLocked).toBe(true);

    // Simulate webhook settlement on server then click Refresh Balance
    walletFetchBalance = 50000;
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-refresh-debt-balance'));
    });

    expect(useRiderStore.getState().walletBalanceKobo).toBe(50000);
    expect(useRiderStore.getState().isDebtLocked).toBe(false);
  });

  it('shows Collect Cash button for pay_on_pickup orders, populates ConfirmPriceModal from order totals, and omits November/May demo fixtures in live Earnings screen', () => {
    useRiderStore.setState({
      riderStatus: 'busy',
      tripPhase: 'at_dropoff',
      activeOrder: {
        _id: 'ord-r6-cod',
        trackingCode: 'BNX-COD-R6',
        status: 'in_transit',
        vehicleType: 'bike',
        paymentMethod: 'pay_on_pickup',
        totalFareKobo: 320000,
        riderEarningKobo: 256000,
        estimatedDistanceKm: 5.0,
        pickup: {
          address: 'Yaba Hub',
          landmark: 'Beside Gate',
          contactName: 'Sender',
          contactPhone: '+2348011112222',
          location: { lat: 6.51, lng: 3.37 },
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Chidi',
            recipientPhone: '+2348022223333',
            dropoffAddress: 'Ikeja Mall',
            dropoffLandmark: 'Main Entrance',
            dropoffLocation: { lat: 6.61, lng: 3.35 },
            packageDescription: 'Box',
            status: 'at_dropoff',
          },
        ],
      },
    });

    render(<CenterMissionCard />);
    expect(screen.getByTestId('btn-open-cash-modal').textContent).toContain('₦3,200');
    cleanup();

    act(() => {
      useRiderStore.getState().completeCurrentTrip({ pinUsed: '1234' });
    });

    const confirmation = useRiderStore.getState().tripPriceConfirmation;
    expect(confirmation?.cashKobo).toBe(320000);
    expect(confirmation?.totalKobo).toBe(320000);

    render(
      <ConfirmPriceModal
        isOpen={true}
        cashNaira={Math.floor((confirmation?.cashKobo || 0) / 100)}
        subsidyNaira={Math.floor((confirmation?.subsidyKobo || 0) / 100)}
        totalNaira={Math.floor((confirmation?.totalKobo || 0) / 100)}
        passengerName={confirmation?.customerName}
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getAllByText('₦ 3,200.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('₦ 400.00')).toBeNull();
    cleanup();

    render(<RiderEarningsDualScreen onBack={vi.fn()} />);
    expect(screen.queryByText('₦346,850')).toBeNull();
    fireEvent.click(screen.getByTestId('tab-btn-balances'));
    expect(screen.queryByText(/7 November/i)).toBeNull();
  });
});
