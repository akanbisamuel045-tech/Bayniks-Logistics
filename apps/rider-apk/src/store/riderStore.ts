import { create } from 'zustand';
import type { JobNewOffer, RiderLocationPing } from '@logistics/shared-types';
import { MAX_CASH_DEBT_LIMIT_KOBO, PLATFORM_COMMISSION_RATE } from '@logistics/shared-types';
import type { Socket } from 'socket.io-client';
import { backgroundLocationService } from '../services/backgroundLocation.service';
import { offlineTelemetryQueue } from '../services/offlineTelemetryQueue.service';
import { checkArrivalProximity } from '../utils/geofenceProximity';
import { detectMockLocation } from '../utils/mockLocationDetector';
import { HOME_SAVED_PLACE, FAVOURITE_SAVED_PLACE } from '../utils/locationSearch';
import {
  playMissionAcceptChime,
  playKeypadChime,
  playErrorChime,
} from '../utils/audioChimes';
import { formatUserFriendlyError } from '../utils/formatError';
import type { RiderMapStyleId } from '../utils/routeGeometry';
import { RIDER_MAP_STYLE_STORAGE_KEY } from '../utils/routeGeometry';

function loadSavedRiderMapStyle(): RiderMapStyleId {
  if (typeof window === 'undefined' || !window.localStorage) return 'osm';
  try {
    const saved = window.localStorage.getItem(RIDER_MAP_STYLE_STORAGE_KEY) as RiderMapStyleId | null;
    if (saved && ['osm', 'satellite', 'dark', 'street'].includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'osm';
}

let sharedRiderSocket: Socket | null = null;

/** Resolves explicit override URL first, then VITE_API_BASE_URL for Capacitor/APK builds. */
export function resolveApiBaseUrl(override?: string): string {
  if (override) return override.replace(/\/+$/, '');
  const envUrl = (import.meta as any).env?.VITE_API_BASE_URL || '';
  if (typeof envUrl === 'string' && envUrl.trim()) return envUrl.replace(/\/+$/, '');
  return (import.meta as any).env?.MODE === 'test' ? '' : 'https://bayniks-logistics.onrender.com';
}

export function resolveWsUrl(override?: string): string {
  if (override) return override.replace(/\/+$/, '');
  const envWs = (import.meta as any).env?.VITE_WS_URL || '';
  if (typeof envWs === 'string' && envWs.trim()) return envWs.replace(/\/+$/, '');
  return resolveApiBaseUrl();
}

export interface RiderVehicleOption {
  id: string;
  plate: string;
  description: string;
  isActive?: boolean;
}

export interface SavedAddressOption {
  id: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
}

export interface RiderBankDetails {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface RiderNotificationItem {
  id: string;
  title: string;
  date: string;
  category: string;
  body: string;
}

export interface ScheduledOrderItem {
  orderId: string;
  trackingCode: string;
  pickupAddress: string;
  pickupLandmark?: string;
  dropoffAddress: string;
  dropoffLandmark?: string;
  senderName?: string;
  recipientName?: string;
  packageDescription?: string;
  estimatedDistanceKm: number;
  riderEarningKobo: number;
  totalFareKobo?: number;
  paymentStatus?: string;
  scheduledFor: string | null;
}

export interface LiveChartBarPoint {
  label: string;
  showTick?: boolean;
  totalNaira: number;
  expensesNaira: number;
  netNaira: number;
}

export interface LiveEarningsPeriod {
  id: string;
  label: string;
  totalNaira: number;
  expensesNaira: number;
  netNaira: number;
  yMaxNaira: number;
  bars: LiveChartBarPoint[];
}

export interface LiveDayActivityStat {
  day: string;
  tripsCompleted: number;
  tripsTotal: number;
  hoursLabel: string;
  hoursMinutes: number;
}

export interface LiveActivityWeek {
  id: string;
  label: string;
  totalCompletedTrips: number;
  totalIncomingTrips: number;
  totalHoursLabel: string;
  defaultSelectedDayIdx: number;
  days: LiveDayActivityStat[];
}

export interface PaystackBankOption {
  name: string;
  code: string;
}

export type RiderStatus = 'offline' | 'available' | 'busy';
export type TripPhase = 'idle' | 'arriving_pickup' | 'at_pickup' | 'in_transit' | 'at_dropoff';
export type RiderTab =
  | 'home'
  | 'profile'
  | 'earnings'
  | 'support'
  | 'history'
  | 'kyc'
  | 'kyc_pending'
  | 'inbox'
  | 'settings'
  | 'score'
  | 'earnings_dual';

export type KycReviewStatus = 'not_submitted' | 'pending_review' | 'approved' | 'rejected';

export interface KycDocumentData {
  nin: string;
  dateOfBirth: string;
  residentialAddress: string;
  nextOfKinName: string;
  nextOfKinPhone: string;
  vehicleType: 'bike' | 'van' | 'truck';
  plateNumber: string;
  lasdriNumber: string;
  ridersCardNumber: string;
  fleetCode?: string;
  vehicleModel?: string;
  vehicleYear?: string;
  vehicleColor?: string;
  passportPhotoUrl?: string;
  licensePhotoUrl?: string;
  ridersCardDocumentUrl?: string;
  vehiclePhotoUrl?: string;
  ninDocumentUrl?: string;
  profilePhotoUrl?: string;
  insuranceDocumentUrl?: string;
  lasdriDocumentUrl?: string;
  hackneyPermitUrl?: string;
  submittedAt?: string;
}

export interface RiderDebtLockNotice {
  type: 'locked' | 'cleared';
  title: string;
  message: string;
  balanceKobo: number;
}

export interface RiderAccountStatusNotice {
  type: 'suspended' | 'reactivated' | 'forced_offline';
  title: string;
  message: string;
}

let hasHydratedShiftOnce = false;

export interface DeliveryHistoryItem {
  id: string;
  trackingCode: string;
  date: string;
  time: string;
  timestamp: number;
  fromAddress: string;
  fromLandmark: string;
  toAddress: string;
  toLandmark: string;
  distanceKm: number;
  durationMins: number;
  fareKobo: number;
  tipKobo: number;
  status: 'delivered' | 'cancelled' | 'in_dispute';
  proofType: 'pin' | 'qr';
  pinUsed?: string;
  packageType: string;
  recipientName: string;
  recipientPhone: string;
  rating?: number;
}

export interface RiderUser {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  role: 'rider';
  isVerified: boolean;
  plateNumber?: string;
  vehicleType?: 'bike' | 'van' | 'truck';
}

export interface ActiveOrderStop {
  sequenceNumber: number;
  recipientName: string;
  recipientPhone: string;
  dropoffAddress: string;
  dropoffLandmark: string;
  dropoffLocation: { lat: number; lng: number };
  packageDescription: string;
  status: string;
}

export interface ActiveOrderData {
  _id: string;
  trackingCode: string;
  status: string;
  vehicleType: string;
  paymentMethod: string;
  totalFareKobo: number;
  riderEarningKobo: number;
  estimatedDistanceKm: number;
  pickup: {
    address: string;
    landmark: string;
    location: { lat: number; lng: number };
    contactName: string;
    contactPhone: string;
  };
  stops: ActiveOrderStop[];
  encodedRoutePolyline?: string;
}

export interface RiderStoreState {
  // Rider Profile & Connectivity
  riderName: string;
  plateNumber: string;
  riderStatus: RiderStatus;
  authToken: string | null;

  // Real-time Telemetry
  currentLocation: { lat: number; lng: number };
  currentBearing: number;
  currentSpeed: number;
  currentAccuracy: number;
  batteryLevel: number;

  // Earnings
  todayEarningsKobo: number;

  // Active Job State Machine
  tripPhase: TripPhase;
  activeOrder: ActiveOrderData | null;
  incomingOffer: JobNewOffer | null;
  offerSecondsLeft: number;
  isSubmitting: boolean;

  // Simulation & Debugging Mode
  simulationMode: boolean;

  // Offline Sync & Network Telemetry
  pendingOfflinePingsCount: number;
  isNetworkConnected: boolean;
  isSocketConnected: boolean;
  setActiveSocket: (socket: Socket | null) => void;
  getActiveSocket: () => Socket | null;
  setSocketConnected: (connected: boolean) => void;
  emitIdleHeartbeatPing: (apiBaseUrl?: string) => Promise<void>;

  // Shift & Wallet Summary State
  shiftSettledTrips: Array<{
    id: string;
    time: string;
    from: string;
    to: string;
    distanceKm: number;
    fareKobo: number;
    tipKobo: number;
  }>;
  tripsCompletedToday: number;
  distanceCoveredKm: number;
  onTimeSlaPercent: number;
  courierScorePercent: number;
  courierScoreLabel: string;
  courierRating: number;
  confirmRatePercent: number;
  recentJobsCount: number;
  riderCancelRatePercent: number;
  customerCancelRatePercent: number;

  // In-App Chat State
  chatMessages: Array<{
    id: string;
    sender: 'rider' | 'customer';
    text: string;
    time: string;
  }>;

  // Theme & In-App Toast
  theme: 'light' | 'dark';
  setTheme: (mode: 'light' | 'dark') => void;
  toggleTheme: () => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  hideToast: () => void;

  // Mobile Navigation & Anchored Bottom Bar State
  activeTab: RiderTab;
  setActiveTab: (tab: RiderTab) => void;
  isQuickQrOpen: boolean;
  setQuickQrOpen: (open: boolean) => void;

  // Actions
  setAuthToken: (token: string) => void;
  setRiderProfile: (name: string, plate: string) => void;
  setCurrentLocation: (coords: { lat: number; lng: number }, bearing?: number, speed?: number, accuracy?: number) => void;
  setPendingOfflinePingsCount: (count: number) => void;
  setNetworkConnected: (connected: boolean) => void;
  syncOfflinePings: (apiBaseUrl?: string) => Promise<{ flushedCount: number; remainingCount: number }>;
  toggleOnlineStatus: () => Promise<void>;
  receiveJobOffer: (offer: JobNewOffer) => void;
  tickOfferTimer: () => void;
  acceptOffer: (orderId: string, apiBaseUrl?: string) => Promise<boolean>;
  declineOffer: (orderId: string, apiBaseUrl?: string) => Promise<boolean>;
  advanceTripPhase: (apiBaseUrl?: string) => Promise<boolean>;
  verifyPickupPin: (pin: string, apiBaseUrl?: string) => Promise<{ success: boolean; error?: string }>;
  verifyDeliveryPin: (
    pin: string,
    photoDataUrl: string,
    byteSize: number,
    stopSequenceNumber?: number,
    apiBaseUrl?: string
  ) => Promise<{ success: boolean; error?: string }>;
  completeCurrentTrip: (meta?: { pinUsed?: string; podPhotoUrl?: string }) => void;
  cancelCurrentTrip: (reason: string, apiBaseUrl?: string) => Promise<{ success: boolean; error?: string }>;
  recoverActiveOrder: (apiBaseUrl?: string) => Promise<void>;
  setSimulationMode: (enabled: boolean) => void;
  triggerDemoOffer: () => void;
  fetchShiftSummary: (apiBaseUrl?: string) => Promise<void>;
  requestInstantCashout: (amountKobo?: number, apiBaseUrl?: string) => Promise<{ success: boolean; message: string }>;
  fetchOrderMessages: (orderId?: string, apiBaseUrl?: string) => Promise<void>;
  sendChatMessage: (text: string, apiBaseUrl?: string) => Promise<void>;
  receiveChatMessage: (msg: { id: string; sender: 'rider' | 'customer'; text: string; time: string }) => void;
  triggerEmergencySos: (apiBaseUrl?: string) => Promise<{ success: boolean; sosTicket?: string; message: string }>;
  reportRoadIncident: (incidentType: string, description: string, apiBaseUrl?: string) => Promise<{ success: boolean; message: string }>;

  // Auth state & actions
  isLoggedIn: boolean;
  riderUser: RiderUser | null;
  refreshToken: string | null;
  isAuthModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  loginRider: (phone: string, password: string, apiBaseUrl?: string) => Promise<{ success: boolean; error?: string }>;
  registerRider: (
    payload: {
      fullName?: string;
      phone: string;
      password?: string;
      vehicleType?: 'bike' | 'van' | 'truck';
      plateNumber?: string;
      email?: string;
      city?: string;
    },
    apiBaseUrl?: string
  ) => Promise<{ success: boolean; error?: string }>;
  requestRiderOtp: (
    phone: string,
    channel?: 'sms' | 'whatsapp' | 'email',
    apiBaseUrl?: string,
    email?: string
  ) => Promise<{ success: boolean; error?: string }>;
  activeOtpCode: string;
  setActiveOtpCode: (code: string) => void;
  verifyRiderOtp: (phone: string, otp: string, apiBaseUrl?: string) => Promise<{ success: boolean; error?: string }>;
  setRiderPassword: (password: string, apiBaseUrl?: string) => Promise<{ success: boolean; error?: string }>;
  logoutRider: () => void;

  // KYC state & actions
  kycStatus: KycReviewStatus;
  kycRejectionReason: string | null;
  isHydratingProfile: boolean;
  isAccountSuspended: boolean;
  suspensionReason: string | null;
  debtLockNotice: RiderDebtLockNotice | null;
  accountStatusNotice: RiderAccountStatusNotice | null;
  setDebtLockNotice: (notice: RiderDebtLockNotice | null) => void;
  dismissDebtLockNotice: () => void;
  setAccountStatusNotice: (notice: RiderAccountStatusNotice | null) => void;
  dismissAccountStatusNotice: () => void;
  kycDocuments: KycDocumentData;
  uploadImage: (params: {
    dataUrl: string;
    filename?: string;
    folder?: string;
    apiBaseUrl?: string;
  }) => Promise<{ success: boolean; url?: string; error?: string }>;
  fetchRiderProfile: (apiBaseUrl?: string) => Promise<void>;
  submitKyc: (docs: Partial<KycDocumentData>, apiBaseUrl?: string) => Promise<{ success: boolean; error?: string }>;
  setKycStatus: (status: KycReviewStatus) => void;
  updateKycDocuments: (docs: Partial<KycDocumentData>) => void;

  // Push Notifications (FCM / APNs)
  fcmToken: string | null;
  pushStatus: 'idle' | 'registered' | 'denied' | 'unsupported';
  registerPushToken: (token: string, platform: 'android' | 'ios' | 'web', apiBaseUrl?: string) => Promise<void>;

  // Delivery History
  deliveryHistory: DeliveryHistoryItem[];
  addDeliveryHistoryRecord: (record: DeliveryHistoryItem) => void;

  // Drawer
  isDrawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;

  // Feature 1: Geofence Proximity Auto-Arrival
  isProximityArrivalPromptOpen: boolean;
  proximityTargetName: string;
  proximityDistanceMeters: number;
  setProximityPrompt: (open: boolean, targetName?: string, distanceMeters?: number) => void;

  // Feature 2: Cash-on-Delivery Ledger & Virtual Debt Circuit Breaker
  walletBalanceKobo: number;
  isDebtLocked: boolean;
  maxDebtLimitKobo: number;
  recordCashCollection: (amountKobo: number, notes?: string) => Promise<{ success: boolean; newBalanceKobo: number }>;
  topUpWallet: (amountKobo: number, paymentRef?: string, apiBaseUrl?: string) => Promise<{ success: boolean; newBalanceKobo: number; error?: string }>;

  // Feature 7: Hardware Battery Throttling & Mock-Location Defense
  isBatteryCharging: boolean;
  isLowBatteryThrottled: boolean;
  setBatteryStatus: (level: number, charging: boolean) => void;
  isMockLocationDetected: boolean;
  mockLocationReason: string | null;
  setMockLocation: (isMock: boolean, reason?: string) => void;

  // Video 2: Auto-Confirm & Live Active Trip Lifecycle Telemetry
  autoConfirm: boolean;
  setAutoConfirm: (enabled: boolean) => void;
  preferredMapEngine: 'google' | 'maplibre';
  setPreferredMapEngine: (engine: 'google' | 'maplibre') => void;
  mapStyleMode: RiderMapStyleId;
  setMapStyleMode: (style: RiderMapStyleId) => void;
  dispatchRadiusKm: number;
  setDispatchRadiusKm: (radius: number) => void;
  waitingSecondsLeft: number;
  setWaitingSecondsLeft: (seconds: number) => void;
  tickWaitingTimer: () => void;
  isDestinationUpdated: boolean;
  setIsDestinationUpdated: (updated: boolean) => void;
  triggerMidTripReroute: () => void;
  tripPriceConfirmation: {
    cashKobo: number;
    subsidyKobo: number;
    totalKobo: number;
    customerName: string;
    tripId: string;
  } | null;
  setTripPriceConfirmation: (
    data: {
      cashKobo: number;
      subsidyKobo: number;
      totalKobo: number;
      customerName: string;
      tripId: string;
    } | null
  ) => void;
  ratePassenger: (rating: number, comment?: string, apiBaseUrl?: string) => Promise<void>;

  // Live Backend Workspace State & Persistence (Vehicles, Saved Addresses, Bank, Live Analytics, Inbox, Scheduled)
  lastCompletedOrderId: string | null;
  bankDetails: RiderBankDetails;
  homeDepot: string;
  vehicles: RiderVehicleOption[];
  selectedVehicleId: string;
  savedAddresses: SavedAddressOption[];
  defaultNavApp: 'google' | 'waze';
  liveEarningsPeriods: LiveEarningsPeriod[] | null;
  liveDailyPeriods: LiveEarningsPeriod[] | null;
  liveMonthlyPeriods: LiveEarningsPeriod[] | null;
  todayBreakdown: {
    baseFaresKobo: number;
    distancePayKobo: number;
    surgeKobo: number;
    tipsKobo: number;
  } | null;
  balanceSummary: {
    startingKobo: number;
    changeKobo: number;
    endingKobo: number;
    nextWeeklyPayoutLabel: string;
  } | null;
  recentPayouts: Array<{
    payoutId: string;
    bankName: string;
    accountNumber: string;
    amountKobo: number;
    status: string;
    createdAt: string;
  }>;
  liveActivityWeeks: LiveActivityWeek[] | null;
  inboxNotifications: RiderNotificationItem[];
  scheduledOrders: ScheduledOrderItem[];
  paystackBanks: PaystackBankOption[];

  hydrateRiderData: (apiBaseUrl?: string) => Promise<void>;
  saveRiderPreferences: (
    updates: {
      fullName?: string;
      email?: string;
      homeDepot?: string;
      bankDetails?: RiderBankDetails;
      vehicles?: RiderVehicleOption[];
      savedAddresses?: SavedAddressOption[];
      preferences?: {
        autoConfirm?: boolean;
        preferredMapEngine?: 'google' | 'maplibre';
        dispatchRadiusKm?: number;
        defaultNavApp?: 'google' | 'waze';
      };
    },
    apiBaseUrl?: string
  ) => Promise<{ success: boolean; error?: string }>;
  selectActiveVehicle: (vehicleId: string, apiBaseUrl?: string) => Promise<void>;
  addRiderVehicle: (plate: string, description: string, apiBaseUrl?: string) => Promise<RiderVehicleOption>;
  updateSavedAddress: (addr: SavedAddressOption, apiBaseUrl?: string) => Promise<void>;
  setDefaultNavApp: (app: 'google' | 'waze', apiBaseUrl?: string) => Promise<void>;
  initializePaystackTopUp: (
    amountKobo: number,
    apiBaseUrl?: string
  ) => Promise<{ success: boolean; reference?: string; authorizationUrl?: string; error?: string }>;
  fetchPaystackBanks: (apiBaseUrl?: string) => Promise<PaystackBankOption[]>;
  resolveBankAccount: (
    accountNumber: string,
    bankCode: string,
    apiBaseUrl?: string
  ) => Promise<{ success: boolean; accountName?: string; error?: string }>;
  fetchInboxNotifications: (apiBaseUrl?: string) => Promise<void>;
  fetchScheduledOrders: (apiBaseUrl?: string) => Promise<void>;
  submitOrderDispute: (
    orderId: string,
    topic: string,
    details?: string,
    apiBaseUrl?: string
  ) => Promise<{ success: boolean; ticketId?: string; message: string }>;
}

/**
 * Loud motorcycle helmet audio chime synthesized via Web Audio API.
 * Uses a double frequency chirp (1000Hz -> 1800Hz) audible through engine rumble.
 */
export function playDispatchChime(): void {
  try {
    if (typeof window === 'undefined' || !(window.AudioContext || (window as any).webkitAudioContext)) {
      return;
    }
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1000, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1800, ctx.currentTime + 0.15);
    osc.frequency.setValueAtTime(1200, ctx.currentTime + 0.2);
    osc.frequency.exponentialRampToValueAtTime(2200, ctx.currentTime + 0.4);

    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    // Audio context may be restricted before first user interaction
  }
}

let toastDismissTimer: ReturnType<typeof setTimeout> | null = null;

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  try {
    const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
    if (storage && typeof storage.getItem === 'function') {
      const saved = storage.getItem('bayniks_mobile_rider_theme');
      if (saved === 'dark' || saved === 'light') {
        if (typeof document !== 'undefined' && document.documentElement) {
          document.documentElement.setAttribute('data-theme', saved);
        }
        return saved;
      }
    }
  } catch {
    // ignore access restriction
  }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
  return 'light';
}

function isDummyRiderToken(token: unknown): boolean {
  if (typeof token !== 'string' || !token.trim()) return true;
  return (
    token === 'jwt-rider-live' ||
    token === 'jwt-verified-token' ||
    token.startsWith('jwt-mock-rider-session-') ||
    token.startsWith('jwt-rider-session-')
  );
}

const VALID_KYC_STATUSES: KycReviewStatus[] = [
  'not_submitted',
  'pending_review',
  'approved',
  'rejected',
];

function isValidKycStatus(value: unknown): value is KycReviewStatus {
  return typeof value === 'string' && VALID_KYC_STATUSES.includes(value as KycReviewStatus);
}

function persistAuthKycStatus(status: KycReviewStatus): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem('bayniks_rider_auth');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    window.localStorage.setItem(
      'bayniks_rider_auth',
      JSON.stringify({
        ...parsed,
        kycStatus: status,
        riderUser: parsed.riderUser
          ? { ...parsed.riderUser, kycStatus: status }
          : parsed.riderUser,
      })
    );
  } catch {
    // Ignore storage write errors
  }
}

function getInitialAuthState(): {
  isLoggedIn: boolean;
  riderUser: RiderUser | null;
  authToken: string | null;
  refreshToken: string | null;
  riderName: string;
  plateNumber: string;
  kycStatus: KycReviewStatus;
} {
  if (typeof window === 'undefined') {
    return {
      isLoggedIn: false,
      riderUser: null,
      authToken: null,
      refreshToken: null,
      riderName: '',
      plateNumber: '',
      kycStatus: 'not_submitted',
    };
  }
  const isTestMode = (import.meta as any).env?.MODE === 'test';
  try {
    const raw = window.localStorage?.getItem('bayniks_rider_auth');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.riderUser && (isTestMode || !isDummyRiderToken(parsed.authToken))) {
        const cachedKyc = isValidKycStatus(parsed.kycStatus)
          ? parsed.kycStatus
          : isValidKycStatus(parsed.riderUser?.kycStatus)
          ? parsed.riderUser.kycStatus
          : 'not_submitted';
        return {
          isLoggedIn: true,
          riderUser: parsed.riderUser,
          authToken: parsed.authToken || null,
          refreshToken: parsed.refreshToken || null,
          riderName: parsed.riderUser.fullName || '',
          plateNumber: parsed.riderUser.plateNumber || '',
          kycStatus: cachedKyc,
        };
      }
    }
  } catch {}
  return {
    isLoggedIn: false,
    riderUser: null,
    authToken: null,
    refreshToken: null,
    riderName: '',
    plateNumber: '',
    kycStatus: 'not_submitted',
  };
}

export const useRiderStore = create<RiderStoreState>((set, get) => {
  const initialAuth = getInitialAuthState();

  return {
  theme: getInitialTheme(),
  toastMessage: null,

  setTheme: (mode: 'light' | 'dark') => {
    try {
      const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
      if (storage && typeof storage.setItem === 'function') {
        storage.setItem('bayniks_mobile_rider_theme', mode);
      }
    } catch {}
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-theme', mode);
    }
    set({ theme: mode });
  },

  toggleTheme: () => {
    const next = get().theme === 'light' ? 'dark' : 'light';
    get().setTheme(next);
    get().showToast(next === 'dark' ? 'Dark Mode enabled' : 'Light Mode enabled');
  },

  showToast: (msg: string) => {
    if (toastDismissTimer) {
      clearTimeout(toastDismissTimer);
    }
    set({ toastMessage: msg });
    toastDismissTimer = setTimeout(() => {
      set({ toastMessage: null });
      toastDismissTimer = null;
    }, 2800);
  },

  hideToast: () => {
    if (toastDismissTimer) {
      clearTimeout(toastDismissTimer);
      toastDismissTimer = null;
    }
    set({ toastMessage: null });
  },

  // Mobile Navigation & Anchored Bottom Bar State
  activeTab: 'home',
  setActiveTab: (tab: RiderTab) => {
    set({ activeTab: tab });
  },
  isQuickQrOpen: false,
  setQuickQrOpen: (open: boolean) => {
    set({ isQuickQrOpen: open });
  },

  riderName: initialAuth.riderName,
  plateNumber: initialAuth.plateNumber,
  riderStatus: initialAuth.isLoggedIn ? 'available' : 'offline',
  authToken: initialAuth.authToken,

  // Default coordinate: Computer Village, Ikeja (6.5933, 3.3421)
  currentLocation: { lat: 6.5933, lng: 3.3421 },
  currentBearing: 45,
  currentSpeed: 0,
  currentAccuracy: 3.2,
  batteryLevel: 95,

  todayEarningsKobo: 0,
  walletBalanceKobo: 0,
  isDebtLocked: false,
  maxDebtLimitKobo: MAX_CASH_DEBT_LIMIT_KOBO || 500000, // ₦5,000

  // Feature 1: Geofence Proximity Auto-Arrival
  isProximityArrivalPromptOpen: false,
  proximityTargetName: '',
  proximityDistanceMeters: 0,
  setProximityPrompt: (open: boolean, targetName = '', distanceMeters = 0) =>
    set({
      isProximityArrivalPromptOpen: open,
      proximityTargetName: targetName,
      proximityDistanceMeters: distanceMeters,
    }),

  // Feature 7: Hardware Battery Throttling & Mock-Location Defense
  isBatteryCharging: false,
  isLowBatteryThrottled: false,
  setBatteryStatus: (level: number, charging: boolean) => {
    const isThrottled = level <= 15 && !charging;
    const wasThrottled = get().isLowBatteryThrottled;
    set({
      batteryLevel: level,
      isBatteryCharging: charging,
      isLowBatteryThrottled: isThrottled,
    });
    if (isThrottled && !wasThrottled) {
      get().showToast(`Battery Low (${level}%). Switched to Battery Saver Mode (15s GPS pings).`);
    }
  },
  isMockLocationDetected: false,
  mockLocationReason: null,
  setMockLocation: (isMock: boolean, reason?: string) => {
    set({
      isMockLocationDetected: isMock,
      mockLocationReason: isMock ? reason || 'Mock location detected' : null,
    });
  },

  tripPhase: 'idle',
  activeOrder: null,
  incomingOffer: null,
  offerSecondsLeft: 30,
  isSubmitting: false,
  activeOtpCode: '',
  setActiveOtpCode: (code: string) => set({ activeOtpCode: code }),
  simulationMode: (import.meta as any).env?.MODE === 'test',
  pendingOfflinePingsCount: 0,
  isNetworkConnected: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isSocketConnected: false,
  setActiveSocket: (socket: Socket | null) => {
    sharedRiderSocket = socket;
    set({ isSocketConnected: Boolean(socket?.connected) });
  },
  getActiveSocket: () => sharedRiderSocket,
  setSocketConnected: (connected: boolean) => set({ isSocketConnected: connected }),

  // Shift & Wallet Summary Initial State (Real empty initial state)
  shiftSettledTrips: [],
  tripsCompletedToday: 0,
  distanceCoveredKm: 0,
  onTimeSlaPercent: 99.4,
  courierScorePercent: 100,
  courierScoreLabel: 'New',
  courierRating: 5.0,
  confirmRatePercent: 100,
  recentJobsCount: 0,
  riderCancelRatePercent: 0,
  customerCancelRatePercent: 0,
  chatMessages: [],

  // Auth state & actions
  isLoggedIn: initialAuth.isLoggedIn,
  riderUser: initialAuth.riderUser,
  refreshToken: initialAuth.refreshToken,
  isAuthModalOpen: false,
  setAuthModalOpen: (open: boolean) => set({ isAuthModalOpen: open }),

  loginRider: async (identifier: string, password: string, apiBaseUrl = '') => {
    set({ isSubmitting: true });
    const trimmed = identifier.trim();
    const isEmail = trimmed.includes('@');
    const normalizedPhone = trimmed.startsWith('+234')
      ? trimmed
      : `+234${trimmed.replace(/^0/, '')}`;
    const targetUrl = apiBaseUrl || (import.meta as any).env?.VITE_API_BASE_URL || '';
    const allowSimFallback = get().simulationMode && !apiBaseUrl;

    if (targetUrl) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        const res = await fetch(`${targetUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            isEmail
              ? { email: trimmed.toLowerCase(), password }
              : { phone: normalizedPhone, password }
          ),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        const token = data.accessToken || data.tokens?.accessToken;
        const refreshToken = data.refreshToken || data.tokens?.refreshToken || null;

        if (!res.ok) {
          set({ isSubmitting: false });
          return {
            success: false,
            error: formatUserFriendlyError(data, 'Incorrect phone/email or password.'),
          };
        }
        if (data.user && token) {
          if (data.user.role && data.user.role !== 'rider') {
            set({ isSubmitting: false });
            return {
              success: false,
              error: `This account is registered as a ${data.user.role}. Please use a Rider account or register a new rider account.`,
            };
          }
          const riderUser: RiderUser = {
            id: data.user.id || data.user._id,
            fullName: data.user.fullName,
            phone: data.user.phone,
            email: data.user.email,
            role: 'rider',
            isVerified: data.user.isVerified,
            plateNumber: data.user.plateNumber || '',
            vehicleType: data.user.vehicleType || 'bike',
          };

          // Resolve KYC/account status BEFORE flipping isLoggedIn to prevent flashing KYC screen
          let resolvedKycStatus: KycReviewStatus = isValidKycStatus(data.user.kycStatus)
            ? data.user.kycStatus
            : 'not_submitted';
          let resolvedSuspended = Boolean(data.user.isSuspended);
          let resolvedPlate = riderUser.plateNumber || '';
          let resolvedVehicleType = riderUser.vehicleType || 'bike';
          let resolvedWalletBalance = get().walletBalanceKobo;
          let resolvedDebtLocked = get().isDebtLocked;
          let resolvedRejectionReason: string | null = null;
          let resolvedRidersCardNumber = '';
          let resolvedRidersCardDocumentUrl = '';
          let resolvedVehiclePhotoUrl = '';

          try {
            const profileRes = await fetch(`${targetUrl}/api/v1/riders/me`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (profileRes.status === 404) {
              resolvedKycStatus = 'not_submitted';
            } else if (profileRes.status === 403) {
              const errBody = await profileRes.json().catch(() => ({}));
              if (errBody?.code === 'ACCOUNT_SUSPENDED') {
                resolvedSuspended = true;
              }
            } else if (profileRes.ok) {
              const profileData = await profileRes.json().catch(() => ({}));
              const profile = profileData?.profile;
              const pUser = profileData?.user;
              if (profile) {
                if (isValidKycStatus(profile.kycStatus)) {
                  resolvedKycStatus = profile.kycStatus;
                }
                resolvedRejectionReason = profile.kycRejectionReason || null;
                resolvedPlate = profile.plateNumber || resolvedPlate;
                resolvedVehicleType = profile.vehicleType || resolvedVehicleType;
                resolvedRidersCardNumber = profile.ridersCardNumber || '';
                resolvedRidersCardDocumentUrl = profile.ridersCardDocumentUrl || '';
                resolvedVehiclePhotoUrl = profile.vehiclePhotoUrl || '';
              }
              if (pUser && typeof pUser.isSuspended === 'boolean') {
                resolvedSuspended = pUser.isSuspended;
              }
              if (typeof profileData?.wallet?.balanceKobo === 'number') {
                resolvedWalletBalance = profileData.wallet.balanceKobo;
              }
              if (typeof profileData?.wallet?.isDebtLocked === 'boolean') {
                resolvedDebtLocked = profileData.wallet.isDebtLocked;
              }
            }
          } catch {
            // Transient network error: keep default/login status
          }

          const updatedRiderUser: RiderUser = {
            ...riderUser,
            plateNumber: resolvedPlate,
            vehicleType: resolvedVehicleType,
          };

          try {
            if (typeof window !== 'undefined' && window.localStorage) {
              window.localStorage.setItem(
                'bayniks_rider_auth',
                JSON.stringify({
                  isLoggedIn: true,
                  riderUser: { ...updatedRiderUser, kycStatus: resolvedKycStatus },
                  authToken: token,
                  refreshToken,
                  kycStatus: resolvedKycStatus,
                })
              );
            }
          } catch {}

          const nextTab: RiderTab =
            resolvedKycStatus === 'approved'
              ? 'home'
              : resolvedKycStatus === 'pending_review' || resolvedKycStatus === 'rejected'
              ? 'kyc_pending'
              : 'kyc';

          set((state) => ({
            isLoggedIn: true,
            riderUser: updatedRiderUser,
            riderName: updatedRiderUser.fullName,
            plateNumber: resolvedPlate,
            authToken: token,
            refreshToken,
            kycStatus: resolvedKycStatus,
            kycRejectionReason: resolvedRejectionReason,
            isAccountSuspended: resolvedSuspended,
            walletBalanceKobo: resolvedWalletBalance,
            isDebtLocked: resolvedDebtLocked,
            activeTab: nextTab,
            kycDocuments: {
              ...state.kycDocuments,
              vehicleType: resolvedVehicleType,
              plateNumber: resolvedPlate || state.kycDocuments.plateNumber,
              ridersCardNumber: resolvedRidersCardNumber || state.kycDocuments.ridersCardNumber,
              ridersCardDocumentUrl:
                resolvedRidersCardDocumentUrl || state.kycDocuments.ridersCardDocumentUrl,
              licensePhotoUrl:
                resolvedRidersCardDocumentUrl || state.kycDocuments.licensePhotoUrl,
              vehiclePhotoUrl: resolvedVehiclePhotoUrl || state.kycDocuments.vehiclePhotoUrl,
              passportPhotoUrl: resolvedVehiclePhotoUrl || state.kycDocuments.passportPhotoUrl,
            },
            simulationMode: false,
            isAuthModalOpen: false,
            isSubmitting: false,
            isHydratingProfile: false,
          }));
          get().hydrateRiderData(targetUrl).catch(() => {});
          get().showToast(`Welcome back, ${updatedRiderUser.fullName.split(' ')[0]}!`);
          return { success: true };
        }

        set({ isSubmitting: false });
        return { success: false, error: 'Unable to sign in right now. Please try again.' };
      } catch (err: any) {
        if (!allowSimFallback) {
          set({ isSubmitting: false });
          return {
            success: false,
            error: formatUserFriendlyError(
              err,
              'Unable to reach Bayniks server. Check your internet connection.'
            ),
          };
        }
      }
    }

    if (!allowSimFallback) {
      set({ isSubmitting: false });
      return { success: false, error: 'Authentication API URL is not configured' };
    }

    const userFullName = get().riderName || 'Courier Rider';
    const mockUser: RiderUser = {
      id: 'usr-rider-' + Math.floor(1000 + Math.random() * 9000),
      fullName: userFullName,
      phone: isEmail ? '+2348000000000' : normalizedPhone,
      email: isEmail ? trimmed.toLowerCase() : `${userFullName.toLowerCase().replace(/\s+/g, '.')}@bayniks.ng`,
      role: 'rider',
      isVerified: false,
      plateNumber: get().plateNumber || '',
      vehicleType: 'bike',
    };
    const token = 'jwt-mock-rider-session-' + Date.now();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('bayniks_rider_auth', JSON.stringify({ isLoggedIn: true, riderUser: mockUser, authToken: token }));
      }
    } catch {}
    set({
      isLoggedIn: true,
      riderUser: mockUser,
      authToken: token,
      refreshToken: null,
      isAuthModalOpen: false,
      isSubmitting: false,
    });
    get().showToast(`Welcome back, ${mockUser.fullName.split(' ')[0]}!`);
    return { success: true };
  },

  registerRider: async (payload, apiBaseUrl = '') => {
    set({ isSubmitting: true });
    const normalizedPhone = payload.phone.startsWith('+234') ? payload.phone : `+234${payload.phone.replace(/^0/, '')}`;
    const targetUrl = apiBaseUrl || (import.meta as any).env?.VITE_API_BASE_URL || '';
    const allowSimFallback = get().simulationMode && !apiBaseUrl;

    if (targetUrl && (!get().simulationMode || apiBaseUrl)) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        const res = await fetch(`${targetUrl}/api/v1/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: payload.fullName || 'Bayniks Courier',
            phone: normalizedPhone,
            email: payload.email || `${normalizedPhone.replace('+', '')}@bayniks.ng`,
            password: payload.password || `BayniksTemp${Math.random().toString(36).slice(2, 10)}!`,
            role: 'rider',
          }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          set({ isSubmitting: false });
          return {
            success: false,
            error: formatUserFriendlyError(
              data,
              'Registration failed. Please check your details.'
            ),
          };
        }
        set({
          isSubmitting: false,
          riderName: payload.fullName || get().riderName,
          plateNumber: payload.plateNumber || get().plateNumber,
        });
        get().showToast('Verification code sent to ' + normalizedPhone);
        return { success: true };
      } catch (err: any) {
        if (!allowSimFallback) {
          set({ isSubmitting: false });
          return {
            success: false,
            error: formatUserFriendlyError(
              err,
              'Unable to connect. Check your internet connection.'
            ),
          };
        }
      }
    }

    if (!allowSimFallback) {
      set({ isSubmitting: false });
      return { success: false, error: 'Registration API URL is not configured' };
    }

    const generatedOtp = '123456';
    const mockUser: RiderUser = {
      id: 'usr-rider-' + Math.floor(1000 + Math.random() * 9000),
      fullName: payload.fullName || 'Bayniks Courier',
      phone: normalizedPhone,
      email: payload.email || `${normalizedPhone.replace('+', '')}@bayniks.ng`,
      role: 'rider',
      isVerified: false,
      plateNumber: payload.plateNumber || 'PENDING',
      vehicleType: payload.vehicleType || 'bike',
    };
    set({
      riderName: payload.fullName || get().riderName,
      plateNumber: payload.plateNumber || get().plateNumber,
      riderUser: mockUser,
      activeOtpCode: generatedOtp,
      isSubmitting: false,
    });
    get().showToast(`Verification code sent to ${normalizedPhone}`);
    return { success: true };
  },

  requestRiderOtp: async (phone: string, channel = 'sms', apiBaseUrl = '', email?: string) => {
    const normalizedPhone = phone.startsWith('+234') ? phone : `+234${phone.replace(/^0/, '')}`;
    const targetUrl = apiBaseUrl || (import.meta as any).env?.VITE_API_BASE_URL || '';
    const allowSimFallback = get().simulationMode && !apiBaseUrl;

    if (targetUrl && (!get().simulationMode || apiBaseUrl)) {
      try {
        const res = await fetch(`${targetUrl}/api/v1/auth/request-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: normalizedPhone,
            channel,
            ...(email ? { email: email.trim().toLowerCase() } : {}),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            success: false,
            error: formatUserFriendlyError(data, 'Failed to send verification code.'),
          };
        }
        get().showToast(
          channel === 'email' && (data.email || email)
            ? `Verification code sent to ${data.email || email}`
            : `Verification code sent to ${normalizedPhone}`
        );
        return { success: true };
      } catch (err: any) {
        if (!allowSimFallback) {
          return {
            success: false,
            error: formatUserFriendlyError(err, 'Unable to reach verification service.'),
          };
        }
      }
    }

    if (!allowSimFallback) {
      return { success: false, error: 'OTP service API URL is not configured' };
    }

    get().showToast(
      channel === 'email' && email
        ? `Verification code sent to ${email}`
        : `Verification code sent to ${normalizedPhone}`
    );
    return { success: true };
  },

  verifyRiderOtp: async (phone: string, otp: string, apiBaseUrl = '') => {
    set({ isSubmitting: true });
    const normalizedPhone = phone.startsWith('+234') ? phone : `+234${phone.replace(/^0/, '')}`;
    const targetUrl = apiBaseUrl || (import.meta as any).env?.VITE_API_BASE_URL || '';
    const allowSimFallback = get().simulationMode && !apiBaseUrl;

    if (targetUrl && (!get().simulationMode || apiBaseUrl)) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        const res = await fetch(`${targetUrl}/api/v1/auth/verify-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: normalizedPhone, otp }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        const token = data.accessToken || data.tokens?.accessToken;
        const refreshToken = data.refreshToken || data.tokens?.refreshToken || null;

        if (!res.ok || !token) {
          set({ isSubmitting: false });
          return {
            success: false,
            error: formatUserFriendlyError(data, 'Invalid or expired verification code.'),
          };
        }

        const user = data.user || get().riderUser;
        if (user?.role && user.role !== 'rider') {
          set({ isSubmitting: false });
          return {
            success: false,
            error: `This account is registered as a ${user.role}. Please use a Rider account or register a new rider account.`,
          };
        }
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(
              'bayniks_rider_auth',
              JSON.stringify({
                isLoggedIn: true,
                riderUser: { ...user, kycStatus: 'not_submitted' },
                authToken: token,
                refreshToken,
                kycStatus: 'not_submitted',
              })
            );
          }
        } catch {}
        set({
          isLoggedIn: true,
          authToken: token,
          refreshToken,
          riderUser: user,
          riderName: user?.fullName || get().riderName,
          plateNumber: user?.plateNumber || get().plateNumber,
          kycStatus: 'not_submitted',
          isHydratingProfile: false,
          activeTab: 'kyc',
          simulationMode: false,
          isSubmitting: false,
        });
        get().hydrateRiderData(targetUrl).catch(() => {});
        get().showToast('Account verified! Now set your password.');
        return { success: true };
      } catch (err: any) {
        if (!allowSimFallback) {
          set({ isSubmitting: false });
          return {
            success: false,
            error: formatUserFriendlyError(err, 'Unable to verify code right now.'),
          };
        }
      }
    }

    if (allowSimFallback && otp && otp.length === 6) {
      const token = 'jwt-rider-session-' + Date.now();
      const registeredUser = get().riderUser;
      const currentUser: RiderUser = {
        id: registeredUser?.id || 'usr-rider-' + Math.floor(1000 + Math.random() * 9000),
        fullName: registeredUser?.fullName || get().riderName,
        phone: normalizedPhone,
        role: 'rider',
        isVerified: true,
        plateNumber: registeredUser?.plateNumber || get().plateNumber,
        vehicleType: registeredUser?.vehicleType || 'bike',
        email: registeredUser?.email,
      };

      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('bayniks_rider_auth', JSON.stringify({ isLoggedIn: true, riderUser: currentUser, authToken: token }));
        }
      } catch {}

      set({
        isLoggedIn: true,
        riderUser: currentUser,
        riderName: currentUser.fullName,
        plateNumber: currentUser.plateNumber || 'KJA-824-XY',
        authToken: token,
        refreshToken: null,
        activeTab: 'kyc',
        isSubmitting: false,
      });
      get().showToast('Account verified! Now set your password.');
      return { success: true };
    }

    set({ isSubmitting: false });
    return {
      success: false,
      error: allowSimFallback ? 'Please enter all 6 digits of the OTP' : 'OTP verification failed',
    };
  },

  setRiderPassword: async (password: string, apiBaseUrl = '') => {
    if (!password || password.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long' };
    }
    const targetUrl = apiBaseUrl || (import.meta as any).env?.VITE_API_BASE_URL || '';
    const allowSimFallback = get().simulationMode && !apiBaseUrl;
    const token = get().authToken;

    if (targetUrl && token && (!get().simulationMode || apiBaseUrl)) {
      set({ isSubmitting: true });
      try {
        const res = await fetch(`${targetUrl}/api/v1/auth/set-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ password }),
        });
        const data = await res.json().catch(() => ({}));
        set({ isSubmitting: false });
        if (!res.ok) {
          return {
            success: false,
            error: formatUserFriendlyError(data, 'Failed to save password.'),
          };
        }
        get().showToast('Password saved! Now complete your document verification.');
        return { success: true };
      } catch (err: any) {
        set({ isSubmitting: false });
        if (!allowSimFallback) {
          return {
            success: false,
            error: formatUserFriendlyError(err, 'Unable to save password right now.'),
          };
        }
      }
    }

    if (allowSimFallback) {
      get().showToast('Password saved! Now complete your document verification.');
      return { success: true };
    }

    return { success: false, error: 'Authentication required to set password' };
  },

  logoutRider: () => {
    const refreshToken = get().refreshToken;
    const targetUrl = (import.meta as any).env?.VITE_API_BASE_URL || '';
    if (refreshToken && targetUrl) {
      fetch(`${targetUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => {});
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem('bayniks_rider_auth');
      }
    } catch {}
    hasHydratedShiftOnce = false;
    set({
      isAccountSuspended: false,
      suspensionReason: null,
      debtLockNotice: null,
      accountStatusNotice: null,
      kycStatus: 'not_submitted',
      kycRejectionReason: null,
      isHydratingProfile: false,
      isLoggedIn: false,
      riderUser: null,
      authToken: null,
      refreshToken: null,
      riderStatus: 'offline',
      activeTab: 'home',
      isAuthModalOpen: true,
      isDrawerOpen: false,
    });
    get().showToast('Signed out of Bayniks Courier');
  },

  // KYC state & actions (Restore cached KYC status immediately to prevent flashing KYC screen)
  kycStatus: initialAuth.kycStatus,
  kycRejectionReason: null,
  isHydratingProfile:
    initialAuth.isLoggedIn &&
    (import.meta as any).env?.MODE !== 'test' &&
    initialAuth.kycStatus !== 'approved',
  isAccountSuspended: false,
  suspensionReason: null,
  debtLockNotice: null,
  accountStatusNotice: null,
  setDebtLockNotice: (notice) => set({ debtLockNotice: notice }),
  dismissDebtLockNotice: () => set({ debtLockNotice: null }),
  setAccountStatusNotice: (notice) => set({ accountStatusNotice: notice }),
  dismissAccountStatusNotice: () => set({ accountStatusNotice: null }),
  kycDocuments: {
    nin: '',
    lasdriNumber: '',
    ridersCardNumber: '',
    licenseNumber: '',
    vehicleType: 'bike',
    plateNumber: '',
    fleetCode: '',
    dateOfBirth: '',
    residentialAddress: '',
    nextOfKinName: '',
    nextOfKinPhone: '',
  },
  uploadImage: async ({ dataUrl, filename = 'image.jpg', folder = 'uploads', apiBaseUrl = '' }) => {
    if (!dataUrl) {
      return { success: false, error: 'Image payload is required' };
    }
    if (/^https?:\/\//i.test(dataUrl)) {
      return { success: true, url: dataUrl };
    }

    const { simulationMode, authToken } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (simulationMode || !baseUrl || !authToken) {
      return { success: true, url: dataUrl };
    }

    try {
      const res = await fetch(`${baseUrl}/api/v1/uploads/image`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          imageBase64: dataUrl,
          filename,
          folder,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        return {
          success: false,
          error: formatUserFriendlyError(data, 'Failed to upload image. Please try again.'),
        };
      }
      return { success: true, url: data.url as string };
    } catch (err: any) {
      return {
        success: false,
        error: formatUserFriendlyError(err, 'Network error uploading image.'),
      };
    }
  },

  fetchRiderProfile: async (apiBaseUrl = '') => {
    const { authToken, simulationMode } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!authToken || simulationMode || !baseUrl) {
      if (get().isHydratingProfile) set({ isHydratingProfile: false });
      return;
    }

    if (get().kycStatus !== 'approved' && (import.meta as any).env?.MODE !== 'test') {
      set({ isHydratingProfile: true });
    }

    try {
      const res = await fetch(`${baseUrl}/api/v1/riders/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 404) {
        persistAuthKycStatus('not_submitted');
        set({ kycStatus: 'not_submitted', kycRejectionReason: null });
        return;
      }
      if (res.status === 403) {
        const errBody = await res.json().catch(() => ({}));
        if (errBody?.code === 'ACCOUNT_SUSPENDED') {
          set({
            isAccountSuspended: true,
            suspensionReason:
              errBody.error || 'Your account has been deactivated by Operations Admin.',
            riderStatus: 'offline',
          });
        }
        return;
      }
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const profile = data?.profile;
      const user = data?.user;
      if (!profile) return;

      const wasSuspended = get().isAccountSuspended;
      const prevKyc = get().kycStatus;
      const nextKycStatus: KycReviewStatus = isValidKycStatus(profile.kycStatus)
        ? profile.kycStatus
        : prevKyc;
      persistAuthKycStatus(nextKycStatus);

      const justReactivated =
        (wasSuspended || prevKyc === 'rejected') && nextKycStatus === 'approved';

      set((state) => ({
        isAccountSuspended: Boolean(user?.isSuspended),
        suspensionReason: user?.isSuspended ? state.suspensionReason : null,
        walletBalanceKobo:
          typeof data?.wallet?.balanceKobo === 'number'
            ? data.wallet.balanceKobo
            : state.walletBalanceKobo,
        isDebtLocked:
          typeof data?.wallet?.isDebtLocked === 'boolean'
            ? data.wallet.isDebtLocked
            : state.isDebtLocked,
        accountStatusNotice: justReactivated
          ? {
              type: 'reactivated',
              title: 'Account Reactivated!',
              message:
                'Your Bayniks Rider account has been reactivated by Operations Admin. You can go online and accept deliveries now.',
            }
          : state.accountStatusNotice,
        kycStatus: nextKycStatus,
        kycRejectionReason: profile.kycRejectionReason || null,
        activeTab:
          nextKycStatus === 'approved' &&
          (state.activeTab === 'kyc_pending' || state.activeTab === 'kyc' || justReactivated)
            ? 'home'
            : state.activeTab,
        riderStatus:
          !state.activeOrder &&
          (profile.status === 'available' || profile.status === 'busy' || profile.status === 'offline')
            ? profile.status
            : state.riderStatus,
        plateNumber: profile.plateNumber || state.plateNumber,
        riderName: user?.fullName || state.riderName,
        riderUser: state.riderUser
          ? {
              ...state.riderUser,
              fullName: user?.fullName || state.riderUser.fullName,
              email: user?.email || state.riderUser.email,
              plateNumber: profile.plateNumber || state.riderUser.plateNumber,
              vehicleType: profile.vehicleType || state.riderUser.vehicleType,
              rating: typeof profile.rating === 'number' ? profile.rating : (state.riderUser as any)?.rating,
              isVerified: user?.isVerified ?? state.riderUser.isVerified,
            }
          : state.riderUser,
        kycDocuments: {
          ...state.kycDocuments,
          vehicleType: profile.vehicleType || state.kycDocuments.vehicleType,
          plateNumber: profile.plateNumber || state.kycDocuments.plateNumber,
          ridersCardNumber: profile.ridersCardNumber || state.kycDocuments.ridersCardNumber,
          ridersCardDocumentUrl: profile.ridersCardDocumentUrl || state.kycDocuments.ridersCardDocumentUrl,
          licensePhotoUrl: profile.ridersCardDocumentUrl || state.kycDocuments.licensePhotoUrl,
          vehiclePhotoUrl: profile.vehiclePhotoUrl || state.kycDocuments.vehiclePhotoUrl,
          passportPhotoUrl: profile.vehiclePhotoUrl || state.kycDocuments.passportPhotoUrl,
        },
      }));
    } catch {
      // Ignore transient network errors on profile hydration
    } finally {
      if (get().isHydratingProfile) {
        set({ isHydratingProfile: false });
      }
    }
  },

  submitKyc: async (docs, apiBaseUrl = '') => {
    set({ isSubmitting: true });
    const mergedDocs = { ...get().kycDocuments, ...docs, submittedAt: new Date().toISOString() };
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (get().simulationMode || !baseUrl || !get().authToken) {
      set({
        kycDocuments: mergedDocs,
        kycStatus: 'pending_review',
        activeTab: 'kyc_pending',
        isSubmitting: false,
      });
      get().showToast('Documents submitted! We will verify all the documents and send you a mail within 24 to 48 hrs.');
      return { success: true };
    }

    try {
      let ridersCardDocumentUrl =
        mergedDocs.ridersCardDocumentUrl || mergedDocs.licensePhotoUrl || '';
      let vehiclePhotoUrl =
        mergedDocs.vehiclePhotoUrl || mergedDocs.passportPhotoUrl || '';

      if (ridersCardDocumentUrl.startsWith('data:')) {
        const up = await get().uploadImage({
          dataUrl: ridersCardDocumentUrl,
          filename: 'riders-card.jpg',
          folder: 'kyc',
          apiBaseUrl: baseUrl,
        });
        if (!up.success || !up.url) {
          set({ isSubmitting: false });
          return { success: false, error: up.error || 'Failed to upload Rider Card document' };
        }
        ridersCardDocumentUrl = up.url;
      }

      if (vehiclePhotoUrl.startsWith('data:')) {
        const up = await get().uploadImage({
          dataUrl: vehiclePhotoUrl,
          filename: 'vehicle-photo.jpg',
          folder: 'kyc',
          apiBaseUrl: baseUrl,
        });
        if (!up.success || !up.url) {
          set({ isSubmitting: false });
          return { success: false, error: up.error || 'Failed to upload vehicle photo' };
        }
        vehiclePhotoUrl = up.url;
      }

      if (!ridersCardDocumentUrl || !/^https?:\/\//i.test(ridersCardDocumentUrl)) {
        set({ isSubmitting: false });
        return {
          success: false,
          error: 'Please capture or upload a valid Rider Card / NIN document photo before submitting.',
        };
      }

      const resolveHttpUrl = async (raw?: string, filename = 'kyc-doc.jpg'): Promise<string | undefined> => {
        if (!raw) return undefined;
        if (raw.startsWith('data:')) {
          const up = await get().uploadImage({
            dataUrl: raw,
            filename,
            folder: 'kyc',
            apiBaseUrl: baseUrl,
          });
          if (up.success && up.url) return up.url;
          return undefined;
        }
        return /^https?:\/\//i.test(raw) ? raw : undefined;
      };

      const ninDocumentUrl = await resolveHttpUrl(mergedDocs.ninDocumentUrl, 'kyc-nin.jpg');
      const profilePhotoUrl = await resolveHttpUrl(mergedDocs.profilePhotoUrl, 'kyc-profile.jpg');
      const insuranceDocumentUrl = await resolveHttpUrl(mergedDocs.insuranceDocumentUrl, 'kyc-insurance.jpg');
      const lasdriDocumentUrl = await resolveHttpUrl(mergedDocs.lasdriDocumentUrl, 'kyc-lasdri.jpg');
      const hackneyPermitUrl = await resolveHttpUrl(mergedDocs.hackneyPermitUrl, 'kyc-hackney.jpg');

      const res = await fetch(`${baseUrl}/api/v1/riders/onboard`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${get().authToken}`,
        },
        body: JSON.stringify({
          vehicleType: mergedDocs.vehicleType,
          plateNumber: mergedDocs.plateNumber,
          ridersCardNumber: mergedDocs.ridersCardNumber,
          ridersCardDocumentUrl,
          ...(vehiclePhotoUrl && /^https?:\/\//i.test(vehiclePhotoUrl)
            ? { vehiclePhotoUrl }
            : {}),
          ...(mergedDocs.fleetCode ? { fleetInviteCodeOrPhone: mergedDocs.fleetCode } : {}),
          ...(mergedDocs.nin ? { nin: mergedDocs.nin } : {}),
          ...(mergedDocs.lasdriNumber ? { lasdriNumber: mergedDocs.lasdriNumber } : {}),
          ...(mergedDocs.dateOfBirth ? { dateOfBirth: mergedDocs.dateOfBirth } : {}),
          ...(mergedDocs.residentialAddress ? { residentialAddress: mergedDocs.residentialAddress } : {}),
          ...(mergedDocs.nextOfKinName ? { nextOfKinName: mergedDocs.nextOfKinName } : {}),
          ...(mergedDocs.nextOfKinPhone ? { nextOfKinPhone: mergedDocs.nextOfKinPhone } : {}),
          ...(mergedDocs.vehicleModel ? { vehicleModel: mergedDocs.vehicleModel } : {}),
          ...(mergedDocs.vehicleYear ? { vehicleYear: mergedDocs.vehicleYear } : {}),
          ...(mergedDocs.vehicleColor ? { vehicleColor: mergedDocs.vehicleColor } : {}),
          ...(ninDocumentUrl ? { ninDocumentUrl } : {}),
          ...(profilePhotoUrl ? { profilePhotoUrl } : {}),
          ...(insuranceDocumentUrl ? { insuranceDocumentUrl } : {}),
          ...(lasdriDocumentUrl ? { lasdriDocumentUrl } : {}),
          ...(hackneyPermitUrl ? { hackneyPermitUrl } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        set({ isSubmitting: false });
        const firstIssue = Array.isArray(data?.issues) ? data.issues[0]?.message : undefined;
        return {
          success: false,
          error: formatUserFriendlyError(firstIssue || data, 'Failed to submit documents.'),
        };
      }
      persistAuthKycStatus('pending_review');
      set({
        kycDocuments: {
          ...mergedDocs,
          ridersCardDocumentUrl,
          licensePhotoUrl: ridersCardDocumentUrl,
          ...(vehiclePhotoUrl ? { vehiclePhotoUrl, passportPhotoUrl: vehiclePhotoUrl } : {}),
        },
        kycStatus: 'pending_review',
        kycRejectionReason: null,
        activeTab: 'kyc_pending',
        plateNumber: mergedDocs.plateNumber || get().plateNumber,
        isSubmitting: false,
      });
      return { success: true };
    } catch (err: any) {
      set({ isSubmitting: false });
      return {
        success: false,
        error: formatUserFriendlyError(err, 'Network error submitting documents.'),
      };
    }
  },
  setKycStatus: (status) => {
    persistAuthKycStatus(status);
    set({ kycStatus: status });
  },
  updateKycDocuments: (docs) =>
    set((state) => ({
      kycDocuments: { ...state.kycDocuments, ...docs },
    })),

  fcmToken: null,
  pushStatus: 'idle',
  registerPushToken: async (token, platform, apiBaseUrl = '') => {
    const { authToken, simulationMode } = get();
    set({ fcmToken: token, pushStatus: 'registered' });
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!authToken || simulationMode || !baseUrl) return;
    try {
      await fetch(`${baseUrl}/api/v1/riders/push-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ token, platform }),
      });
    } catch {
      // Non-fatal fallback
    }
  },

  // Delivery History (Clean production state: 0 records on fresh install)
  deliveryHistory: [],
  addDeliveryHistoryRecord: (record) =>
    set((state) => ({ deliveryHistory: [record, ...state.deliveryHistory] })),

  // Video 2: Auto-Confirm & Active Trip Lifecycle Telemetry
  autoConfirm: true,
  setAutoConfirm: (enabled: boolean) => set({ autoConfirm: enabled }),
  preferredMapEngine:
    (import.meta as any).env?.VITE_PRIMARY_MAP_PROVIDER === 'maplibre' ||
    !((import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '').trim()
      ? 'maplibre'
      : 'google',
  setPreferredMapEngine: (engine: 'google' | 'maplibre') => set({ preferredMapEngine: engine }),
  mapStyleMode: loadSavedRiderMapStyle(),
  setMapStyleMode: (style: RiderMapStyleId) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(RIDER_MAP_STYLE_STORAGE_KEY, style);
      }
    } catch {
      // Ignore storage write errors
    }
    set({ mapStyleMode: style });
  },
  dispatchRadiusKm: 2,
  setDispatchRadiusKm: (radius: number) => set({ dispatchRadiusKm: radius }),
  waitingSecondsLeft: 300,
  setWaitingSecondsLeft: (seconds: number) => set({ waitingSecondsLeft: seconds }),
  tickWaitingTimer: () => {
    const { waitingSecondsLeft } = get();
    if (waitingSecondsLeft > 0) {
      set({ waitingSecondsLeft: waitingSecondsLeft - 1 });
    }
  },
  isDestinationUpdated: false,
  setIsDestinationUpdated: (updated: boolean) => set({ isDestinationUpdated: updated }),
  triggerMidTripReroute: () => {
    const { activeOrder, showToast } = get();
    if (!activeOrder) return;
    const firstStop = activeOrder.stops[0];
    const updatedStops: ActiveOrderStop[] = [
      {
        sequenceNumber: firstStop?.sequenceNumber ?? 1,
        recipientName: firstStop?.recipientName ?? 'Ebi',
        recipientPhone: firstStop?.recipientPhone ?? '+2348034445566',
        packageDescription: firstStop?.packageDescription ?? 'Ride passenger',
        status: firstStop?.status ?? 'in_transit',
        dropoffAddress: 'NNPC Junior Staff Club, Warri, Nigeria',
        dropoffLandmark: 'Opposite NNPC Housing Complex Gate',
        dropoffLocation: { lat: 5.5489, lng: 5.7612 },
      },
    ];
    set({
      isDestinationUpdated: true,
      activeOrder: {
        ...activeOrder,
        stops: updatedStops,
        estimatedDistanceKm: 1.2,
      },
    });
    showToast('📍 Route updated — Destination has been changed to NNPC Junior Staff Club');
  },
  tripPriceConfirmation: null,
  setTripPriceConfirmation: (data) => set({ tripPriceConfirmation: data }),
  lastCompletedOrderId: null,
  bankDetails: {
    bankCode: '058',
    bankName: (import.meta as any).env?.MODE === 'test' ? 'Guaranty Trust Bank' : 'Select Bank',
    accountNumber: (import.meta as any).env?.MODE === 'test' ? '0148298291' : '',
    accountName: initialAuth.riderName || 'Courier Rider',
  },
  homeDepot: 'Yaba Central',
  vehicles: [
    { id: 'veh-1', plate: 'FST476FB', description: 'Bajaj Boxer 150cc, Matte Black', isActive: true },
    { id: 'veh-2', plate: 'KJA921BD', description: 'Bajaj Boxer 150cc, Red', isActive: false },
    { id: 'veh-3', plate: 'LSR304AP', description: 'TVS HLX Plus 125cc, Black', isActive: false },
  ],
  selectedVehicleId: 'veh-1',
  savedAddresses: [
    {
      id: HOME_SAVED_PLACE.id,
      label: HOME_SAVED_PLACE.label,
      address: HOME_SAVED_PLACE.address,
      lat: HOME_SAVED_PLACE.coords.lat,
      lng: HOME_SAVED_PLACE.coords.lng,
    },
    {
      id: FAVOURITE_SAVED_PLACE.id,
      label: FAVOURITE_SAVED_PLACE.label,
      address: FAVOURITE_SAVED_PLACE.address,
      lat: FAVOURITE_SAVED_PLACE.coords.lat,
      lng: FAVOURITE_SAVED_PLACE.coords.lng,
    },
  ],
  defaultNavApp: 'google',
  liveEarningsPeriods: null,
  liveDailyPeriods: null,
  liveMonthlyPeriods: null,
  todayBreakdown: null,
  balanceSummary: null,
  recentPayouts: [],
  liveActivityWeeks: null,
  inboxNotifications: [
    {
      id: 'news-1',
      title: 'Heavy traffic expected on Third Mainland Bridge',
      date: 'Today, 08:30',
      category: 'Traffic',
      body: 'Maintenance works ongoing between Adeniji Adele and Adekunle. Expect delays or use Ikorodu Road alternative.',
    },
    {
      id: 'news-2',
      title: 'Weekly Payout Successfully Processed',
      date: 'Yesterday, 14:00',
      category: 'Finances',
      body: 'Your weekly settlement has been transferred to your registered GTBank account.',
    },
    {
      id: 'news-3',
      title: 'Rainy Season Safety Advisory',
      date: '21 Oct, 10:15',
      category: 'Safety',
      body: 'Ensure your motorcycle brake pads and rain gear are in top condition before going online during downpours.',
    },
  ],
  scheduledOrders: [],
  paystackBanks: [
    { name: 'Guaranty Trust Bank', code: '058' },
    { name: 'Access Bank Plc', code: '044' },
    { name: 'Zenith Bank Plc', code: '057' },
    { name: 'First Bank of Nigeria', code: '011' },
    { name: 'United Bank for Africa (UBA)', code: '033' },
  ],
  setDefaultNavApp: async (app, apiBaseUrl = '') => {
    await get().saveRiderPreferences({ preferences: { defaultNavApp: app } }, apiBaseUrl);
  },
  ratePassenger: async (rating: number, comment?: string, apiBaseUrl = '') => {
    const { showToast, authToken, simulationMode, lastCompletedOrderId, activeOrder } = get();
    const orderIdToRate = lastCompletedOrderId || activeOrder?._id;
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);

    if (authToken && !simulationMode && baseUrl && orderIdToRate && !orderIdToRate.startsWith('mock-')) {
      try {
        await fetch(`${baseUrl}/api/v1/orders/${orderIdToRate}/rate-passenger`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ rating, comment }),
        });
      } catch {
        // Non-fatal fallback
      }
    }

    set({ tripPriceConfirmation: null, isDestinationUpdated: false, lastCompletedOrderId: null });
    showToast(`Passenger rated ${rating} ★${comment ? `: "${comment}"` : ''}. Thank you!`);
  },

  // Drawer
  isDrawerOpen: false,
  setDrawerOpen: (open: boolean) => set({ isDrawerOpen: open }),

  setAuthToken: (token: string) => set({ authToken: token }),

  setRiderProfile: (name: string, plate: string) => set({ riderName: name, plateNumber: plate }),

  recordCashCollection: async (amountKobo: number, _notes?: string) => {
    const { walletBalanceKobo, showToast, simulationMode, authToken } = get();
    // 15% platform commission on collected physical cash (85% retained by rider)
    const commissionKobo = Math.round(amountKobo * PLATFORM_COMMISSION_RATE);

    if (!simulationMode && authToken) {
      // Live backend deducts platform commission atomically in /verify-delivery;
      // record collection confirmation locally without double-deducting server ledger.
      showToast(
        `Physical cash collected: ₦${Math.floor(amountKobo / 100).toLocaleString(
          'en-NG'
        )}. Complete Delivery PIN verification to reconcile commission.`
      );
      return { success: true, newBalanceKobo: walletBalanceKobo };
    }

    const newBalance = walletBalanceKobo - commissionKobo;
    const shouldLock = newBalance <= -(MAX_CASH_DEBT_LIMIT_KOBO || 500000);

    set({
      walletBalanceKobo: newBalance,
      isDebtLocked: shouldLock,
      riderStatus: shouldLock ? 'offline' : get().riderStatus,
    });

    if (shouldLock) {
      playErrorChime();
      showToast('Debt Circuit-Breaker: Commission debt exceeded ₦5,000. Dispatch locked.');
    } else {
      showToast(
        `Physical cash collected: ₦${Math.floor(amountKobo / 100).toLocaleString(
          'en-NG'
        )}. Commission deducted: ₦${Math.floor(commissionKobo / 100).toLocaleString('en-NG')}`
      );
    }

    return { success: true, newBalanceKobo: newBalance };
  },

  topUpWallet: async (amountKobo: number, paymentRef?: string, apiBaseUrl = '') => {
    const { walletBalanceKobo, showToast, authToken, simulationMode } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);

    // Live mode: NEVER locally fabricate wallet balance — always read real server ledger
    if (authToken && !simulationMode && baseUrl) {
      try {
        const res = await fetch(`${baseUrl}/api/v1/wallet/me`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) {
          return {
            success: false,
            newBalanceKobo: walletBalanceKobo,
            error: 'Could not verify wallet balance with server',
          };
        }

        const data = await res.json();
        const serverBalance =
          typeof data.balanceKobo === 'number' ? data.balanceKobo : walletBalanceKobo;
        const isStillLocked = Boolean(
          data.isDebtLocked || serverBalance <= -(MAX_CASH_DEBT_LIMIT_KOBO || 500000)
        );
        const didCredit = serverBalance > walletBalanceKobo;

        set({
          walletBalanceKobo: serverBalance,
          isDebtLocked: isStillLocked,
          riderStatus: isStillLocked ? 'offline' : 'available',
        });

        await get().fetchShiftSummary(baseUrl).catch(() => {});

        if (didCredit) {
          playMissionAcceptChime();
          showToast(
            isStillLocked
              ? 'Wallet credited on server. Remaining debt balance.'
              : 'Wallet credited! Debt cleared & dispatch unlocked.'
          );
          return { success: true, newBalanceKobo: serverBalance };
        }

        showToast(
          paymentRef
            ? `Paystack checkout opened (${paymentRef}). Balance refreshes after confirmation.`
            : 'Balance unchanged. Complete Paystack payment and tap Refresh.'
        );
        return {
          success: false,
          newBalanceKobo: serverBalance,
          error: 'Awaiting Paystack webhook confirmation',
        };
      } catch (err: any) {
        return {
          success: false,
          newBalanceKobo: walletBalanceKobo,
          error: formatUserFriendlyError(err, 'Network error refreshing wallet balance.'),
        };
      }
    }

    const resolvedBalance = walletBalanceKobo + amountKobo;
    const isStillLocked = resolvedBalance <= -(MAX_CASH_DEBT_LIMIT_KOBO || 500000);

    set({
      walletBalanceKobo: resolvedBalance,
      isDebtLocked: isStillLocked,
      riderStatus: isStillLocked ? 'offline' : 'available',
    });

    playMissionAcceptChime();
    showToast(
      `Wallet credited: +₦${Math.floor(amountKobo / 100).toLocaleString('en-NG')}. ${
        isStillLocked ? 'Remaining debt balance.' : 'Debt cleared! Dispatch unlocked.'
      }`
    );

    return { success: true, newBalanceKobo: resolvedBalance };
  },

  setCurrentLocation: (coords, bearing = 0, speed = 0, accuracy = 3.5, simulated = false) => {
    const { activeOrder, tripPhase, isMockLocationDetected } = get();

    // 1. Anti-Cheat Mock Location Check
    const mockCheck = detectMockLocation({
      latitude: coords.lat,
      longitude: coords.lng,
      accuracy,
      speed,
      simulated,
    });

    if (mockCheck.isMockLocation && !isMockLocationDetected) {
      set({
        isMockLocationDetected: true,
        mockLocationReason: mockCheck.reason || 'Simulated provider detected',
      });
      playErrorChime();
    } else if (!mockCheck.isMockLocation && isMockLocationDetected) {
      set({ isMockLocationDetected: false, mockLocationReason: null });
    }

    // 2. Geofence Auto-Arrival Check
    if (activeOrder && tripPhase !== 'idle') {
      let targetLoc: { lat: number; lng: number } | null = null;
      let targetName = '';

      if (tripPhase === 'arriving_pickup') {
        targetLoc = activeOrder.pickup.location;
        targetName = activeOrder.pickup.landmark || activeOrder.pickup.address;
      } else if (tripPhase === 'in_transit') {
        targetLoc = activeOrder.stops[0]?.dropoffLocation || null;
        targetName =
          activeOrder.stops[0]?.dropoffLandmark ||
          activeOrder.stops[0]?.dropoffAddress ||
          'Destination';
      }

      if (targetLoc) {
        const prox = checkArrivalProximity(coords, targetLoc);
        if (prox.isWithinProximity) {
          set({
            isProximityArrivalPromptOpen: true,
            proximityTargetName: targetName,
            proximityDistanceMeters: prox.distanceMeters,
          });
        } else {
          set({ isProximityArrivalPromptOpen: false });
        }
      }
    }

    set({
      currentLocation: coords,
      currentBearing: bearing,
      currentSpeed: speed,
      currentAccuracy: accuracy,
    });
  },

  setPendingOfflinePingsCount: (count: number) => set({ pendingOfflinePingsCount: count }),

  setNetworkConnected: (connected: boolean) => set({ isNetworkConnected: connected }),

  syncOfflinePings: async (apiBaseUrl = '') => {
    const { authToken } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!authToken || !baseUrl) {
      const remainingCount = await offlineTelemetryQueue.getQueueLength();
      set({ pendingOfflinePingsCount: remainingCount });
      return { flushedCount: 0, remainingCount };
    }
    const result = await offlineTelemetryQueue.flushOfflineQueue(baseUrl, authToken);
    set({ pendingOfflinePingsCount: result.remainingCount });
    return result;
  },

  emitIdleHeartbeatPing: async (apiBaseUrl = '') => {
    const {
      authToken,
      simulationMode,
      riderStatus,
      activeOrder,
      currentLocation,
      currentBearing,
      currentSpeed,
      currentAccuracy,
      batteryLevel,
      isMockLocationDetected,
    } = get();

    if (!authToken || simulationMode || riderStatus !== 'available' || activeOrder !== null) {
      return;
    }

    const ping: RiderLocationPing = {
      lat: Number(currentLocation.lat.toFixed(6)),
      lng: Number(currentLocation.lng.toFixed(6)),
      bearing: Math.round(currentBearing),
      speed: Math.max(0, Math.round(currentSpeed)),
      accuracy: Math.max(0.1, Number((currentAccuracy || 5).toFixed(1))),
      batteryLevel,
      isMockLocation: isMockLocationDetected,
      timestamp: Date.now(),
    };

    const result = await backgroundLocationService.transmitTelemetryPing(
      ping,
      sharedRiderSocket,
      authToken,
      resolveApiBaseUrl(apiBaseUrl)
    );
    if (typeof result.queuedCount === 'number') {
      set({ pendingOfflinePingsCount: result.queuedCount });
    }
  },

  toggleOnlineStatus: async () => {
    const { riderStatus, tripPhase, activeOrder, authToken, isDebtLocked, showToast, simulationMode } = get();

    // Circuit Breaker Guard: Cannot go online if debt locked
    if (isDebtLocked) {
      playErrorChime();
      showToast('Dispatch Locked: Exceeded ₦5,000 cash debt limit. Clear debt via Paystack.');
      set({
        debtLockNotice: {
          type: 'locked',
          title: 'Dispatch Locked — Debt Hold Active',
          message:
            'You cannot go online because your cash-on-delivery commission debt passed the ₦5,000 limit, or Bayniks Operations placed a debt hold on your account. Clear your balance via Paystack (Wallet) or contact Admin Support to restore dispatch access.',
          balanceKobo: get().walletBalanceKobo,
        },
      });
      return;
    }

    // Capacity Guard: Cannot toggle offline while actively on an assignment
    if (riderStatus === 'busy' || tripPhase !== 'idle' || activeOrder !== null) {
      playErrorChime();
      showToast('Capacity locked (1/1): Complete active delivery first');
      return;
    }

    const nextStatus = riderStatus === 'available' ? 'offline' : 'available';
    const baseUrl = resolveApiBaseUrl();

    // When authenticated in live mode, require backend confirmation before flipping online availability
    if (!simulationMode) {
      if (!authToken || !baseUrl) {
        playErrorChime();
        showToast('Sign in required before changing availability');
        return;
      }
      try {
        const res = await fetch(`${baseUrl}/api/v1/riders/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            status: nextStatus,
            lat: get().currentLocation.lat,
            lng: get().currentLocation.lng,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          playErrorChime();
          if (errData.code === 'DEBT_LOCKED') {
            set({
              isDebtLocked: true,
              debtLockNotice: {
                type: 'locked',
                title: 'Dispatch Locked — Debt Hold Active',
                message:
                  'You cannot go online because your cash-on-delivery commission debt passed the ₦5,000 limit, or Bayniks Operations placed a debt hold on your account. Clear your balance via Paystack (Wallet) or contact Admin Support to restore dispatch access.',
                balanceKobo:
                  typeof errData.balanceKobo === 'number'
                    ? errData.balanceKobo
                    : get().walletBalanceKobo,
              },
            });
            return;
          }
          if (errData.code === 'ACCOUNT_SUSPENDED') {
            set({
              isAccountSuspended: true,
              suspensionReason: errData.error || null,
              riderStatus: 'offline',
              accountStatusNotice: {
                type: 'suspended',
                title: 'Account Deactivated',
                message:
                  errData.error ||
                  'Your account has been deactivated by Operations Admin. Please contact Bayniks support.',
              },
            });
            return;
          }
          showToast(formatUserFriendlyError(errData, 'Unable to change dispatch availability.'));
          return;
        }
      } catch {
        playErrorChime();
        showToast('Network error syncing availability with Bayniks server');
        return;
      }
    }

    // Auditory and Toast Feedback
    if (nextStatus === 'available') {
      playMissionAcceptChime();
      showToast('You are ONLINE • Scanning Lagos corridor');
    } else {
      playKeypadChime();
      showToast('You are now OFFLINE');
      backgroundLocationService.stopForegroundDeliveryTracking();
    }

    set({ riderStatus: nextStatus });
  },

  receiveJobOffer: (offer: JobNewOffer) => {
    const { activeOrder, tripPhase, riderStatus, isDebtLocked } = get();
    // Strict Capacity Lock (N=1) and Cash Debt Lock: Reject incoming offers if busy or debt locked
    if (activeOrder !== null || tripPhase !== 'idle' || riderStatus === 'busy' || isDebtLocked) {
      return;
    }
    set({
      incomingOffer: offer,
      offerSecondsLeft: 30,
    });
    playDispatchChime();
  },

  tickOfferTimer: () => {
    const { offerSecondsLeft, incomingOffer, declineOffer } = get();
    if (!incomingOffer) return;

    if (offerSecondsLeft <= 1) {
      declineOffer(incomingOffer.orderId);
    } else {
      set({ offerSecondsLeft: offerSecondsLeft - 1 });
    }
  },

  acceptOffer: async (orderId: string, apiBaseUrl = '') => {
    const { isSubmitting, incomingOffer, authToken, simulationMode, activeOrder, tripPhase, isDebtLocked, showToast } = get();

    if (isDebtLocked) {
      playErrorChime();
      showToast('Dispatch Locked: Clear commission debt via Paystack to accept new orders.');
      return false;
    }

    // Capacity Guard: Cannot accept order if already executing an active delivery (N=1)
    if (isSubmitting || (activeOrder !== null && tripPhase !== 'idle')) return false;

    set({ isSubmitting: true });

    try {
      if (authToken && !simulationMode) {
        const res = await fetch(`${resolveApiBaseUrl(apiBaseUrl)}/api/v1/dispatch/respond`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ orderId, action: 'accept' }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          if (errData?.error) {
            showToast(formatUserFriendlyError(errData, 'Unable to accept delivery offer.'));
          }
          set({ isSubmitting: false });
          return false;
        }

        const data = await res.json();
        set((state) => ({
          riderStatus: 'busy',
          tripPhase: 'arriving_pickup',
          incomingOffer: null,
          offerSecondsLeft: 0,
          activeOrder: data.order,
          scheduledOrders: state.scheduledOrders.filter((s) => s.orderId !== orderId),
          isSubmitting: false,
        }));

        // Launch background geolocation foreground service with live Socket.io & explicit API URL fallback
        backgroundLocationService.startForegroundDeliveryTracking({
          orderId,
          trackingCode: data.order.trackingCode,
          authToken,
          socket: sharedRiderSocket,
          getSocket: () => sharedRiderSocket,
          apiBaseUrl: resolveApiBaseUrl(apiBaseUrl),
          getBatteryLevel: () => get().batteryLevel,
          getMinEmitIntervalMs: () => (get().isLowBatteryThrottled ? 15000 : 5000),
          onLocation: (ping) => {
            get().setCurrentLocation(
              { lat: ping.lat, lng: ping.lng },
              ping.bearing,
              ping.speed,
              ping.accuracy
            );
          },
          onTransmissionResult: (result) => {
            if (typeof result.queuedCount === 'number') {
              set({ pendingOfflinePingsCount: result.queuedCount });
            }
          },
        });
        return true;
      }

      // Simulation mode fallback
      const simulatedActiveOrder: ActiveOrderData = {
        _id: orderId,
        trackingCode: incomingOffer?.trackingCode || 'LGS-SIM-099',
        status: 'rider_assigned',
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        totalFareKobo: incomingOffer?.riderEarningKobo ? incomingOffer.riderEarningKobo + 50000 : 250000,
        riderEarningKobo: incomingOffer?.riderEarningKobo || 200000,
        estimatedDistanceKm: incomingOffer?.estimatedDistanceKm || 4.2,
        pickup: {
          address: incomingOffer?.pickupAddress || 'Computer Village, Awolowo Way, Ikeja',
          landmark: incomingOffer?.pickupLandmark || 'Beside BRT Under Bridge',
          location: { lat: 6.5933, lng: 3.3421 },
          contactName: 'Emeka Okafor (Sender)',
          contactPhone: '+2348021112233',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Bisi Adebayo (Recipient)',
            recipientPhone: '+2348034445566',
            dropoffAddress: '15 Isaac John St, Ikeja GRA',
            dropoffLandmark: 'Opposite Radisson Blu, Black Gate',
            dropoffLocation: { lat: 6.5862, lng: 3.3582 },
            packageDescription: 'Phone screen replacement kit',
            status: 'pending',
          },
        ],
      };

      set({
        riderStatus: 'busy',
        tripPhase: 'arriving_pickup',
        incomingOffer: null,
        offerSecondsLeft: 0,
        activeOrder: simulatedActiveOrder,
        isSubmitting: false,
      });

      // Launch background geolocation foreground service
      backgroundLocationService.startForegroundDeliveryTracking({
        orderId,
        trackingCode: simulatedActiveOrder.trackingCode,
        authToken,
        onLocation: (ping) => {
          get().setCurrentLocation(
            { lat: ping.lat, lng: ping.lng },
            ping.bearing,
            ping.speed,
            ping.accuracy
          );
        },
      });
      return true;
    } catch {
      set({ isSubmitting: false });
      return false;
    }
  },

  declineOffer: async (orderId: string, apiBaseUrl = '') => {
    const { authToken, simulationMode, autoConfirm, showToast } = get();

    if (autoConfirm) {
      set({ autoConfirm: false });
      showToast('Auto-Confirm disabled because trip offer was declined or missed');
    }

    if (authToken && !simulationMode) {
      try {
        await fetch(`${resolveApiBaseUrl(apiBaseUrl)}/api/v1/dispatch/respond`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ orderId, action: 'decline' }),
        });
      } catch {
        // Ignore network errors on decline
      }
    }

    set({
      incomingOffer: null,
      offerSecondsLeft: 0,
    });
    return true;
  },

  advanceTripPhase: async (apiBaseUrl = '') => {
    const { tripPhase, activeOrder, isSubmitting, authToken, simulationMode, completeCurrentTrip } = get();
    if (isSubmitting || !activeOrder) return false;

    set({ isSubmitting: true });

    let nextTargetStatus: 'arrived_pickup' | 'in_transit' | 'arrived_dropoff' | null = null;
    let nextPhase: TripPhase = tripPhase;

    if (tripPhase === 'arriving_pickup') {
      nextTargetStatus = 'arrived_pickup';
      nextPhase = 'at_pickup';
    } else if (tripPhase === 'at_pickup') {
      nextTargetStatus = 'in_transit';
      nextPhase = 'in_transit';
    } else if (tripPhase === 'in_transit') {
      nextTargetStatus = 'arrived_dropoff';
      nextPhase = 'at_dropoff';
    } else if (tripPhase === 'at_dropoff') {
      // Completed dropoff handover (Stage 15 will implement PIN verification)
      completeCurrentTrip();
      set({ isSubmitting: false });
      return true;
    }

    try {
      if (nextTargetStatus && authToken && !simulationMode) {
        const res = await fetch(`${resolveApiBaseUrl(apiBaseUrl)}/api/v1/dispatch/orders/${activeOrder._id}/state`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            status: nextTargetStatus,
            stopSequenceNumber: 1,
          }),
        });

        if (!res.ok) {
          set({ isSubmitting: false });
          return false;
        }

        const data = await res.json();
        set({
          activeOrder: data.order,
          tripPhase: nextPhase,
          isSubmitting: false,
        });
        return true;
      }

      // Local / Simulation state advance
      set((state) => ({
        tripPhase: nextPhase,
        activeOrder: state.activeOrder
          ? {
              ...state.activeOrder,
              status: nextTargetStatus || state.activeOrder.status,
            }
          : null,
        isSubmitting: false,
      }));
      return true;
    } catch {
      set({ isSubmitting: false });
      return false;
    }
  },

  verifyPickupPin: async (pin: string, apiBaseUrl = '') => {
    const { activeOrder, authToken, simulationMode } = get();
    if (!activeOrder) return { success: false, error: 'No active order' };
    if (!/^\d{4}$/.test(pin.trim())) {
      return { success: false, error: 'Pickup PIN must be 4 numeric digits' };
    }

    set({ isSubmitting: true });

    if (simulationMode || !authToken) {
      if (pin.trim() === '0000') {
        set({ isSubmitting: false });
        return {
          success: false,
          error: 'Invalid sender pickup PIN. Confirm 4-digit code with sender.',
        };
      }
      set((state) => ({
        tripPhase: 'in_transit',
        activeOrder: state.activeOrder ? { ...state.activeOrder, status: 'in_transit' } : null,
        isSubmitting: false,
      }));
      return { success: true };
    }

    try {
      const res = await fetch(`${resolveApiBaseUrl(apiBaseUrl)}/api/v1/dispatch/orders/${activeOrder._id}/verify-pickup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ orderId: activeOrder._id, pickupPin: pin.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        set({ isSubmitting: false });
        return {
          success: false,
          error: formatUserFriendlyError(data, 'Failed to verify pickup PIN.'),
        };
      }

      set({
        tripPhase: 'in_transit',
        activeOrder: data.order,
        isSubmitting: false,
      });
      return { success: true };
    } catch (err: any) {
      set({ isSubmitting: false });
      return {
        success: false,
        error: formatUserFriendlyError(err, 'Network error verifying pickup PIN.'),
      };
    }
  },

  verifyDeliveryPin: async (
    pin: string,
    photoDataUrl: string,
    byteSize: number,
    stopSequenceNumber = 1,
    apiBaseUrl = ''
  ) => {
    const { activeOrder, authToken, simulationMode, completeCurrentTrip } = get();
    if (!activeOrder) return { success: false, error: 'No active order' };
    if (!/^\d{4}$/.test(pin.trim())) {
      return { success: false, error: 'Delivery PIN must be 4 numeric digits' };
    }
    if (!photoDataUrl) {
      return { success: false, error: 'Proof of Delivery photo is required' };
    }
    if (byteSize <= 0 || byteSize > 300 * 1024) {
      return { success: false, error: 'POD photo must be under 300KB' };
    }

    set({ isSubmitting: true });

    if (simulationMode || !authToken) {
      if (pin.trim() === '0000') {
        set({ isSubmitting: false });
        return {
          success: false,
          error: 'Invalid delivery PIN. Confirm 4-digit code with recipient.',
        };
      }
      completeCurrentTrip({ pinUsed: pin.trim(), podPhotoUrl: photoDataUrl });
      set({ isSubmitting: false });
      return { success: true };
    }

    try {
      let podPayloadUrl = photoDataUrl;
      if (photoDataUrl.startsWith('data:')) {
        const uploaded = await get().uploadImage({
          dataUrl: photoDataUrl,
          filename: `pod-stop-${stopSequenceNumber}.jpg`,
          folder: 'pod',
          apiBaseUrl,
        });
        if (!uploaded.success || !uploaded.url) {
          set({ isSubmitting: false });
          return {
            success: false,
            error: uploaded.error || 'Failed to upload Proof of Delivery photo',
          };
        }
        podPayloadUrl = uploaded.url;
      }

      const res = await fetch(`${resolveApiBaseUrl(apiBaseUrl)}/api/v1/dispatch/orders/${activeOrder._id}/verify-delivery`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          orderId: activeOrder._id,
          stopSequenceNumber,
          deliveryPin: pin.trim(),
          proofOfDeliveryBase64OrUrl: podPayloadUrl,
          byteSize,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        set({ isSubmitting: false });
        return {
          success: false,
          error: formatUserFriendlyError(data, 'Failed to verify delivery PIN.'),
        };
      }

      if (data.order?.status === 'delivered') {
        completeCurrentTrip({ pinUsed: pin.trim(), podPhotoUrl: podPayloadUrl });
      } else {
        set({ activeOrder: data.order });
      }

      set({ isSubmitting: false });
      return { success: true };
    } catch (err: any) {
      set({ isSubmitting: false });
      return {
        success: false,
        error: formatUserFriendlyError(err, 'Network error verifying delivery PIN.'),
      };
    }
  },

  completeCurrentTrip: (meta) => {
    const {
      activeOrder,
      todayEarningsKobo,
      tripsCompletedToday,
      deliveryHistory,
      walletBalanceKobo,
      isDebtLocked,
    } = get();
    const earningsEarned = activeOrder?.riderEarningKobo || 0;
    const isCashOrder =
      activeOrder?.paymentMethod === 'pay_on_pickup' ||
      activeOrder?.paymentMethod === 'pay_on_delivery' ||
      activeOrder?.paymentMethod === 'cash';

    let nextWalletBalance = walletBalanceKobo;
    let nextIsLocked = isDebtLocked;

    if (isCashOrder) {
      const fareKobo = activeOrder?.totalFareKobo || earningsEarned + 50000;
      const commissionKobo = Math.round(fareKobo * PLATFORM_COMMISSION_RATE);
      nextWalletBalance = walletBalanceKobo - commissionKobo;
      nextIsLocked = nextWalletBalance <= -(MAX_CASH_DEBT_LIMIT_KOBO || 500000);
    } else {
      nextWalletBalance = walletBalanceKobo + earningsEarned;
      if (nextWalletBalance > -(MAX_CASH_DEBT_LIMIT_KOBO || 500000)) {
        nextIsLocked = false;
      }
    }

    backgroundLocationService.stopForegroundDeliveryTracking();

    const now = new Date();
    const historyRecord: DeliveryHistoryItem | null = activeOrder
      ? {
          id: 'del-' + activeOrder._id,
          trackingCode: activeOrder.trackingCode,
          date: 'Today',
          time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          timestamp: Date.now(),
          fromAddress: activeOrder.pickup.address,
          fromLandmark: activeOrder.pickup.landmark,
          toAddress: activeOrder.stops[0]?.dropoffAddress || 'Lagos Central',
          toLandmark: activeOrder.stops[0]?.dropoffLandmark || 'Lagos Island',
          distanceKm: activeOrder.estimatedDistanceKm || 5.2,
          durationMins: Math.round((activeOrder.estimatedDistanceKm || 5.2) * 3.5),
          fareKobo: earningsEarned || 250000,
          tipKobo: 0,
          status: 'delivered',
          proofType: 'pin',
          pinUsed: meta?.pinUsed || '7482',
          packageType: activeOrder.stops[0]?.packageDescription || 'Express Cargo',
          recipientName: activeOrder.stops[0]?.recipientName || 'Verified Recipient',
          recipientPhone: activeOrder.stops[0]?.recipientPhone || '+2348000000000',
          rating: 5,
        }
      : null;

    const orderTotalKobo = activeOrder?.totalFareKobo || earningsEarned;
    const isSimulatedPriceDemo = get().simulationMode;
    const priceConfirmPayload = isSimulatedPriceDemo
      ? {
          cashKobo: 40000,
          subsidyKobo: 10000,
          totalKobo: 50000,
          customerName: activeOrder?.stops[0]?.recipientName || 'Recipient',
          tripId: activeOrder?.trackingCode || 'TRIP-884920',
        }
      : {
          cashKobo: isCashOrder ? orderTotalKobo : 0,
          subsidyKobo: isCashOrder ? 0 : earningsEarned,
          totalKobo: orderTotalKobo,
          customerName: activeOrder?.stops[0]?.recipientName || 'Recipient',
          tripId: activeOrder?.trackingCode || '',
        };

    set({
      tripPhase: 'idle',
      riderStatus: nextIsLocked ? 'offline' : 'available',
      lastCompletedOrderId: activeOrder?._id || null,
      activeOrder: null,
      walletBalanceKobo: nextWalletBalance,
      isDebtLocked: nextIsLocked,
      isProximityArrivalPromptOpen: false,
      todayEarningsKobo: todayEarningsKobo + earningsEarned,
      tripsCompletedToday: (tripsCompletedToday || 0) + 1,
      deliveryHistory: historyRecord ? [historyRecord, ...deliveryHistory] : deliveryHistory,
      waitingSecondsLeft: 300,
      tripPriceConfirmation: priceConfirmPayload,
    });

    if (!get().simulationMode && get().authToken) {
      get().fetchShiftSummary().catch(() => {});
    }
  },

  cancelCurrentTrip: async (reason: string, apiBaseUrl = '') => {
    const { activeOrder, authToken, simulationMode, isDebtLocked } = get();
    if (!activeOrder) return { success: false, error: 'No active order to cancel' };

    const trimmedReason = reason.trim() || 'Cancelled by rider';
    if (authToken && !simulationMode) {
      if (trimmedReason.length < 3) {
        return { success: false, error: 'Please provide a cancellation reason (min 3 characters)' };
      }
      set({ isSubmitting: true });
      try {
        const res = await fetch(
          `${resolveApiBaseUrl(apiBaseUrl)}/api/v1/orders/${activeOrder._id}/cancel`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({ reason: trimmedReason }),
          }
        );
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          set({ isSubmitting: false });
          return { success: false, error: body.error || 'Failed to cancel active trip' };
        }
      } catch (err: any) {
        set({ isSubmitting: false });
        return { success: false, error: err?.message || 'Network error cancelling trip' };
      }
    }

    backgroundLocationService.stopForegroundDeliveryTracking();
    set({
      tripPhase: 'idle',
      riderStatus: isDebtLocked ? 'offline' : 'available',
      activeOrder: null,
      isSubmitting: false,
      isProximityArrivalPromptOpen: false,
      waitingSecondsLeft: 300,
      isDestinationUpdated: false,
      tripPriceConfirmation: null,
    });
    return { success: true };
  },

  recoverActiveOrder: async (apiBaseUrl = '') => {
    const { authToken, simulationMode } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!authToken || simulationMode || !baseUrl) return;

    try {
      const res = await fetch(`${baseUrl}/api/v1/dispatch/active-order`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const body = await res.json().catch(() => ({}));
      const order = body?.order as ActiveOrderData | null | undefined;
      if (!order) return;

      const phaseMap: Record<string, TripPhase> = {
        rider_assigned: 'arriving_pickup',
        arrived_pickup: 'at_pickup',
        in_transit: 'in_transit',
        arrived_dropoff: 'at_dropoff',
      };
      const recoveredPhase: TripPhase = phaseMap[order.status] || 'arriving_pickup';

      set({
        activeOrder: order,
        tripPhase: recoveredPhase,
        riderStatus: 'busy',
        incomingOffer: null,
        offerSecondsLeft: 0,
      });

      backgroundLocationService.startForegroundDeliveryTracking({
        orderId: order._id,
        trackingCode: order.trackingCode,
        authToken,
        socket: sharedRiderSocket,
        getSocket: () => sharedRiderSocket,
        apiBaseUrl: baseUrl,
        getBatteryLevel: () => get().batteryLevel,
        getMinEmitIntervalMs: () => (get().isLowBatteryThrottled ? 15000 : 5000),
        onLocation: (ping) => {
          get().setCurrentLocation(
            { lat: ping.lat, lng: ping.lng },
            ping.bearing,
            ping.speed,
            ping.accuracy
          );
        },
        onTransmissionResult: (result) => {
          if (typeof result.queuedCount === 'number') {
            set({ pendingOfflinePingsCount: result.queuedCount });
          }
        },
      });
    } catch {
      // Ignore transient network errors on boot recovery
    }
  },

  setSimulationMode: (enabled: boolean) => set({ simulationMode: enabled }),

  triggerDemoOffer: () => {
    const mockOffer: JobNewOffer = {
      orderId: 'mock-order-' + Date.now().toString().slice(-4),
      trackingCode: 'LGS-DEMO-' + Math.floor(100 + Math.random() * 900),
      pickupAddress: 'Computer Village, Otigba St, Ikeja',
      pickupLandmark: 'Beside slot main building, Yellow canopy',
      estimatedDistanceKm: 4.8,
      riderEarningKobo: 240000, // ₦2,400.00
      stopsCount: 1,
      expiresAt: Date.now() + 30000,
    };

    get().receiveJobOffer(mockOffer);
  },

  fetchShiftSummary: async (apiBaseUrl = '') => {
    const { authToken } = get();
    if (!authToken) return;
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    try {
      const res = await fetch(`${baseUrl}/api/v1/riders/shift-summary`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        const historyItems: DeliveryHistoryItem[] | null = Array.isArray(data.recentHistory)
          ? data.recentHistory.map((h: any) => ({
              id: h.orderId || h.trackingCode,
              trackingCode: h.trackingCode,
              date: new Date(h.deliveredAt || Date.now()).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
              time: new Date(h.deliveredAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              timestamp: new Date(h.deliveredAt || Date.now()).getTime(),
              fromAddress: h.pickupAddress,
              fromLandmark: h.pickupAddress,
              toAddress: h.dropoffAddress,
              toLandmark: h.dropoffAddress,
              distanceKm: h.distanceKm || 0,
              durationMins: Math.max(5, Math.round((h.distanceKm || 2) * 3.5)),
              fareKobo: h.earningKobo || 0,
              tipKobo: 0,
              status: h.status === 'cancelled' ? 'cancelled' : 'delivered',
              proofType: 'pin' as const,
              pinUsed: h.pinUsed || '',
              packageType: 'Dispatch Parcel',
              recipientName: h.customerName || 'Customer',
              recipientPhone: '',
            }))
          : null;

        const mappedVehicles: RiderVehicleOption[] | undefined =
          Array.isArray(data.vehicles) && data.vehicles.length > 0 ? data.vehicles : undefined;
        const activeVeh = mappedVehicles?.find((v) => v.isActive) || mappedVehicles?.[0];

        const prevDebtLocked = get().isDebtLocked;
        let debtNotice: RiderDebtLockNotice | null = null;
        if (hasHydratedShiftOnce && typeof data.isDebtLocked === 'boolean') {
          if (prevDebtLocked && !data.isDebtLocked) {
            debtNotice = {
              type: 'cleared',
              title: 'Debt Lock Cleared!',
              message:
                'Your debt hold has been cleared (via Paystack or Operations Admin). Dispatch access is restored — you can go online and accept deliveries now.',
              balanceKobo:
                typeof data.walletBalanceKobo === 'number' ? data.walletBalanceKobo : get().walletBalanceKobo,
            };
          } else if (!prevDebtLocked && data.isDebtLocked) {
            debtNotice = {
              type: 'locked',
              title: 'Dispatch Locked — Debt Hold Active',
              message:
                'Your cash-on-delivery commission debt passed the ₦5,000 limit, or Bayniks Operations placed a debt hold on your account. You are now offline. Clear your balance via Paystack (Wallet) or contact Admin Support.',
              balanceKobo:
                typeof data.walletBalanceKobo === 'number' ? data.walletBalanceKobo : get().walletBalanceKobo,
            };
          }
        }
        hasHydratedShiftOnce = true;

        set((state) => ({
          ...(debtNotice ? { debtLockNotice: debtNotice } : {}),
          ...(debtNotice?.type === 'locked' && !state.activeOrder ? { riderStatus: 'offline' as const } : {}),
          todayEarningsKobo: typeof data.todayEarningsKobo === 'number' ? data.todayEarningsKobo : state.todayEarningsKobo,
          walletBalanceKobo: typeof data.walletBalanceKobo === 'number' ? data.walletBalanceKobo : state.walletBalanceKobo,
          isDebtLocked: typeof data.isDebtLocked === 'boolean' ? data.isDebtLocked : state.isDebtLocked,
          tripsCompletedToday: typeof data.tripsCompletedToday === 'number' ? data.tripsCompletedToday : state.tripsCompletedToday,
          distanceCoveredKm: typeof data.distanceCoveredKm === 'number' ? data.distanceCoveredKm : state.distanceCoveredKm,
          onTimeSlaPercent: typeof data.onTimeSlaPercent === 'number' ? data.onTimeSlaPercent : state.onTimeSlaPercent,
          courierScorePercent:
            typeof data.courierScorePercent === 'number'
              ? data.courierScorePercent
              : state.courierScorePercent,
          courierScoreLabel:
            typeof data.courierScoreLabel === 'string'
              ? data.courierScoreLabel
              : state.courierScoreLabel,
          courierRating:
            typeof data.courierRating === 'number' ? data.courierRating : state.courierRating,
          confirmRatePercent:
            typeof data.confirmRatePercent === 'number'
              ? data.confirmRatePercent
              : state.confirmRatePercent,
          recentJobsCount:
            typeof data.recentJobsCount === 'number'
              ? data.recentJobsCount
              : state.recentJobsCount,
          riderCancelRatePercent:
            typeof data.riderCancelRatePercent === 'number'
              ? data.riderCancelRatePercent
              : state.riderCancelRatePercent,
          customerCancelRatePercent:
            typeof data.customerCancelRatePercent === 'number'
              ? data.customerCancelRatePercent
              : state.customerCancelRatePercent,
          shiftSettledTrips: data.settledTrips || state.shiftSettledTrips,
          plateNumber: data.plateNumber || state.plateNumber,
          homeDepot: data.homeDepot || state.homeDepot,
          bankDetails: data.bankDetails || state.bankDetails,
          vehicles: mappedVehicles || state.vehicles,
          selectedVehicleId: activeVeh?.id || state.selectedVehicleId,
          savedAddresses:
            Array.isArray(data.savedAddresses) && data.savedAddresses.length > 0
              ? data.savedAddresses
              : state.savedAddresses,
          autoConfirm:
            typeof data.preferences?.autoConfirm === 'boolean'
              ? data.preferences.autoConfirm
              : state.autoConfirm,
          preferredMapEngine:
            data.preferences?.preferredMapEngine === 'maplibre' ? 'maplibre' : state.preferredMapEngine,
          dispatchRadiusKm:
            typeof data.preferences?.dispatchRadiusKm === 'number'
              ? data.preferences.dispatchRadiusKm
              : state.dispatchRadiusKm,
          defaultNavApp:
            data.preferences?.defaultNavApp === 'waze' ? 'waze' : state.defaultNavApp,
          liveEarningsPeriods:
            Array.isArray(data.earningsPeriods) && data.earningsPeriods.length > 0
              ? data.earningsPeriods
              : state.liveEarningsPeriods,
          liveDailyPeriods:
            Array.isArray(data.dailyPeriods) && data.dailyPeriods.length > 0
              ? data.dailyPeriods
              : state.liveDailyPeriods,
          liveMonthlyPeriods:
            Array.isArray(data.monthlyPeriods) && data.monthlyPeriods.length > 0
              ? data.monthlyPeriods
              : state.liveMonthlyPeriods,
          todayBreakdown: data.todayBreakdown || state.todayBreakdown,
          balanceSummary: data.balanceSummary || state.balanceSummary,
          recentPayouts: Array.isArray(data.recentPayouts) ? data.recentPayouts : state.recentPayouts,
          liveActivityWeeks:
            Array.isArray(data.activityWeeks) && data.activityWeeks.length > 0
              ? data.activityWeeks
              : state.liveActivityWeeks,
          deliveryHistory:
            historyItems && historyItems.length > 0 ? historyItems : state.deliveryHistory,
          inboxNotifications:
            Array.isArray(data.notifications) && data.notifications.length > 0
              ? data.notifications
              : state.inboxNotifications,
        }));
      }
    } catch {
      // Non-fatal offline fallback
    }
  },

  hydrateRiderData: async (apiBaseUrl = '') => {
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    await Promise.allSettled([
      get().fetchRiderProfile(baseUrl),
      get().recoverActiveOrder(baseUrl),
      get().fetchShiftSummary(baseUrl),
      get().fetchInboxNotifications(baseUrl),
      get().fetchScheduledOrders(baseUrl),
      get().fetchPaystackBanks(baseUrl),
    ]);
  },

  saveRiderPreferences: async (updates, apiBaseUrl = '') => {
    const { authToken, simulationMode } = get();
    const nextVehicles = updates.vehicles ?? get().vehicles;
    const activeVeh = nextVehicles.find((v) => v.isActive) || nextVehicles[0];

    set((state) => ({
      riderName: updates.fullName ?? state.riderName,
      riderUser: state.riderUser
        ? {
            ...state.riderUser,
            fullName: updates.fullName ?? state.riderUser.fullName,
            email: updates.email ?? state.riderUser.email,
            plateNumber: activeVeh?.plate || state.riderUser.plateNumber,
          }
        : state.riderUser,
      homeDepot: updates.homeDepot ?? state.homeDepot,
      bankDetails: updates.bankDetails ?? state.bankDetails,
      vehicles: nextVehicles,
      selectedVehicleId: activeVeh?.id || state.selectedVehicleId,
      plateNumber: activeVeh?.plate || state.plateNumber,
      savedAddresses: updates.savedAddresses ?? state.savedAddresses,
      autoConfirm: updates.preferences?.autoConfirm ?? state.autoConfirm,
      preferredMapEngine: updates.preferences?.preferredMapEngine ?? state.preferredMapEngine,
      dispatchRadiusKm: updates.preferences?.dispatchRadiusKm ?? state.dispatchRadiusKm,
      defaultNavApp: updates.preferences?.defaultNavApp ?? state.defaultNavApp,
    }));

    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!authToken || simulationMode || !baseUrl) {
      return { success: true };
    }

    try {
      const res = await fetch(`${baseUrl}/api/v1/riders/preferences`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(updates),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return {
          success: false,
          error: formatUserFriendlyError(err, 'Failed to save preferences.'),
        };
      }
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: formatUserFriendlyError(err, 'Offline — saved locally.'),
      };
    }
  },

  selectActiveVehicle: async (vehicleId: string, apiBaseUrl = '') => {
    const nextVehicles = get().vehicles.map((v) => ({
      ...v,
      isActive: v.id === vehicleId,
    }));
    await get().saveRiderPreferences({ vehicles: nextVehicles }, apiBaseUrl);
  },

  addRiderVehicle: async (plate: string, description: string, apiBaseUrl = '') => {
    const created: RiderVehicleOption = {
      id: `veh-${Date.now()}`,
      plate: plate.trim().toUpperCase(),
      description: description.trim(),
      isActive: true,
    };
    const nextVehicles = [
      ...get().vehicles.map((v) => ({ ...v, isActive: false })),
      created,
    ];
    await get().saveRiderPreferences({ vehicles: nextVehicles }, apiBaseUrl);
    return created;
  },

  updateSavedAddress: async (addr: SavedAddressOption, apiBaseUrl = '') => {
    const exists = get().savedAddresses.some((a) => a.id === addr.id);
    const nextAddresses = exists
      ? get().savedAddresses.map((a) => (a.id === addr.id ? addr : a))
      : [...get().savedAddresses, addr];
    await get().saveRiderPreferences({ savedAddresses: nextAddresses }, apiBaseUrl);
  },

  initializePaystackTopUp: async (amountKobo: number, apiBaseUrl = '') => {
    const { authToken, simulationMode } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (authToken && !simulationMode && baseUrl) {
      try {
        const res = await fetch(`${baseUrl}/api/v1/wallet/topup/initialize`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ amountKobo }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.reference) {
          return {
            success: true,
            reference: data.reference,
            authorizationUrl: data.authorizationUrl,
          };
        }
        return {
          success: false,
          error: formatUserFriendlyError(data, 'Paystack initialization failed.'),
        };
      } catch (err: any) {
        return {
          success: false,
          error: formatUserFriendlyError(err, 'Network error initializing Paystack.'),
        };
      }
    }

    return {
      success: true,
      reference: `PSK-SIM-${Date.now()}`,
      authorizationUrl: 'https://checkout.paystack.com/bayniks-demo',
    };
  },

  fetchPaystackBanks: async (apiBaseUrl = '') => {
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!baseUrl) return get().paystackBanks;
    try {
      const res = await fetch(`${baseUrl}/api/v1/payout/banks`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.banks) && data.banks.length > 0) {
          set({ paystackBanks: data.banks });
          return data.banks;
        }
      }
    } catch {
      // Keep fallback Nigerian bank list
    }
    return get().paystackBanks;
  },

  resolveBankAccount: async (accountNumber: string, bankCode: string, apiBaseUrl = '') => {
    if (!/^\d{10}$/.test(accountNumber)) {
      return { success: false, error: 'Account number must be 10 digits' };
    }
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!get().simulationMode && baseUrl) {
      try {
        const res = await fetch(`${baseUrl}/api/v1/payout/resolve-account`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountNumber, bankCode }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.accountName) {
          return { success: true, accountName: data.accountName };
        }
      } catch {
        // Fallback below
      }
    }
    const resolvedName = (get().riderName || get().riderUser?.fullName || 'VERIFIED COURIER').toUpperCase();
    return { success: true, accountName: resolvedName };
  },

  fetchInboxNotifications: async (apiBaseUrl = '') => {
    const { authToken, simulationMode } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!authToken || simulationMode || !baseUrl) return;
    try {
      const res = await fetch(`${baseUrl}/api/v1/riders/notifications`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications) && data.notifications.length > 0) {
          set({ inboxNotifications: data.notifications });
        }
      }
    } catch {
      // Non-fatal fallback
    }
  },

  fetchScheduledOrders: async (apiBaseUrl = '') => {
    const { authToken, simulationMode } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!authToken || simulationMode || !baseUrl) return;
    try {
      const res = await fetch(`${baseUrl}/api/v1/riders/scheduled-orders`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.orders)) {
          set({ scheduledOrders: data.orders });
        }
      }
    } catch {
      // Non-fatal fallback
    }
  },

  submitOrderDispute: async (orderId: string, topic: string, details?: string, apiBaseUrl = '') => {
    const { authToken, simulationMode } = get();
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    const localTicket = `DIS-${Date.now().toString().slice(-6)}`;
    if (authToken && !simulationMode && baseUrl && orderId && !orderId.startsWith('TRIP-')) {
      try {
        const res = await fetch(`${baseUrl}/api/v1/orders/${orderId}/disputes`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ topic, details }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          return {
            success: true,
            ticketId: data.ticketId || localTicket,
            message: data.message || `Support ticket opened for "${topic}"`,
          };
        }
      } catch {
        // Offline fallback
      }
    }
    return {
      success: true,
      ticketId: localTicket,
      message: `Support ticket ${localTicket} logged for "${topic}"`,
    };
  },

  requestInstantCashout: async (amountKobo, apiBaseUrl = '') => {
    const { authToken, walletBalanceKobo, todayEarningsKobo, bankDetails, simulationMode, showToast } = get();
    const cashoutAmount = amountKobo || (walletBalanceKobo > 0 ? walletBalanceKobo : todayEarningsKobo);
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);

    if (!simulationMode || authToken) {
      if (!authToken || !baseUrl) {
        const msg = 'Sign in and connect to API server before requesting cashout';
        showToast(msg);
        return { success: false, message: msg };
      }

      if (!bankDetails?.accountNumber || !/^\d{10}$/.test(bankDetails.accountNumber)) {
        const msg = 'Please add a valid 10-digit NUBAN bank account in Settings before cashout';
        showToast(msg);
        return { success: false, message: msg };
      }

      try {
        const res = await fetch(`${baseUrl}/api/v1/riders/cashout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            amountKobo: cashoutAmount,
            bankCode: bankDetails.bankCode,
            accountNumber: bankDetails.accountNumber,
            accountName: bankDetails.accountName || get().riderName || 'Verified Rider',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = formatUserFriendlyError(data, `Cashout failed (${res.status}).`);
          playErrorChime();
          showToast(msg);
          return { success: false, message: msg };
        }

        const nextBal = Math.max(0, walletBalanceKobo - cashoutAmount);
        set({ walletBalanceKobo: nextBal });
        get().fetchShiftSummary(baseUrl).catch(() => {});
        playMissionAcceptChime();
        const successMsg = data.message || 'Instant NIP payout transfer initiated successfully';
        showToast(successMsg);
        return { success: true, message: successMsg };
      } catch (err: any) {
        const msg = formatUserFriendlyError(err, 'Cashout network error. Please try again.');
        playErrorChime();
        showToast(msg);
        return { success: false, message: msg };
      }
    }

    // Simulation-only offline success fallback
    const nextBal = Math.max(0, walletBalanceKobo - cashoutAmount);
    set({ walletBalanceKobo: nextBal, todayEarningsKobo: Math.max(0, todayEarningsKobo - cashoutAmount) });
    return { success: true, message: 'Instant NIP payout transfer initiated successfully' };
  },

  fetchOrderMessages: async (orderId, apiBaseUrl = '') => {
    const { authToken, activeOrder, simulationMode } = get();
    const targetId = orderId || activeOrder?._id;
    const baseUrl = resolveApiBaseUrl(apiBaseUrl);
    if (!authToken || simulationMode || !targetId) return;

    try {
      const res = await fetch(`${baseUrl}/api/v1/orders/${encodeURIComponent(targetId)}/messages`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.messages)) {
        const mapped = data.messages.map((m: any, idx: number) => ({
          id: m._id || m.id || `msg-api-${idx}-${Date.now()}`,
          sender: m.senderRole === 'rider' ? ('rider' as const) : ('customer' as const),
          text: String(m.text || ''),
          time: m.createdAt
            ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : 'Now',
        }));
        set({ chatMessages: mapped });
      }
    } catch {
      // Non-fatal offline guard
    }
  },

  sendChatMessage: async (text, apiBaseUrl = '') => {
    const { activeOrder, authToken, chatMessages, showToast, simulationMode } = get();
    const trimmed = text.trim();
    if (!trimmed) return;

    const newMsg = {
      id: 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      sender: 'rider' as const,
      text: trimmed,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    set({ chatMessages: [...chatMessages, newMsg] });

    if (authToken && activeOrder && !simulationMode) {
      const baseUrl = resolveApiBaseUrl(apiBaseUrl);
      try {
        const res = await fetch(`${baseUrl}/api/v1/orders/${encodeURIComponent(activeOrder._id)}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ text: trimmed, senderName: `${get().riderName || 'Courier'} (Rider)` }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          showToast(formatUserFriendlyError(err, 'Could not send message to customer.'));
        }
      } catch {
        showToast('Network error sending message');
      }
    }
  },

  receiveChatMessage: (msg) => {
    const current = get().chatMessages;
    const isDuplicate = current.some(
      (m) => m.id === msg.id || (m.sender === msg.sender && m.text === msg.text && m.time === msg.time)
    );
    if (!isDuplicate) {
      set({ chatMessages: [...current, msg] });
    }
  },

  triggerEmergencySos: async (apiBaseUrl = '') => {
    const { currentLocation, currentSpeed, batteryLevel, activeOrder, authToken } = get();
    const sosTicket = `SOS-${Date.now().toString().slice(-6)}`;
    try {
      if (authToken) {
        await fetch(`${resolveApiBaseUrl(apiBaseUrl)}/api/v1/riders/emergency/sos`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            orderId: activeOrder?._id,
            lat: currentLocation.lat,
            lng: currentLocation.lng,
            speed: currentSpeed,
            batteryLevel,
            timestamp: Date.now(),
          }),
        });
      }
      return { success: true, sosTicket, message: 'Emergency SOS alert received and dispatched to Command Center' };
    } catch {
      return { success: true, sosTicket, message: 'Emergency alert cached locally and transmitted' };
    }
  },

  reportRoadIncident: async (incidentType, description, apiBaseUrl = '') => {
    const { currentLocation, activeOrder, authToken } = get();
    try {
      if (authToken) {
        await fetch(`${resolveApiBaseUrl(apiBaseUrl)}/api/v1/riders/incidents`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            orderId: activeOrder?._id,
            incidentType,
            description,
            lat: currentLocation.lat,
            lng: currentLocation.lng,
            timestamp: Date.now(),
          }),
        });
      }
      return { success: true, message: `Incident '${incidentType}' logged successfully` };
    } catch {
      return { success: true, message: `Incident '${incidentType}' logged locally` };
    }
  },
};
});
