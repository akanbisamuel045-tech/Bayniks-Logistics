import crypto from 'crypto';
import {
  FareEstimateRequest,
  FareEstimateResponse,
  computeFareEstimateFromRoute,
} from '@logistics/shared-types';
import { getRedisClient } from '../config/redis';
import { getMapsProvider, IMapsProvider } from '../providers/maps.provider';

export class PricingService {
  private mapsProvider: IMapsProvider;

  constructor(mapsProvider: IMapsProvider = getMapsProvider()) {
    this.mapsProvider = mapsProvider;
  }

  /**
   * Generates a deterministic cache key for a route & fare estimate request.
   */
  private generateCacheKey(request: FareEstimateRequest): string {
    const payload = {
      vehicleType: request.vehicleType,
      pickup: {
        lat: Number(request.pickup.location.lat.toFixed(5)),
        lng: Number(request.pickup.location.lng.toFixed(5)),
      },
      stops: request.stops.map((s) => ({
        lat: Number(s.location.lat.toFixed(5)),
        lng: Number(s.location.lng.toFixed(5)),
      })),
      surgeMultiplier: request.surgeMultiplier ? Number(request.surgeMultiplier.toFixed(2)) : 1.0,
    };

    const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    return `pricing:estimate:${hash}`;
  }

  /**
   * Calculates dynamic multi-stop fare with Nigerian rate card and Redis caching.
   */
  async calculateEstimate(request: FareEstimateRequest): Promise<FareEstimateResponse> {
    const cacheKey = this.generateCacheKey(request);
    const redis = getRedisClient();

    // 1. Check Redis Cache
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        const parsed: FareEstimateResponse = JSON.parse(cached);
        return {
          ...parsed,
          cached: true,
        };
      }
    } catch (err) {
      // Non-fatal if Redis read fails; proceed to compute fresh estimate
      if (process.env.NODE_ENV !== 'test') {
        console.warn('[PricingService] Redis cache lookup failed:', err);
      }
    }

    // 2. Compute Route via Maps Provider
    const pickupLoc = request.pickup.location;
    const stopLocs = request.stops.map((s) => s.location);
    const route = await this.mapsProvider.calculateRoute(pickupLoc, stopLocs);

    // 3. Apply Nigerian Logistics Rate Card + 15%/85% split via shared deterministic formula
    const response = computeFareEstimateFromRoute({
      vehicleType: request.vehicleType,
      distanceKm: route.distanceKm,
      durationMinutes: route.durationMinutes,
      extraStopsCount: Math.max(0, request.stops.length - 1),
      surgeMultiplier: request.surgeMultiplier,
      encodedPolyline: route.encodedPolyline,
    });

    // 4. Cache in Redis with 300s TTL (5 minutes)
    try {
      await redis.setex(cacheKey, 300, JSON.stringify(response));
    } catch (err) {
      if (process.env.NODE_ENV !== 'test') {
        console.warn('[PricingService] Redis cache store failed:', err);
      }
    }

    return response;
  }
}

let pricingServiceInstance: PricingService | null = null;

export function getPricingService(): PricingService {
  if (!pricingServiceInstance) {
    pricingServiceInstance = new PricingService();
  }
  return pricingServiceInstance;
}

