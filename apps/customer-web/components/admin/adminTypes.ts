import { AdminFleetOverviewResponse, FleetBikeTelemetryItem } from '@logistics/shared-types';

export type AdminSectionId =
  | 'overview'
  | 'deliveries'
  | 'riders'
  | 'customers'
  | 'service-areas'
  | 'finance'
  | 'pricing'
  | 'analytics'
  | 'support'
  | 'staff'
  | 'settings';

export type DateRangePreset = 'all' | 'today' | 'yesterday' | '7d' | '30d' | 'custom';

export interface AdminDeliveryItem {
  id: string;
  trackingCode: string;
  status: string;
  vehicleType: string;
  paymentMethod: string;
  paymentStatus: string;
  estimatedDistanceKm: number;
  totalFareKobo: number;
  platformCommissionKobo: number;
  riderEarningKobo: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  riderId: string | null;
  riderName: string | null;
  riderPhone: string | null;
  riderPlate: string | null;
  pickupAddress: string;
  pickupLandmark: string;
  pickupPin?: string;
  dropoffAddress: string;
  dropoffLandmark: string;
  recipientName: string;
  recipientPhone: string;
  packageDescription?: string;
  deliveryPin?: string;
  proofOfDeliveryPhotoUrl?: string;
  stops?: Array<{
    sequenceNumber: number;
    recipientName: string;
    recipientPhone: string;
    dropoffAddress: string;
    dropoffLandmark: string;
    status: string;
    deliveryPin?: string;
    proofOfDeliveryPhotoUrl?: string;
    deliveredAt?: string | null;
  }>;
  stopsCount: number;
  payoutStatus?: string;
  settledAt?: string | null;
  cancelledAt?: string | null;
  cancelledBy: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt?: string | null;
  deliveredAt: string | null;
  disputes: any[];
  incidents: any[];
}

export interface RiderKycDocuments {
  nin?: string;
  lasdriNumber?: string;
  dateOfBirth?: string;
  residentialAddress?: string;
  nextOfKinName?: string;
  nextOfKinPhone?: string;
  vehicleModel?: string;
  vehicleYear?: string;
  vehicleColor?: string;
  ninDocumentUrl?: string;
  profilePhotoUrl?: string;
  insuranceDocumentUrl?: string;
  lasdriDocumentUrl?: string;
  hackneyPermitUrl?: string;
}

export interface AdminRiderItem extends FleetBikeTelemetryItem {
  profileId: string;
  vehicleType: string;
  rating: number;
  completedDeliveries: number;
  walletBalanceKobo: number;
  isDebtLocked: boolean;
  isSuspended?: boolean;
  ridersCardNumber: string;
  ridersCardDocumentUrl: string;
  vehiclePhotoUrl: string;
  kycDocuments?: RiderKycDocuments;
  kycRejectionReason: string | null;
  createdAt: string;
}

export interface AdminCustomerItem {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  role?: string;
  isVerified: boolean;
  isSuspended?: boolean;
  walletBalanceKobo: number;
  totalOrders: number;
  totalSpentKobo: number;
  savedAddresses: Array<{
    _id?: string;
    label: string;
    category: string;
    address: string;
    landmark: string;
  }>;
  createdAt: string;
}

export interface AdminServiceAreaItem {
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
  activeRidersCount: number;
  totalRidersCount: number;
  ordersCount: number;
}

export interface AdminPayoutItem {
  id: string;
  payoutId: string;
  riderUserId: string;
  riderName: string;
  riderPhone: string;
  bankName: string;
  accountNumber: string;
  accountName?: string;
  amountKobo: number;
  status: 'pending' | 'processing' | 'success' | 'failed';
  paystackTransferReference?: string;
  failureReason: string | null;
  refundedAt?: string | null;
  createdAt: string;
}

export interface AdminTransactionItem {
  id: string;
  reference: string;
  type: string;
  amountKobo: number;
  status: string;
  userId: string;
  userName: string;
  userRole: string;
  orderId: string | null;
  createdAt: string;
}

export interface AdminDisputeItem {
  id: string;
  orderId: string;
  trackingCode: string;
  orderStatus: string;
  customerName: string;
  riderName: string;
  topic: string;
  details: string;
  status: 'open' | 'resolved';
  kind: 'dispute' | 'incident';
  notes?: Array<{ authorName: string; text: string; createdAt: string }>;
  createdAt: string;
}

export interface AdminStaffItem {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'admin' | 'fleet_owner' | 'dispatcher' | 'finance_officer' | 'support_agent';
  isVerified: boolean;
  isSuspended?: boolean;
  createdAt: string;
}

export interface AdminAuditLogItem {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface AdminAnalyticsPayload {
  sla: {
    avgDeliveryMinutes: number;
    medianDeliveryMinutes: number;
    completionRatePct: number;
    onTimeRatePct: number;
  };
  topCorridors: Array<{
    corridor: string;
    ordersCount: number;
    revenueKobo: number;
  }>;
  riderLeaderboard: Array<{
    riderUserId: string;
    fullName: string;
    plateNumber: string;
    completedDeliveries: number;
    rating: number;
    earningsKobo: number;
  }>;
  cancellationBreakdown: Array<{
    reason: string;
    cancelledBy: string;
    count: number;
  }>;
}

export interface AdminIntegrationItem {
  id: string;
  name: string;
  category: string;
  configured: boolean;
  details: string;
}

export interface AdminDashboardSnapshot {
  generatedAt: string;
  range: string;
  summary: {
    totalDeliveries: number;
    activeDeliveries: number;
    completedDeliveries: number;
    cancelledDeliveries: number;
    unassignedDeliveries: number;
    availableRiders: number;
    busyRiders: number;
    offlineRiders: number;
    totalRiders: number;
    pendingKycCount: number;
    mockLocationFlaggedCount: number;
    totalCustomers: number;
    openDisputesCount: number;
    grossCollectionsKobo: number;
    netPlatformRevenueKobo: number;
    pendingPaymentsKobo: number;
    totalRefundsKobo: number;
    riderPayoutsDueKobo: number;
    totalPayoutsPaidKobo: number;
  };
  revenueTrend: Array<{
    label: string;
    grossKobo: number;
    netKobo: number;
    payoutKobo: number;
    count: number;
  }>;
  fleet: AdminFleetOverviewResponse;
  deliveries: AdminDeliveryItem[];
  riders: AdminRiderItem[];
  pendingKyc: any[];
  customers: AdminCustomerItem[];
  serviceAreas: AdminServiceAreaItem[];
  finance: {
    transactions: AdminTransactionItem[];
    payouts: AdminPayoutItem[];
    refunds: AdminDeliveryItem[];
  };
  pricing: {
    defaultBaseFareKobo: number;
    perKmRateKobo: number;
    commissionPercent: number;
    maxActiveOrdersPerRider: number;
    weightSurcharges: Array<{
      id: string;
      label: string;
      minKg: number;
      maxKg: number | null;
      surchargeKobo: number;
      manualApprovalRequired: boolean;
    }>;
    promotions: Array<{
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
    }>;
  };
  disputes: AdminDisputeItem[];
  staff: AdminStaffItem[];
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
  integrations: AdminIntegrationItem[];
  analytics?: AdminAnalyticsPayload;
  auditLogs?: AdminAuditLogItem[];
}

export const ADMIN_SECTION_LABELS: Record<AdminSectionId, string> = {
  overview: 'Overview',
  deliveries: 'Deliveries',
  riders: 'Riders Management',
  customers: 'Customers',
  'service-areas': 'Service Areas',
  finance: 'Finance',
  pricing: 'Pricing & Promotions',
  analytics: 'Analytics & Reports',
  support: 'Support & Disputes',
  staff: 'Staff & Permissions',
  settings: 'Settings',
};

export function formatNairaFromKobo(kobo: number): string {
  const naira = Math.round(Number(kobo || 0)) / 100;
  return `₦${naira.toLocaleString('en-NG', {
    minimumFractionDigits: naira % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactNaira(kobo: number): string {
  const naira = Math.round(Number(kobo || 0)) / 100;
  if (naira >= 1_000_000) return `₦${(naira / 1_000_000).toFixed(1)}m`;
  if (naira >= 1_000) return `₦${Math.round(naira / 1_000)}k`;
  return `₦${Math.round(naira)}`;
}

export function formatWatDateTime(isoOrDate: string | Date): string {
  try {
    const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    return (
      d.toLocaleString('en-NG', {
        timeZone: 'Africa/Lagos',
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }) + ' WAT'
    );
  } catch {
    return String(isoOrDate);
  }
}

export function statusBadgeStyle(status: string): string {
  switch (status) {
    case 'delivered':
    case 'available':
    case 'approved':
    case 'active':
    case 'paid':
    case 'success':
    case 'resolved':
      return 'bg-[#EAF7F1] text-[#269B68] border-[#269B68]/20';
    case 'searching_rider':
    case 'rider_assigned':
    case 'arrived_pickup':
    case 'in_transit':
    case 'arrived_dropoff':
    case 'busy':
    case 'pending':
    case 'pending_review':
    case 'processing':
    case 'paused':
    case 'open':
      return 'bg-[#FDF6E9] text-[#B87A14] border-[#E3A33C]/30';
    case 'cancelled':
    case 'failed':
    case 'rejected':
    case 'refunded':
      return 'bg-[#FBECEB] text-[#D45B50] border-[#D45B50]/20';
    default:
      return 'bg-[#F1F4F2] text-[#69756D] border-[#E5EAE6]';
  }
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  if (typeof window === 'undefined') return;
  const csvLines = [
    headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(','),
    ...rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

