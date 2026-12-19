import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  CUSTOMER_POI_CATEGORIES,
  matchCuratedPlaces,
  inferCustomerPlaceCategory,
} from '../lib/locationSearch';
import { ScheduleDeliveryView } from '../components/ScheduleDeliveryView';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => '/schedule',
}));

describe('Customer Web POI Location Search & Quick Category Chips', () => {
  afterEach(() => {
    cleanup();
  });

  it('matches Nigerian offices, stores, hospitals, hotels, banks, and pharmacies', () => {
    expect(CUSTOMER_POI_CATEGORIES.map((c) => c.id)).toEqual(
      expect.arrayContaining(['office', 'store', 'hospital', 'hotel', 'restaurant', 'pharmacy', 'bank', 'mall'])
    );

    const hospitals = matchCuratedPlaces('hospitals');
    expect(hospitals.length).toBeGreaterThan(0);
    expect(hospitals.some((p) => p.category === 'hospital')).toBe(true);

    const hotels = matchCuratedPlaces('hotels');
    expect(hotels.length).toBeGreaterThan(0);
    expect(hotels.some((p) => p.category === 'hotel')).toBe(true);

    const offices = matchCuratedPlaces('offices');
    expect(offices.length).toBeGreaterThan(0);
    expect(offices.some((p) => p.category === 'office')).toBe(true);

    const stores = matchCuratedPlaces('stores');
    expect(stores.length).toBeGreaterThan(0);
    expect(stores.some((p) => p.category === 'store')).toBe(true);

    expect(inferCustomerPlaceCategory('Evercare Hospital Lekki')).toBe('hospital');
    expect(inferCustomerPlaceCategory('Lagos Marriott Hotel Ikeja')).toBe('hotel');
  });

  it('renders quick POI category chips in ScheduleDeliveryView and filters suggestions on tap', () => {
    render(<ScheduleDeliveryView mode="dispatch" />);

    expect(screen.getByTestId('route-poi-category-chips')).toBeDefined();
    expect(screen.getByTestId('route-poi-chip-office')).toBeDefined();
    expect(screen.getByTestId('route-poi-chip-store')).toBeDefined();
    expect(screen.getByTestId('route-poi-chip-hospital')).toBeDefined();
    expect(screen.getByTestId('route-poi-chip-hotel')).toBeDefined();

    fireEvent.click(screen.getByTestId('route-poi-chip-hospital'));
    expect(screen.getAllByText(/LASUTH|LUTH|Reddington/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId('route-poi-chip-hotel'));
    expect(screen.getAllByText(/Marriott|Radisson|Eko Hotel/i).length).toBeGreaterThan(0);
  });
});
