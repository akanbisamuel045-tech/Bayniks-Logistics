// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import {
  RIDER_POI_CATEGORIES,
  searchMapLocations,
  inferRiderPlaceCategory,
} from '../utils/locationSearch';
import { MapLocationSearchSheet } from '../components/sheets/MapLocationSearchSheet';

vi.mock('../utils/audioChimes', () => ({
  playKeypadChime: vi.fn(),
  playMissionAcceptChime: vi.fn(),
  playErrorChime: vi.fn(),
}));

describe('Rider App POI Location Search (Offices, Stores, Hospitals, Hotels, Fuel)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('finds Nigerian offices, stores, hospitals, hotels, and fuel stations with distance calculation', async () => {
    expect(RIDER_POI_CATEGORIES.map((c) => c.id)).toEqual(
      expect.arrayContaining(['office', 'store', 'hospital', 'hotel', 'fuel', 'bank'])
    );

    const ikeja = { lat: 6.5933, lng: 3.3421 };

    const hospitals = await searchMapLocations('hospitals', ikeja);
    expect(hospitals.length).toBeGreaterThan(0);
    expect(hospitals.some((p) => p.category === 'hospital')).toBe(true);
    expect(typeof hospitals[0]!.distanceKm).toBe('number');
    expect(hospitals[0]!.label.toLowerCase()).toContain('lasuth');

    const hotels = await searchMapLocations('hotels', ikeja);
    expect(hotels.length).toBeGreaterThan(0);
    expect(hotels.some((p) => p.category === 'hotel')).toBe(true);

    const offices = await searchMapLocations('offices', ikeja);
    expect(offices.length).toBeGreaterThan(0);
    expect(offices.some((p) => p.category === 'office')).toBe(true);

    const fuel = await searchMapLocations('fuel', ikeja);
    expect(fuel.length).toBeGreaterThan(0);
    expect(fuel.some((p) => p.category === 'fuel')).toBe(true);

    expect(inferRiderPlaceCategory('Civic Towers Office')).toBe('office');
    expect(inferRiderPlaceCategory('TotalEnergies Filling Station')).toBe('fuel');
  });

  it('renders POI category chips in MapLocationSearchSheet and displays matching results with badges', async () => {
    const onSelectPlace = vi.fn();
    render(
      <MapLocationSearchSheet
        isOpen={true}
        onClose={vi.fn()}
        onSelectPlace={onSelectPlace}
        onUseRealLocation={vi.fn()}
        currentLocation={{ lat: 6.5933, lng: 3.3421 }}
      />
    );

    expect(screen.getByTestId('rider-poi-category-chips')).toBeDefined();
    fireEvent.click(screen.getByTestId('rider-poi-chip-hospital'));

    await waitFor(() => {
      expect(screen.getByText(/LASUTH/i)).toBeDefined();
    });
  });
});

