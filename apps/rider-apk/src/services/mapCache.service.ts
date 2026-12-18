/**
 * Offline & Persistent Map Cache Utilities for the Bayniks Rider App.
 *
 * - Registers `/sw-map-cache.js` for stale-while-revalidate tile & style caching.
 * - Persists the last map viewport (`lat`, `lng`, `zoom`, `styleMode`) in `localStorage`
 *   so reopening or switching back to the map restores the exact camera immediately.
 * - Caches the sanitized OpenFreeMap style JSON in `localStorage` with a 24h TTL.
 */

export const RIDER_MAP_CACHE_NAME = 'bayniks-rider-map-cache-v1';
const VIEWPORT_STORAGE_KEY = 'bayniks_rider_last_map_viewport_v1';
const STYLE_CACHE_STORAGE_KEY = 'bayniks_rider_map_style_cache_v1';
const STYLE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export type RiderCachedStyleMode = 'osm' | 'satellite' | 'dark' | 'street';

export interface CachedMapViewport {
  lat: number;
  lng: number;
  zoom: number;
  styleMode?: RiderCachedStyleMode;
  updatedAt: number;
}

export function loadCachedMapViewport(): CachedMapViewport | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(VIEWPORT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedMapViewport>;
    if (
      typeof parsed.lat !== 'number' ||
      typeof parsed.lng !== 'number' ||
      typeof parsed.zoom !== 'number' ||
      !Number.isFinite(parsed.lat) ||
      !Number.isFinite(parsed.lng) ||
      !Number.isFinite(parsed.zoom)
    ) {
      return null;
    }
    const validModes: RiderCachedStyleMode[] = ['osm', 'satellite', 'dark', 'street'];
    return {
      lat: parsed.lat,
      lng: parsed.lng,
      zoom: parsed.zoom,
      styleMode: validModes.includes(parsed.styleMode as RiderCachedStyleMode)
        ? (parsed.styleMode as RiderCachedStyleMode)
        : 'osm',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveCachedMapViewport(viewport: {
  lat: number;
  lng: number;
  zoom: number;
  styleMode?: RiderCachedStyleMode;
}): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (
    !Number.isFinite(viewport.lat) ||
    !Number.isFinite(viewport.lng) ||
    !Number.isFinite(viewport.zoom)
  ) {
    return;
  }
  try {
    const payload: CachedMapViewport = {
      lat: Number(viewport.lat.toFixed(6)),
      lng: Number(viewport.lng.toFixed(6)),
      zoom: Number(viewport.zoom.toFixed(2)),
      styleMode: viewport.styleMode,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(VIEWPORT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedMapStyle(url: string): any | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STYLE_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { url?: string; cachedAt?: number; style?: any };
    if (parsed.url !== url || !parsed.style || typeof parsed.cachedAt !== 'number') {
      return null;
    }
    if (Date.now() - parsed.cachedAt > STYLE_CACHE_TTL_MS) {
      return null;
    }
    return parsed.style;
  } catch {
    return null;
  }
}

export function saveCachedMapStyle(url: string, style: any): void {
  if (typeof window === 'undefined' || !window.localStorage || !style) return;
  try {
    window.localStorage.setItem(
      STYLE_CACHE_STORAGE_KEY,
      JSON.stringify({ url, cachedAt: Date.now(), style })
    );
  } catch {
    // Ignore quota limits
  }
}

export async function registerRiderMapCacheWorker(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if ((import.meta as any)?.env?.MODE === 'test') return false;
  if (!('serviceWorker' in navigator)) return false;

  try {
    await navigator.serviceWorker.register('/sw-map-cache.js', { scope: '/' });
    return true;
  } catch {
    return false;
  }
}

export async function getCachedMapTileCount(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const cache = await window.caches.open(RIDER_MAP_CACHE_NAME);
    const keys = await cache.keys();
    return keys.length;
  } catch {
    return 0;
  }
}

export async function clearCachedMapTiles(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.removeItem(STYLE_CACHE_STORAGE_KEY);
  } catch {
    // Ignore
  }
  if ('caches' in window) {
    try {
      await window.caches.delete(RIDER_MAP_CACHE_NAME);
    } catch {
      // Ignore
    }
  }
}

