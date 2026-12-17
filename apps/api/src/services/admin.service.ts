import mongoose, { Types } from 'mongoose';
import crypto from 'crypto';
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
  AdminAuditLog,
  AdminAuditTargetType,
  DEFAULT_SERVICE_AREAS,
  DEFAULT_PRICING_CONFIG,
  DEFAULT_SETTINGS_CONFIG,
  IOrder,
  IRiderProfile,
  IAdminConfig,
} from '../models';
import { getRedisClient } from '../config/redis';
import { emailProvider } from '../providers/email.provider';
import { authService } from './auth.service';
import {
  emitToTrackingRoom,
  emitOrderStatusToCustomer,
  emitToAdminFleet,
  emitRiderStatusUpdate,
  emitRiderDebtLockUpdate,
} from '../socket/socket.gateway';

export interface AdminActor {
  id?: string;
  role?: string;
  name?: string;
}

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
  private async recordAuditLog(params: {
    actor?: AdminActor;
    action: string;
    targetType: AdminAuditTargetType;
    targetId: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      const actorId = params.actor?.id && Types.ObjectId.isValid(params.actor.id)
        ? new Types.ObjectId(params.actor.id)
        : null;
      let actorName = params.actor?.name || '';
      if (!actorName && actorId) {
        const actorDoc = await User.findById(actorId).select('fullName email').lean();
        actorName = actorDoc?.fullName || actorDoc?.email || 'Admin Operator';
      }
      await AdminAuditLog.create({
        actorId,
        actorName: actorName || 'System Admin',
        actorRole: params.actor?.role || 'admin',
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId,
        summary: params.summary,
        metadata: params.metadata,
      });
    } catch {
      // Non-fatal: audit log persistence failure must never break primary mutation
    }
  }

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

    const riderUserIds = Array.from(
      new Set(profiles.map((p) => (p.userId ? String(p.userId) : '')).filter(Boolean))
    );
    const riderUsers =
      riderUserIds.length > 0
        ? await User.find({ _id: { $in: riderUserIds } })
            .select('fullName phone email isVerified isSuspended')
            .lean()
        : [];
    const riderUserById = new Map<string, any>();
    riderUsers.forEach((u: any) => riderUserById.set(String(u._id), u));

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
        const riderUserId = profile.userId ? String(profile.userId) : '';
        const userDoc = (riderUserId ? riderUserById.get(riderUserId) : null) || {};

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
          profileId: String(profile._id),
          riderUserId,
          fullName: userDoc.fullName || `Dispatch Rider (${profile.plateNumber})`,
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

    await this.recordAuditLog({
      actor: { id: params.adminUserId, role: 'admin' },
      action: previousRiderId ? 'order_reassigned' : 'order_assigned',
      targetType: 'order',
      targetId: order._id.toString(),
      summary: `${previousRiderId ? 'Reassigned' : 'Assigned'} ${order.trackingCode} to rider ${newRiderUserId} (${reason})`,
      metadata: { trackingCode: order.trackingCode, previousRiderId, newRiderUserId, reason },
    });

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
        kycDocuments: p.kycDocuments || {},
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
    actor?: AdminActor;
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

      const approvedUid = profile.userId.toString();
      await User.findByIdAndUpdate(profile.userId, { isSuspended: false });
      await authService.setUserSuspendedCache(approvedUid, false);
      emitRiderStatusUpdate(approvedUid, {
        kycStatus: 'approved',
        suspended: false,
        reactivated: true,
        status: profile.status,
        message: 'Your rider account has been approved and activated! You can go online now.',
      });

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

    await this.recordAuditLog({
      actor: params.actor,
      action: decision === 'approved' ? 'kyc_approved' : 'kyc_rejected',
      targetType: 'rider',
      targetId: profile._id.toString(),
      summary: `KYC ${decision} for rider plate ${profile.plateNumber}`,
      metadata: { decision, rejectionReason: profile.kycRejectionReason },
    });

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
      auditLogDocs,
    ] = await Promise.all([
      Order.find(orderFilter)
        .sort({ createdAt: -1 })
        .limit(250)
        .lean(),
      this.getPendingKycQueue(),
      User.find({ role: { $in: ['customer', 'vendor'] } }).sort({ createdAt: -1 }).limit(300).lean(),
      User.find({
        role: { $in: ['admin', 'fleet_owner', 'dispatcher', 'finance_officer', 'support_agent'] },
      })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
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
      AdminAuditLog.find({}).sort({ createdAt: -1 }).limit(100).lean(),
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
        pickupPin: o.pickup?.pickupPin || '',
        dropoffAddress: firstStop?.dropoffAddress || '',
        dropoffLandmark: firstStop?.dropoffLandmark || '',
        recipientName: firstStop?.recipientName || '',
        recipientPhone: firstStop?.recipientPhone || '',
        packageDescription: firstStop?.packageDescription || '',
        deliveryPin: firstStop?.deliveryPin || '',
        proofOfDeliveryPhotoUrl: firstStop?.proofOfDeliveryPhotoUrl || '',
        stops: Array.isArray(o.stops)
          ? o.stops.map((st: any) => ({
              sequenceNumber: Number(st.sequenceNumber || 1),
              recipientName: st.recipientName || '',
              recipientPhone: st.recipientPhone || '',
              dropoffAddress: st.dropoffAddress || '',
              dropoffLandmark: st.dropoffLandmark || '',
              status: st.status || 'pending',
              deliveryPin: st.deliveryPin || '',
              proofOfDeliveryPhotoUrl: st.proofOfDeliveryPhotoUrl || '',
              deliveredAt: st.deliveredAt ? new Date(st.deliveredAt).toISOString() : null,
            }))
          : [],
        stopsCount: Array.isArray(o.stops) ? o.stops.length : 1,
        payoutStatus: o.payoutStatus || 'pending',
        settledAt: o.settledAt ? new Date(o.settledAt).toISOString() : null,
        cancelledAt: o.cancelledAt ? new Date(o.cancelledAt).toISOString() : null,
        cancelledBy: o.cancelledBy || null,
        cancellationReason: o.cancellationReason || null,
        createdAt: o.createdAt ? new Date(o.createdAt).toISOString() : new Date().toISOString(),
        updatedAt: o.updatedAt ? new Date(o.updatedAt).toISOString() : null,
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
        accountName: p.accountName || '',
        amountKobo: Number(p.amountKobo || 0),
        status: p.status as 'pending' | 'processing' | 'success' | 'failed',
        paystackTransferReference: p.paystackTransferReference || '',
        failureReason: p.failureReason || null,
        refundedAt: p.refundedAt ? new Date(p.refundedAt).toISOString() : null,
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
      const userDoc = userById.get(bike.riderUserId);
      return {
        ...bike,
        profileId: bike.profileId || (prof ? String(prof._id) : ''),
        vehicleType: prof?.vehicleType || 'bike',
        rating: typeof prof?.rating === 'number' ? prof.rating : 5.0,
        completedDeliveries: deliveredCountByRider.get(bike.riderUserId) || 0,
        walletBalanceKobo: Number(wal?.balanceKobo || 0),
        isDebtLocked: Boolean(wal?.isDebtLocked),
        isSuspended: Boolean(userDoc?.isSuspended),
        ridersCardNumber: prof?.ridersCardNumber || '',
        ridersCardDocumentUrl: prof?.ridersCardDocumentUrl || '',
        vehiclePhotoUrl: prof?.vehiclePhotoUrl || '',
        kycDocuments: prof?.kycDocuments || {},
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
        isSuspended: Boolean(u.isSuspended),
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
          notes: Array.isArray(disp.notes)
            ? disp.notes.map((n: any) => ({
                authorName: n.authorName || 'Admin',
                text: n.text || '',
                createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : d.createdAt,
              }))
            : [],
          createdAt: disp.createdAt ? new Date(disp.createdAt).toISOString() : d.createdAt,
        });
      });
      d.incidents.forEach((inc: any) => {
        const resolvedByInc = inc.status === 'resolved';
        disputesList.push({
          id: String(inc._id || `${d.id}-inc`),
          orderId: d.id,
          trackingCode: d.trackingCode,
          orderStatus: d.status,
          customerName: d.customerName,
          riderName: d.riderName || 'Assigned Rider',
          topic: inc.incidentType || 'incident',
          details: inc.description || '',
          status:
            resolvedByInc || d.status === 'delivered' || d.status === 'cancelled'
              ? 'resolved'
              : 'open',
          kind: 'incident',
          notes: Array.isArray(inc.notes)
            ? inc.notes.map((n: any) => ({
                authorName: n.authorName || 'Admin',
                text: n.text || '',
                createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : d.createdAt,
              }))
            : [],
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
      isSuspended: Boolean(s.isSuspended),
      createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
    }));

    // Analytics: SLA, Top Corridors, Rider Leaderboard, Cancellation Breakdown
    const deliveryDurationsMin = mappedDeliveries
      .filter((d) => d.status === 'delivered' && d.deliveredAt)
      .map((d) =>
        Math.max(
          1,
          Math.round(
            (new Date(d.deliveredAt!).getTime() - new Date(d.createdAt).getTime()) / 60000
          )
        )
      )
      .sort((a, b) => a - b);

    const avgDeliveryMinutes =
      deliveryDurationsMin.length > 0
        ? Math.round(deliveryDurationsMin.reduce((s, m) => s + m, 0) / deliveryDurationsMin.length)
        : 0;
    const medianDeliveryMinutes =
      deliveryDurationsMin.length > 0
        ? deliveryDurationsMin[Math.floor(deliveryDurationsMin.length / 2)]!
        : 0;
    const onTimeCount = deliveryDurationsMin.filter((m) => m <= 60).length;
    const onTimeRatePct =
      deliveryDurationsMin.length > 0
        ? Math.round((onTimeCount / deliveryDurationsMin.length) * 100)
        : 100;
    const completionRatePct =
      mappedDeliveries.length > 0
        ? Math.round(
            (mappedDeliveries.filter((d) => d.status === 'delivered').length /
              mappedDeliveries.length) *
              100
          )
        : 100;

    const corridorMap = new Map<string, { corridor: string; ordersCount: number; revenueKobo: number }>();
    mappedDeliveries.forEach((d) => {
      const fromShort = (d.pickupAddress || 'Lagos').split(',')[0]!.trim() || 'Lagos';
      const toShort = (d.dropoffAddress || 'Destination').split(',')[0]!.trim() || 'Destination';
      const key = `${fromShort} → ${toShort}`;
      const existing = corridorMap.get(key) || { corridor: key, ordersCount: 0, revenueKobo: 0 };
      existing.ordersCount += 1;
      if (d.paymentStatus === 'paid' && d.status !== 'cancelled') {
        existing.revenueKobo += d.totalFareKobo;
      }
      corridorMap.set(key, existing);
    });
    const topCorridors = Array.from(corridorMap.values())
      .sort((a, b) => b.ordersCount - a.ordersCount || b.revenueKobo - a.revenueKobo)
      .slice(0, 6);

    const earningsByRider = new Map<string, number>();
    paidOrders.forEach((d) => {
      if (!d.riderId) return;
      earningsByRider.set(d.riderId, (earningsByRider.get(d.riderId) || 0) + d.riderEarningKobo);
    });
    const riderLeaderboard = [...ridersList]
      .sort((a, b) => b.completedDeliveries - a.completedDeliveries || b.rating - a.rating)
      .slice(0, 10)
      .map((r) => ({
        riderUserId: r.riderUserId,
        fullName: r.fullName,
        plateNumber: r.plateNumber,
        completedDeliveries: r.completedDeliveries,
        rating: r.rating,
        earningsKobo: earningsByRider.get(r.riderUserId) || 0,
      }));

    const cancelMap = new Map<string, { reason: string; cancelledBy: string; count: number }>();
    mappedDeliveries
      .filter((d) => d.status === 'cancelled' || d.status === 'failed')
      .forEach((d) => {
        const reason = d.cancellationReason || 'No reason specified';
        const cancelledBy = d.cancelledBy || 'system';
        const key = `${cancelledBy}::${reason}`;
        const cur = cancelMap.get(key) || { reason, cancelledBy, count: 0 };
        cur.count += 1;
        cancelMap.set(key, cur);
      });
    const cancellationBreakdown = Array.from(cancelMap.values()).sort((a, b) => b.count - a.count);

    const auditLogs = auditLogDocs.map((a: any) => ({
      id: String(a._id),
      actorName: a.actorName || 'Admin',
      actorRole: a.actorRole || 'admin',
      action: a.action,
      targetType: a.targetType,
      targetId: a.targetId,
      summary: a.summary,
      createdAt: a.createdAt ? new Date(a.createdAt).toISOString() : new Date().toISOString(),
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
      analytics: {
        sla: {
          avgDeliveryMinutes,
          medianDeliveryMinutes,
          completionRatePct,
          onTimeRatePct,
        },
        topCorridors,
        riderLeaderboard,
        cancellationBreakdown,
      },
      auditLogs,
    };
  }

  async updateAdminConfig(patch: {
    serviceAreas?: any[];
    pricing?: Partial<IAdminConfig['pricing']>;
    settings?: Partial<IAdminConfig['settings']>;
    actor?: AdminActor;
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
    await this.recordAuditLog({
      actor: patch.actor,
      action: 'config_updated',
      targetType: 'config',
      targetId: 'platform_default',
      summary: `Updated platform config (${[
        patch.serviceAreas ? 'serviceAreas' : null,
        patch.pricing ? 'pricing' : null,
        patch.settings ? 'settings' : null,
      ]
        .filter(Boolean)
        .join(', ')})`,
    });
    return config;
  }

  async resolveOrderDispute(params: {
    orderId: string;
    disputeId: string;
    resolutionNote?: string;
    kind?: 'dispute' | 'incident';
    actor?: AdminActor;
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
    const incident = !dispute ? order.incidents.find((inc: any) => String(inc._id) === disputeId) : null;
    if (!dispute && !incident) {
      throw new AdminOperationError('Dispute or incident not found on order', 404, 'DISPUTE_NOT_FOUND');
    }
    if (dispute) {
      dispute.status = 'resolved';
      if (params.resolutionNote) {
        dispute.details = `${dispute.details ? `${dispute.details} • ` : ''}Resolved by Admin: ${params.resolutionNote}`;
        dispute.notes = dispute.notes || [];
        dispute.notes.push({
          authorName: params.actor?.name || 'Admin Officer',
          text: `Resolved: ${params.resolutionNote}`,
          createdAt: new Date(),
        });
      }
    } else if (incident) {
      incident.status = 'resolved';
      if (params.resolutionNote) {
        incident.resolutionNote = params.resolutionNote;
        incident.notes = incident.notes || [];
        incident.notes.push({
          authorName: params.actor?.name || 'Admin Officer',
          text: `Resolved: ${params.resolutionNote}`,
          createdAt: new Date(),
        });
      }
    }
    await order.save();
    await this.recordAuditLog({
      actor: params.actor,
      action: dispute ? 'dispute_resolved' : 'incident_resolved',
      targetType: 'dispute',
      targetId: disputeId,
      summary: `Resolved ${dispute ? 'dispute' : 'incident'} on ${order.trackingCode}`,
      metadata: { orderId, resolutionNote: params.resolutionNote },
    });
    return order;
  }

  async updatePayoutStatus(params: {
    payoutId: string;
    status: 'pending' | 'processing' | 'success' | 'failed';
    failureReason?: string;
    paystackTransferReference?: string;
    actor?: AdminActor;
  }) {
    const { payoutId, status, failureReason, paystackTransferReference } = params;
    const payout = Types.ObjectId.isValid(payoutId)
      ? await PayoutTransaction.findById(payoutId)
      : await PayoutTransaction.findOne({ payoutId });
    if (!payout) {
      throw new AdminOperationError('Payout record not found', 404, 'PAYOUT_NOT_FOUND');
    }

    if (status === 'failed' && !payout.refundedAt) {
      await Wallet.createCollection().catch(() => {});
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const fresh = await PayoutTransaction.findById(payout._id).session(session);
          if (!fresh) throw new AdminOperationError('Payout record not found', 404, 'PAYOUT_NOT_FOUND');
          fresh.status = 'failed';
          if (failureReason) fresh.failureReason = failureReason;
          if (!fresh.refundedAt) {
            fresh.refundedAt = new Date();
            await Wallet.findOneAndUpdate(
              { userId: fresh.userId },
              { $inc: { balanceKobo: fresh.amountKobo } },
              { upsert: true, new: true, session }
            );
          }
          await fresh.save({ session });
        });
      } finally {
        await session.endSession();
      }
      const updated = await PayoutTransaction.findById(payout._id);
      await this.recordAuditLog({
        actor: params.actor,
        action: 'payout_failed_refunded',
        targetType: 'payout',
        targetId: payout.payoutId,
        summary: `Marked payout ${payout.payoutId} failed and refunded ${payout.amountKobo} kobo`,
        metadata: { failureReason },
      });
      return updated!;
    }

    payout.status = status;
    if (failureReason) payout.failureReason = failureReason;
    if (paystackTransferReference) payout.paystackTransferReference = paystackTransferReference;
    if (status === 'success' && !payout.paystackTransferReference) {
      payout.paystackTransferReference = `TRF-BAYNIKS-${Date.now()}`;
    }
    await payout.save();
    await this.recordAuditLog({
      actor: params.actor,
      action: `payout_${status}`,
      targetType: 'payout',
      targetId: payout.payoutId,
      summary: `Updated payout ${payout.payoutId} to ${status}`,
      metadata: { paystackTransferReference: payout.paystackTransferReference },
    });
    return payout;
  }

  async cancelOrderByAdmin(params: { orderId: string; reason?: string; actor?: AdminActor }) {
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
    await this.recordAuditLog({
      actor: params.actor,
      action: 'order_cancelled',
      targetType: 'order',
      targetId: order._id.toString(),
      summary: `Cancelled order ${order.trackingCode} (${reason})`,
      metadata: { trackingCode: order.trackingCode, reason },
    });
    return order;
  }

  async updateRiderAccountStatus(params: {
    riderProfileId: string;
    action: 'activate' | 'suspend' | 'force_offline';
    actor?: AdminActor;
  }) {
    const { riderProfileId, action } = params;
    if (!Types.ObjectId.isValid(riderProfileId)) {
      throw new AdminOperationError('Invalid riderProfileId format', 400, 'INVALID_PROFILE_ID');
    }
    const profile =
      (await RiderProfile.findById(riderProfileId)) ||
      (await RiderProfile.findOne({ userId: new Types.ObjectId(riderProfileId) }));
    if (!profile) {
      throw new AdminOperationError('Rider profile not found', 404, 'PROFILE_NOT_FOUND');
    }
    const redis = getRedisClient();
    const riderUid = profile.userId.toString();

    if (action === 'force_offline') {
      profile.status = 'offline';
      await redis.zrem('riders:available:locations', riderUid);
      await redis.hset(`rider:telemetry:${riderUid}`, {
        status: 'offline',
        updatedAt: String(Date.now()),
      });
      emitRiderStatusUpdate(riderUid, {
        status: 'offline',
        forcedByAdmin: true,
        reason: 'Forced offline by Operations Admin',
      });
    } else if (action === 'suspend') {
      profile.kycStatus = 'rejected';
      profile.kycRejectionReason = 'Account suspended by Operations Admin';
      profile.status = 'offline';
      await redis.zrem('riders:available:locations', riderUid);
      await redis.hset(`rider:telemetry:${riderUid}`, {
        status: 'offline',
        updatedAt: String(Date.now()),
      });
      await User.findByIdAndUpdate(profile.userId, { isSuspended: true });
      await authService.setUserSuspendedCache(riderUid, true);
      await authService.revokeAllUserSessions(riderUid);
      emitRiderStatusUpdate(riderUid, {
        status: 'offline',
        suspended: true,
        forcedByAdmin: true,
        reason: 'Account suspended by Operations Admin',
      });
    } else {
      profile.kycStatus = 'approved';
      profile.kycRejectionReason = null;
      await User.findByIdAndUpdate(profile.userId, { isSuspended: false });
      await authService.setUserSuspendedCache(riderUid, false);
      emitRiderStatusUpdate(riderUid, {
        kycStatus: 'approved',
        suspended: false,
        reactivated: true,
        status: profile.status,
        message:
          'Your rider account has been reactivated by Operations Admin. You can go online and accept deliveries now.',
      });
    }
    await profile.save();
    await this.recordAuditLog({
      actor: params.actor,
      action: `rider_${action}`,
      targetType: 'rider',
      targetId: profile._id.toString(),
      summary: `Rider ${profile.plateNumber} status action: ${action}`,
    });
    return profile;
  }

  async createManualOrderByAdmin(params: {
    customerName: string;
    customerPhone: string;
    pickupAddress: string;
    pickupLandmark: string;
    dropoffAddress: string;
    dropoffLandmark: string;
    recipientName: string;
    recipientPhone: string;
    packageDescription: string;
    totalFareKobo: number;
    paymentMethod?: 'wallet' | 'card_bank' | 'pay_on_pickup' | 'pay_on_delivery';
    paymentStatus?: 'unpaid' | 'paid';
    riderUserId?: string;
    pickupCoords?: { lat: number; lng: number };
    dropoffCoords?: { lat: number; lng: number };
    actor?: AdminActor;
  }): Promise<IOrder> {
    const fareKobo = Math.round(Number(params.totalFareKobo));
    if (!Number.isInteger(fareKobo) || fareKobo < 100) {
      throw new AdminOperationError('Fare must be an integer >= 100 kobo', 400, 'INVALID_FARE');
    }
    const phone = params.customerPhone.trim();
    if (!phone) {
      throw new AdminOperationError('Customer phone is required', 400, 'INVALID_CUSTOMER');
    }

    let sender = await User.findOne({ phone });
    if (!sender) {
      const tempHash = await authService.hashPassword(crypto.randomBytes(12).toString('hex'));
      sender = await User.create({
        fullName: params.customerName.trim() || 'Phone Dispatch Customer',
        phone,
        role: 'customer',
        isVerified: true,
        passwordHash: tempHash,
      });
    }

    const config = await this.getOrCreateAdminConfig();
    const commPct = Number(config.pricing?.commissionPercent ?? 20);
    const platformCommissionKobo = Math.round((fareKobo * commPct) / 100);
    const riderEarningKobo = fareKobo - platformCommissionKobo;

    const pickupCoords = params.pickupCoords || { lat: 6.5933, lng: 3.3421 };
    const dropoffCoords = params.dropoffCoords || { lat: 6.4281, lng: 3.4219 };

    let assignedRiderId: Types.ObjectId | null = null;
    if (params.riderUserId) {
      if (!Types.ObjectId.isValid(params.riderUserId)) {
        throw new AdminOperationError('Invalid riderUserId', 400, 'INVALID_RIDER_ID');
      }
      const riderProfile = await RiderProfile.findOneAndUpdate(
        {
          userId: new Types.ObjectId(params.riderUserId),
          kycStatus: 'approved',
          status: 'available',
        },
        { $set: { status: 'busy' } },
        { new: true }
      );
      if (!riderProfile) {
        throw new AdminOperationError('Selected rider is not available', 409, 'RIDER_UNAVAILABLE');
      }
      assignedRiderId = new Types.ObjectId(params.riderUserId);
    }

    const trackingCode = `LGS-${crypto.randomInt(100000, 999999)}`;
    const pickupPin = String(crypto.randomInt(1000, 9999));
    const deliveryPin = String(crypto.randomInt(1000, 9999));

    const order = await Order.create({
      trackingCode,
      senderId: sender._id,
      riderId: assignedRiderId,
      status: assignedRiderId ? 'rider_assigned' : 'searching_rider',
      vehicleType: 'bike',
      paymentMethod: params.paymentMethod || 'pay_on_pickup',
      paymentStatus: params.paymentStatus || 'unpaid',
      estimatedDistanceKm: 6.5,
      totalFareKobo: fareKobo,
      platformCommissionKobo,
      riderEarningKobo,
      pickup: {
        address: params.pickupAddress.trim(),
        landmark: params.pickupLandmark.trim() || params.pickupAddress.trim(),
        location: toGeoJsonPoint(pickupCoords),
        contactName: params.customerName.trim() || sender.fullName,
        contactPhone: phone,
        pickupPin,
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: params.recipientName.trim() || 'Recipient',
          recipientPhone: params.recipientPhone.trim() || phone,
          dropoffAddress: params.dropoffAddress.trim(),
          dropoffLandmark: params.dropoffLandmark.trim() || params.dropoffAddress.trim(),
          dropoffLocation: toGeoJsonPoint(dropoffCoords),
          packageDescription: params.packageDescription.trim() || 'Manual Admin Dispatch Parcel',
          deliveryPin,
          status: 'pending',
        },
      ],
    });

    if (assignedRiderId) {
      const redis = getRedisClient();
      await redis.zrem('riders:available:locations', assignedRiderId.toString());
      await redis.hset(
        `rider:telemetry:${assignedRiderId.toString()}`,
        'activeOrderId',
        order._id.toString(),
        'trackingCode',
        order.trackingCode
      );
    }

    await this.recordAuditLog({
      actor: params.actor,
      action: 'manual_order_created',
      targetType: 'order',
      targetId: order._id.toString(),
      summary: `Created manual dispatch ${order.trackingCode} for ${sender.fullName}`,
      metadata: { trackingCode: order.trackingCode, totalFareKobo: fareKobo },
    });

    return order;
  }

  async onboardRiderByAdmin(params: {
    fullName: string;
    phone: string;
    email?: string;
    plateNumber: string;
    ridersCardNumber: string;
    homeDepot?: string;
    kycStatus?: 'approved' | 'pending_review';
    password?: string;
    actor?: AdminActor;
  }) {
    const phone = params.phone.trim();
    const plateNumber = params.plateNumber.trim().toUpperCase();
    if (!params.fullName.trim() || !phone || !plateNumber || !params.ridersCardNumber.trim()) {
      throw new AdminOperationError('Full name, phone, plate number, and Riders Card are required', 400, 'VALIDATION_ERROR');
    }

    const existingUser = await User.findOne({ phone });
    if (existingUser) {
      throw new AdminOperationError('A user with this phone number already exists', 409, 'DUPLICATE_PHONE');
    }
    const existingPlate = await RiderProfile.findOne({ plateNumber });
    if (existingPlate) {
      throw new AdminOperationError('A rider profile with this plate number already exists', 409, 'DUPLICATE_PLATE');
    }

    const rawPassword = params.password && params.password.length >= 6
      ? params.password
      : crypto.randomBytes(8).toString('hex');
    const passwordHash = await authService.hashPassword(rawPassword);

    const user = await User.create({
      role: 'rider',
      fullName: params.fullName.trim(),
      phone,
      email: params.email?.trim() || undefined,
      passwordHash,
      isVerified: true,
    });

    const profile = await RiderProfile.create({
      userId: user._id,
      vehicleType: 'bike',
      plateNumber,
      ridersCardNumber: params.ridersCardNumber.trim(),
      ridersCardDocumentUrl: 'https://cdn.bayniks.com/docs/admin-verified-onboard.pdf',
      kycStatus: params.kycStatus || 'approved',
      status: 'offline',
      homeDepot: params.homeDepot?.trim() || 'Yaba Central',
      lastLocation: toGeoJsonPoint({ lat: 6.5244, lng: 3.3792 }),
      lastSeenAt: new Date(),
    });

    await Wallet.create({ userId: user._id, balanceKobo: 0, escrowLockedKobo: 0 });

    await this.recordAuditLog({
      actor: params.actor,
      action: 'rider_onboarded',
      targetType: 'rider',
      targetId: profile._id.toString(),
      summary: `Onboarded rider ${user.fullName} (${plateNumber})`,
      metadata: { userId: user._id.toString(), plateNumber },
    });

    return { user, profile };
  }

  async setRiderDebtLock(params: {
    riderProfileId: string;
    isDebtLocked: boolean;
    actor?: AdminActor;
  }) {
    if (!Types.ObjectId.isValid(params.riderProfileId)) {
      throw new AdminOperationError('Invalid riderProfileId format', 400, 'INVALID_PROFILE_ID');
    }
    const profile =
      (await RiderProfile.findById(params.riderProfileId)) ||
      (await RiderProfile.findOne({ userId: new Types.ObjectId(params.riderProfileId) }));
    if (!profile) {
      throw new AdminOperationError('Rider profile not found', 404, 'PROFILE_NOT_FOUND');
    }
    const wallet = await Wallet.findOneAndUpdate(
      { userId: profile.userId },
      { $set: { isDebtLocked: params.isDebtLocked } },
      { upsert: true, new: true }
    );
    const debtRiderUid = profile.userId.toString();
    if (params.isDebtLocked) {
      profile.status = 'offline';
      await profile.save();
      try {
        await getRedisClient().zrem('riders:available:locations', debtRiderUid);
      } catch {
        // Non-fatal if Redis is unavailable
      }
    }
    emitRiderDebtLockUpdate(debtRiderUid, {
      isDebtLocked: params.isDebtLocked,
      balanceKobo: Number(wallet?.balanceKobo || 0),
      title: params.isDebtLocked ? 'Dispatch Locked — Debt Hold Active' : 'Debt Lock Cleared!',
      message: params.isDebtLocked
        ? 'Your rider account has a cash-on-delivery debt lock placed by Bayniks Operations (or exceeded the ₦5,000 cash commission limit). Clear your balance via Paystack in Wallet or contact Admin Support to go back online.'
        : 'Operations Admin has cleared the debt lock on your rider account. Your dispatch access is restored — you can go online and accept deliveries now.',
      timestamp: Date.now(),
    });
    await this.recordAuditLog({
      actor: params.actor,
      action: params.isDebtLocked ? 'rider_debt_locked' : 'rider_debt_cleared',
      targetType: 'rider',
      targetId: profile._id.toString(),
      summary: `${params.isDebtLocked ? 'Enabled' : 'Cleared'} debt lock for ${profile.plateNumber}`,
    });
    return wallet;
  }

  async adjustUserWallet(params: {
    userId: string;
    direction: 'credit' | 'debit';
    amountKobo: number;
    reason: string;
    actor?: AdminActor;
  }) {
    if (!Types.ObjectId.isValid(params.userId)) {
      throw new AdminOperationError('Invalid userId format', 400, 'INVALID_USER_ID');
    }
    const amountKobo = Math.round(Number(params.amountKobo));
    if (!Number.isInteger(amountKobo) || amountKobo < 1) {
      throw new AdminOperationError('Amount must be a positive integer in kobo', 400, 'INVALID_AMOUNT');
    }
    if (!params.reason.trim()) {
      throw new AdminOperationError('Adjustment reason is required', 400, 'REASON_REQUIRED');
    }

    const user = await User.findById(params.userId);
    if (!user) {
      throw new AdminOperationError('User not found', 404, 'USER_NOT_FOUND');
    }

    await Wallet.createCollection().catch(() => {});
    await WalletTransaction.createCollection().catch(() => {});
    await Wallet.updateOne(
      { userId: user._id },
      { $setOnInsert: { balanceKobo: 0, escrowLockedKobo: 0 } },
      { upsert: true }
    );

    const session = await mongoose.startSession();
    let updatedWallet: any = null;
    try {
      await session.withTransaction(async () => {
        if (params.direction === 'credit') {
          updatedWallet = await Wallet.findOneAndUpdate(
            { userId: user._id },
            { $inc: { balanceKobo: amountKobo } },
            { new: true, session }
          );
        } else {
          updatedWallet = await Wallet.findOneAndUpdate(
            { userId: user._id, balanceKobo: { $gte: amountKobo } },
            { $inc: { balanceKobo: -amountKobo } },
            { new: true, session }
          );
          if (!updatedWallet) {
            throw new AdminOperationError('Insufficient wallet balance for debit', 400, 'INSUFFICIENT_BALANCE');
          }
        }
        await WalletTransaction.create(
          [
            {
              walletUserId: user._id,
              type: params.direction,
              amountKobo,
              reference: `ADM-ADJ-${Date.now()}-${crypto.randomInt(100, 999)}`,
              status: 'success',
            },
          ],
          { session }
        );
      });
    } finally {
      await session.endSession();
    }

    await this.recordAuditLog({
      actor: params.actor,
      action: `wallet_${params.direction}`,
      targetType: 'wallet',
      targetId: user._id.toString(),
      summary: `${params.direction === 'credit' ? 'Credited' : 'Debited'} ${amountKobo} kobo for ${user.fullName} (${params.reason.trim()})`,
      metadata: { amountKobo, direction: params.direction, reason: params.reason.trim() },
    });

    return updatedWallet;
  }

  async updateCustomerAccountStatus(params: {
    userId: string;
    isVerified?: boolean;
    isSuspended?: boolean;
    actor?: AdminActor;
  }) {
    if (!Types.ObjectId.isValid(params.userId)) {
      throw new AdminOperationError('Invalid userId format', 400, 'INVALID_USER_ID');
    }
    const user = await User.findById(params.userId);
    if (!user) {
      throw new AdminOperationError('Customer account not found', 404, 'USER_NOT_FOUND');
    }
    if (!['customer', 'vendor'].includes(user.role)) {
      throw new AdminOperationError('Target user is not a customer or vendor', 400, 'INVALID_ROLE');
    }
    if (typeof params.isVerified === 'boolean') user.isVerified = params.isVerified;
    if (typeof params.isSuspended === 'boolean') user.isSuspended = params.isSuspended;
    await user.save();

    if (typeof params.isSuspended === 'boolean') {
      const uid = user._id.toString();
      await authService.setUserSuspendedCache(uid, params.isSuspended);
      if (params.isSuspended) {
        await authService.revokeAllUserSessions(uid);
      }
    }

    await this.recordAuditLog({
      actor: params.actor,
      action: 'customer_status_updated',
      targetType: 'customer',
      targetId: user._id.toString(),
      summary: `Updated ${user.fullName} (verified=${user.isVerified}, suspended=${Boolean(user.isSuspended)})`,
    });
    return user;
  }

  async refundOrderByAdmin(params: {
    orderId: string;
    reason: string;
    actor?: AdminActor;
  }) {
    if (!Types.ObjectId.isValid(params.orderId)) {
      throw new AdminOperationError('Invalid orderId format', 400, 'INVALID_ORDER_ID');
    }
    const reason = params.reason.trim() || 'Manual refund issued by Admin';
    await Wallet.createCollection().catch(() => {});
    await WalletTransaction.createCollection().catch(() => {});

    const session = await mongoose.startSession();
    let refundedOrder: any = null;
    try {
      await session.withTransaction(async () => {
        const order = await Order.findById(params.orderId).session(session);
        if (!order) {
          throw new AdminOperationError('Order not found', 404, 'ORDER_NOT_FOUND');
        }
        if (order.paymentStatus !== 'paid') {
          throw new AdminOperationError(
            `Only paid orders can be refunded (current status: ${order.paymentStatus})`,
            400,
            'ORDER_NOT_REFUNDABLE'
          );
        }
        order.paymentStatus = 'refunded';
        if (order.status !== 'delivered' && order.status !== 'cancelled') {
          order.status = 'cancelled';
          order.cancelledBy = 'admin';
          order.cancellationReason = reason;
          order.cancelledAt = new Date();
        }
        await order.save({ session });

        await Wallet.findOneAndUpdate(
          { userId: order.senderId },
          { $inc: { balanceKobo: order.totalFareKobo } },
          { upsert: true, new: true, session }
        );
        await WalletTransaction.create(
          [
            {
              walletUserId: order.senderId,
              orderId: order._id,
              type: 'credit',
              amountKobo: order.totalFareKobo,
              reference: `REF-${order.trackingCode}-${Date.now()}`,
              status: 'success',
            },
          ],
          { session }
        );
        refundedOrder = order;
      });
    } finally {
      await session.endSession();
    }

    await this.recordAuditLog({
      actor: params.actor,
      action: 'order_refunded',
      targetType: 'order',
      targetId: refundedOrder._id.toString(),
      summary: `Refunded ${refundedOrder.totalFareKobo} kobo for ${refundedOrder.trackingCode} (${reason})`,
    });
    return refundedOrder;
  }

  async initiateRiderPayoutByAdmin(params: {
    riderUserId: string;
    amountKobo: number;
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
    actor?: AdminActor;
  }) {
    if (!Types.ObjectId.isValid(params.riderUserId)) {
      throw new AdminOperationError('Invalid riderUserId format', 400, 'INVALID_RIDER_ID');
    }
    const amountKobo = Math.round(Number(params.amountKobo));
    if (!Number.isInteger(amountKobo) || amountKobo < 100) {
      throw new AdminOperationError('Payout amount must be at least 100 kobo (₦1)', 400, 'INVALID_AMOUNT');
    }

    const [riderUser, riderProfile] = await Promise.all([
      User.findById(params.riderUserId).lean(),
      RiderProfile.findOne({ userId: new Types.ObjectId(params.riderUserId) }).lean(),
    ]);
    if (!riderUser || !riderProfile) {
      throw new AdminOperationError('Rider not found', 404, 'RIDER_NOT_FOUND');
    }

    const payoutId = `PAY-ADM-${Date.now()}-${crypto.randomInt(100, 999)}`;
    const transferRef = `TRF-BAYNIKS-${Date.now()}`;

    await Wallet.createCollection().catch(() => {});
    await PayoutTransaction.createCollection().catch(() => {});
    await WalletTransaction.createCollection().catch(() => {});

    const session = await mongoose.startSession();
    let createdPayout: any = null;
    try {
      await session.withTransaction(async () => {
        const debited = await Wallet.findOneAndUpdate(
          { userId: new Types.ObjectId(params.riderUserId), balanceKobo: { $gte: amountKobo } },
          { $inc: { balanceKobo: -amountKobo } },
          { new: true, session }
        );
        if (!debited) {
          throw new AdminOperationError('Insufficient rider wallet balance for payout', 400, 'INSUFFICIENT_BALANCE');
        }

        const [payoutDoc] = await PayoutTransaction.create(
          [
            {
              payoutId,
              userId: new Types.ObjectId(params.riderUserId),
              bankCode: riderProfile.bankDetails?.bankCode || '058',
              bankName: params.bankName || riderProfile.bankDetails?.bankName || 'Guaranty Trust Bank (GTB)',
              accountNumber: params.accountNumber || riderProfile.bankDetails?.accountNumber || '0000000000',
              accountName: params.accountName || riderProfile.bankDetails?.accountName || riderUser.fullName,
              amountKobo,
              status: 'processing',
              paystackTransferReference: transferRef,
            },
          ],
          { session }
        );

        await WalletTransaction.create(
          [
            {
              walletUserId: new Types.ObjectId(params.riderUserId),
              type: 'payout',
              amountKobo,
              reference: payoutId,
              status: 'pending',
            },
          ],
          { session }
        );

        createdPayout = payoutDoc;
      });
    } finally {
      await session.endSession();
    }

    await this.recordAuditLog({
      actor: params.actor,
      action: 'payout_initiated',
      targetType: 'payout',
      targetId: payoutId,
      summary: `Initiated payout ${payoutId} (${amountKobo} kobo) for ${riderUser.fullName}`,
    });

    return createdPayout;
  }

  async createSupportTicketByAdmin(params: {
    orderId: string;
    kind: 'dispute' | 'incident';
    topic: string;
    details: string;
    actor?: AdminActor;
  }) {
    if (!Types.ObjectId.isValid(params.orderId)) {
      throw new AdminOperationError('Invalid orderId format', 400, 'INVALID_ORDER_ID');
    }
    const order = await Order.findById(params.orderId);
    if (!order) {
      throw new AdminOperationError('Order not found', 404, 'ORDER_NOT_FOUND');
    }
    const riderRef = order.riderId || order.senderId;
    if (params.kind === 'incident') {
      const incType = ['breakdown', 'severe_weather', 'customer_unreachable', 'traffic_gridlock', 'other'].includes(
        params.topic
      )
        ? (params.topic as any)
        : 'other';
      order.incidents.push({
        riderId: riderRef,
        incidentType: incType,
        description: params.details.trim() || params.topic.trim(),
        status: 'open',
        notes: [],
        loggedAt: new Date(),
      });
    } else {
      order.disputes.push({
        riderId: riderRef,
        topic: params.topic.trim() || 'Admin Support Case',
        details: params.details.trim(),
        status: 'open',
        notes: [],
        createdAt: new Date(),
      });
    }
    await order.save();
    await this.recordAuditLog({
      actor: params.actor,
      action: `support_${params.kind}_logged`,
      targetType: 'dispute',
      targetId: order._id.toString(),
      summary: `Logged ${params.kind} on ${order.trackingCode}: ${params.topic}`,
    });
    return order;
  }

  async addSupportCaseNote(params: {
    orderId: string;
    caseId: string;
    text: string;
    resolve?: boolean;
    actor?: AdminActor;
  }) {
    if (!Types.ObjectId.isValid(params.orderId)) {
      throw new AdminOperationError('Invalid orderId format', 400, 'INVALID_ORDER_ID');
    }
    if (!params.text.trim()) {
      throw new AdminOperationError('Note text is required', 400, 'NOTE_REQUIRED');
    }
    const order = await Order.findById(params.orderId);
    if (!order) {
      throw new AdminOperationError('Order not found', 404, 'ORDER_NOT_FOUND');
    }
    const dispute = order.disputes.find((d: any) => String(d._id) === params.caseId);
    const incident = !dispute ? order.incidents.find((i: any) => String(i._id) === params.caseId) : null;
    if (!dispute && !incident) {
      throw new AdminOperationError('Support case not found', 404, 'CASE_NOT_FOUND');
    }

    let authorName = params.actor?.name || '';
    if (!authorName && params.actor?.id && Types.ObjectId.isValid(params.actor.id)) {
      const u = await User.findById(params.actor.id).select('fullName').lean();
      authorName = u?.fullName || 'Admin Officer';
    }

    const noteEntry = {
      authorName: authorName || 'Admin Officer',
      text: params.text.trim(),
      createdAt: new Date(),
    };

    if (dispute) {
      dispute.notes = dispute.notes || [];
      dispute.notes.push(noteEntry);
      if (params.resolve) dispute.status = 'resolved';
    } else if (incident) {
      incident.notes = incident.notes || [];
      incident.notes.push(noteEntry);
      if (params.resolve) {
        incident.status = 'resolved';
        incident.resolutionNote = params.text.trim();
      }
    }

    await order.save();
    await this.recordAuditLog({
      actor: params.actor,
      action: params.resolve ? 'support_case_resolved' : 'support_case_note_added',
      targetType: 'dispute',
      targetId: params.caseId,
      summary: `${params.resolve ? 'Resolved' : 'Commented on'} case on ${order.trackingCode}`,
    });
    return order;
  }

  async createStaffAccountByAdmin(params: {
    fullName: string;
    phone: string;
    email: string;
    role: 'admin' | 'fleet_owner' | 'dispatcher' | 'finance_officer' | 'support_agent';
    password: string;
    actor?: AdminActor;
  }) {
    const allowedRoles = ['admin', 'fleet_owner', 'dispatcher', 'finance_officer', 'support_agent'];
    if (!allowedRoles.includes(params.role)) {
      throw new AdminOperationError('Invalid staff role', 400, 'INVALID_ROLE');
    }
    if (!params.fullName.trim() || !params.phone.trim() || !params.email.trim()) {
      throw new AdminOperationError('Full name, phone, and email are required', 400, 'VALIDATION_ERROR');
    }
    if (!params.password || params.password.length < 8) {
      throw new AdminOperationError('Staff password must be at least 8 characters', 400, 'WEAK_PASSWORD');
    }
    const duplicate = await User.findOne({
      $or: [{ phone: params.phone.trim() }, { email: params.email.trim().toLowerCase() }],
    });
    if (duplicate) {
      throw new AdminOperationError('Staff phone or email already exists', 409, 'DUPLICATE_STAFF');
    }
    const passwordHash = await authService.hashPassword(params.password);
    const staffUser = await User.create({
      fullName: params.fullName.trim(),
      phone: params.phone.trim(),
      email: params.email.trim().toLowerCase(),
      role: params.role,
      passwordHash,
      isVerified: true,
      isSuspended: false,
    });

    await this.recordAuditLog({
      actor: params.actor,
      action: 'staff_invited',
      targetType: 'staff',
      targetId: staffUser._id.toString(),
      summary: `Invited ${staffUser.fullName} as ${staffUser.role}`,
    });
    return staffUser;
  }

  async updateStaffAccountByAdmin(params: {
    userId: string;
    role?: 'admin' | 'fleet_owner' | 'dispatcher' | 'finance_officer' | 'support_agent';
    isSuspended?: boolean;
    actor?: AdminActor;
  }) {
    if (!Types.ObjectId.isValid(params.userId)) {
      throw new AdminOperationError('Invalid staff userId format', 400, 'INVALID_USER_ID');
    }
    if (params.actor?.id && params.actor.id === params.userId) {
      if (params.isSuspended === true || (params.role && params.role !== 'admin')) {
        throw new AdminOperationError('You cannot suspend or demote your own admin account', 400, 'SELF_MODIFICATION_BLOCKED');
      }
    }
    const staffUser = await User.findById(params.userId);
    if (!staffUser) {
      throw new AdminOperationError('Staff account not found', 404, 'USER_NOT_FOUND');
    }
    if (params.role) {
      const allowedRoles = ['admin', 'fleet_owner', 'dispatcher', 'finance_officer', 'support_agent'];
      if (!allowedRoles.includes(params.role)) {
        throw new AdminOperationError('Invalid staff role', 400, 'INVALID_ROLE');
      }
      staffUser.role = params.role;
    }
    if (typeof params.isSuspended === 'boolean') {
      staffUser.isSuspended = params.isSuspended;
    }
    await staffUser.save();
    if (typeof params.isSuspended === 'boolean') {
      const uid = staffUser._id.toString();
      await authService.setUserSuspendedCache(uid, params.isSuspended);
      if (params.isSuspended) {
        await authService.revokeAllUserSessions(uid);
      }
    }
    await this.recordAuditLog({
      actor: params.actor,
      action: 'staff_updated',
      targetType: 'staff',
      targetId: staffUser._id.toString(),
      summary: `Updated staff ${staffUser.fullName} (role=${staffUser.role}, suspended=${Boolean(staffUser.isSuspended)})`,
    });
    return staffUser;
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
