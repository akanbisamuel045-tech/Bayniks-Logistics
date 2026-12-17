import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IServiceAreaZone {
  id: string;
  name: string;
  city: string;
  zoneType: 'Core Metro' | 'Commercial Hub' | 'Island Hub' | 'Outskirt Corridor';
  status: 'active' | 'paused' | 'inactive';
  surgeMultiplier: number;
  baseFareKobo: number;
  operatingHours: string;
  center: { lat: number; lng: number };
  radiusKm: number;
}

export interface IWeightSurchargeTier {
  id: string;
  label: string;
  minKg: number;
  maxKg: number | null;
  surchargeKobo: number;
  manualApprovalRequired: boolean;
}

export interface IPromotionRule {
  id: string;
  code: string;
  description: string;
  discountType?: 'percent' | 'flat';
  discountPercent: number;
  flatDiscountKobo?: number;
  maxDiscountKobo: number;
  usageLimit?: number | null;
  expiresAt?: string | null;
  status: 'active' | 'paused';
  usageCount: number;
}

export interface IAdminConfig extends Document {
  key: string;
  serviceAreas: IServiceAreaZone[];
  pricing: {
    defaultBaseFareKobo: number;
    perKmRateKobo: number;
    commissionPercent: number;
    maxActiveOrdersPerRider: number;
    weightSurcharges: IWeightSurchargeTier[];
    promotions: IPromotionRule[];
  };
  settings: {
    general: {
      platformName: string;
      supportEmail: string;
      supportPhone: string;
      timezone: string;
    };
    business: {
      legalEntityName: string;
      currency: string;
      payoutCadence: string;
    };
    operations: {
      autoAssignEnabled: boolean;
      maxDispatchRadiusKm: number;
      requireDeliveryPin: boolean;
      requirePodPhoto: boolean;
    };
    notifications: {
      sosAlertsEnabled: boolean;
      kycAlertsEnabled: boolean;
      disputeAlertsEnabled: boolean;
      emailDigestEnabled: boolean;
    };
    security: {
      minPasswordLength: number;
      require2FAForAdmins: boolean;
      sessionTimeoutMinutes: number;
    };
  };
  updatedAt: Date;
  createdAt: Date;
}

export const DEFAULT_SERVICE_AREAS: IServiceAreaZone[] = [
  {
    id: 'ZN-101',
    name: 'Ikeja',
    city: 'Lagos',
    zoneType: 'Core Metro',
    status: 'active',
    surgeMultiplier: 1.2,
    baseFareKobo: 120000,
    operatingHours: '06:00 - 22:00 WAT',
    center: { lat: 6.5933, lng: 3.3421 },
    radiusKm: 6,
  },
  {
    id: 'ZN-102',
    name: 'Yaba',
    city: 'Lagos',
    zoneType: 'Commercial Hub',
    status: 'active',
    surgeMultiplier: 1.4,
    baseFareKobo: 120000,
    operatingHours: '06:00 - 22:00 WAT',
    center: { lat: 6.5095, lng: 3.3711 },
    radiusKm: 5,
  },
  {
    id: 'ZN-103',
    name: 'Victoria Island',
    city: 'Lagos',
    zoneType: 'Island Hub',
    status: 'active',
    surgeMultiplier: 1.5,
    baseFareKobo: 150000,
    operatingHours: '06:00 - 23:00 WAT',
    center: { lat: 6.4281, lng: 3.4219 },
    radiusKm: 5.5,
  },
  {
    id: 'ZN-104',
    name: 'Lekki',
    city: 'Lagos',
    zoneType: 'Island Hub',
    status: 'active',
    surgeMultiplier: 1.2,
    baseFareKobo: 150000,
    operatingHours: '06:30 - 22:30 WAT',
    center: { lat: 6.4474, lng: 3.4723 },
    radiusKm: 7,
  },
  {
    id: 'ZN-105',
    name: 'Surulere',
    city: 'Lagos',
    zoneType: 'Core Metro',
    status: 'active',
    surgeMultiplier: 1.0,
    baseFareKobo: 110000,
    operatingHours: '06:00 - 21:30 WAT',
    center: { lat: 6.4973, lng: 3.3489 },
    radiusKm: 5,
  },
  {
    id: 'ZN-106',
    name: 'Ikoyi',
    city: 'Lagos',
    zoneType: 'Island Hub',
    status: 'active',
    surgeMultiplier: 1.3,
    baseFareKobo: 150000,
    operatingHours: '06:30 - 22:30 WAT',
    center: { lat: 6.4549, lng: 3.4346 },
    radiusKm: 4.5,
  },
  {
    id: 'ZN-107',
    name: 'Ajah',
    city: 'Lagos',
    zoneType: 'Outskirt Corridor',
    status: 'paused',
    surgeMultiplier: 1.0,
    baseFareKobo: 160000,
    operatingHours: '07:00 - 20:00 WAT',
    center: { lat: 6.4698, lng: 3.5852 },
    radiusKm: 6.5,
  },
  {
    id: 'ZN-108',
    name: 'Festac',
    city: 'Lagos',
    zoneType: 'Outskirt Corridor',
    status: 'inactive',
    surgeMultiplier: 1.0,
    baseFareKobo: 130000,
    operatingHours: '07:00 - 20:00 WAT',
    center: { lat: 6.4658, lng: 3.2835 },
    radiusKm: 5.5,
  },
];

export const DEFAULT_PRICING_CONFIG: IAdminConfig['pricing'] = {
  defaultBaseFareKobo: 120000,
  perKmRateKobo: 15000,
  commissionPercent: 20,
  maxActiveOrdersPerRider: 1,
  weightSurcharges: [
    { id: 'wt-1', label: '0 – 2 kg (Small Parcel)', minKg: 0, maxKg: 2, surchargeKobo: 0, manualApprovalRequired: false },
    { id: 'wt-2', label: '2.01 – 5 kg (Standard)', minKg: 2.01, maxKg: 5, surchargeKobo: 30000, manualApprovalRequired: false },
    { id: 'wt-3', label: '5.01 – 10 kg (Medium)', minKg: 5.01, maxKg: 10, surchargeKobo: 70000, manualApprovalRequired: false },
    { id: 'wt-4', label: '10.01 – 20 kg (Heavy)', minKg: 10.01, maxKg: 20, surchargeKobo: 120000, manualApprovalRequired: false },
    { id: 'wt-5', label: '> 20 kg (Oversized Freight)', minKg: 20.01, maxKg: null, surchargeKobo: 250000, manualApprovalRequired: true },
  ],
  promotions: [
    {
      id: 'promo-1',
      code: 'BAYNIKS10',
      description: '10% off first metro dispatch',
      discountPercent: 10,
      maxDiscountKobo: 50000,
      status: 'active',
      usageCount: 0,
    },
  ],
};

export const DEFAULT_SETTINGS_CONFIG: IAdminConfig['settings'] = {
  general: {
    platformName: 'BAYNIKS Logistics',
    supportEmail: 'support@bayniks.ng',
    supportPhone: '+234 800 229 6457',
    timezone: 'Africa/Lagos (WAT)',
  },
  business: {
    legalEntityName: 'Bayniks Express Logistics Ltd',
    currency: 'NGN (₦)',
    payoutCadence: 'Instant & Weekly Monday Settlement',
  },
  operations: {
    autoAssignEnabled: true,
    maxDispatchRadiusKm: 5,
    requireDeliveryPin: true,
    requirePodPhoto: true,
  },
  notifications: {
    sosAlertsEnabled: true,
    kycAlertsEnabled: true,
    disputeAlertsEnabled: true,
    emailDigestEnabled: true,
  },
  security: {
    minPasswordLength: 8,
    require2FAForAdmins: true,
    sessionTimeoutMinutes: 60,
  },
};

const AdminConfigSchema = new Schema<IAdminConfig>(
  {
    key: { type: String, required: true, unique: true, default: 'platform_default' },
    serviceAreas: { type: Schema.Types.Mixed, default: () => DEFAULT_SERVICE_AREAS },
    pricing: { type: Schema.Types.Mixed, default: () => DEFAULT_PRICING_CONFIG },
    settings: { type: Schema.Types.Mixed, default: () => DEFAULT_SETTINGS_CONFIG },
  },
  { timestamps: true }
);

export const AdminConfig: Model<IAdminConfig> =
  (mongoose.models.AdminConfig as Model<IAdminConfig>) ||
  mongoose.model<IAdminConfig>('AdminConfig', AdminConfigSchema);

