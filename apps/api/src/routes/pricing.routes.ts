import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import {
  FareEstimateRequestSchema,
  PlaceCategorySchema,
  toGeoJsonPoint,
  fromGeoJsonPoint,
} from '@logistics/shared-types';
import { getMapsProvider } from '../providers/maps.provider';
import { getPricingService } from '../services/pricing.service';
import { AdminConfig, DEFAULT_PRICING_CONFIG, DEFAULT_SERVICE_AREAS, RiderProfile } from '../models';
import { getRedisClient } from '../config/redis';

export const mapsRouter = Router();
export const pricingRouter = Router();

/**
 * GET /api/v1/maps/autocomplete?q=...&lat=...&lng=...&category=...
 * Returns an array of PlacePrediction (offices, stores, hospitals, hotels, streets, landmarks).
 */
mapsRouter.get(
  '/autocomplete',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = typeof req.query.q === 'string'
        ? req.query.q
        : typeof req.query.query === 'string'
        ? req.query.query
        : typeof req.query.input === 'string'
        ? req.query.input
        : '';

      const latRaw = Number(req.query.lat);
      const lngRaw = Number(req.query.lng);
      const lat = Number.isFinite(latRaw) && req.query.lat !== undefined ? latRaw : undefined;
      const lng = Number.isFinite(lngRaw) && req.query.lng !== undefined ? lngRaw : undefined;
      const parsedCat = PlaceCategorySchema.safeParse(req.query.category);
      const category = parsedCat.success ? parsedCat.data : undefined;

      const mapsProvider = getMapsProvider();
      const predictions = await mapsProvider.autocomplete(q, { lat, lng, category });
      res.status(200).json(predictions);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/maps/geocode?q=...&lat=...&lng=...
 * Resolves a Nigerian street address or POI string into coordinate predictions.
 */
mapsRouter.get(
  '/geocode',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      if (!q.trim()) {
        res.status(200).json({ results: [] });
        return;
      }
      const latRaw = Number(req.query.lat);
      const lngRaw = Number(req.query.lng);
      const lat = Number.isFinite(latRaw) && req.query.lat !== undefined ? latRaw : undefined;
      const lng = Number.isFinite(lngRaw) && req.query.lng !== undefined ? lngRaw : undefined;
      const mapsProvider = getMapsProvider();
      const results = await mapsProvider.autocomplete(q, { lat, lng });
      res.status(200).json({ results });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/maps/nearby-bikes?lat=...&lng=...&radiusKm=5
 * Public anonymized available bikes within radiusKm for the customer home map.
 */
mapsRouter.get(
  '/nearby-bikes',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lat = Number(req.query.lat ?? 6.5933);
      const lng = Number(req.query.lng ?? 3.3421);
      const radiusKm = Math.min(15, Math.max(1, Number(req.query.radiusKm ?? 5)));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        res.status(200).json({ bikes: [] });
        return;
      }

      const bikes: Array<{
        id: string;
        lat: number;
        lng: number;
        bearing?: number;
        distanceKm?: number;
        vehicleType?: 'bike' | 'van' | 'truck';
      }> = [];

      try {
        const redis = getRedisClient();
        if (typeof (redis as any).geosearch === 'function') {
          const geoResults = (await (redis as any).geosearch(
            'riders:available:locations',
            'FROMLONLAT',
            lng,
            lat,
            'BYRADIUS',
            radiusKm,
            'km',
            'ASC',
            'COUNT',
            15,
            'WITHCOORD',
            'WITHDIST'
          )) as Array<[string, string, [string, string]]>;

          if (Array.isArray(geoResults)) {
            for (const entry of geoResults) {
              const memberId = String(entry[0] || '');
              const distKm = Number(entry[1]);
              const coords = entry[2];
              const lngNum = Number(coords?.[0]);
              const latNum = Number(coords?.[1]);
              if (memberId && Number.isFinite(latNum) && Number.isFinite(lngNum)) {
                bikes.push({
                  id: memberId,
                  lat: latNum,
                  lng: lngNum,
                  bearing: 0,
                  ...(Number.isFinite(distKm) ? { distanceKm: Number(distKm.toFixed(2)) } : {}),
                  vehicleType: 'bike',
                });
              }
            }
          }
        }
      } catch {
        // Fallback to Mongo geospatial query below
      }

      if (bikes.length === 0 && mongoose.connection.readyState === 1) {
        const dbRiders = await RiderProfile.find({
          status: 'available',
          kycStatus: 'approved',
          lastLocation: {
            $nearSphere: {
              $geometry: toGeoJsonPoint({ lat, lng }),
              $maxDistance: radiusKm * 1000,
            },
          },
        })
          .limit(15)
          .select('userId lastLocation vehicleType')
          .lean();

        for (const r of dbRiders) {
          if (r.lastLocation) {
            const coords = fromGeoJsonPoint(r.lastLocation as any);
            bikes.push({
              id: r.userId?.toString() || String(r._id),
              lat: coords.lat,
              lng: coords.lng,
              bearing: 0,
              vehicleType: (r.vehicleType as any) || 'bike',
            });
          }
        }
      }

      res.status(200).json({ bikes });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/maps/directions?originLat=...&originLng=...&destLat=...&destLng=...
 * Returns Google Maps road-following directions polyline and turn-by-turn steps (with OSRM fallback).
 */
mapsRouter.get(
  '/directions',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const originLat = Number(req.query.originLat);
      const originLng = Number(req.query.originLng);
      const destLat = Number(req.query.destLat);
      const destLng = Number(req.query.destLng);

      if (
        !Number.isFinite(originLat) ||
        !Number.isFinite(originLng) ||
        !Number.isFinite(destLat) ||
        !Number.isFinite(destLng)
      ) {
        res.status(400).json({ error: 'Valid originLat, originLng, destLat, destLng are required' });
        return;
      }

      const waypoints: Array<{ lat: number; lng: number }> = [];
      if (typeof req.query.waypoints === 'string' && req.query.waypoints.trim()) {
        for (const pair of req.query.waypoints.split('|')) {
          const [latStr, lngStr] = pair.split(',');
          const lat = Number(latStr);
          const lng = Number(lngStr);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            waypoints.push({ lat, lng });
          }
        }
      }

      const cacheKey = `maps:directions:${originLat.toFixed(4)},${originLng.toFixed(4)}->${destLat.toFixed(4)},${destLng.toFixed(4)}|${waypoints.map((w) => `${w.lat.toFixed(4)},${w.lng.toFixed(4)}`).join(';')}`;
      try {
        const redis = getRedisClient();
        const cached = await redis.get(cacheKey);
        if (cached) {
          res.status(200).json(JSON.parse(cached));
          return;
        }
      } catch {
        // Non-fatal if Redis is unavailable
      }

      const mapsProvider = getMapsProvider();
      const result = await mapsProvider.getDirections(
        { lat: originLat, lng: originLng },
        { lat: destLat, lng: destLng },
        waypoints
      );

      if (result.provider !== 'fallback') {
        try {
          const redis = getRedisClient();
          await redis.set(cacheKey, JSON.stringify(result), 'EX', 45);
        } catch {
          // Non-fatal
        }
      }

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/pricing/estimate
 * Validates FareEstimateRequestSchema and returns dynamic multi-stop FareEstimateResponse.
 */
pricingRouter.post(
  '/estimate',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = FareEstimateRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          issues: parsed.error.issues,
        });
        return;
      }

      const pricingService = getPricingService();
      const estimate = await pricingService.calculateEstimate(parsed.data);
      res.status(200).json(estimate);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/pricing/config
 * Public: Returns live base fare, per-km rate, commission, and service zones from AdminConfig.
 */
pricingRouter.get(
  '/config',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const config =
        mongoose.connection.readyState === 1
          ? await AdminConfig.findOne({ key: 'platform_default' }).lean()
          : null;

      const pricing = config?.pricing || DEFAULT_PRICING_CONFIG;
      const serviceAreas = config?.serviceAreas || DEFAULT_SERVICE_AREAS;

      res.status(200).json({
        defaultBaseFareKobo: pricing.defaultBaseFareKobo,
        perKmRateKobo: pricing.perKmRateKobo,
        commissionPercent: pricing.commissionPercent,
        serviceAreas,
      });
    } catch (error) {
      next(error);
    }
  }
);

