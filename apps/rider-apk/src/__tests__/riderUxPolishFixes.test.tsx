// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { formatUserFriendlyError } from '../utils/formatError';
import { useRiderStore } from '../store/riderStore';
import { RiderKycScreen } from '../components/RiderKycScreen';
import { RiderCockpitMapHome } from '../components/RiderCockpitMapHome';
import * as nativeDevice from '../services/nativeDevice.service';

vi.mock('../utils/audioChimes', () => ({
  playKeypadChime: vi.fn(),
  playMissionAcceptChime: vi.fn(),
  playErrorChime: vi.fn(),
  playSuccessChime: vi.fn(),
  playAlertChime: vi.fn(),
}));

describe('Rider UX Polish Fixes (KYC Flash, Friendly Errors, Photo Chooser, Portrait Lock, Map Pill)', () => {
  const storageMap = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => (storageMap.has(key) ? storageMap.get(key)! : null),
    setItem: (key: string, value: string) => {
      storageMap.set(key, String(value));
    },
    removeItem: (key: string) => {
      storageMap.delete(key);
    },
    clear: () => {
      storageMap.clear();
    },
  };

  beforeEach(() => {
    storageMap.clear();
    Object.defineProperty(window, 'localStorage', {
      value: mockLocalStorage,
      configurable: true,
      writable: true,
    });
    useRiderStore.setState({
      isLoggedIn: false,
      simulationMode: false,
      authToken: null,
      refreshToken: null,
      riderUser: null,
      kycStatus: 'not_submitted',
      isHydratingProfile: false,
      isAccountSuspended: false,
      activeTab: 'home',
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('formats raw MongoDB, network, timeout, and server errors into short user-friendly messages', () => {
    expect(
      formatUserFriendlyError(
        'E11000 duplicate key error collection: logistics_db.users index: email_1 dup key: { email: "chinedu.okafor@bayniks.com" }'
      )
    ).toBe('This email is already registered. Sign in or use another email.');

    expect(
      formatUserFriendlyError(
        'E11000 duplicate key error collection: logistics_db.users index: phone_1 dup key: { phone: "+2348012345678" }'
      )
    ).toBe('This phone number is already registered. Please sign in.');

    expect(formatUserFriendlyError(new Error('Failed to fetch'))).toBe(
      'Unable to connect. Check your internet connection and try again.'
    );
    expect(formatUserFriendlyError({ name: 'AbortError', message: 'aborted' })).toBe(
      'Request timed out. Check your connection and try again.'
    );
    expect(formatUserFriendlyError('Internal Server Error')).toBe(
      'Server is temporarily busy. Please try again shortly.'
    );
    expect(formatUserFriendlyError('Invalid credentials')).toBe(
      'Incorrect phone/email or password. Please try again.'
    );
    expect(
      formatUserFriendlyError('Plate number must match standard Nigerian format ABC-123-DE')
    ).toContain('ABC-123-DE');
  });

  it('resolves /riders/me inside loginRider before flipping isLoggedIn and persists kycStatus: approved', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: RequestInfo | URL) => {
      const target = String(url);
      if (target.includes('/api/v1/auth/login')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            accessToken: 'real-jwt-approved-rider',
            refreshToken: 'real-refresh-token',
            user: {
              id: 'rider-001',
              fullName: 'Chinedu Okafor',
              phone: '+2348011122233',
              email: 'chinedu.okafor@bayniks.com',
              role: 'rider',
              isVerified: true,
            },
          }),
        };
      }
      if (target.includes('/api/v1/riders/me')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user: { fullName: 'Chinedu Okafor', isVerified: true, isSuspended: false },
            profile: {
              kycStatus: 'approved',
              plateNumber: 'KJA-404-XY',
              vehicleType: 'bike',
              status: 'available',
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }) as unknown as typeof fetch;

    const res = await useRiderStore
      .getState()
      .loginRider('chinedu.okafor@bayniks.com', 'Secret123!', 'http://localhost:4000');

    expect(res.success).toBe(true);
    const st = useRiderStore.getState();
    expect(st.isLoggedIn).toBe(true);
    expect(st.kycStatus).toBe('approved');
    expect(st.activeTab).toBe('home');
    expect(st.isHydratingProfile).toBe(false);

    const saved = JSON.parse(window.localStorage.getItem('bayniks_rider_auth') || '{}');
    expect(saved.kycStatus).toBe('approved');
    expect(saved.riderUser?.kycStatus).toBe('approved');
  });

  it('opens in-app Camera / Gallery photo chooser instead of Capacitor CameraSource.Prompt', async () => {
    const captureSpy = vi
      .spyOn(nativeDevice, 'captureNativeCameraPhoto')
      .mockResolvedValue(null);

    useRiderStore.setState({
      isLoggedIn: true,
      simulationMode: true,
      kycStatus: 'not_submitted',
    });

    render(<RiderKycScreen onBack={vi.fn()} />);

    // Open NIN slip modal and tap "Add document"
    fireEvent.click(screen.getByText(/NIN Slip/i));
    fireEvent.click(screen.getByRole('button', { name: /Add document|Replace/i }));

    expect(screen.getByTestId('kyc-photo-source-sheet')).toBeDefined();
    expect(screen.getByTestId('kyc-source-camera-btn')).toBeDefined();
    expect(screen.getByTestId('kyc-source-gallery-btn')).toBeDefined();

    // Choose Camera -> calls captureNativeCameraPhoto('camera')
    await act(async () => {
      fireEvent.click(screen.getByTestId('kyc-source-camera-btn'));
    });

    await waitFor(() => {
      expect(captureSpy).toHaveBeenCalledWith('camera');
    });
    expect(captureSpy).not.toHaveBeenCalledWith('prompt');

    // Re-open and choose Gallery -> calls captureNativeCameraPhoto('photos')
    fireEvent.click(screen.getByText(/NIN Slip/i));
    fireEvent.click(screen.getByRole('button', { name: /Add document|Replace/i }));
    await act(async () => {
      fireEvent.click(screen.getByTestId('kyc-source-gallery-btn'));
    });

    await waitFor(() => {
      expect(captureSpy).toHaveBeenCalledWith('photos');
    });
    expect(captureSpy).not.toHaveBeenCalledWith('prompt');
  });

  it('locks Android MainActivity to portrait orientation in AndroidManifest.xml', () => {
    const manifestPath = path.resolve(__dirname, '../../android/app/src/main/AndroidManifest.xml');
    const xml = fs.readFileSync(manifestPath, 'utf8');
    expect(xml).toContain('android:screenOrientation="portrait"');
  });

  it('does not render the Google Maps engine pill button on RiderCockpitMapHome', () => {
    useRiderStore.setState({
      isLoggedIn: true,
      simulationMode: true,
      kycStatus: 'approved',
      riderStatus: 'available',
    });

    render(
      <RiderCockpitMapHome
        onOpenDrawer={vi.fn()}
        onOpenSafety={vi.fn()}
        onOpenFullMap={vi.fn()}
        onOpenEarnings={vi.fn()}
        onOpenScheduledOrders={vi.fn()}
      />
    );

    expect(screen.getByTestId('cockpit-live-map')).toBeDefined();
    expect(screen.queryByTestId('cockpit-map-engine-pill')).toBeNull();
  });
});
