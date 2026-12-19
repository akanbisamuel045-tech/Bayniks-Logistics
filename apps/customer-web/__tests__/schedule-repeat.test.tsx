import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ScheduleDeliveryView } from '../components/ScheduleDeliveryView';
import { RepeatDeliveryView, RepeatRoute } from '../components/RepeatDeliveryView';
import { ThemeProvider } from '../components/ThemeProvider';

// Mock Next.js navigation
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('Stage 10: Schedule Delivery & Repeat Order Suite', () => {
  beforeEach(() => {
    mockPush.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('1. ScheduleDeliveryView Component', () => {
    it('renders Bolt-style Scheduled delivery route step with framed inputs and distance suggestions (no parcel size)', () => {
      render(
        <ThemeProvider>
          <ScheduleDeliveryView
            defaultPickup="12 Commercial Avenue, Sabo Yaba, Lagos"
            defaultPickupLandmark="Near Ozone Cinemas"
          />
        </ThemeProvider>
      );

      expect(screen.getByText('Scheduled delivery route')).toBeDefined();
      expect(screen.getByTestId('schedule-pickup-search-input')).toBeDefined();
      expect(screen.getByTestId('schedule-dropoff-search-input')).toBeDefined();
      expect(screen.getByTestId('schedule-route-suggestions')).toBeDefined();
      expect(screen.queryByTestId('mobile-package-size-selector')).toBeNull();
      expect(screen.queryByLabelText(/Package Size Tier/i)).toBeNull();
    });

    it('walks route -> Select pickup time -> custom Calendar & Time modals -> details checkout', () => {
      const onConfirmMock = vi.fn();

      render(
        <ThemeProvider>
          <ScheduleDeliveryView onConfirmSchedule={onConfirmMock} />
        </ThemeProvider>
      );

      // Step 1: Select popular suggestion to advance smoothly to Step 2
      fireEvent.click(screen.getByText('Shoprite Ikeja City Mall'));
      expect(screen.getByText('Select pickup time')).toBeDefined();
      expect(screen.getByText('From 30 min to 90 days in advance')).toBeDefined();

      // Open custom Calendar modal & pick date
      fireEvent.click(screen.getByTestId('schedule-date-picker-btn'));
      expect(screen.getByTestId('schedule-calendar-modal')).toBeDefined();
      fireEvent.click(screen.getByTestId('schedule-calendar-ok'));

      // Open custom Time Picker modal & choose 15:00
      fireEvent.click(screen.getByTestId('schedule-time-picker-btn'));
      expect(screen.getByTestId('schedule-time-modal')).toBeDefined();
      fireEvent.change(screen.getByTestId('schedule-hour-input'), { target: { value: '15' } });
      fireEvent.change(screen.getByTestId('schedule-minute-input'), { target: { value: '00' } });
      fireEvent.click(screen.getByTestId('schedule-time-ok'));

      expect(screen.getByTestId('schedule-estimated-dropoff')).toBeDefined();
      expect(screen.getByText('15:00')).toBeDefined();

      // Advance to Step 3 & submit
      fireEvent.click(screen.getByTestId('schedule-continue-btn'));
      fireEvent.click(screen.getByRole('button', { name: /Continue to Scheduled Checkout/i }));

      expect(onConfirmMock).toHaveBeenCalledTimes(1);
      const reservation = onConfirmMock.mock.calls[0]![0];
      expect(reservation.timeSlot).toBe('15:00');
      expect(reservation.scheduledFor).toBeDefined();
      expect(reservation.totalKobo).toBeGreaterThan(0);
      expect(mockPush).toHaveBeenCalledWith('/shipment/confirm');
    });
  });

  describe('2. RepeatDeliveryView Component', () => {
    it('renders hero metrics strip and default repeat templates', () => {
      render(
        <ThemeProvider>
          <RepeatDeliveryView walletBalanceKobo={4520000} />
        </ThemeProvider>
      );

      expect(screen.getByText(/Smart Route Memory/i)).toBeDefined();
      expect(screen.getByText(/4 Saved/i)).toBeDefined();
      expect(screen.getByText(/Tech Store → Lekki Phase 1/i)).toBeDefined();
      expect(screen.getByText(/VI Corporate HQ → Ikoyi Crescent/i)).toBeDefined();
      expect(screen.getByText(/Central Warehouse → Ikeja GRA Hub/i)).toBeDefined();
      expect(screen.getByText(/Home Residence → Maryland Mall/i)).toBeDefined();
    });

    it('filters routes dynamically by search query and category pills', () => {
      render(
        <ThemeProvider>
          <RepeatDeliveryView />
        </ThemeProvider>
      );

      // Search for "Contracts"
      const searchInput = screen.getByPlaceholderText(/Search past routes/i);
      fireEvent.change(searchInput, { target: { value: 'Contracts' } });

      expect(screen.getByText(/VI Corporate HQ → Ikoyi Crescent/i)).toBeDefined();
      expect(screen.queryByText(/Tech Store → Lekki Phase 1/i)).toBeNull();

      // Clear search
      const clearBtn = screen.getByRole('button', { name: /Clear Search/i });
      fireEvent.click(clearBtn);

      // Filter by Favorites category
      const favFilterBtn = screen.getByRole('button', { name: /Favorites/i });
      fireEvent.click(favFilterBtn);

      expect(screen.getByText(/Tech Store → Lekki Phase 1/i)).toBeDefined();
      expect(screen.getByText(/VI Corporate HQ → Ikoyi Crescent/i)).toBeDefined();
      expect(screen.queryByText(/Central Warehouse → Ikeja GRA Hub/i)).toBeNull();
    });

    it('toggles favorite star state on a repeat route card', () => {
      render(
        <ThemeProvider>
          <RepeatDeliveryView />
        </ThemeProvider>
      );

      const favBtn = screen.getByLabelText(/Toggle favorite for Tech Store → Lekki Phase 1/i);
      expect(favBtn).toBeDefined();

      fireEvent.click(favBtn);
      expect(screen.getByText(/Removed from Favorites/i)).toBeDefined();
    });

    it('opens 1-Tap Re-Order modal and confirms re-dispatch', () => {
      const onConfirmReOrderMock = vi.fn();

      render(
        <ThemeProvider>
          <RepeatDeliveryView
            onConfirmReOrder={onConfirmReOrderMock}
            walletBalanceKobo={5000000}
          />
        </ThemeProvider>
      );

      // Click 1-Tap Re-Order on first card
      const reOrderBtns = screen.getAllByRole('button', { name: /1-Tap Re-Order/i });
      fireEvent.click(reOrderBtns[0]!);

      // Modal opens
      expect(screen.getByText(/Instant 1-Tap Re-Dispatch/i)).toBeDefined();
      expect(screen.getByText(/Michael Chen • \+234 812 990 3412/i)).toBeDefined();
      expect(screen.getByText('₦50,000')).toBeDefined(); // Wallet balance

      // Confirm
      const confirmDispatchBtn = screen.getByRole('button', { name: /Confirm 1-Tap Re-Order/i });
      fireEvent.click(confirmDispatchBtn);

      // Fast forward fake timer for dispatch simulation
      act(() => {
        vi.advanceTimersByTime(750);
      });

      expect(onConfirmReOrderMock).toHaveBeenCalledTimes(1);
      expect(onConfirmReOrderMock.mock.calls[0]![0].id).toBe('rep-1');
    });

    it('navigates to customization via Customize button', () => {
      const onCustomMock = vi.fn();

      render(
        <ThemeProvider>
          <RepeatDeliveryView onCustomDispatch={onCustomMock} />
        </ThemeProvider>
      );

      const customizeBtns = screen.getAllByRole('button', { name: /Customize/i });
      fireEvent.click(customizeBtns[0]!);

      expect(onCustomMock).toHaveBeenCalledTimes(1);
      expect(onCustomMock.mock.calls[0]![0].id).toBe('rep-1');
    });
  });
});
