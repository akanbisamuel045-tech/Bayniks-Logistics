import mongoose from 'mongoose';
import {
  LatLng,
  VehicleType,
  toGeoJsonPoint,
  fromGeoJsonPoint,
  DispatchMatchResult,
  JobNewOffer,
  TrackingUpdate,
  encodeGooglePolyline,
  MAX_CASH_DEBT_LIMIT_KOBO,
} from '@logistics/shared-types';
import { getRedisClient } from '../config/redis';
import { Order, RiderProfile, User, Wallet, IOrder } from '../models';

import {
  emitJobOfferToRider,
  emitToTrackingRoom,
  emitOrderStatusToCustomer,
  emitOrderStatusToRider,
  emitToAdminFleet,
  emitScheduledOrdersUpdated,
} from '../socket/socket.gateway';
import { SOCKET_EVENTS } from '@logistics/shared-types';
import { walletService } from './wallet.service';
import { telemetryService } from './telemetry.service';
import { notificationService } from './notification.service';
import { payoutService } from './payout.service';
import {
  scheduleOfferTimeoutJob,
  cancelOfferTimeoutJob,
  cancelAllOfferTimeoutJobs,
  registerCascadeDispatchHandler,
} from '../queues/dispatch.queue';

export class DispatchError extends Error {
  public statusCode: number;
  public code: string;

  constructor(message: string, statusCode = 400, code = 'DISPATCH_ERROR') {
    super(message);
    this.name = 'DispatchError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class DispatchService {
  /**
   * Finds nearest available dispatch riders within a given radius.
   * Primary Fast Path: Redis GEOSEARCH on `riders:available:locations`.
   * Fallback Path: MongoDB `$nearSphere` 2dsphere index on `RiderProfile.lastLocation`.
   */
  async findNearestAvailableRiders(
    pickupLatLng: LatLng,
    vehicleType: VehicleType,
    radiusMeters: number,
    excludedRiderIds: string[] = []
  ): Promise<string[]> {
    const redis = getRedisClient();

    // 1. Primary Fast Path: Redis GEOSEARCH
    // Golden Rule 4: strictly <lng> <lat> coordinate ordering
    let redisRiderIds: string[] = [];
    try {
      const candidates = await redis.geosearch(
        'riders:available:locations',
        'FROMLONLAT',
        pickupLatLng.lng,
        pickupLatLng.lat,
        'BYRADIUS',
        radiusMeters,
        'm',
        'ASC',
        'COUNT',
        10
      );
      if (Array.isArray(candidates)) {
        redisRiderIds = candidates.map((id) => String(id));
      }
    } catch {
      // Redis GEOSEARCH error fallback
    }

    if (redisRiderIds.length > 0) {
      const candidateIds = redisRiderIds.filter((id) => !excludedRiderIds.includes(id));
      if (candidateIds.length > 0) {
        const objectIds = candidateIds
          .filter((id) => mongoose.isValidObjectId(id))
          .map((id) => new mongoose.Types.ObjectId(id));

        const validProfiles = await RiderProfile.find({
          userId: { $in: objectIds },
          kycStatus: 'approved',
          status: 'available',
          vehicleType,
        }).lean();

        // Debt Circuit Breaker: exclude riders who are locked due to cash commission debt
        const lockedWallets = await Wallet.find({
          userId: { $in: objectIds },
          $or: [
            { isDebtLocked: true },
            { balanceKobo: { $lte: -MAX_CASH_DEBT_LIMIT_KOBO } },
          ],
        }).lean();
        const lockedUserIdsSet = new Set(lockedWallets.map((w) => w.userId.toString()));

        // Evict any debt-locked riders found in Redis pool
        for (const lockedId of lockedUserIdsSet) {
          redis.zrem('riders:available:locations', lockedId).catch(() => {});
        }

        const validUserIdsSet = new Set(
          validProfiles
            .map((p) => p.userId.toString())
            .filter((id) => !lockedUserIdsSet.has(id))
        );
        // Maintain proximity sort order from Redis GEOSEARCH
        const matched = candidateIds.filter((id) => validUserIdsSet.has(id));
        if (matched.length > 0) {
          return matched;
        }
      }
    }

    // 2. Fallback Path: MongoDB $nearSphere index query
    const excludedObjectIds = excludedRiderIds
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const lockedFallbackWallets = await Wallet.find({
      $or: [
        { isDebtLocked: true },
        { balanceKobo: { $lte: -MAX_CASH_DEBT_LIMIT_KOBO } },
      ],
    }).lean();
    const lockedFallbackIds = lockedFallbackWallets.map((w) => w.userId);

    const fallbackProfiles = await RiderProfile.find({
      kycStatus: 'approved',
      status: 'available',
      vehicleType,
      userId: { $nin: [...excludedObjectIds, ...lockedFallbackIds] },
      lastLocation: {
        $nearSphere: {
          $geometry: toGeoJsonPoint(pickupLatLng),
          $maxDistance: radiusMeters,
        },
      },
    })
      .limit(5)
      .lean();

    return fallbackProfiles.map((p) => p.userId.toString());
  }

  /**
   * Matches and dispatches an order to up to 3 closest available riders with a 30s offer countdown.
   * Features expanding search radius: 3000m (3km) -> 6000m (6km).
   */
  async dispatchOrderToNearestRiders(orderId: string): Promise<DispatchMatchResult> {
    const order = await Order.findById(orderId);
    if (!order || order.status !== 'searching_rider' || order.riderId) {
      return {
        matched: false,
        orderId,
        trackingCode: order?.trackingCode ?? '',
        offeredRiderIds: [],
        radiusMetersUsed: 0,
        reason: 'ORDER_NOT_SEARCHING',
      };
    }

    const redis = getRedisClient();
    const declinedRiderIds = await redis.smembers(`dispatch:declined:${orderId}`);
    const pickupLatLng = fromGeoJsonPoint(order.pickup.location as any);

    // Expanding Radius Search: 3km -> 6km
    let radiusMetersUsed = 3000;
    let candidateRiderIds = await this.findNearestAvailableRiders(
      pickupLatLng,
      order.vehicleType,
      3000,
      declinedRiderIds
    );

    if (candidateRiderIds.length === 0) {
      radiusMetersUsed = 6000;
      candidateRiderIds = await this.findNearestAvailableRiders(
        pickupLatLng,
        order.vehicleType,
        6000,
        declinedRiderIds
      );
    }

    if (candidateRiderIds.length === 0) {
      return {
        matched: false,
        orderId,
        trackingCode: order.trackingCode,
        offeredRiderIds: [],
        radiusMetersUsed,
        reason: 'NO_RIDERS_AVAILABLE',
      };
    }

    // Select top 3 closest riders
    const selectedRiderIds = candidateRiderIds.slice(0, 3);
    const expiresAt = Date.now() + 30000; // 30 seconds

    // Store active offer wave in Redis
    await redis.set(
      `dispatch:offers:${orderId}`,
      JSON.stringify({ riderIds: selectedRiderIds, expiresAt }),
      'EX',
      45 // Buffer TTL
    );

    // Broadcast job:new_offer over Socket.io
    const offerPayload: JobNewOffer = {
      orderId,
      trackingCode: order.trackingCode,
      pickupAddress: order.pickup.address,
      pickupLandmark: order.pickup.landmark,
      estimatedDistanceKm: order.estimatedDistanceKm,
      riderEarningKobo: order.riderEarningKobo,
      stopsCount: order.stops.length,
      expiresAt,
    };

    for (const riderUserId of selectedRiderIds) {
      try {
        emitJobOfferToRider(riderUserId, offerPayload);
      } catch {
        // Socket may not be active in headless unit test setups
      }
    }

    // Schedule durable 30-second BullMQ offer timeout before returning match confirmation
    await this.scheduleOfferTimeout(orderId, selectedRiderIds, 30000);

    return {
      matched: true,
      orderId,
      trackingCode: order.trackingCode,
      offeredRiderIds: selectedRiderIds,
      radiusMetersUsed,
      expiresAt,
    };
  }

  /**
   * Concurrency-safe atomic job acceptance with Redis SET NX distributed lock and MongoDB transaction.
   */
  async acceptOrderOffer(riderUserId: string, orderId: string): Promise<Record<string, any>> {
    const redis = getRedisClient();
    const lockKey = `lock:order:${orderId}`;

    // 1. Critical Concurrency Lock: Redis SET NX with 10s TTL
    const lockAcquired = await redis.set(lockKey, riderUserId, 'PX', 10000, 'NX');
    if (!lockAcquired) {
      throw new DispatchError(
        'Order is currently locked by another rider',
        409,
        'ORDER_LOCKED_BY_ANOTHER_RIDER'
      );
    }

    let updatedOrder: IOrder | null = null;
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        // Atomically update Order ONLY if status is still 'searching_rider' and riderId is null
        updatedOrder = await Order.findOneAndUpdate(
          {
            _id: orderId,
            status: 'searching_rider',
            riderId: null,
          },
          {
            $set: {
              riderId: new mongoose.Types.ObjectId(riderUserId),
              status: 'rider_assigned',
            },
          },
          { new: true, session }
        );

        if (!updatedOrder) {
          throw new DispatchError(
            'Order has already been assigned or is no longer available',
            409,
            'ORDER_ALREADY_ASSIGNED'
          );
        }

        const isScheduledOrder = Boolean(updatedOrder.scheduledFor);

        // Allow approved riders to claim scheduled jobs from 'offline' OR 'available' status
        const updatedProfile = await RiderProfile.findOneAndUpdate(
          isScheduledOrder
            ? {
                userId: new mongoose.Types.ObjectId(riderUserId),
                kycStatus: 'approved',
                status: { $in: ['available', 'offline'] },
              }
            : {
                userId: new mongoose.Types.ObjectId(riderUserId),
                status: 'available',
              },
          {
            $set: { status: 'busy' },
          },
          { new: true, session }
        );

        if (!updatedProfile) {
          throw new DispatchError(
            isScheduledOrder
              ? 'Complete rider approval before accepting scheduled deliveries'
              : 'Rider must be Online to accept instant dispatch jobs',
            409,
            'RIDER_NOT_AVAILABLE'
          );
        }
      });
    } finally {
      await session.endSession();
    }

    if (updatedOrder && (updatedOrder as IOrder).scheduledFor) {
      const schedDoc: IOrder = updatedOrder;
      emitScheduledOrdersUpdated({
        orderId,
        trackingCode: schedDoc.trackingCode,
        action: 'claimed',
        scheduledFor: schedDoc.scheduledFor ? new Date(schedDoc.scheduledFor).toISOString() : null,
      });
    }

    // Clear active BullMQ timeout job
    await this.clearOrderTimer(orderId);

    // 2. Post-Transaction State Updates (Redis)
    await redis.zrem('riders:available:locations', riderUserId);

    if (updatedOrder) {
      const orderDoc: IOrder = updatedOrder;
      await redis.hset(
        `rider:telemetry:${riderUserId}`,
        'activeOrderId',
        orderId,
        'trackingCode',
        orderDoc.trackingCode
      );

      // Clean up offer and release lock
      await redis.del(`dispatch:offers:${orderId}`);
      await redis.del(lockKey);

      // Broadcast real-time notifications
      const trackingUpdate: TrackingUpdate = {
        trackingCode: orderDoc.trackingCode,
        riderId: riderUserId,
        lat: fromGeoJsonPoint(orderDoc.pickup.location as any).lat,
        lng: fromGeoJsonPoint(orderDoc.pickup.location as any).lng,
        bearing: 0,
        speed: 0,
        status: 'rider_assigned',
        updatedAt: Date.now(),
      };

      try {
        emitToTrackingRoom(orderDoc.trackingCode, trackingUpdate);
        emitOrderStatusToCustomer(orderDoc.senderId.toString(), {
          orderId,
          status: 'rider_assigned',
          trackingCode: orderDoc.trackingCode,
          riderId: riderUserId,
        });
      } catch {
        // Socket may not be active in headless setups
      }

      // 3. Return sanitized order for rider: REDACT pickupPin and deliveryPins!
      return this.sanitizeOrderForRider(orderDoc);
    }

    throw new DispatchError('Failed to accept order', 500, 'DISPATCH_ERROR');
  }

  /**
   * Handles rider declining a dispatch offer.
   * Tracks decline in Redis and immediately triggers next-wave dispatch if all current riders declined.
   */
  async declineOrderOffer(riderUserId: string, orderId: string): Promise<{ ok: boolean; declined: boolean }> {
    const redis = getRedisClient();

    // 1. Add rider to declined set with 1-hour expiration
    await redis.sadd(`dispatch:declined:${orderId}`, riderUserId);
    await redis.expire(`dispatch:declined:${orderId}`, 3600);

    // 2. Check remaining riders in active offer wave
    const rawOffers = await redis.get(`dispatch:offers:${orderId}`);
    if (rawOffers) {
      try {
        const offerData = JSON.parse(rawOffers);
        const remainingRiders: string[] = (offerData.riderIds || []).filter((id: string) => id !== riderUserId);

        if (remainingRiders.length === 0) {
          // All offered riders have declined -> clear timer and re-dispatch next wave immediately
          await this.clearOrderTimer(orderId);
          await this.dispatchOrderToNearestRiders(orderId);
        } else {
          await redis.set(
            `dispatch:offers:${orderId}`,
            JSON.stringify({ riderIds: remainingRiders, expiresAt: offerData.expiresAt }),
            'KEEPTTL'
          );
        }
      } catch {
        // Ignore JSON parse errors
      }
    }

    return { ok: true, declined: true };
  }

  /**
   * Sanitizes order details returned to dispatch rider.
   * ANTI-FRAUD REQUIREMENT: Strictly redacts pickupPin and deliveryPins.
   */
  public sanitizeOrderForRider(order: IOrder): Record<string, any> {
    return {
      _id: order._id,
      trackingCode: order.trackingCode,
      status: order.status,
      vehicleType: order.vehicleType,
      paymentMethod: order.paymentMethod,
      totalFareKobo: order.totalFareKobo,
      riderEarningKobo: order.riderEarningKobo,
      estimatedDistanceKm: order.estimatedDistanceKm,
      pickup: {
        address: order.pickup.address,
        landmark: order.pickup.landmark,
        location: fromGeoJsonPoint(order.pickup.location as any),
        contactName: order.pickup.contactName,
        contactPhone: order.pickup.contactPhone,
        // pickupPin is INTENTIONALLY omitted / redacted
      },
      stops: order.stops.map((s) => ({
        sequenceNumber: s.sequenceNumber,
        recipientName: s.recipientName,
        recipientPhone: s.recipientPhone,
        dropoffAddress: s.dropoffAddress,
        dropoffLandmark: s.dropoffLandmark,
        dropoffLocation: fromGeoJsonPoint(s.dropoffLocation as any),
        packageDescription: s.packageDescription,
        status: s.status,
        // deliveryPin is INTENTIONALLY omitted / redacted
      })),
      encodedRoutePolyline: order.encodedRoutePolyline,
    };
  }

  /**
   * Schedules a durable 30-second BullMQ delayed `job-offer-timeout`. If the order is unassigned
   * when the job runs, offered riders are marked timed-out and the next closest wave is dispatched.
   */
  private async scheduleOfferTimeout(
    orderId: string,
    offeredRiders: string[],
    timeoutMs: number
  ): Promise<void> {
    await scheduleOfferTimeoutJob(orderId, offeredRiders, timeoutMs).catch(() => {});
  }

  private async clearOrderTimer(orderId: string): Promise<void> {
    await cancelOfferTimeoutJob(orderId).catch(() => {});
  }

  /**
   * Clears all pending offer timeout handles during test teardown.
   */
  public clearAllTimers(): void {
    void cancelAllOfferTimeoutJobs().catch(() => {});
  }

  /**
   * Retrieves the currently active order for an assigned dispatch rider.
   */
  async getActiveOrderByRider(riderUserId: string): Promise<Record<string, any> | null> {
    const order = await Order.findOne({
      riderId: new mongoose.Types.ObjectId(riderUserId),
      status: { $in: ['rider_assigned', 'arrived_pickup', 'in_transit', 'arrived_dropoff'] },
    });

    if (!order) {
      return null;
    }

    return this.sanitizeOrderForRider(order);
  }

  /**
   * Cancels an order with strict role/phase authorization, atomic wallet escrow refund (if paid),
   * rider profile/Redis availability release, and live Socket.io broadcasts.
   */
  async cancelOrder(params: {
    orderIdOrCode: string;
    actorUserId: string;
    actorRole: string;
    reason?: string;
  }): Promise<{ alreadyCancelled?: boolean; order: IOrder }> {
    const { orderIdOrCode, actorUserId, actorRole, reason } = params;
    const order = await Order.findOne({
      $or: [
        ...(mongoose.isValidObjectId(orderIdOrCode) ? [{ _id: orderIdOrCode }] : []),
        { trackingCode: orderIdOrCode.toUpperCase() },
      ],
    });

    if (!order) {
      throw new DispatchError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    const isAdmin = actorRole === 'admin' || actorRole === 'fleet_owner';
    const isSender = order.senderId.toString() === actorUserId;
    const isAssignedRider = Boolean(order.riderId && order.riderId.toString() === actorUserId);

    if (!isSender && !isAssignedRider && !isAdmin) {
      throw new DispatchError('Unauthorized to cancel this order', 403, 'FORBIDDEN');
    }

    if (order.status === 'delivered') {
      throw new DispatchError('Delivered orders cannot be cancelled', 400, 'ALREADY_DELIVERED');
    }

    if (order.status === 'cancelled') {
      return { alreadyCancelled: true, order };
    }

    if (isSender && !isAdmin) {
      const cancellableBySender = ['pending', 'searching_rider', 'rider_assigned', 'arrived_pickup'];
      if (!cancellableBySender.includes(order.status)) {
        throw new DispatchError(
          'Order is already in transit and cannot be cancelled by sender without courier/admin confirmation',
          409,
          'CANNOT_CANCEL_IN_TRANSIT'
        );
      }
    }

    const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
    if (isAssignedRider && !isAdmin && trimmedReason.length < 3) {
      throw new DispatchError(
        'Cancellation reason (min 3 characters) is required for assigned rider',
        400,
        'CANCEL_REASON_REQUIRED'
      );
    }

    const orderId = order._id.toString();
    const assignedRiderId = order.riderId ? order.riderId.toString() : null;
    this.clearOrderTimer(orderId);

    const cancelledBy: 'sender' | 'rider' | 'admin' = isAdmin
      ? 'admin'
      : isAssignedRider
      ? 'rider'
      : 'sender';
    const finalReason =
      trimmedReason || (cancelledBy === 'sender' ? 'Cancelled by sender' : 'Cancelled by admin');

    let updatedOrder: IOrder;
    if (order.paymentStatus === 'paid') {
      const refundResult = await walletService.refundOrderEscrowToSender({ orderId: order._id });
      refundResult.order.cancelledAt = new Date();
      refundResult.order.cancelledBy = cancelledBy;
      refundResult.order.cancellationReason = finalReason;
      await refundResult.order.save();
      updatedOrder = refundResult.order;
    } else {
      order.status = 'cancelled';
      order.cancelledAt = new Date();
      order.cancelledBy = cancelledBy;
      order.cancellationReason = finalReason;
      await order.save();
      updatedOrder = order;
    }

    // Release assigned rider back to available pool and restore Redis GEO membership
    if (assignedRiderId) {
      const releasedProfile = await RiderProfile.findOneAndUpdate(
        { userId: new mongoose.Types.ObjectId(assignedRiderId) },
        { $set: { status: 'available' } },
        { new: true }
      ).lean();

      try {
        const redis = getRedisClient();
        if (releasedProfile?.lastLocation?.coordinates?.length === 2) {
          const [lng, lat] = releasedProfile.lastLocation.coordinates;
          await redis.geoadd('riders:available:locations', lng, lat, assignedRiderId);
        }
      } catch {
        // Non-fatal Redis GEO sync error
      }
    }

    const updatePayload = {
      orderId,
      trackingCode: updatedOrder.trackingCode,
      status: 'cancelled',
      paymentStatus: updatedOrder.paymentStatus,
      riderId: assignedRiderId || undefined,
      cancelledBy,
      reason: finalReason,
      updatedAt: Date.now(),
    };

    try {
      emitOrderStatusToCustomer(updatedOrder.senderId.toString(), updatePayload);
      emitToAdminFleet(SOCKET_EVENTS.ORDER_STATUS_UPDATE, updatePayload);
      if (assignedRiderId) {
        emitOrderStatusToRider(assignedRiderId, updatePayload);
      }
    } catch {
      // Gateway may not be initialized in standalone HTTP test runs
    }

    return { order: updatedOrder };
  }

  /**
   * Validates and executes sequential order lifecycle state transitions triggered by the rider.
   * State Machine: rider_assigned -> arrived_pickup -> in_transit -> arrived_dropoff.
   */
  async transitionOrderState(
    riderUserId: string,
    orderId: string,
    targetStatus: 'arrived_pickup' | 'in_transit' | 'arrived_dropoff',
    stopSequenceNumber?: number
  ): Promise<Record<string, any>> {
    const order = await Order.findOne({
      _id: orderId,
      riderId: new mongoose.Types.ObjectId(riderUserId),
    });

    if (!order) {
      const existingOrder = await Order.findById(orderId);
      if (existingOrder && existingOrder.riderId && existingOrder.riderId.toString() !== riderUserId) {
        throw new DispatchError('Unauthorized: Order is assigned to another rider', 403, 'FORBIDDEN');
      }
      throw new DispatchError('Active order not found for this rider', 404, 'ORDER_NOT_FOUND');
    }

    // State machine sequence validation
    const allowedTransitions: Record<string, string[]> = {
      rider_assigned: ['arrived_pickup'],
      arrived_pickup: ['in_transit'],
      in_transit: ['arrived_dropoff'],
      arrived_dropoff: ['in_transit', 'arrived_dropoff'], // multi-stop progressions
    };

    const validNextStates = allowedTransitions[order.status] || [];
    if (!validNextStates.includes(targetStatus)) {
      throw new DispatchError(
        `Cannot transition order from '${order.status}' to '${targetStatus}'. Sequential transition required: rider_assigned -> arrived_pickup -> in_transit -> arrived_dropoff`,
        400,
        'INVALID_STATE_TRANSITION'
      );
    }

    order.status = targetStatus;

    if (targetStatus === 'in_transit') {
      if (stopSequenceNumber !== undefined) {
        const targetStop = order.stops.find((s) => s.sequenceNumber === stopSequenceNumber);
        if (targetStop && targetStop.status === 'pending') {
          targetStop.status = 'en_route';
        }
      } else if (order.stops.length > 0 && order.stops[0]!.status === 'pending') {
        order.stops[0]!.status = 'en_route';
      }
    }

    await order.save();

    if (targetStatus === 'in_transit') {
      try {
        const [riderUser, riderProfile] = await Promise.all([
          User.findById(riderUserId).select('fullName phone').lean(),
          RiderProfile.findOne({ userId: riderUserId }).select('plateNumber').lean(),
        ]);
        await notificationService.notifyParcelInTransitToRecipients(
          order,
          riderUser || undefined,
          riderProfile || undefined
        );
      } catch (err) {
        console.error('[NotificationService] Failed to dispatch recipient Delivery PINs:', err);
      }
    }

    // Stage 16: Notify recipient when rider arrives at dropoff location
    if (targetStatus === 'arrived_dropoff') {
      try {
        const riderUser = await User.findById(riderUserId).select('fullName phone').lean();
        await notificationService.notifyRiderArrivedAtDropoff(
          order,
          stopSequenceNumber || 1,
          riderUser || undefined
        );
      } catch (err) {
        console.error('[NotificationService] Failed to notify rider arrival at dropoff:', err);
      }
    }

    // Broadcast tracking update to subscribers
    const trackingUpdate: TrackingUpdate = {
      trackingCode: order.trackingCode,
      riderId: riderUserId,
      lat: fromGeoJsonPoint(order.pickup.location as any).lat,
      lng: fromGeoJsonPoint(order.pickup.location as any).lng,
      bearing: 0,
      speed: 0,
      status: order.status,
      updatedAt: Date.now(),
    };

    try {
      emitToTrackingRoom(order.trackingCode, trackingUpdate);
      emitOrderStatusToCustomer(order.senderId.toString(), {
        orderId,
        status: order.status,
        trackingCode: order.trackingCode,
        riderId: riderUserId,
        stopSequenceNumber,
      });
    } catch {
      // Sockets may be inactive in unit test setups
    }

    return this.sanitizeOrderForRider(order);
  }

  // ==========================================
  // STAGE 15: ANTI-FRAUD PIN & DELIVERY ENGINE
  // ==========================================

  private getPinAttemptsKey(orderId: string, phaseOrStop: string): string {
    return `pin:attempts:${orderId}:${phaseOrStop}`;
  }

  private async checkPinLimit(orderId: string, phaseOrStop: string): Promise<void> {
    const redis = getRedisClient();
    const key = this.getPinAttemptsKey(orderId, phaseOrStop);
    const count = await redis.get(key);
    if (count && Number(count) >= 5) {
      throw new DispatchError(
        'Maximum 5 PIN verification attempts exceeded. Please contact dispatch support.',
        429,
        'PIN_ATTEMPTS_EXCEEDED'
      );
    }
  }

  private async incrementPinAttempts(orderId: string, phaseOrStop: string): Promise<void> {
    const redis = getRedisClient();
    const key = this.getPinAttemptsKey(orderId, phaseOrStop);
    const newCount = await redis.incr(key);
    if (newCount === 1) {
      await redis.expire(key, 900); // 15-minute TTL
    }
  }

  private async clearPinAttempts(orderId: string, phaseOrStop: string): Promise<void> {
    const redis = getRedisClient();
    const key = this.getPinAttemptsKey(orderId, phaseOrStop);
    await redis.del(key);
  }

  private constantTimeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return result === 0;
  }

  /**
   * Verifies the 4-digit pickup PIN provided by the sender at pickup location.
   * If mismatched 5 times, triggers 429 lockout in Redis.
   * On success, transitions order to in_transit and broadcasts real-time tracking update.
   */
  async verifyPickupPinAndStartTransit(
    riderUserId: string,
    orderId: string,
    pickupPin: string
  ): Promise<Record<string, any>> {
    await this.checkPinLimit(orderId, 'pickup');

    const order = await Order.findOne({
      _id: orderId,
      riderId: new mongoose.Types.ObjectId(riderUserId),
    });

    if (!order) {
      const existingOrder = await Order.findById(orderId);
      if (existingOrder && existingOrder.riderId && existingOrder.riderId.toString() !== riderUserId) {
        throw new DispatchError('Unauthorized: Order is assigned to another rider', 403, 'FORBIDDEN');
      }
      throw new DispatchError('Active order not found for this rider', 404, 'ORDER_NOT_FOUND');
    }

    if (!['arrived_pickup', 'rider_assigned'].includes(order.status)) {
      throw new DispatchError(
        `Cannot verify pickup PIN for order in status '${order.status}'. Rider must be at pickup location.`,
        400,
        'INVALID_STATE_FOR_PICKUP'
      );
    }

    if (!this.constantTimeCompare(order.pickup.pickupPin, pickupPin)) {
      await this.incrementPinAttempts(orderId, 'pickup');
      const redis = getRedisClient();
      const currentAttempts = await redis.get(this.getPinAttemptsKey(orderId, 'pickup'));
      if (currentAttempts && Number(currentAttempts) >= 5) {
        throw new DispatchError(
          'Maximum 5 PIN verification attempts exceeded. Please contact dispatch support.',
          429,
          'PIN_ATTEMPTS_EXCEEDED'
        );
      }
      throw new DispatchError(
        'Invalid 4-digit pickup PIN provided by sender',
        400,
        'INVALID_PICKUP_PIN'
      );
    }

    // PIN is valid: clear lockout attempt counter
    await this.clearPinAttempts(orderId, 'pickup');
    order.status = 'in_transit';

    // Mark first pending stop as en_route
    if (order.stops.length > 0 && order.stops[0]!.status === 'pending') {
      order.stops[0]!.status = 'en_route';
    }

    await order.save();

    // Stage 16: Dispatches secret delivery PINs to stop recipients upon pickup
    try {
      const [riderUser, riderProfile] = await Promise.all([
        User.findById(riderUserId).select('fullName phone').lean(),
        RiderProfile.findOne({ userId: riderUserId }).select('plateNumber').lean(),
      ]);
      await notificationService.notifyParcelInTransitToRecipients(
        order,
        riderUser || undefined,
        riderProfile || undefined
      );
    } catch (err) {
      console.error('[NotificationService] Failed to dispatch in-transit recipient PINs:', err);
    }

    // Broadcast tracking update
    const pickupLoc = fromGeoJsonPoint(order.pickup.location as any);
    const trackingUpdate: TrackingUpdate = {
      trackingCode: order.trackingCode,
      riderId: riderUserId,
      lat: pickupLoc.lat,
      lng: pickupLoc.lng,
      bearing: 0,
      speed: 0,
      status: 'in_transit',
      updatedAt: Date.now(),
    };

    try {
      emitToTrackingRoom(order.trackingCode, trackingUpdate);
      emitOrderStatusToCustomer(order.senderId.toString(), {
        orderId,
        status: 'in_transit',
        trackingCode: order.trackingCode,
        riderId: riderUserId,
      });
    } catch {
      // Sockets may be inactive in unit tests
    }

    return this.sanitizeOrderForRider(order);
  }

  /**
   * Verifies the 4-digit delivery PIN and client-compressed photo POD for a stop.
   * If all stops are delivered:
   * 1. Encodes accumulated GPS breadcrumbs into compact Google Polyline and archives to MongoDB (Golden Rule 5).
   * 2. Atomically releases wallet escrow to rider balance (Golden Rule 6).
   * 3. Returns rider to available pool in Redis RAM.
   */
  async verifyStopDeliveryPinAndComplete(
    riderUserId: string,
    params: {
      orderId: string;
      stopSequenceNumber: number;
      deliveryPin: string;
      proofOfDeliveryBase64OrUrl: string;
      byteSize?: number;
    }
  ): Promise<Record<string, any>> {
    // 1. Strict POD Image Size Guard (<300KB)
    if (params.byteSize && params.byteSize > 307200) {
      throw new DispatchError(
        'POD image must be compressed below 300KB (307,200 bytes) for 3G networks',
        400,
        'POD_IMAGE_TOO_LARGE'
      );
    }

    if (params.proofOfDeliveryBase64OrUrl.startsWith('data:')) {
      const base64Data = params.proofOfDeliveryBase64OrUrl.split(',')[1] || '';
      const approxBytes = Math.ceil((base64Data.length * 3) / 4);
      if (approxBytes > 307200) {
        throw new DispatchError(
          'POD image must be compressed below 300KB (307,200 bytes) for 3G networks',
          400,
          'POD_IMAGE_TOO_LARGE'
        );
      }
    }

    const phaseKey = `stop:${params.stopSequenceNumber}`;
    await this.checkPinLimit(params.orderId, phaseKey);

    const order = await Order.findOne({
      _id: params.orderId,
      riderId: new mongoose.Types.ObjectId(riderUserId),
    });

    if (!order) {
      const existingOrder = await Order.findById(params.orderId);
      if (existingOrder && existingOrder.riderId && existingOrder.riderId.toString() !== riderUserId) {
        throw new DispatchError('Unauthorized: Order is assigned to another rider', 403, 'FORBIDDEN');
      }
      throw new DispatchError('Active order not found for this rider', 404, 'ORDER_NOT_FOUND');
    }

    const targetStop = order.stops.find((s) => s.sequenceNumber === params.stopSequenceNumber);
    if (!targetStop) {
      throw new DispatchError(`Stop #${params.stopSequenceNumber} not found`, 404, 'STOP_NOT_FOUND');
    }

    if (targetStop.status === 'delivered') {
      throw new DispatchError(
        `Stop #${params.stopSequenceNumber} has already been marked as delivered`,
        400,
        'STOP_ALREADY_DELIVERED'
      );
    }

    // 2. PIN Validation with Lockout
    if (!this.constantTimeCompare(targetStop.deliveryPin, params.deliveryPin)) {
      await this.incrementPinAttempts(params.orderId, phaseKey);
      const redis = getRedisClient();
      const currentAttempts = await redis.get(this.getPinAttemptsKey(params.orderId, phaseKey));
      if (currentAttempts && Number(currentAttempts) >= 5) {
        throw new DispatchError(
          'Maximum 5 PIN verification attempts exceeded. Please contact dispatch support.',
          429,
          'PIN_ATTEMPTS_EXCEEDED'
        );
      }
      throw new DispatchError(
        'Invalid 4-digit delivery PIN provided by recipient',
        400,
        'INVALID_DELIVERY_PIN'
      );
    }

    // PIN is valid: clear lockout attempt counter
    await this.clearPinAttempts(params.orderId, phaseKey);

    targetStop.status = 'delivered';
    targetStop.deliveredAt = new Date();
    targetStop.proofOfDeliveryPhotoUrl = params.proofOfDeliveryBase64OrUrl;

    const remainingPendingStops = order.stops.filter((s) => s.status !== 'delivered');

    // CASE A: More stops remain pending in multi-stop trip
    if (remainingPendingStops.length > 0) {
      order.status = 'in_transit';
      remainingPendingStops[0]!.status = 'en_route';
      await order.save();

      const stopLoc = fromGeoJsonPoint(targetStop.dropoffLocation as any);
      try {
        emitToTrackingRoom(order.trackingCode, {
          trackingCode: order.trackingCode,
          riderId: riderUserId,
          lat: stopLoc.lat,
          lng: stopLoc.lng,
          bearing: 0,
          speed: 0,
          status: 'in_transit',
          updatedAt: Date.now(),
        });
        emitOrderStatusToCustomer(order.senderId.toString(), {
          orderId: params.orderId,
          status: 'in_transit',
          trackingCode: order.trackingCode,
          riderId: riderUserId,
          completedStopSequence: params.stopSequenceNumber,
        });
      } catch {
        // Sockets inactive in test runners
      }

      return this.sanitizeOrderForRider(order);
    }

    // CASE B: ALL STOPS DELIVERED (FINAL STOP COMPLETION)

    // 1. Deferred Route Polyline Archival (Golden Rule 5)
    const breadcrumbs = await telemetryService.getOrderRouteBreadcrumbs(order._id.toString());
    if (breadcrumbs.length > 0) {
      order.encodedRoutePolyline = encodeGooglePolyline(
        breadcrumbs.map((b) => ({ lat: b.lat, lng: b.lng }))
      );
    }
    order.status = 'delivered';
    order.deliveredAt = targetStop.deliveredAt || new Date();
    await order.save();

    // Stage 16: Final Delivery Confirmation & Receipt Alert to Sender
    try {
      await notificationService.notifyOrderDeliveredReceipt(order);
    } catch (err) {
      console.error('[NotificationService] Failed to dispatch order delivered receipt:', err);
    }

    // 2. Atomic Wallet Escrow Settlement / COD Accounting (Golden Rule 6 & Stage 19 Split Settlement)
    if (order.paymentMethod === 'wallet' || order.paymentMethod === 'card_bank') {
      if (order.paymentStatus === 'paid') {
        try {
          await payoutService.processOrderSplitSettlement(order._id.toString());
        } catch (err) {
          console.error('[DispatchService] Error executing order split settlement:', err);
          // Fallback to wallet escrow release if split settlement encountered unexpected error
          await walletService.releaseOrderEscrowToRider({ orderId: order._id.toString() });
        }
      }
    } else if (order.paymentMethod === 'pay_on_pickup' || order.paymentMethod === 'pay_on_delivery') {
      order.paymentStatus = 'paid';
      await order.save();
      try {
        await payoutService.processCashOrderCommissionDeduction(order._id.toString());
      } catch (err) {
        console.error('[DispatchService] Error executing cash order commission deduction:', err);
      }
    }

    // 3. Rider Return to Available Pool (subject to Debt Circuit Breaker)
    const finalStop = order.stops[order.stops.length - 1]!;
    const finalLoc = fromGeoJsonPoint(finalStop.dropoffLocation as any);

    const riderWallet = await Wallet.findOne({ userId: order.riderId });
    const isDebtLocked = riderWallet
      ? (riderWallet.isDebtLocked || riderWallet.balanceKobo <= -MAX_CASH_DEBT_LIMIT_KOBO)
      : false;

    const redis = getRedisClient();

    if (!isDebtLocked) {
      await RiderProfile.findOneAndUpdate(
        { userId: order.riderId },
        {
          status: 'available',
          lastLocation: finalStop.dropoffLocation,
          lastSeenAt: new Date(),
        }
      );

      // Golden Rule 4: [lng, lat]
      await redis.geoadd(
        'riders:available:locations',
        finalLoc.lng,
        finalLoc.lat,
        riderUserId
      );
    } else {
      await RiderProfile.findOneAndUpdate(
        { userId: order.riderId },
        {
          status: 'offline',
          lastLocation: finalStop.dropoffLocation,
          lastSeenAt: new Date(),
        }
      );
      await redis.zrem('riders:available:locations', riderUserId);
    }

    // Clean up temporary order Redis keys
    await redis.del(`order:route_points:${order._id}`);
    await redis.del(`dispatch:declined:${order._id}`);
    await redis.del(`dispatch:offers:${order._id}`);
    await redis.del(`lock:order:${order._id}`);
    await redis.del(`pin:attempts:${order._id}:pickup`);
    for (const s of order.stops) {
      await redis.del(`pin:attempts:${order._id}:stop:${s.sequenceNumber}`);
    }

    // 4. Final Tracking Broadcast
    try {
      emitToTrackingRoom(order.trackingCode, {
        trackingCode: order.trackingCode,
        riderId: riderUserId,
        lat: finalLoc.lat,
        lng: finalLoc.lng,
        bearing: 0,
        speed: 0,
        status: 'delivered',
        updatedAt: Date.now(),
      });
      emitOrderStatusToCustomer(order.senderId.toString(), {
        orderId: params.orderId,
        status: 'delivered',
        trackingCode: order.trackingCode,
        riderId: riderUserId,
      });
    } catch {
      // Sockets inactive in test runners
    }

    return this.sanitizeOrderForRider(order);
  }
}

let dispatchServiceInstance: DispatchService | null = null;

export function getDispatchService(): DispatchService {
  if (!dispatchServiceInstance) {
    dispatchServiceInstance = new DispatchService();
    registerCascadeDispatchHandler((orderId) =>
      dispatchServiceInstance!.dispatchOrderToNearestRiders(orderId)
    );
  }
  return dispatchServiceInstance;
}

export const dispatchService = getDispatchService();

