import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';

describe('GET /api/v1/maps/directions', () => {
  const app = createApp();

  beforeAll(() => {
    // Ensure offline deterministic fallback when no external key is set in unit test runner
  });

  it('returns 400 when coordinates are missing or invalid', async () => {
    const res = await request(app).get('/api/v1/maps/directions?originLat=abc&originLng=3.34');
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Valid originLat');
  });

  it('returns 200 with road path, steps, distanceKm, and durationMinutes', async () => {
    const res = await request(app).get(
      '/api/v1/maps/directions?originLat=6.5933&originLng=3.3421&destLat=6.5186&destLng=3.3712'
    );
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.path)).toBe(true);
    expect(res.body.path.length).toBeGreaterThanOrEqual(2);
    expect(Array.isArray(res.body.steps)).toBe(true);
    expect(res.body.steps.length).toBeGreaterThanOrEqual(1);
    expect(typeof res.body.distanceKm).toBe('number');
    expect(typeof res.body.durationMinutes).toBe('number');
  });
});
