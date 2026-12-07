// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { RiderKycScreen } from '../components/RiderKycScreen';
import { useRiderStore } from '../store/riderStore';

vi.mock('../utils/audioChimes', () => ({
  playKeypadChime: vi.fn(),
  playMissionAcceptChime: vi.fn(),
  playErrorChime: vi.fn(),
}));

describe('Stage R5: KYC Document Uploads, Error Surfacing, /riders/me Hydration & POD Upload', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    useRiderStore.setState({
      isLoggedIn: true,
      simulationMode: false,
      authToken: 'jwt-r5-rider',
      kycStatus: 'not_submitted',
      kycRejectionReason: null,
      isSubmitting: false,
      kycDocuments: {
        nin: '',
        dateOfBirth: '',
        residentialAddress: '',
        nextOfKinName: '',
        nextOfKinPhone: '',
        vehicleType: 'bike',
        plateNumber: '',
        lasdriNumber: '',
        ridersCardNumber: '',
      },
    });
  });

  it('hydrates kycStatus, rejection reason, and plateNumber from GET /api/v1/riders/me on boot', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: RequestInfo | URL) => {
      if (String(url).includes('/api/v1/riders/me')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user: { fullName: 'Musa Bello', isVerified: true },
            profile: {
              kycStatus: 'rejected',
              kycRejectionReason: 'Permit expiry date cropped out',
              plateNumber: 'KJA-505-AA',
              vehicleType: 'bike',
              ridersCardNumber: 'RC-50501',
              ridersCardDocumentUrl: 'https://cdn.bayniks.ng/kyc/permit.jpg',
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }) as unknown as typeof fetch;

    await useRiderStore.getState().fetchRiderProfile('http://localhost:4000');

    const s = useRiderStore.getState();
    expect(s.kycStatus).toBe('rejected');
    expect(s.kycRejectionReason).toBe('Permit expiry date cropped out');
    expect(s.plateNumber).toBe('KJA-505-AA');
    expect(s.kycDocuments.ridersCardDocumentUrl).toBe('https://cdn.bayniks.ng/kyc/permit.jpg');
  });

  it('uploads KYC doc image to /api/v1/uploads/image first and displays API error without closing on failure', async () => {
    const onComplete = vi.fn();
    useRiderStore.setState({
      kycDocuments: {
        nin: '12345678901',
        dateOfBirth: '1994-03-10',
        residentialAddress: '10 Allen Ave, Ikeja',
        nextOfKinName: 'Amina Bello',
        nextOfKinPhone: '+2348099988877',
        vehicleType: 'bike',
        plateNumber: 'INVALID-PLATE',
        lasdriNumber: 'LSD-991',
        ridersCardNumber: 'RC-99911',
        ridersCardDocumentUrl: 'data:image/jpeg;base64,aGVsbG8=',
        licensePhotoUrl: 'data:image/jpeg;base64,aGVsbG8=',
      },
    });

    const fetchSpy = vi.fn().mockImplementation(async (url: RequestInfo | URL) => {
      if (String(url).includes('/api/v1/uploads/image')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({ ok: true, url: 'http://localhost:4000/uploads/kyc/card.jpg' }),
        };
      }
      if (String(url).includes('/api/v1/riders/onboard')) {
        return {
          ok: false,
          status: 400,
          json: async () => ({
            error: 'Validation failed',
            issues: [{ message: 'Plate number must match standard Nigerian format ABC-123-DE' }],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    render(<RiderKycScreen onBack={vi.fn()} onComplete={onComplete} />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Submit registration/i }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('kyc-submit-error').textContent).toContain('ABC-123-DE');
    });
    expect(onComplete).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/uploads/image'),
      expect.anything()
    );
  });

  it('uploads compressed POD photo to /api/v1/uploads/image before calling verify-delivery', async () => {
    useRiderStore.setState({
      activeOrder: {
        _id: 'ord-r5-pod',
        trackingCode: 'LGS-505999',
        status: 'in_transit',
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        totalFareKobo: 250000,
        riderEarningKobo: 212500,
        estimatedDistanceKm: 5.1,
        pickup: {
          address: 'Yaba',
          landmark: 'Sabo',
          location: { lat: 6.51, lng: 3.37 },
          contactName: 'Sender',
          contactPhone: '+2348011111111',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Receiver',
            recipientPhone: '+2348022222222',
            dropoffAddress: 'VI',
            dropoffLandmark: 'Adeola',
            dropoffLocation: { lat: 6.42, lng: 3.42 },
            packageDescription: 'Box',
            status: 'en_route',
          },
        ],
      },
    });

    const fetchSpy = vi.fn().mockImplementation(async (url: RequestInfo | URL) => {
      if (String(url).includes('/api/v1/uploads/image')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({ ok: true, url: 'http://localhost:4000/uploads/pod/verified-stop-1.jpg' }),
        };
      }
      if (String(url).includes('/api/v1/dispatch/orders/ord-r5-pod/verify-delivery')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            order: {
              ...useRiderStore.getState().activeOrder,
              status: 'delivered',
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    const res = await useRiderStore
      .getState()
      .verifyDeliveryPin('4829', 'data:image/jpeg;base64,cG9k', 12000, 1, 'http://localhost:4000');

    expect(res.success).toBe(true);
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      'http://localhost:4000/api/v1/uploads/image',
      expect.objectContaining({ method: 'POST' })
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      'http://localhost:4000/api/v1/dispatch/orders/ord-r5-pod/verify-delivery',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('http://localhost:4000/uploads/pod/verified-stop-1.jpg'),
      })
    );
  });
});

