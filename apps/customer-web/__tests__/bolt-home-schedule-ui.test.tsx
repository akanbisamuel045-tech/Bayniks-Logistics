import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { ScheduleDeliveryView } from '../components/ScheduleDeliveryView';
import { ThemeProvider } from '../components/ThemeProvider';
import { RECENT_SEARCHES_STORAGE_KEY } from '../lib/locationSearch';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockPush,
    prefetch: vi.fn(),
  }),
}));

describe('Bolt-Style Home Sheet & Schedule UI/Animation Upgrades', () => {
  beforeEach(() => {
    mockPush.mockClear();
    sessionStorage.clear();
    localStorage.clear();
  });

  it('cycles MobileCustomerHome sheet cleanly across collapsed -> half (50%, max 3 recents) -> expanded (100%) -> collapsed', () => {
    // Seed 5 recent searches
    localStorage.setItem(
      RECENT_SEARCHES_STORAGE_KEY,
      JSON.stringify([
        { id: 'r1', mainText: 'Recent One', secondaryText: 'Ikeja', timestamp: 5 },
        { id: 'r2', mainText: 'Recent Two', secondaryText: 'Yaba', timestamp: 4 },
        { id: 'r3', mainText: 'Recent Three', secondaryText: 'Lekki', timestamp: 3 },
        { id: 'r4', mainText: 'Recent Four', secondaryText: 'Surulere', timestamp: 2 },
        { id: 'r5', mainText: 'Recent Five', secondaryText: 'Victoria Island', timestamp: 1 },
      ])
    );

    render(<MobileCustomerHome onOpenSchedule={vi.fn()} onSelectDestination={vi.fn()} />);

    // Default collapsed: only "Where to?" search bar visible
    const collapsedSheet = screen.getByTestId('mobile-home-collapsed-sheet');
    expect(collapsedSheet.getAttribute('data-sheet-state')).toBe('collapsed');
    expect(screen.queryByTestId('home-quick-actions-grid')).toBeNull();
    expect(screen.queryByTestId('recent-searches-section')).toBeNull();

    // Swipe up directly on the "Where to?" bar -> half (50%)
    const whereToBtn = screen.getByText('Where to?');
    fireEvent.pointerDown(whereToBtn, { clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(whereToBtn, { clientY: 510, pointerId: 1 });
    fireEvent.pointerUp(whereToBtn, { clientY: 510, pointerId: 1 });

    const halfSheet = screen.getByTestId('mobile-home-expanded-sheet');
    expect(halfSheet.getAttribute('data-sheet-state')).toBe('half');
    expect(halfSheet.className).toContain('h-[50%]');
    expect(screen.getByTestId('home-quick-actions-grid')).toBeDefined();
    expect(screen.getByText('Recent One')).toBeDefined();
    expect(screen.getByText('Recent Two')).toBeDefined();
    expect(screen.getByText('Recent Three')).toBeDefined();
    expect(screen.queryByText('Recent Four')).toBeNull();
    expect(screen.queryByText('Recent Five')).toBeNull();
    expect(screen.queryByText('Verify your identity')).toBeNull();
    expect(screen.queryByText('Always arrive on time')).toBeNull();

    // Swipe up again -> expanded (100%)
    fireEvent.pointerDown(halfSheet, { clientY: 500, pointerId: 2 });
    fireEvent.pointerMove(halfSheet, { clientY: 380, pointerId: 2 });
    fireEvent.pointerUp(halfSheet, { clientY: 380, pointerId: 2 });

    const expandedSheet = screen.getByTestId('mobile-home-expanded-sheet');
    expect(expandedSheet.getAttribute('data-sheet-state')).toBe('expanded');
    expect(expandedSheet.className).toContain('h-full');
    expect(screen.getByTestId('mobile-pickup-pin-bar')).toBeDefined();
    expect(screen.getByText('Verify your identity')).toBeDefined();
    expect(screen.getByText('Always arrive on time')).toBeDefined();
    expect(screen.getByText('Recent Four')).toBeDefined();
    expect(screen.getByText('Recent Five')).toBeDefined();

    // Swipe down -> half -> collapsed
    fireEvent.pointerDown(expandedSheet, { clientY: 120, pointerId: 3 });
    fireEvent.pointerMove(expandedSheet, { clientY: 220, pointerId: 3 });
    fireEvent.pointerUp(expandedSheet, { clientY: 220, pointerId: 3 });
    expect(
      screen.getByTestId('mobile-home-expanded-sheet').getAttribute('data-sheet-state')
    ).toBe('half');

    fireEvent.pointerDown(screen.getByTestId('mobile-home-expanded-sheet'), {
      clientY: 450,
      pointerId: 4,
    });
    fireEvent.pointerMove(screen.getByTestId('mobile-home-expanded-sheet'), {
      clientY: 560,
      pointerId: 4,
    });
    fireEvent.pointerUp(screen.getByTestId('mobile-home-expanded-sheet'), {
      clientY: 560,
      pointerId: 4,
    });
    expect(
      screen.getByTestId('mobile-home-collapsed-sheet').getAttribute('data-sheet-state')
    ).toBe('collapsed');
  });

  it('renders Bolt-style ScheduleDeliveryView strictly in Black & Atomic Orange (no emerald/green classes)', () => {
    const { container } = render(
      <ThemeProvider>
        <ScheduleDeliveryView />
      </ThemeProvider>
    );

    expect(container.innerHTML).not.toMatch(/\bbg-emerald-|\bbg-green-|\btext-emerald-|\btext-green-/);
    expect(screen.getByText('Scheduled delivery route')).toBeDefined();

    // Swap button toggles pickup & dropoff inputs
    const pickupInput = screen.getByTestId('schedule-pickup-search-input') as HTMLInputElement;
    const dropoffInput = screen.getByTestId('schedule-dropoff-search-input') as HTMLInputElement;
    fireEvent.change(dropoffInput, { target: { value: 'Ikoyi' } });
    const prevPickup = pickupInput.value;
    fireEvent.click(screen.getByLabelText('Swap pickup and dropoff'));
    expect(pickupInput.value).toBe('Ikoyi');
    expect(dropoffInput.value).toBe(prevPickup);
  });

  it('renders normal dispatch delivery with the same Bolt route UI while skipping Select pickup time', () => {
    render(
      <ThemeProvider>
        <ScheduleDeliveryView mode="dispatch" />
      </ThemeProvider>
    );

    expect(screen.getByText('Dispatch delivery route')).toBeDefined();
    fireEvent.click(screen.getByText('Shoprite Ikeja City Mall'));

    // Must skip "Select pickup time" and land straight on Confirm delivery details
    expect(screen.queryByText('Select pickup time')).toBeNull();
    expect(screen.getByText('Instant Dispatch')).toBeDefined();
    expect(screen.getByText('Confirm delivery details')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Continue Payment/i }));
    const draft = JSON.parse(sessionStorage.getItem('bayniks-active-draft-shipment')!);
    expect(draft.scheduledFor).toBeUndefined();
    expect(mockPush).toHaveBeenCalledWith('/shipment/confirm');
  });
});

