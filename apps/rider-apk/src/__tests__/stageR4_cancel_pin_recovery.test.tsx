// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, within, cleanup, waitFor } from '@testing-library/react';
import { RiderCockpitMapHome } from '../components/RiderCockpitMapHome';
import { FullMapScreen } from '../components/FullMapScreen';
import { PinVerificationModal } from '../components/PinVerificationModal';
import { DispatchOfferSheet } from '../components/sheets/DispatchOfferSheet';
import { useRiderStore } from '../store/riderStore';

vi.mock('../components/map/BayniksLiveMap', () => ({
  BayniksLiveMap: () => <div data-testid="mock-live-map" />,
}));

vi.mock('../utils/audioChimes', () => ({
  playKeypadChime: vi.fn(),
  playMissionAcceptChime: vi.fn(),
  playDispatchOfferChime: vi.fn(),
  playVerifiedSuccessChime: vi.fn(),
  playErrorChime: vi.fn(),
  playDispatchChime: vi.fn(),
  playSuccessChime: vi.fn(),
  playAlertChime: vi.fn(),
}));

describe('Stage R4: Order Cancel API, Strict PIN Gates, Accessible POD & Active Trip Recovery', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    useRiderStore.setState({
      isLoggedIn: true,
      simulationMode: true,
      authToken: null,
      riderStatus: 'busy',
      tripPhase: 'arriving_pickup',
      todayEarningsKobo: 500000,
      walletBalanceKobo: 250000,
      deliveryHistory: [],
      tripPriceConfirmation: null,
      incomingOffer: null,
      activeOrder: {
        _id: 'ord-r4-100',
        trackingCode: 'LGS-404001',
        status: 'rider_assigned',
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        totalFareKobo: 300000,
        riderEarningKobo: 255000,
        estimatedDistanceKm: 4.1,
        pickup: {
          address: 'Computer Village, Ikeja, Lagos',
          landmark: 'Opposite Slot',
          location: { lat: 6.5933, lng: 3.3421 },
          contactName: 'Tunde Sender',
          contactPhone: '+2348012345678',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Amaka Recipient',
            recipientPhone: '+2348098765432',
            dropoffAddress: 'Adeola Odeku, Victoria Island, Lagos',
            dropoffLandmark: 'Zenith Towers',
            dropoffLocation: { lat: 6.4294, lng: 3.4167 },
            packageDescription: 'Electronics parcel',
            status: 'pending',
          },
        ],
      },
    });
  });

  it('cancels active trip via cancel modal + backend endpoint without crediting earnings or calling completeCurrentTrip', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, order: { _id: 'ord-r4-100', status: 'cancelled' } }),
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    useRiderStore.setState({
      simulationMode: false,
      authToken: 'jwt-live-rider-r4',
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

    // Role parity: shows Sender name at pickup
    expect(screen.getByText(/Sender: Tunde Sender/i)).toBeDefined();

    // Open Route details and click Cancel trip
    fireEvent.click(screen.getByTestId('route-details-toggle-btn'));
    fireEvent.click(screen.getByTestId('route-cancel-trip-btn'));

    const cancelModal = screen.getByTestId('cancel-trip-modal');
    expect(cancelModal).toBeDefined();

    fireEvent.change(within(cancelModal).getByTestId('cancel-reason-input'), {
      target: { value: 'Chain snapped near Maryland' },
    });

    await act(async () => {
      fireEvent.click(within(cancelModal).getByTestId('confirm-cancel-trip-btn'));
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/orders/ord-r4-100/cancel'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ reason: 'Chain snapped near Maryland' }),
      })
    );

    const state = useRiderStore.getState();
    expect(state.tripPhase).toBe('idle');
    expect(state.riderStatus).toBe('available');
    expect(state.activeOrder).toBeNull();
    expect(state.todayEarningsKobo).toBe(500000); // Zero earnings credited on cancel!
    expect(state.deliveryHistory.length).toBe(0);
    expect(state.tripPriceConfirmation).toBeNull();
    expect(screen.queryByTestId('confirm-price-modal')).toBeNull();
  });

  it('advances FullMapScreen directly from at_pickup to in_transit without Pickup PIN and keeps Delivery PIN gate at dropoff', async () => {
    useRiderStore.setState({ tripPhase: 'at_pickup' });

    const { rerender } = render(<FullMapScreen isOpen={true} onClose={vi.fn()} />);

    const cta = screen.getByTestId('full-map-mission-cta');
    expect(cta.textContent).toContain('Start Delivery');
    await act(async () => {
      fireEvent.click(cta);
    });

    expect(useRiderStore.getState().tripPhase).toBe('in_transit');
    expect(screen.queryByTestId('pin-verification-modal')).toBeNull();

    // At drop-off, strictly enforces Receiver Delivery PIN + POD photo
    act(() => {
      useRiderStore.setState({ tripPhase: 'at_dropoff' });
    });
    rerender(<FullMapScreen isOpen={true} onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId('full-map-mission-cta'));
    const pinModal = screen.getByTestId('pin-verification-modal');
    expect(within(pinModal).getByText('STOP #1 PROOF OF DELIVERY')).toBeDefined();
  });

  it('renders an accessible <button> camera/upload trigger in PinVerificationModal', () => {
    render(
      <PinVerificationModal
        isOpen={true}
        mode="dropoff"
        onClose={vi.fn()}
        onSubmitPickupPin={vi.fn()}
        onSubmitDeliveryPinAndPod={vi.fn()}
      />
    );

    const uploadBtn = screen.getByTestId('pod-photo-upload-btn');
    expect(uploadBtn.tagName).toBe('BUTTON');
  });

  it('recovers active trip from GET /api/v1/dispatch/active-order on boot hydration', async () => {
    const mockOrder = useRiderStore.getState().activeOrder!;
    useRiderStore.setState({
      simulationMode: false,
      authToken: 'jwt-live-rider-r4',
      activeOrder: null,
      tripPhase: 'idle',
      riderStatus: 'available',
    });

    global.fetch = vi.fn().mockImplementation(async (url: RequestInfo | URL) => {
      if (String(url).includes('/api/v1/dispatch/active-order')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            order: { ...mockOrder, status: 'in_transit' },
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    }) as unknown as typeof fetch;

    await useRiderStore.getState().hydrateRiderData('http://localhost:4000');

    const recovered = useRiderStore.getState();
    expect(recovered.activeOrder?._id).toBe('ord-r4-100');
    expect(recovered.tripPhase).toBe('in_transit');
    expect(recovered.riderStatus).toBe('busy');
  });

  it('computes DispatchOfferSheet countdown from server expiresAt without leaking Sarah Jenkins in live mode', () => {
    useRiderStore.setState({
      simulationMode: false,
      incomingOffer: {
        orderId: 'ord-live-offer',
        trackingCode: 'LGS-505001',
        pickupAddress: 'Allen Avenue, Ikeja',
        pickupLandmark: 'Opposite Oshopey Plaza',
        estimatedDistanceKm: 3.4,
        riderEarningKobo: 195000,
        stopsCount: 1,
        expiresAt: Date.now() + 18000,
      },
    });

    render(<DispatchOfferSheet isOpen={true} onAccept={vi.fn()} onDecline={vi.fn()} />);

    const pillText = screen.getByTestId('offer-countdown-pill').textContent;
    expect(['17s', '18s']).toContain(pillText);
    expect(screen.queryByText(/Sarah Jenkins/i)).toBeNull();
    expect(screen.queryByText(/Kuchi Empire/i)).toBeNull();
  });
});

