import { z } from 'zod';
import { VehicleTypeSchema } from './enums';
import { LatLngSchema } from './geo';
import { KoboAmountSchema } from './currency';

/**
 * Supported Point-of-Interest / place categories for Nigerian location search.
 */
export const PlaceCategorySchema = z.enum([
  'office',
  'store',
  'hospital',
  'hotel',
  'restaurant',
  'bank',
  'pharmacy',
  'mall',
  'fuel',
  'school',
  'airport',
  'landmark',
  'district',
  'street',
]);
export type PlaceCategory = z.infer<typeof PlaceCategorySchema>;

/**
 * Autocomplete address prediction schema.
 * Represents a suggested place/address in Nigerian cities.
 */
export const PlacePredictionSchema = z.object({
  placeId: z.string(),
  description: z.string(),
  mainText: z.string(),
  secondaryText: z.string(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  category: PlaceCategorySchema.optional(),
});
export type PlacePrediction = z.infer<typeof PlacePredictionSchema>;

/**
 * Route stop input schema for pickup or drop-off stops.
 */
export const RouteStopInputSchema = z.object({
  address: z.string().min(1, 'Address is required'),
  landmark: z.string().optional(),
  location: LatLngSchema,
});
export type RouteStopInput = z.infer<typeof RouteStopInputSchema>;

/**
 * Fare estimate request schema.
 * Validates dynamic fare calculation across 1 to 10 delivery stops.
 */
export const FareEstimateRequestSchema = z.object({
  vehicleType: VehicleTypeSchema.default('bike'),
  pickup: RouteStopInputSchema,
  stops: z.array(RouteStopInputSchema).min(1, 'At least 1 delivery stop is required').max(10, 'Maximum 10 delivery stops allowed'),
  surgeMultiplier: z.number().min(1).optional(),
});
export type FareEstimateRequest = z.infer<typeof FareEstimateRequestSchema>;

/**
 * Breakdown of computed fare and metrics.
 * Guaranteed: platformCommissionKobo + riderEarningKobo === totalFareKobo.
 */
export const FareEstimateResponseSchema = z.object({
  vehicleType: VehicleTypeSchema,
  estimatedDistanceKm: z.number().nonnegative(),
  estimatedDurationMinutes: z.number().nonnegative(),
  baseFareKobo: KoboAmountSchema,
  distanceFareKobo: KoboAmountSchema,
  durationTrafficFareKobo: KoboAmountSchema,
  multiStopSurchargeKobo: KoboAmountSchema,
  surgeMultiplier: z.number().min(1),
  totalFareKobo: KoboAmountSchema,
  platformCommissionKobo: KoboAmountSchema,
  riderEarningKobo: KoboAmountSchema,
  encodedPolyline: z.string(),
  cached: z.boolean().optional(),
  appliedZoneName: z.string().optional(),
});
export type FareEstimateResponse = z.infer<typeof FareEstimateResponseSchema>;

/**
 * Vehicle pricing rates in integer Kobo.
 */
export interface VehicleRateCard {
  baseFareKobo: number;
  perKmKobo: number;
  perMinuteKobo: number;
  extraStopSurchargeKobo: number;
  minimumFareKobo: number;
}

/** Authoritative Bayniks platform share (15%) and rider earning share (85%). */
export const PLATFORM_COMMISSION_RATE = 0.15;
export const RIDER_EARNING_RATE = 0.85;

/** Computes exact integer Kobo platform commission (15%) and rider net share (85%) with zero float drift. */
export function calculateCommissionSplitKobo(totalFareKobo: number): {
  platformCommissionKobo: number;
  riderEarningKobo: number;
} {
  const safeTotal = Math.max(0, Math.round(totalFareKobo));
  const platformCommissionKobo = Math.round(safeTotal * PLATFORM_COMMISSION_RATE);
  return {
    platformCommissionKobo,
    riderEarningKobo: safeTotal - platformCommissionKobo,
  };
}

export const NIGERIAN_RATE_CARDS: Record<z.infer<typeof VehicleTypeSchema>, VehicleRateCard> = {
  bike: {
    baseFareKobo: 100000,       // ₦1,000.00
    perKmKobo: 18000,           // ₦180.00 / km
    perMinuteKobo: 2500,        // ₦25.00 / min
    extraStopSurchargeKobo: 50000, // ₦500.00 per extra stop
    minimumFareKobo: 180000,    // ₦1,800.00 floor
  },
  van: {
    baseFareKobo: 500000,       // ₦5,000.00
    perKmKobo: 60000,           // ₦600.00 / km
    perMinuteKobo: 7500,        // ₦75.00 / min
    extraStopSurchargeKobo: 120000, // ₦1,200.00 per extra stop
    minimumFareKobo: 800000,    // ₦8,000.00 floor
  },
  truck: {
    baseFareKobo: 1500000,      // ₦15,000.00
    perKmKobo: 120000,          // ₦1,200.00 / km
    perMinuteKobo: 15000,       // ₦150.00 / min
    extraStopSurchargeKobo: 250000, // ₦2,500.00 per extra stop
    minimumFareKobo: 2000000,   // ₦20,000.00 floor
  },
};

/**
 * Computes full integer Kobo fare breakdown, ₦50 rounding, minimum floor, and 15%/85% split
 * for a route distance, duration, vehicle rate card, and optional extra stops / surge multiplier.
 */
export function computeFareEstimateFromRoute(params: {
  vehicleType: z.infer<typeof VehicleTypeSchema>;
  distanceKm: number;
  durationMinutes: number;
  extraStopsCount?: number;
  surgeMultiplier?: number;
  encodedPolyline?: string;
  rateCardOverrides?: Partial<VehicleRateCard>;
  commissionPercent?: number;
  appliedZoneName?: string;
}): FareEstimateResponse {
  const baseCard = NIGERIAN_RATE_CARDS[params.vehicleType];
  const overrides = params.rateCardOverrides;
  const rateCard: VehicleRateCard = {
    ...baseCard,
    ...(overrides || {}),
    minimumFareKobo:
      overrides?.minimumFareKobo !== undefined
        ? overrides.minimumFareKobo
        : overrides?.baseFareKobo !== undefined
          ? overrides.baseFareKobo
          : baseCard.minimumFareKobo,
  };
  const surgeMultiplier = Math.max(1, params.surgeMultiplier ?? 1.0);
  const extraStops = Math.max(0, Math.floor(params.extraStopsCount ?? 0));

  const baseFareKobo = rateCard.baseFareKobo;
  const distanceFareKobo = Math.round(params.distanceKm * rateCard.perKmKobo);
  const durationTrafficFareKobo = Math.round(params.durationMinutes * rateCard.perMinuteKobo);
  const multiStopSurchargeKobo = extraStops * rateCard.extraStopSurchargeKobo;

  const subtotalKobo =
    baseFareKobo + distanceFareKobo + durationTrafficFareKobo + multiStopSurchargeKobo;
  const surgedSubtotalKobo = Math.round(subtotalKobo * surgeMultiplier);
  const flooredKobo = Math.max(surgedSubtotalKobo, rateCard.minimumFareKobo);
  const roundedKobo = Math.round(flooredKobo / 5000) * 5000;
  const totalFareKobo = Math.max(roundedKobo, rateCard.minimumFareKobo);

  const { platformCommissionKobo, riderEarningKobo } =
    typeof params.commissionPercent === 'number' && Number.isFinite(params.commissionPercent)
      ? (() => {
          const pct = Math.max(0, Math.min(100, params.commissionPercent));
          const comm = Math.round(totalFareKobo * (pct / 100));
          return {
            platformCommissionKobo: comm,
            riderEarningKobo: totalFareKobo - comm,
          };
        })()
      : calculateCommissionSplitKobo(totalFareKobo);

  return {
    vehicleType: params.vehicleType,
    estimatedDistanceKm: Number(params.distanceKm.toFixed(1)),
    estimatedDurationMinutes: Math.max(1, Math.round(params.durationMinutes)),
    baseFareKobo,
    distanceFareKobo,
    durationTrafficFareKobo,
    multiStopSurchargeKobo,
    surgeMultiplier,
    totalFareKobo,
    platformCommissionKobo,
    riderEarningKobo,
    encodedPolyline: params.encodedPolyline ?? '',
    cached: false,
    ...(params.appliedZoneName ? { appliedZoneName: params.appliedZoneName } : {}),
  };
}

