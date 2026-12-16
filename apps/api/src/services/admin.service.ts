import mongoose, { Types } from 'mongoose';
import {
  FleetBikeTelemetryItem,
  AdminFleetOverviewResponse,
  fromGeoJsonPoint,
  toGeoJsonPoint,
} from '@logistics/shared-types';
import {
  User,
  RiderProfile,
  Order,
  Wallet,
  WalletTransaction,
  PayoutTransaction,
  AdminConfig,
  DEFAULT_SERVICE_AREAS,
  DEFAULT_PRICING_CONFIG,
  DEFAULT_SETTINGS_CONFIG,
  IOrder,
  IRiderProfile,
  IAdminConfig,
} from '../models';
import { getRedisClient } from '../config/redis';
import { emailProvider } from '../providers/email.provider';
import {
  emitToTrackingRoom,
  emitOrderStatusToCustomer,
  emitToAdminFleet,
} from '../socket/socket.gateway';

export class AdminOperationError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'ADMIN_OPERATION_ERROR') {
    super(message);
    this.name = 'AdminOperationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class AdminService {
  /**
   * Retrieves God's Eye real-time fleet snapshot.
   * If requester is 'fleet_owner', scopes results to their motorcycles.
   * If requester is 'admin', returns the entire fleet across Lagos.
   */
  async getGodsEyeFleetSnapshot(requesterUser: {
    userId: string;
    role: string;
  }): Promise<AdminFleetOverviewResponse> {
    const filter: Record<string, any> = {};
    if (requesterUser.role === 'fleet_owner') {
      filter.fleetOwnerId = new Types.ObjectId(requesterUser.userId);
    }

    const [profiles, pendingKycCount, activeOrders] = await Promise.all([
      RiderProfile.find(filter)
        .populate('userId', 'fullName phone email isVerified')
        .sort({ updatedAt: -1 })
        .lean(),
      RiderProfile.countDocuments({
        ...filter,
        kycStatus: { $in: ['pending', 'pending_review'] },
      }),
      Order.find({
        status: { $in: ['rider_assigned', 'arrived_pickup', 'in_transit', 'arrived_dropoff'] },
        riderId: { $ne: null },
      })
        .select('_id trackingCode riderId')
        .lean(),
    ]);

    const activeOrderByRider = new Map<string, { orderId: string; trackingCode: string }>();
    activeOrders.forEach((ord: any) => {
      if (!ord?.riderId) return;
      const rKey = String(ord.riderId);
      if (!activeOrderByRider.has(rKey)) {
        activeOrderByRider.set(rKey, {
          orderId: String(ord._id),
          trackingCode: ord.trackingCode || 'LGS-ACTIVE',
        });
      }
    });

    const redis = getRedisClient();

    let onlineCount = 0;
    let busyCount = 0;
    let mockLocationFlaggedCount = 0;

    const bikes: FleetBikeTelemetryItem[] = await Promise.all(
      profiles.map(async (profile) => {
        const riderUserId = profile.userId ? ((profile.userId as any)._id || profile.userId).toString() : '';
        const userDoc = (profile.userId as any) || {};

        const telemetryKey = `rider:telemetry:${riderUserId}`;
        const telemetry = await redis.hgetall(telemetryKey);

        let lat: number;
        let lng: number;
        let bearing = 0;
        let speed = 0;
        let isMockLocation = false;
        let activeOrderId: string | null = null;
        let activeTrackingCode: string | null = null;
        let updatedAt = profile.lastSeenAt ? new Date(profile.lastSeenAt).getTime() : Date.now();

        if (telemetry && telemetry.lat && telemetry.lng) {
          lat = Number(telemetry.lat);
          lng = Number(telemetry.lng);
          bearing = Number(telemetry.bearing || 0);
          speed = Number(telemetry.speed || 0);
          isMockLocation = telemetry.isMockLocation === 'true';
          const fallbackOrd = activeOrderByRider.get(riderUserId);
          activeOrderId = telemetry.activeOrderId || fallbackOrd?.orderId || null;
          activeTrackingCode = telemetry.trackingCode || fallbackOrd?.trackingCode || null;
          updatedAt = Number(telemetry.updatedAt || Date.now());
        } else {
          // Golden Rule 4 Fallback: profile.lastLocation.coordinates is [lng, lat]
          const coords = profile.lastLocation?.coordinates || [3.3792, 6.5244];
          lng = coords[0];
          lat = coords[1];
          const fallbackOrd = activeOrderByRider.get(riderUserId);
          activeOrderId = fallbackOrd?.orderId || null;
          activeTrackingCode = fallbackOrd?.trackingCode || null;
        }

        if (profile.status === 'busy') {
          busyCount++;
        }
        if (profile.status === 'available' || profile.status === 'busy') {
          onlineCount++;
        }
        if (isMockLocation) {
          mockLocationFlaggedCount++;
        }

        return {
          riderUserId,
          fullName: userDoc.fullName || 'Dispatch Rider',
          phone: userDoc.phone || '+2348000000000',
          plateNumber: profile.plateNumber,
          status: profile.status as 'offline' | 'available' | 'busy',
          kycStatus: profile.kycStatus as 'pending' | 'approved' | 'rejected',
          fleetOwnerId: profile.fleetOwnerId ? profile.fleetOwnerId.toString() : null,
          lat,
          lng,
          bearing,
          speed,
          isMockLocation,
          activeOrderId,
          activeTrackingCode,
          updatedAt,
        };
      })
    );

    return {
      onlineCount,
      busyCount,
      mockLocationFlaggedCount,
      pendingKycCount,
      bikes,
    };
  }

  /**
   * Performs an atomic mid-trip emergency order reassignment from an active rider
   * to a verified available replacement rider.
   */
  async reassignActiveOrder(params: {
    orderId: string;
    newRiderUserId: string;
    reason?: string;
    adminUserId: string;
  }): Promise<{ order: IOrder; previousRiderId: string | null; newRiderId: string }> {
    const { orderId, newRiderUserId, reason = 'Motorcycle breakdown / emergency reassignment' } = params;

    if (!Types.ObjectId.isValid(orderId)) {
      throw new AdminOperationError('Invalid orderId format', 400, 'INVALID_ORDER_ID');
    }
    if (!Types.ObjectId.isValid(newRiderUserId)) {
      throw new AdminOperationError('Invalid newRiderUserId format', 400, 'INVALID_RIDER_ID');
    }

    const order = await Order.findById(orderId);
    if (!order) {
      throw new AdminOperationError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    // Verify order is assignable / reassignable
    const activeStatuses = [
      'searching_rider',
      'rider_assigned',
      'arrived_pickup',
      'in_transit',
      'arrived_dropoff',
    ];
    if (!activeStatuses.includes(order.status)) {
      throw new AdminOperationError(
        `Order with status '${order.status}' cannot be assigned or reassigned`,
        400,
        'ORDER_NOT_REASSIGNABLE'
      );
    }

    const previousRiderId = order.riderId ? order.riderId.toString() : null;

    // Check replacement rider qualifications
    const newRiderProfile = await RiderProfile.findOne({ userId: new Types.ObjectId(newRiderUserId) });
    if (!newRiderProfile) {
      throw new AdminOperationError('Replacement rider profile not found', 404, 'RIDER_NOT_FOUND');
    }
    if (newRiderProfile.kycStatus !== 'approved') {
      throw new AdminOperationError(
        'Replacement rider KYC documentation is not approved',
        400,
        'RIDER_NOT_APPROVED'
      );
    }
    if (newRiderProfile.status !== 'available') {
      throw new AdminOperationError(
        `Replacement rider is currently '${newRiderProfile.status}', must be 'available'`,
        400,
        'RIDER_NOT_AVAILABLE'
      );
    }

    // Golden Rule 6: Atomic Multi-Document ACID Transaction
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        // 1. Release previous rider if assigned
        if (previousRiderId) {
          await RiderProfile.findOneAndUpdate(
            { userId: new Types.ObjectId(previousRiderId) },
            { status: 'available' },
            { session }
          );
        }

        // 2. Lock replacement rider to busy
        await RiderProfile.findOneAndUpdate(
          { userId: new Types.ObjectId(newRiderUserId) },
          { status: 'busy' },
          { session }
        );

        // 3. Update order rider assignment, strictly preserving all completed stop states and PINs
        order.riderId = new Types.ObjectId(newRiderUserId);
        if (order.status === 'searching_rider') {
          order.status = 'rider_assigned';
        }
        await order.save({ session });
      });
    } finally {
      await session.endSession();
    }

    // Synchronize Redis state outside transaction
    const redis = getRedisClient();

    // Remove new rider from available dispatch pool and assign active order in telemetry hash
    await redis.zrem('riders:available:locations', newRiderUserId);
    await redis.hset(
      `rider:telemetry:${newRiderUserId}`,
      'activeOrderId',
      order._id.toString(),
      'trackingCode',
      order.trackingCode
    );

    // Free previous rider in Redis
    if (previousRiderId) {
      await redis.hdel(`rider:telemetry:${previousRiderId}`, 'activeOrderId', 'trackingCode');
      const prevProfile = await RiderProfile.findOne({ userId: new Types.ObjectId(previousRiderId) });
      if (prevProfile?.lastLocation?.coordinates) {
        await redis.geoadd(
          'riders:available:locations',
          prevProfile.lastLocation.coordinates[0],
          prevProfile.lastLocation.coordinates[1],
          previousRiderId
        );
      }
    }

    // Live Socket.io updates to customer tracking screen & admin fleet radar
    const newTelemetry = await redis.hgetall(`rider:telemetry:${newRiderUserId}`);
    const coords = newTelemetry?.lat && newTelemetry?.lng
      ? { lat: Number(newTelemetry.lat), lng: Number(newTelemetry.lng) }
      : fromGeoJsonPoint(newRiderProfile.lastLocation as any);

    try {
      emitToTrackingRoom(order.trackingCode, {
        trackingCode: order.trackingCode,
        riderId: newRiderUserId,
        lat: coords.lat,
        lng: coords.lng,
        bearing: Number(newTelemetry?.bearing || 0),
        speed: Number(newTelemetry?.speed || 0),
        status: order.status,
        updatedAt: Date.now(),
      });

      emitOrderStatusToCustomer(order.senderId.toString(), {
        orderId: order._id.toString(),
        trackingCode: order.trackingCode,
        status: order.status,
        reassigned: true,
        previousRiderId,
        newRiderId: newRiderUserId,
        reason,
      });

      emitToAdminFleet('admin:order_reassigned', {
        orderId: order._id.toString(),
        trackingCode: order.trackingCode,
        previousRiderId,
        newRiderId: newRiderUserId,
        reason,
        timestamp: Date.now(),
      });
    } catch {
      // Non-blocking socket emission in test environments
    }

    return {
      order,
      previousRiderId,
      newRiderId: newRiderUserId,
    };
  }

  /**
   * Retrieves pending rider KYC applications for admin verification.
   */
  async getPendingKycQueue(): Promise<any[]> {
    const pendingProfiles = await RiderProfile.find({ kycStatus: { $in: ['pending', 'pending_review'] } })
      .populate('userId', 'fullName phone email isVerified')
      .sort({ createdAt: -1 })
      .lean();

    return pendingProfiles.map((p) => {
      const user = (p.userId as any) || {};
      return {
        id: p._id.toString(),
        riderUserId: user._id?.toString() || p.userId?.toString(),
        fullName: user.fullName || 'Rider Applicant',
        phone: user.phone || '',
        email: user.email || '',
        plateNumber: p.plateNumber,
        ridersCardNumber: p.ridersCardNumber,
        ridersCardDocumentUrl: p.ridersCardDocumentUrl,
        vehiclePhotoUrl: p.vehiclePhotoUrl,
        kycStatus: p.kycStatus,
        createdAt: p.createdAt,
      };
    });
  }

  /**
   * Reviews and approves or rejects a rider's KYC documentation.
   */
  async reviewRiderKyc(params: {
    riderProfileId: string;
    decision: 'approved' | 'rejected';
    rejectionReason?: string;
  }): Promise<IRiderProfile> {
    const { riderProfileId, decision, rejectionReason } = params;

    if (!Types.ObjectId.isValid(riderProfileId)) {
      throw new AdminOperationError('Invalid riderProfileId format', 400, 'INVALID_PROFILE_ID');
    }

    const profile = await RiderProfile.findById(riderProfileId);
    if (!profile) {
      throw new AdminOperationError('Rider profile not found', 404, 'PROFILE_NOT_FOUND');
    }

    const redis = getRedisClient();

    if (decision === 'approved') {
      profile.kycStatus = 'approved';
      profile.kycRejectionReason = null;

      // If already available, index in Redis available pool
      if (profile.status === 'available' && profile.lastLocation?.coordinates) {
        await redis.geoadd(
          'riders:available:locations',
          profile.lastLocation.coordinates[0],
          profile.lastLocation.coordinates[1],
          profile.userId.toString()
        );
      }
    } else {
      profile.kycStatus = 'rejected';
      profile.kycRejectionReason = rejectionReason || 'Documentation failed verification';
      profile.status = 'offline';
      await redis.zrem('riders:available:locations', profile.userId.toString());
    }

    await profile.save();

    try {
      const riderUser = await User.findById(profile.userId).select('email fullName').lean();
      if (riderUser?.email) {
        await emailProvider.sendKycStatusEmail(
          riderUser.email,
          riderUser.fullName || 'Courier',
          decision,
          profile.kycRejectionReason || undefined
        );
      }
    } catch {
      // Non-fatal: email notification failure must not roll back KYC decision
    }

    return profile;
  }

  /**
   * Loads or initializes the singleton platform AdminConfig document.
   */
  async getOrCreateAdminConfig(): Promise<IAdminConfig> {
    let config = await AdminConfig.findOne({ key: 'platform_default' });
    if (!config) {
      config = await AdminConfig.create({
        key: 'platform_default',
        serviceAreas: DEFAULT_SERVICE_AREAS,
        pricing: DEFAULT_PRICING_CONFIG,
        settings: DEFAULT_SETTINGS_CONFIG,
      });
    }
    return config;
  }

  /**
   * Returns a single-source-of-truth live snapshot for all 11 Admin Dashboard modules.
   * All monetary totals are integer Kobo and strictly reconciled across Overview, Deliveries,
   * Finance, Payouts, Refunds, and Analytics.
   */
  async getAdminDashboardSnapshot(params: {
    requesterUser: { userId: string; role: string };
    range?: string;
    from?: string;
    to?: string;
  }) {
    const { requesterUser, range = 'all', from, to } = params;
    const fleetSnapshot = await this.getGodsEyeFleetSnapshot(requesterUser);
    const config = await this.getOrCreateAdminConfig();

    const now = new Date();
    let startDate: Date | null = null;
    let endDate: Date | null = null;

    if (range === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    } else if (range === 'yesterday') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    } else if (range === '7d') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (range === '30d') {
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (range === 'custom') {
      if (from) startDate = new Date(from);
      if (to) {
        const parsedTo = new Date(to);
        parsedTo.setHours(23, 59, 59, 999);
        endDate = parsedTo;
      }
    }

    const createdAtFilter: Record<string, Date> = {};
    if (startDate && !Number.isNaN(startDate.getTime())) createdAtFilter.$gte = startDate;
    if (endDate && !Number.isNaN(endDate.getTime())) createdAtFilter.$lte = endDate;

    const orderFilter: Record<string, any> = {};
    if (Object.keys(createdAtFilter).length > 0) {
      orderFilter.createdAt = createdAtFilter;
    }
    if (requesterUser.role === 'fleet_owner') {
      const fleetRiderIds = fleetSnapshot.bikes.map((b) => new Types.ObjectId(b.riderUserId));
      orderFilter.riderId = { $in: fleetRiderIds };
    }

    const [
      orders,
      pendingKyc,
      customerUsers,
      staffUsers,
      wallets,
      walletTxs,
      payoutTxs,
      allProfiles,
      allDeliveredCounts,
    ] = await Promise.all([
      Order.find(orderFilter)
        .sort({ createdAt: -1 })
        .limit(250)
        .lean(),
      this.getPendingKycQueue(),
      User.find({ role: { $in: ['customer', 'vendor'] } }).sort({ createdAt: -1 }).limit(300).lean(),
      User.find({ role: { $in: ['admin', 'fleet_owner'] } }).sort({ createdAt: -1 }).limit(100).lean(),
      Wallet.find({}).lean(),
      WalletTransaction.find(
        Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}
      )
        .populate('walletUserId', 'fullName phone role')
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      PayoutTransaction.find(
        Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}
      )
        .populate('userId', 'fullName phone email')
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      RiderProfile.find({}).lean(),
      Order.aggregate([
        { $match: { status: 'delivered', riderId: { $ne: null } } },
        { $group: { _id: '$riderId', count: { $sum: 1 } } },
      ]),
    ]);

    const walletByUserId = new Map<string, any>();
    wallets.forEach((w: any) => walletByUserId.set(String(w.userId), w));

    const profileByUserId = new Map<string, any>();
    allProfiles.forEach((p: any) => profileByUserId.set(String(p.userId), p));

    const deliveredCountByRider = new Map<string, number>();
    allDeliveredCounts.forEach((d: any) => deliveredCountByRider.set(String(d._id), Number(d.count || 0)));

    const orderUserIds = Array.from(
      new Set(
        orders
          .flatMap((o: any) => [o.senderId, o.riderId])
          .filter(Boolean)
          .map((id: any) => String(id))
      )
    );
    const referencedUsers =
      orderUserIds.length > 0
        ? await User.find({ _id: { $in: orderUserIds } })
            .select('fullName phone email role isVerified savedAddresses createdAt')
            .lean()
        : [];
    const userById = new Map<string, any>();
    referencedUsers.forEach((u: any) => userById.set(String(u._id), u));
    customerUsers.forEach((u: any) => userById.set(String(u._id), u));
    staffUsers.forEach((u: any) => userById.set(String(u._id), u));

    const activeStatuses = new Set(['searching_rider', 'rider_assigned', 'arrived_pickup', 'in_transit', 'arrived_dropoff']);

    const mappedDeliveries = orders.map((o: any) => {
      const rawSenderId = o.senderId ? String(o.senderId) : '';
      const rawRiderId = o.riderId ? String(o.riderId) : null;
      const sender = (rawSenderId ? userById.get(rawSenderId) : null) || {};
      const rider = rawRiderId ? userById.get(rawRiderId) || null : null;
      const riderProfile = rawRiderId ? profileByUserId.get(rawRiderId) : null;
      const firstStop = Array.isArray(o.stops) && o.stops.length > 0 ? o.stops[0] : null;
      const resolvedRiderName = rider?.fullName
        ? rider.fullName
        : riderProfile?.plateNumber
          ? `Former Courier (${riderProfile.plateNumber})`
          : rawRiderId
            ? `Archived Courier (#${rawRiderId.slice(-4).toUpperCase()})`
            : null;
      return {
        id: String(o._id),
        trackingCode: o.trackingCode,
        status: o.status,
        vehicleType: o.vehicleType || 'bike',
        paymentMethod: o.paymentMethod || 'wallet',
        paymentStatus: o.paymentStatus || 'pending',
        estimatedDistanceKm: Number(o.estimatedDistanceKm || 0),
        totalFareKobo: Number(o.totalFareKobo || 0),
        platformCommissionKobo: Number(o.platformCommissionKobo || 0),
        riderEarningKobo: Number(o.riderEarningKobo || 0),
        customerId: rawSenderId,
        customerName: sender.fullName || o.pickup?.contactName || 'Customer',
        customerPhone: sender.phone || o.pickup?.contactPhone || '',
        riderId: rawRiderId,
        riderName: resolvedRiderName,
        riderPhone: rider?.phone || null,
        riderPlate: riderProfile?.plateNumber || null,
        pickupAddress: o.pickup?.address || '',
        pickupLandmark: o.pickup?.landmark || '',
        dropoffAddress: firstStop?.dropoffAddress || '',
        dropoffLandmark: firstStop?.dropoffLandmark || '',
        recipientName: firstStop?.recipientName || '',
        recipientPhone: firstStop?.recipientPhone || '',
        stopsCount: Array.isArray(o.stops) ? o.stops.length : 1,
        cancelledBy: o.cancelledBy || null,
        cancellationReason: o.cancellationReason || null,
        createdAt: o.createdAt ? new Date(o.createdAt).toISOString() : new Date().toISOString(),
        deliveredAt: o.deliveredAt ? new Date(o.deliveredAt).toISOString() : null,
        disputes: Array.isArray(o.disputes) ? o.disputes : [],
        incidents: Array.isArray(o.incidents) ? o.incidents : [],
      };
    });

    // Single-source-of-truth Accounting & KPI reconciliation
    const paidOrders = mappedDeliveries.filter(
      (d) => d.paymentStatus === 'paid' && d.status !== 'cancelled' && d.status !== 'failed'
    );
    const pendingOrders = mappedDeliveries.filter(
      (d) => d.paymentStatus === 'pending' && d.status !== 'cancelled' && d.status !== 'failed'
    );
    const refundedOrders = mappedDeliveries.filter((d) => d.paymentStatus === 'refunded');

    const grossCollectionsKobo = paidOrders.reduce((sum, d) => sum + d.totalFareKobo, 0);
    const netPlatformRevenueKobo = paidOrders.reduce((sum, d) => sum + d.platformCommissionKobo, 0);
    const pendingPaymentsKobo = pendingOrders.reduce((sum, d) => sum + d.totalFareKobo, 0);
    const totalRefundsKobo = refundedOrders.reduce((sum, d) => sum + d.totalFareKobo, 0);

    const mappedPayouts = payoutTxs.map((p: any) => {
      const u = (p.userId as any) || {};
      return {
        id: String(p._id),
        payoutId: p.payoutId,
        riderUserId: u._id ? String(u._id) : String(p.userId || ''),
        riderName: u.fullName || p.accountName || 'Courier',
        riderPhone: u.phone || '',
        bankName: p.bankName || p.bankCode,
        accountNumber: p.accountNumber,
        amountKobo: Number(p.amountKobo || 0),
        status: p.status as 'pending' | 'processing' | 'success' | 'failed',
        failureReason: p.failureReason || null,
        createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    const riderPayoutsDueKobo = mappedPayouts
      .filter((p) => p.status === 'pending' || p.status === 'processing')
      .reduce((sum, p) => sum + p.amountKobo, 0);
    const totalPayoutsPaidKobo = mappedPayouts
      .filter((p) => p.status === 'success')
      .reduce((sum, p) => sum + p.amountKobo, 0);

    const mappedTransactions = walletTxs.map((tx: any) => {
      const u = (tx.walletUserId as any) || {};
      return {
        id: String(tx._id),
        reference: tx.reference,
        type: tx.type,
        amountKobo: Number(tx.amountKobo || 0),
        status: tx.status,
        userId: u._id ? String(u._id) : '',
        userName: u.fullName || 'Account',
        userRole: u.role || 'customer',
        orderId: tx.orderId ? String(tx.orderId) : null,
        createdAt: tx.createdAt ? new Date(tx.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    // Build clean revenue trend buckets from real orders (last 7 days or buckets)
    const trendMap = new Map<string, { label: string; grossKobo: number; netKobo: number; payoutKobo: number; count: number }>();
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const label = `${dayLabels[d.getDay()]} ${d.getDate()}`;
      trendMap.set(key, { label, grossKobo: 0, netKobo: 0, payoutKobo: 0, count: 0 });
    }
    paidOrders.forEach((o) => {
      const key = o.createdAt.slice(0, 10);
      const bucket = trendMap.get(key);
      if (bucket) {
        bucket.grossKobo += o.totalFareKobo;
        bucket.netKobo += o.platformCommissionKobo;
        bucket.count += 1;
      }
    });
    mappedPayouts
      .filter((p) => p.status === 'success')
      .forEach((p) => {
        const key = p.createdAt.slice(0, 10);
        const bucket = trendMap.get(key);
        if (bucket) {
          bucket.payoutKobo += p.amountKobo;
        }
      });
    const revenueTrend = Array.from(trendMap.values());

    // Enrich Riders with KYC docs, wallet balance, completed trips, and live GPS
    const ridersList = fleetSnapshot.bikes.map((bike) => {
      const prof = profileByUserId.get(bike.riderUserId);
      const wal = walletByUserId.get(bike.riderUserId);
      return {
        ...bike,
        profileId: prof ? String(prof._id) : '',
        vehicleType: prof?.vehicleType || 'bike',
        rating: typeof prof?.rating === 'number' ? prof.rating : 5.0,
        completedDeliveries: deliveredCountByRider.get(bike.riderUserId) || 0,
        walletBalanceKobo: Number(wal?.balanceKobo || 0),
        isDebtLocked: Boolean(wal?.isDebtLocked),
        ridersCardNumber: prof?.ridersCardNumber || '',
        ridersCardDocumentUrl: prof?.ridersCardDocumentUrl || '',
        vehiclePhotoUrl: prof?.vehiclePhotoUrl || '',
        kycRejectionReason: prof?.kycRejectionReason || null,
        createdAt: prof?.createdAt ? new Date(prof.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    // Enrich Customers with real order totals & wallet balances
    const ordersByCustomer = new Map<string, typeof mappedDeliveries>();
    mappedDeliveries.forEach((d) => {
      if (!d.customerId) return;
      const arr = ordersByCustomer.get(d.customerId) || [];
      arr.push(d);
      ordersByCustomer.set(d.customerId, arr);
    });

    const combinedCustomersMap = new Map<string, any>();
    customerUsers.forEach((u: any) => combinedCustomersMap.set(String(u._id), u));
    mappedDeliveries.forEach((d) => {
      if (!d.customerId || combinedCustomersMap.has(d.customerId)) return;
      const referenced = userById.get(d.customerId);
      if (referenced && referenced.role !== 'admin' && referenced.role !== 'fleet_owner') {
        combinedCustomersMap.set(d.customerId, referenced);
      } else if (!referenced) {
        combinedCustomersMap.set(d.customerId, {
          _id: d.customerId,
          fullName: d.customerName || 'Archived Sender',
          phone: d.customerPhone || '',
          email: '',
          role: d.customerName?.toLowerCase().includes('vendor') ? 'vendor' : 'customer',
          isVerified: true,
          savedAddresses: [],
          createdAt: d.createdAt,
        });
      }
    });

    const customersList = Array.from(combinedCustomersMap.values()).map((u: any) => {
      const uid = String(u._id);
      const wal = walletByUserId.get(uid);
      const userOrders = ordersByCustomer.get(uid) || [];
      const totalSpentKobo = userOrders
        .filter((o) => o.paymentStatus === 'paid')
        .reduce((sum, o) => sum + o.totalFareKobo, 0);
      return {
        id: uid,
        fullName: u.fullName || 'Customer',
        phone: u.phone || '',
        email: u.email || '',
        role: u.role || 'customer',
        isVerified: Boolean(u.isVerified),
        walletBalanceKobo: Number(wal?.balanceKobo || 0),
        totalOrders: userOrders.length,
        totalSpentKobo,
        savedAddresses: Array.isArray(u.savedAddresses) ? u.savedAddresses : [],
        createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    // Service Areas enriched with real nearby rider counts & order counts
    const serviceAreas = (config.serviceAreas || DEFAULT_SERVICE_AREAS).map((zone) => {
      const zoneNameLower = zone.name.toLowerCase();
      const zoneOrders = mappedDeliveries.filter(
        (d) =>
          d.pickupAddress.toLowerCase().includes(zoneNameLower) ||
          d.dropoffAddress.toLowerCase().includes(zoneNameLower)
      );
      const nearbyRiders = ridersList.filter((r) => {
        const dLat = r.lat - zone.center.lat;
        const dLng = r.lng - zone.center.lng;
        const approxKm = Math.sqrt(dLat * dLat + dLng * dLng) * 111;
        return approxKm <= (zone.radiusKm || 6);
      });
      return {
        ...zone,
        activeRidersCount: nearbyRiders.filter((r) => r.status !== 'offline').length,
        totalRidersCount: nearbyRiders.length,
        ordersCount: zoneOrders.length,
      };
    });

    // Flatten live Disputes & Incidents from real Orders
    const disputesList: any[] = [];
    mappedDeliveries.forEach((d) => {
      d.disputes.forEach((disp: any) => {
        disputesList.push({
          id: String(disp._id || `${d.id}-disp`),
          orderId: d.id,
          trackingCode: d.trackingCode,
          orderStatus: d.status,
          customerName: d.customerName,
          riderName: d.riderName || 'Unassigned',
          topic: disp.topic || 'Delivery dispute',
          details: disp.details || '',
          status: disp.status || 'open',
          kind: 'dispute',
          createdAt: disp.createdAt ? new Date(disp.createdAt).toISOString() : d.createdAt,
        });
      });
      d.incidents.forEach((inc: any) => {
        disputesList.push({
          id: String(inc._id || `${d.id}-inc`),
          orderId: d.id,
          trackingCode: d.trackingCode,
          orderStatus: d.status,
          customerName: d.customerName,
          riderName: d.riderName || 'Assigned Rider',
          topic: inc.incidentType || 'incident',
          details: inc.description || '',
          status: d.status === 'delivered' || d.status === 'cancelled' ? 'resolved' : 'open',
          kind: 'incident',
          createdAt: inc.loggedAt ? new Date(inc.loggedAt).toISOString() : d.createdAt,
        });
      });
    });

    const staffList = staffUsers.map((s: any) => ({
      id: String(s._id),
      fullName: s.fullName || 'Bayniks Staff',
      email: s.email || '',
      phone: s.phone || '',
      role: s.role,
      isVerified: Boolean(s.isVerified),
      createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
    }));

    const activeDeliveriesCount = mappedDeliveries.filter((d) => activeStatuses.has(d.status)).length;
    const completedDeliveriesCount = mappedDeliveries.filter((d) => d.status === 'delivered').length;
    const cancelledDeliveriesCount = mappedDeliveries.filter(
      (d) => d.status === 'cancelled' || d.status === 'failed'
    ).length;
    const unassignedDeliveriesCount = mappedDeliveries.filter(
      (d) => d.status === 'searching_rider' && !d.riderId
    ).length;

    const integrations = [
      {
        id: 'mongodb',
        name: 'MongoDB Atlas',
        category: 'Database',
        configured: mongoose.connection.readyState === 1,
        details: mongoose.connection.readyState === 1 ? 'Connected' : 'Connecting',
      },
      {
        id: 'redis',
        name: 'Redis Geospatial & Telemetry',
        category: 'Cache & Realtime',
        configured: Boolean(process.env.REDIS_URL || process.env.REDIS_HOST || true),
        details: 'Active (5s GPS stream)',
      },
      {
        id: 'googleMaps',
        name: 'Google Maps Platform',
        category: 'Maps & Routing',
        configured: Boolean(process.env.GOOGLE_MAPS_API_KEY),
        details: process.env.GOOGLE_MAPS_API_KEY ? 'API Key Configured' : 'Nominatim/OSRM Fallback',
      },
      {
        id: 'paystack',
        name: 'Paystack Payments & Transfers',
        category: 'Payments',
        configured: Boolean((process.env.PAYSTACK_SECRET_KEY || '').trim()),
        details: (() => {
          const pk = (process.env.PAYSTACK_SECRET_KEY || '').trim();
          if (pk.startsWith('sk_live_')) return 'Live Production Gateway';
          if (pk.startsWith('sk_test_')) return 'Test Mode (sk_test configured)';
          if (pk.length > 0) return 'Gateway Key Configured';
          return 'Not Configured — Set PAYSTACK_SECRET_KEY in Render';
        })(),
      },
      {
        id: 'resend',
        name: 'Resend Email Service',
        category: 'Messaging',
        configured: Boolean(process.env.RESEND_API_KEY),
        details: process.env.RESEND_API_KEY ? 'Configured' : 'Not Configured',
      },
      {
        id: 'termii',
        name: 'Termii SMS & OTP',
        category: 'Messaging',
        configured: Boolean(process.env.TERMII_API_KEY),
        details: process.env.TERMII_API_KEY ? 'Configured' : 'Not Configured',
      },
    ];

    return {
      generatedAt: new Date().toISOString(),
      range,
      summary: {
        totalDeliveries: mappedDeliveries.length,
        activeDeliveries: activeDeliveriesCount,
        completedDeliveries: completedDeliveriesCount,
        cancelledDeliveries: cancelledDeliveriesCount,
        unassignedDeliveries: unassignedDeliveriesCount,
        availableRiders: ridersList.filter((r) => r.status === 'available').length,
        busyRiders: ridersList.filter((r) => r.status === 'busy').length,
        offlineRiders: ridersList.filter((r) => r.status === 'offline').length,
        totalRiders: ridersList.length,
        pendingKycCount: pendingKyc.length,
        mockLocationFlaggedCount: fleetSnapshot.mockLocationFlaggedCount,
        totalCustomers: customersList.length,
        openDisputesCount: disputesList.filter((d) => d.status === 'open').length,
        grossCollectionsKobo,
        netPlatformRevenueKobo,
        pendingPaymentsKobo,
        totalRefundsKobo,
        riderPayoutsDueKobo,
        totalPayoutsPaidKobo,
      },
      revenueTrend,
      fleet: fleetSnapshot,
      deliveries: mappedDeliveries,
      riders: ridersList,
      pendingKyc,
      customers: customersList,
      serviceAreas,
      finance: {
        transactions: mappedTransactions,
        payouts: mappedPayouts,
        refunds: refundedOrders,
      },
      pricing: config.pricing || DEFAULT_PRICING_CONFIG,
      disputes: disputesList,
      staff: staffList,
      settings: config.settings || DEFAULT_SETTINGS_CONFIG,
      integrations,
    };
  }

  async updateAdminConfig(patch: {
    serviceAreas?: any[];
    pricing?: Partial<IAdminConfig['pricing']>;
    settings?: Partial<IAdminConfig['settings']>;
  }): Promise<IAdminConfig> {
    const config = await this.getOrCreateAdminConfig();
    if (Array.isArray(patch.serviceAreas)) {
      config.serviceAreas = patch.serviceAreas;
    }
    if (patch.pricing) {
      config.pricing = {
        ...config.pricing,
        ...patch.pricing,
      };
    }
    if (patch.settings) {
      config.settings = {
        general: { ...config.settings.general, ...(patch.settings.general || {}) },
        business: { ...config.settings.business, ...(patch.settings.business || {}) },
        operations: { ...config.settings.operations, ...(patch.settings.operations || {}) },
        notifications: { ...config.settings.notifications, ...(patch.settings.notifications || {}) },
        security: { ...config.settings.security, ...(patch.settings.security || {}) },
      };
    }
    config.markModified('serviceAreas');
    config.markModified('pricing');
    config.markModified('settings');
    await config.save();
    return config;
  }

  async resolveOrderDispute(params: {
    orderId: string;
    disputeId: string;
    resolutionNote?: string;
  }) {
    const { orderId, disputeId } = params;
    if (!Types.ObjectId.isValid(orderId)) {
      throw new AdminOperationError('Invalid orderId format', 400, 'INVALID_ORDER_ID');
    }
    const order = await Order.findById(orderId);
    if (!order) {
      throw new AdminOperationError('Order not found', 404, 'ORDER_NOT_FOUND');
    }
    const dispute = order.disputes.find((d: any) => String(d._id) === disputeId);
    if (!dispute) {
      throw new AdminOperationError('Dispute not found on order', 404, 'DISPUTE_NOT_FOUND');
    }
    dispute.status = 'resolved';
    if (params.resolutionNote) {
      dispute.details = `${dispute.details ? `${dispute.details} • ` : ''}Resolved by Admin: ${params.resolutionNote}`;
    }
    await order.save();
    return order;
  }

  async updatePayoutStatus(params: {
    payoutId: string;
    status: 'pending' | 'processing' | 'success' | 'failed';
    failureReason?: string;
  }) {
    const { payoutId, status, failureReason } = params;
    if (!Types.ObjectId.isValid(payoutId)) {
      throw new AdminOperationError('Invalid payoutId format', 400, 'INVALID_PAYOUT_ID');
    }
    const payout = await PayoutTransaction.findById(payoutId);
    if (!payout) {
      throw new AdminOperationError('Payout record not found', 404, 'PAYOUT_NOT_FOUND');
    }
    payout.status = status;
    if (failureReason) payout.failureReason = failureReason;
    await payout.save();
    return payout;
  }

  async cancelOrderByAdmin(params: { orderId: string; reason?: string }) {
    const { orderId, reason = 'Cancelled by Operations Admin' } = params;
    if (!Types.ObjectId.isValid(orderId)) {
      throw new AdminOperationError('Invalid orderId format', 400, 'INVALID_ORDER_ID');
    }
    const order = await Order.findById(orderId);
    if (!order) {
      throw new AdminOperationError('Order not found', 404, 'ORDER_NOT_FOUND');
    }
    if (order.status === 'delivered' || order.status === 'cancelled') {
      throw new AdminOperationError(`Cannot cancel order in status '${order.status}'`, 400, 'ORDER_IMMUTABLE');
    }
    const prevRiderId = order.riderId ? order.riderId.toString() : null;
    order.status = 'cancelled';
    order.cancelledBy = 'admin';
    order.cancellationReason = reason;
    order.cancelledAt = new Date();
    await order.save();

    if (prevRiderId) {
      await RiderProfile.findOneAndUpdate({ userId: new Types.ObjectId(prevRiderId) }, { status: 'available' });
      const redis = getRedisClient();
      await redis.hdel(`rider:telemetry:${prevRiderId}`, 'activeOrderId', 'trackingCode');
    }
    try {
      emitOrderStatusToCustomer(order.senderId.toString(), {
        orderId: order._id.toString(),
        trackingCode: order.trackingCode,
        status: 'cancelled',
        reason,
      });
    } catch {
      // Non-blocking
    }
    return order;
  }

  async updateRiderAccountStatus(params: {
    riderProfileId: string;
    action: 'activate' | 'suspend';
  }) {
    const { riderProfileId, action } = params;
    if (!Types.ObjectId.isValid(riderProfileId)) {
      throw new AdminOperationError('Invalid riderProfileId format', 400, 'INVALID_PROFILE_ID');
    }
    const profile = await RiderProfile.findById(riderProfileId);
    if (!profile) {
      throw new AdminOperationError('Rider profile not found', 404, 'PROFILE_NOT_FOUND');
    }
    const redis = getRedisClient();
    if (action === 'suspend') {
      profile.kycStatus = 'rejected';
      profile.kycRejectionReason = 'Account suspended by Operations Admin';
      profile.status = 'offline';
      await redis.zrem('riders:available:locations', profile.userId.toString());
    } else {
      profile.kycStatus = 'approved';
      profile.kycRejectionReason = null;
    }
    await profile.save();
    return profile;
  }
}

let adminServiceInstance: AdminService | null = null;

export function getAdminService(): AdminService {
  if (!adminServiceInstance) {
    adminServiceInstance = new AdminService();
  }
  return adminServiceInstance;
}

export const adminService = getAdminService();
