import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  OfflineMapsProvider,
  GoogleMapsProvider,
  inferPlaceCategory,
} from '../providers/maps.provider';

describe('Maps POI Search (Offices, Stores, Hospitals, Hotels, Banks, Pharmacies)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('infers place categories accurately from Google/OSM types and Nigerian names', () => {
    expect(inferPlaceCategory('LASUTH Ikeja')).toBe('hospital');
    expect(inferPlaceCategory('Eko Hotel & Suites', ['lodging'])).toBe('hotel');
    expect(inferPlaceCategory('Civic Towers', ['office'])).toBe('office');
    expect(inferPlaceCategory('Prince Ebeano Supermarket', ['supermarket'])).toBe('store');
    expect(inferPlaceCategory('HealthPlus Pharmacy')).toBe('pharmacy');
    expect(inferPlaceCategory('GTBank Head Office', ['bank'])).toBe('bank');
    expect(inferPlaceCategory('TotalEnergies Station', ['gas_station'])).toBe('fuel');
    expect(inferPlaceCategory('Mega Chicken Restaurant', ['restaurant'])).toBe('restaurant');
  });

  it('returns categorized Nigerian POIs for hospital, hotel, office, and store queries with location bias', async () => {
    const provider = new OfflineMapsProvider();
    const ikeja = { lat: 6.5933, lng: 3.3421 };

    const hospitals = await provider.autocomplete('hospitals', ikeja);
    expect(hospitals.length).toBeGreaterThan(0);
    expect(hospitals.some((p) => p.category === 'hospital')).toBe(true);
    // LASUTH (Ikeja) should be sorted close to Ikeja bias
    expect(hospitals[0]!.mainText.toLowerCase()).toContain('lasuth');

    const hotels = await provider.autocomplete('hotels', ikeja);
    expect(hotels.length).toBeGreaterThan(0);
    expect(hotels.some((p) => p.category === 'hotel')).toBe(true);

    const offices = await provider.autocomplete('offices', ikeja);
    expect(offices.length).toBeGreaterThan(0);
    expect(offices.some((p) => p.category === 'office')).toBe(true);

    const stores = await provider.autocomplete('stores', ikeja);
    expect(stores.length).toBeGreaterThan(0);
    expect(stores.some((p) => p.category === 'store')).toBe(true);
  });

  it('queries Google Places Text Search with location bias and returns categorized POIs', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: RequestInfo | URL) => {
      const target = String(url);
      if (target.includes('/place/textsearch/json')) {
        return {
          ok: true,
          json: async () => ({
            status: 'OK',
            results: [
              {
                place_id: 'g_hosp_1',
                name: 'Reddington Hospital Ikeja',
                formatted_address: '10 Isaac John St, Ikeja GRA, Lagos',
                types: ['hospital', 'health', 'establishment'],
                geometry: { location: { lat: 6.5851, lng: 3.3549 } },
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ status: 'ZERO_RESULTS', predictions: [] }),
      } as Response;
    });

    const provider = new GoogleMapsProvider('test-google-key');
    const results = await provider.autocomplete('hospital', { lat: 6.5933, lng: 3.3421 });

    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/place/textsearch/json'));
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('location=6.5933,3.3421'));
    expect(results.length).toBe(1);
    expect(results[0]!.mainText).toBe('Reddington Hospital Ikeja');
    expect(results[0]!.category).toBe('hospital');
    expect(results[0]!.lat).toBe(6.5851);
    expect(results[0]!.lng).toBe(3.3549);
  });
});

