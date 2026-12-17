import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  FareEstimateRequest,
  FareEstimateResponse,
  computeFareEstimateFromRoute,
  haversineDistanceMeters,
  LatLng,
} from '@logistics/shared-types';
import { getRedisClient } from '../config/redis';
import { getMapsProvider, IMapsProvider } from '../providers/maps.provider';
import {
  AdminConfig,
  DEFAULT_PRICING_CONFIG,
  DEFAULT_SERVICE_AREAS,
  IAdminConfig,
  IServiceAreaZone,
} from '../models';

interface ResolvedPricingContext {
  baseFareKobo?: number;
  perKmKobo?: number;
  commissionPercent?: number;
  zoneSurgeMultiplier: number;
  appliedZoneName?: string;
  fingerprint: string;
}

export class PricingService {
  private mapsProvider: IMapsProvider;

  constructor(mapsProvider: IMapsProvider = getMapsProvider()) {
    this.mapsProvider = mapsProvider;
  }

  private async resolveLivePricingContext(pickupLoc: LatLng): Promise<ResolvedPricingContext> {
    if (mongoose.connection.readyState !== 1) {
      return { zoneSurgeMultiplier: 1, fingerprint: 'default' };
    }

    try {
      const config = (await AdminConfig.findOne({ key: 'platform_default' }).lean()) as
        | IAdminConfig
        | null;
      if (!config) {
        return { zoneSurgeMultiplier: 1, fingerprint: 'default' };
      }

      const zones: IServiceAreaZone[] = Array.isArray(config.serviceAreas)
        ? config.serviceAreas
        : DEFAULT_SERVICE_AREAS;

      let matchedZone: IServiceAreaZone | null = null;
      let bestDistanceM = Infinity;

      for (const zone of zones) {
        if (zone.status !== 'active' || !zone.center) continue;
        const distM = haversineDistanceMeters(pickupLoc, zone.center);
        const radiusM = Math.max(1000, (zone.radiusKm || 5) * 1000);
        if (distM <= radiusM && distM < bestDistanceM) {
          bestDistanceM = distM;
          matchedZone = zone;
        }
      }

      const defaultBaseFareKobo =
        config.pricing?.defaultBaseFareKobo ?? DEFAULT_PRICING_CONFIG.defaultBaseFareKobo;
      const perKmRateKobo = config.pricing?.perKmRateKobo ?? DEFAULT_PRICING_CONFIG.perKmRateKobo;
      const commissionPercent =
        config.pricing?.commissionPercent ?? DEFAULT_PRICING_CONFIG.commissionPercent;

      const resolvedBaseFareKobo = matchedZone?.baseFareKobo ?? defaultBaseFareKobo;
      const zoneSurgeMultiplier = Math.max(1, matchedZone?.surgeMultiplier ?? 1);
      const updatedMs = config.updatedAt ? new Date(config.updatedAt).getTime() : 0;

      return {
        baseFareKobo: resolvedBaseFareKobo,
        perKmKobo: perKmRateKobo,
        commissionPercent,
        zoneSurgeMultiplier,
        appliedZoneName: matchedZone?.name,
        fingerprint: `${resolvedBaseFareKobo}:${perKmRateKobo}:${commissionPercent}:${zoneSurgeMultiplier}:${updatedMs}`,
      };
    } catch {
      return { zoneSurgeMultiplier: 1, fingerprint: 'default' };
    }
  }

  /**
   * Generates a deterministic cache key for a route & fare estimate request.
   */
  private generateCacheKey(request: FareEstimateRequest, pricingFingerprint: string): string {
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
      pricingFingerprint,
    };

    const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    return `pricing:estimate:${hash}`;
  }

  /**
   * Calculates dynamic multi-stop fare with Nigerian rate card and Redis caching.
   */
  async calculateEstimate(request: FareEstimateRequest): Promise<FareEstimateResponse> {
    const pricingCtx = await this.resolveLivePricingContext(request.pickup.location);
    const cacheKey = this.generateCacheKey(request, pricingCtx.fingerprint);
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

    const effectiveSurge = Math.max(
      1,
      request.surgeMultiplier ?? 1,
      pricingCtx.zoneSurgeMultiplier
    );

    // 3. Apply Nigerian Logistics Rate Card + live AdminConfig overrides
    const response = computeFareEstimateFromRoute({
      vehicleType: request.vehicleType,
      distanceKm: route.distanceKm,
      durationMinutes: route.durationMinutes,
      extraStopsCount: Math.max(0, request.stops.length - 1),
      surgeMultiplier: effectiveSurge,
      encodedPolyline: route.encodedPolyline,
      ...(request.vehicleType === 'bike' &&
      (pricingCtx.baseFareKobo !== undefined || pricingCtx.perKmKobo !== undefined)
        ? {
            rateCardOverrides: {
              ...(pricingCtx.baseFareKobo !== undefined
                ? { baseFareKobo: pricingCtx.baseFareKobo }
                : {}),
              ...(pricingCtx.perKmKobo !== undefined ? { perKmKobo: pricingCtx.perKmKobo } : {}),
            },
          }
        : {}),
      ...(pricingCtx.commissionPercent !== undefined
        ? { commissionPercent: pricingCtx.commissionPercent }
        : {}),
      ...(pricingCtx.appliedZoneName ? { appliedZoneName: pricingCtx.appliedZoneName } : {}),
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

