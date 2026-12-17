// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useRiderStore } from '../store/riderStore';
import { DebtLockNoticeModal } from '../components/sheets/DebtLockNoticeModal';
import { AccountStatusNoticeModal } from '../components/sheets/AccountStatusNoticeModal';
import { App } from '../App';
import {
  loadCachedMapStyle,
  loadCachedMapViewport,
  saveCachedMapStyle,
  saveCachedMapViewport,
} from '../services/mapCache.service';
import { nativeLifecycleService } from '../services/nativeLifecycle.service';

vi.mock('../components/map/BayniksLiveMap', () => ({
  BayniksLiveMap: () => <div data-testid="mock-bayniks-live-map" />,
}));

const initialStateSnapshot = useRiderStore.getState();

function ensureLocalStorageMock() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  if (!window.localStorage || typeof window.localStorage.clear !== 'function') {
    Object.defineProperty(window, 'localStorage', {
      value: mockStorage,
      configurable: true,
      writable: true,
    });
  }
}

describe('Rider Reliability Fixes (Debt Lock, Reactivation Sync, Back Guard, Keep-Alive Map)', () => {
  beforeEach(() => {
    ensureLocalStorageMock();
    window.localStorage.clear();
    useRiderStore.setState({
      ...initialStateSnapshot,
      isLoggedIn: false,
      simulationMode: false,
      authToken: null,
      refreshToken: null,
      kycStatus: initialStateSnapshot.kycStatus,
      isAccountSuspended: false,
      suspensionReason: null,
      isDebtLocked: false,
      walletBalanceKobo: 0,
      debtLockNotice: null,
      accountStatusNotice: null,
      activeTab: 'home',
      isDrawerOpen: false,
      isAuthModalOpen: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders clear Debt Lock and Debt Lock Cleared explanation modals', () => {
    const onDismiss = vi.fn();
    const onClearDebt = vi.fn();

    const { rerender } = render(
      <DebtLockNoticeModal
        notice={{
          type: 'locked',
          title: 'Dispatch Paused — Debt Lock Active',
          message:
            'Your COD commission balance has reached the ₦5,000 limit. Pay off your balance to resume receiving deliveries.',
          balanceKobo: -520000,
        }}
        onClose={onDismiss}
        onOpenDebtTopUp={onClearDebt}
      />
    );

    expect(screen.getByTestId('debt-lock-notice-modal')).toBeTruthy();
    expect(screen.getByText('Dispatch Paused — Debt Lock Active')).toBeTruthy();
    expect(screen.getByText(/₦5,200/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('debt-lock-notice-topup-btn'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onClearDebt).toHaveBeenCalledTimes(1);

    rerender(
      <DebtLockNoticeModal
        notice={{
          type: 'cleared',
          title: 'Debt Lock Cleared!',
          message: 'Your debt lock has been cleared by Bayniks Admin. You can now go online.',
          balanceKobo: 0,
        }}
        onClose={onDismiss}
        onOpenDebtTopUp={onClearDebt}
      />
    );

    expect(screen.getByText('Debt Lock Cleared!')).toBeTruthy();
    expect(screen.queryByTestId('debt-lock-notice-topup-btn')).toBeNull();
    fireEvent.click(screen.getByTestId('debt-lock-notice-dismiss-btn'));
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it('renders Account Reactivated notice modal and dismisses cleanly', () => {
    const onDismiss = vi.fn();
    render(
      <AccountStatusNoticeModal
        notice={{
          type: 'reactivated',
          title: 'Account Reactivated!',
          message: 'Your Bayniks Courier account has been reactivated by Admin.',
        }}
        onClose={onDismiss}
      />
    );

    expect(screen.getByTestId('account-status-notice-modal')).toBeTruthy();
    expect(screen.getByText('Account Reactivated!')).toBeTruthy();
    fireEvent.click(screen.getByTestId('account-status-notice-dismiss-btn'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('syncs suspension -> reactivation via fetchRiderProfile and unlocks home screen', async () => {
    useRiderStore.setState({
      isLoggedIn: true,
      simulationMode: false,
      authToken: 'test-token',
      kycStatus: 'approved',
      isAccountSuspended: true,
      suspensionReason: 'Temporarily paused for review',
      activeTab: 'kyc',
    });

    vi.spyOn(window, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          user: { id: 'r-1', isSuspended: false },
          profile: { userId: 'r-1', kycStatus: 'approved' },
          wallet: { balanceKobo: 120000, isDebtLocked: false },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await act(async () => {
      await useRiderStore.getState().fetchRiderProfile();
    });

    const state = useRiderStore.getState();
    expect(state.isAccountSuspended).toBe(false);
    expect(state.suspensionReason).toBeNull();
    expect(state.activeTab).toBe('home');
    expect(state.accountStatusNotice?.type).toBe('reactivated');
  });

  it('triggers Debt Lock Cleared notice when shift summary transitions from locked to unlocked', async () => {
    useRiderStore.setState({
      isLoggedIn: true,
      simulationMode: false,
      authToken: 'test-token',
      isDebtLocked: true,
      walletBalanceKobo: -550000,
    });

    const fetchMock = vi.spyOn(window, 'fetch');
    // First hydration sets hasHydratedShiftOnce = true with isDebtLocked: true
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          walletBalanceKobo: -550000,
          isDebtLocked: true,
          todayEarningsKobo: 0,
          todayTripCount: 0,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await act(async () => {
      await useRiderStore.getState().fetchShiftSummary();
    });
    expect(useRiderStore.getState().debtLockNotice).toBeNull();

    // Subsequent fetch returns unlocked -> shows Debt Lock Cleared notice
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          walletBalanceKobo: 0,
          isDebtLocked: false,
          todayEarningsKobo: 0,
          todayTripCount: 0,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await act(async () => {
      await useRiderStore.getState().fetchShiftSummary();
    });

    expect(useRiderStore.getState().isDebtLocked).toBe(false);
    expect(useRiderStore.getState().debtLockNotice?.type).toBe('cleared');
    expect(useRiderStore.getState().debtLockNotice?.title).toBe('Debt Lock Cleared!');
  });

  it('keeps #screen-home mounted when switching tabs and handles hardware back without exiting', async () => {
    useRiderStore.setState({
      isLoggedIn: true,
      simulationMode: true,
      kycStatus: 'approved',
      isAccountSuspended: false,
      activeTab: 'home',
    });

    const { container } = render(<App />);

    const homeSection = container.querySelector('#screen-home');
    expect(homeSection).not.toBeNull();
    expect(homeSection?.className).toContain('active');
    expect(homeSection?.className).not.toContain('hidden');

    // Switch to Settings tab -> #screen-home stays mounted (hidden), never unmounted
    act(() => {
      useRiderStore.getState().setActiveTab('settings');
    });

    await waitFor(() => {
      const hiddenHome = container.querySelector('#screen-home');
      expect(hiddenHome).not.toBeNull();
      expect(hiddenHome?.className).toContain('hidden');
    });

    // Hardware back returns from Settings -> Home instead of exiting
    let handled = false;
    act(() => {
      handled = nativeLifecycleService.dispatchHardwareBack();
    });
    expect(handled).toBe(true);
    expect(useRiderStore.getState().activeTab).toBe('home');
  });

  it('persists and restores map viewport and sanitized OpenFreeMap style in localStorage', () => {
    saveCachedMapViewport({
      lat: 6.593312,
      lng: 3.342145,
      zoom: 14.5,
      styleMode: 'satellite',
    });

    const restoredViewport = loadCachedMapViewport();
    expect(restoredViewport).toMatchObject({
      lat: 6.593312,
      lng: 3.342145,
      zoom: 14.5,
      styleMode: 'satellite',
    });

    const styleUrl = 'https://tiles.openfreemap.org/styles/positron';
    const sampleStyle = { version: 8, layers: [] };
    saveCachedMapStyle(styleUrl, sampleStyle);
    expect(loadCachedMapStyle(styleUrl)).toEqual(sampleStyle);
  });
});
