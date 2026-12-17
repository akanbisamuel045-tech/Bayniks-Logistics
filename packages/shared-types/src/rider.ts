import { z } from 'zod';
import { VehicleTypeSchema, KycStatusSchema, RiderStatusSchema } from './enums';

/**
 * Standard Nigerian vehicle license plate number format (e.g., KJA-101-AA, LSD-432-XY).
 */
export const NigerianPlateNumberSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .refine(
    (val) => /^[A-Z]{3}-\d{3}-[A-Z]{2}$/.test(val),
    'Plate number must match standard Nigerian format ABC-123-DE (e.g., KJA-101-AA)'
  );
export type NigerianPlateNumber = z.infer<typeof NigerianPlateNumberSchema>;

/**
 * Rider KYC and vehicle onboarding payload.
 */
export const RiderOnboardingSchema = z.object({
  vehicleType: VehicleTypeSchema,
  plateNumber: NigerianPlateNumberSchema,
  ridersCardNumber: z
    .string()
    .trim()
    .min(5, 'Riders card number must be at least 5 characters')
    .max(30, 'Riders card number must not exceed 30 characters'),
  ridersCardDocumentUrl: z.string().url('Valid riders card document URL is required'),
  vehiclePhotoUrl: z.string().url('Vehicle photo must be a valid URL').optional(),
  fleetInviteCodeOrPhone: z.string().trim().optional(),
  nin: z.string().trim().max(32).optional(),
  lasdriNumber: z.string().trim().max(40).optional(),
  dateOfBirth: z.string().trim().max(32).optional(),
  residentialAddress: z.string().trim().max(250).optional(),
  nextOfKinName: z.string().trim().max(120).optional(),
  nextOfKinPhone: z.string().trim().max(32).optional(),
  vehicleModel: z.string().trim().max(80).optional(),
  vehicleYear: z.string().trim().max(16).optional(),
  vehicleColor: z.string().trim().max(40).optional(),
  ninDocumentUrl: z.string().url().optional(),
  profilePhotoUrl: z.string().url().optional(),
  insuranceDocumentUrl: z.string().url().optional(),
  lasdriDocumentUrl: z.string().url().optional(),
  hackneyPermitUrl: z.string().url().optional(),
});
export type RiderOnboarding = z.infer<typeof RiderOnboardingSchema>;

/**
 * Rider availability status toggle payload.
 * When going available, GPS coordinates are mandatory.
 */
export const RiderStatusToggleSchema = z.object({
  status: z.enum(['offline', 'available']),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type RiderStatusToggle = z.infer<typeof RiderStatusToggleSchema>;

export const AdminKycReviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().optional(),
});
export type AdminKycReview = z.infer<typeof AdminKycReviewSchema>;

export { KycStatusSchema, RiderStatusSchema };

