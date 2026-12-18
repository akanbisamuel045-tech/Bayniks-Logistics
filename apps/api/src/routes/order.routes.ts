import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import {
  CreateOrderRequestSchema,
  TrackingCodeSchema,
  toGeoJsonPoint,
  fromGeoJsonPoint,
  OrderStatus,
  PaymentStatus,
} from '@logistics/shared-types';
import { Order, User, RiderProfile } from '../models';
import { getRedisClient } from '../config/redis';
import { requireAuth, requireVerified, requireRoles } from '../middleware/auth.middleware';
import { authService } from '../services/auth.service';
import { getPricingService } from '../services/pricing.service';
import { telemetryService } from '../services/telemetry.service';
import { dispatchService, DispatchError } from '../services/dispatch.service';
import { notificationService } from '../services/notification.service';
import { getWalletService } from '../services/wallet.service';
import { getPaystackProvider } from '../providers/paystack.provider';
import { createRedisRateLimiter } from '../middleware/rateLimiter.middleware';
import { getNotificationsForOrder } from '../providers/termii.provider';
import {
  emitChatMessageToOrder,
  emitOrderStatusToCustomer,
  emitScheduledOrdersUpdated,
} from '../socket/socket.gateway';
import mongoose from 'mongoose';

export const orderRouter = Router();

/**
 * Resolves an order by MongoDB ObjectId or uppercase tracking code.
 */
async function findOrderByIdOrCode(orderIdOrCode: string) {
  return Order.findOne({
    $or: [
      ...(mongoose.isValidObjectId(orderIdOrCode) ? [{ _id: orderIdOrCode }] : []),
      { trackingCode: orderIdOrCode.toUpperCase() },
    ],
  });
}

/**
 * Generates unique tracking code in format LGS-XXXXXX.
 */
async function generateUniqueTrackingCode(): Promise<string> {
  for (let attempts = 0; attempts < 10; attempts++) {
    const codeNumber = crypto.randomInt(100000, 999999);
    const code = `LGS-${codeNumber}`;
    const exists = await Order.exists({ trackingCode: code });
    if (!exists) {
      return code;
    }
  }
  return `LGS-${Date.now().toString().slice(-6)}`;
}

/**
 * Generates cryptographically random 4-digit PIN string (e.g. "4921").
 */
function generate4DigitPin(): string {
  return crypto.randomInt(1000, 10000).toString();
}

/**
 * POST /api/v1/orders
 * Protected: Customer, Vendor, or Admin.
 * Creates a new single or multi-stop order with server-computed authoritative pricing.
 */
orderRouter.post(
  '/',
  requireAuth,
  requireVerified,
  requireRoles('customer', 'vendor', 'admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = CreateOrderRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          issues: parsed.error.issues,
        });
        return;
      }

      const { vehicleType, paymentMethod, pickup, stops, scheduledFor } = parsed.data;
      const scheduledDate = scheduledFor ? new Date(scheduledFor) : undefined;
      const isFutureSchedule =
        Boolean(scheduledDate) && scheduledDate!.getTime() - Date.now() > 15 * 60 * 1000;

      // 1. Authoritative Server-Side Pricing & Route Calculation
      const pricingService = getPricingService();
      const pricingEstimate = await pricingService.calculateEstimate({
        vehicleType,
        pickup: {
          address: pickup.address,
          landmark: pickup.landmark,
          location: pickup.location,
        },
        stops: stops.map((s) => ({
          address: s.dropoffAddress,
          landmark: s.dropoffLandmark,
          location: s.dropoffLocation,
        })),
      });

      // 2. Generate Tracking Code & Receiver Delivery PINs (not used during pickup)
      const trackingCode = await generateUniqueTrackingCode();
      const generatedStops = stops.map((stop, index) => ({
        sequenceNumber: index + 1,
        recipientName: stop.recipientName,
        recipientPhone: stop.recipientPhone,
        dropoffAddress: stop.dropoffAddress,
        dropoffLandmark: stop.dropoffLandmark,
        dropoffLocation: toGeoJsonPoint(stop.dropoffLocation), // [lng, lat]
        packageDescription: stop.packageDescription,
        deliveryPin: generate4DigitPin(),
        status: 'pending' as const,
      }));
      const pickupPin = generatedStops[0]?.deliveryPin || generate4DigitPin();

      // 3. Status determination based on payment method
      const isPayOnDeliveryOrPickup =
        paymentMethod === 'pay_on_pickup' || paymentMethod === 'pay_on_delivery';

      const initialStatus: OrderStatus = isPayOnDeliveryOrPickup
        ? 'searching_rider'
        : 'pending';
      const initialPaymentStatus: PaymentStatus = 'unpaid';

      // 4. Create Order document with strict GeoJSON [lng, lat] coordinate ordering (Golden Rule 4)
      const order = new Order({
        trackingCode,
        senderId: req.user!.id,
        vehicleType,
        paymentMethod,
        paymentStatus: initialPaymentStatus,
        status: initialStatus,
        estimatedDistanceKm: pricingEstimate.estimatedDistanceKm,
        totalFareKobo: pricingEstimate.totalFareKobo,
        platformCommissionKobo: pricingEstimate.platformCommissionKobo,
        riderEarningKobo: pricingEstimate.riderEarningKobo,
        pickup: {
          address: pickup.address,
          landmark: pickup.landmark,
          location: toGeoJsonPoint(pickup.location), // [lng, lat]
          contactName: pickup.contactName,
          contactPhone: pickup.contactPhone,
          pickupPin,
        },
        stops: generatedStops,
        encodedRoutePolyline: pricingEstimate.encodedPolyline,
        ...(scheduledDate ? { scheduledFor: scheduledDate } : {}),
      });

      await order.save();

      // Automatically trigger nearest-rider dispatch if order is immediate, or broadcast to scheduled pool
      if (order.status === 'searching_rider') {
        if (isFutureSchedule) {
          emitScheduledOrdersUpdated({
            orderId: order._id.toString(),
            trackingCode: order.trackingCode,
            action: 'created',
            scheduledFor: order.scheduledFor ? new Date(order.scheduledFor).toISOString() : null,
          });
        } else {
          dispatchService.dispatchOrderToNearestRiders(order._id.toString()).catch(() => {});
        }
      }

      // Dispatches transactional creation alert to sender and sends Delivery PIN to receiver(s)
      try {
        await notificationService.notifyOrderCreatedToSender(order);
        await notificationService.notifyParcelInTransitToRecipients(order);
      } catch (err) {
        console.error('[NotificationService] Failed to send order creation alerts:', err);
      }

      // Return created order details including PINs for the sender
      res.status(201).json({
        message: 'Order created successfully',
        order: {
          _id: order._id,
          trackingCode: order.trackingCode,
          status: order.status,
          vehicleType: order.vehicleType,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          estimatedDistanceKm: order.estimatedDistanceKm,
          totalFareKobo: order.totalFareKobo,
          platformCommissionKobo: order.platformCommissionKobo,
          riderEarningKobo: order.riderEarningKobo,
          pickup: {
            address: order.pickup.address,
            landmark: order.pickup.landmark,
            location: fromGeoJsonPoint(order.pickup.location as any),
            contactName: order.pickup.contactName,
            contactPhone: order.pickup.contactPhone,
            pickupPin: order.pickup.pickupPin,
          },
          stops: order.stops.map((s) => ({
            _id: s._id,
            sequenceNumber: s.sequenceNumber,
            recipientName: s.recipientName,
            recipientPhone: s.recipientPhone,
            dropoffAddress: s.dropoffAddress,
            dropoffLandmark: s.dropoffLandmark,
            dropoffLocation: fromGeoJsonPoint(s.dropoffLocation as any),
            packageDescription: s.packageDescription,
            deliveryPin: s.deliveryPin,
            status: s.status,
          })),
          encodedRoutePolyline: order.encodedRoutePolyline,
          scheduledFor: order.scheduledFor,
          createdAt: order.createdAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/orders/track/:trackingCode
 * Public tracking endpoint: Sanitizes response by redacting pickupPin and deliveryPins.
 */
orderRouter.get(
  '/track/:trackingCode',
  createRedisRateLimiter({ windowSeconds: 60, maxRequests: 60, keyPrefix: 'track' }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsedCode = TrackingCodeSchema.safeParse(req.params.trackingCode?.toUpperCase());
      if (!parsedCode.success) {
        res.status(400).json({
          error: 'Invalid tracking code format',
          code: 'INVALID_TRACKING_CODE',
        });
        return;
      }

      const order = await Order.findOne({ trackingCode: parsedCode.data }).lean();
      if (!order) {
        res.status(404).json({
          error: 'Order not found',
          code: 'ORDER_NOT_FOUND',
        });
        return;
      }

      // Check if rider is assigned and retrieve profile & live telemetry
      let assignedRider:
        | {
            fullName: string;
            phone: string;
            vehicleType: any;
            plateNumber: string;
            rating: number;
          }
        | undefined;

      let liveTelemetry:
        | { lat: number; lng: number; bearing: number; speed: number; updatedAt: number }
        | undefined;

      if (order.riderId) {
        const [riderUser, riderProfile, live] = await Promise.all([
          User.findById(order.riderId).lean(),
          RiderProfile.findOne({ userId: order.riderId }).lean(),
          telemetryService.getRiderLiveTelemetry(order.riderId.toString()),
        ]);

        if (riderUser) {
          assignedRider = {
            fullName: riderUser.fullName,
            phone: riderUser.phone,
            vehicleType: (riderProfile?.vehicleType as any) || order.vehicleType,
            plateNumber: riderProfile?.plateNumber || 'LAG-RIDER',
            rating: riderProfile?.rating || 4.9,
          };
        }

        if (live) {
          liveTelemetry = {
            lat: live.lat,
            lng: live.lng,
            bearing: live.bearing,
            speed: live.speed,
            updatedAt: live.updatedAt,
          };
        } else if (riderProfile?.lastLocation) {
          const loc = fromGeoJsonPoint(riderProfile.lastLocation as any);
          liveTelemetry = {
            lat: loc.lat,
            lng: loc.lng,
            bearing: 0,
            speed: 0,
            updatedAt: riderProfile.lastSeenAt ? new Date(riderProfile.lastSeenAt).getTime() : Date.now(),
          };
        }
      }

      // Query anonymized available bikes within a 5km radius around pickup location (Redis GEO fast path + Mongo fallback)
      const pickupLoc = fromGeoJsonPoint(order.pickup.location as any);
      const excludeRiderId = order.riderId ? order.riderId.toString() : '';
      const nearbyBikes: Array<{
        id: string;
        lat: number;
        lng: number;
        distanceKm?: number;
        vehicleType?: 'bike' | 'van' | 'truck';
      }> = [];

      try {
        const redis = getRedisClient();
        if (typeof (redis as any).geosearch === 'function') {
          const geoResults = (await (redis as any).geosearch(
            'riders:available:locations',
            'FROMLONLAT',
            pickupLoc.lng,
            pickupLoc.lat,
            'BYRADIUS',
            5,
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
              if (!memberId || memberId === excludeRiderId) continue;
              const distKm = Number(entry[1]);
              const coords = entry[2];
              const lngNum = Number(coords?.[0]);
              const latNum = Number(coords?.[1]);
              if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
                nearbyBikes.push({
                  id: memberId,
                  lat: latNum,
                  lng: lngNum,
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

      if (nearbyBikes.length === 0) {
        try {
          const dbRiders = await RiderProfile.find({
            status: 'available',
            kycStatus: 'approved',
            lastLocation: {
              $nearSphere: {
                $geometry: toGeoJsonPoint(pickupLoc),
                $maxDistance: 5000,
              },
            },
          })
            .limit(15)
            .select('userId vehicleType lastLocation')
            .lean();

          for (const rp of dbRiders) {
            const uid = rp.userId?.toString() || '';
            if (!uid || uid === excludeRiderId || !rp.lastLocation) continue;
            const loc = fromGeoJsonPoint(rp.lastLocation as any);
            nearbyBikes.push({
              id: uid,
              lat: loc.lat,
              lng: loc.lng,
              vehicleType: (rp.vehicleType as any) || 'bike',
            });
          }
        } catch {
          // Non-fatal if 2dsphere index unavailable
        }
      }

      // Optional authenticated viewer check: allow only the order's sender (or admin) to view Receiver Delivery PIN
      let canViewDeliveryPin = false;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const viewer = authService.verifyAccessToken(authHeader.slice(7).trim());
          if (viewer && (viewer.sub === order.senderId.toString() || viewer.role === 'admin')) {
            canViewDeliveryPin = true;
          }
        } catch {
          // Invalid/expired token falls back to unauthenticated public tracking view
        }
      }

      // Sanitize: Redact pickupPin always, and redact deliveryPins for unauthenticated / third-party viewers
      const sanitizedTracking = {
        trackingCode: order.trackingCode,
        status: order.status,
        vehicleType: order.vehicleType,
        paymentMethod: order.paymentMethod,
        estimatedDistanceKm: order.estimatedDistanceKm,
        totalFareKobo: order.totalFareKobo,
        riderId: order.riderId ? order.riderId.toString() : undefined,
        assignedRider,
        liveTelemetry,
        nearbyBikes,
        pickup: {
          address: order.pickup.address,
          landmark: order.pickup.landmark,
          location: pickupLoc,
          contactName: order.pickup.contactName,
        },
        stops: order.stops.map((s: any) => ({
          _id: s._id,
          sequenceNumber: s.sequenceNumber,
          recipientName: s.recipientName,
          dropoffAddress: s.dropoffAddress,
          dropoffLandmark: s.dropoffLandmark,
          dropoffLocation: fromGeoJsonPoint(s.dropoffLocation as any),
          packageDescription: s.packageDescription,
          status: s.status,
          ...(canViewDeliveryPin && s.deliveryPin ? { deliveryPin: s.deliveryPin } : {}),
          proofOfDeliveryPhotoUrl: s.proofOfDeliveryPhotoUrl,
          deliveredAt: s.deliveredAt,
        })),
        ...(canViewDeliveryPin && order.stops?.[0]?.deliveryPin
          ? { receiverDeliveryPin: order.stops[0].deliveryPin }
          : {}),
        encodedRoutePolyline: order.encodedRoutePolyline,
        ...(order.riderRating?.rating
          ? {
              riderRating: {
                rating: order.riderRating.rating,
                comment: order.riderRating.comment,
                ratedAt: order.riderRating.ratedAt
                  ? new Date(order.riderRating.ratedAt).toISOString()
                  : undefined,
              },
            }
          : {}),
        createdAt: order.createdAt,
      };

      res.status(200).json({ orderId: order._id.toString(), ...sanitizedTracking });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/orders/track/:trackingCode/notifications
 * Returns list of mock or logged transactional notifications dispatched for this order.
 */
orderRouter.get(
  '/track/:trackingCode/notifications',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsedCode = TrackingCodeSchema.safeParse(req.params.trackingCode?.toUpperCase());
      if (!parsedCode.success) {
        res.status(400).json({
          error: 'Invalid tracking code format',
          code: 'INVALID_TRACKING_CODE',
        });
        return;
      }

      const notifications = getNotificationsForOrder(parsedCode.data);
      res.status(200).json({
        ok: true,
        trackingCode: parsedCode.data,
        notifications,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/orders/my-orders
 * Protected: Returns list of orders created by the authenticated user with complete PINs.
 */
orderRouter.get(
  '/my-orders',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orders = await Order.find({ senderId: req.user!.id })
        .sort({ createdAt: -1 })
        .lean();

      const uniqueRiderIds = Array.from(
        new Set(orders.map((o: any) => o.riderId?.toString()).filter(Boolean))
      );

      const riderLookup = new Map<
        string,
        { fullName: string; phone: string; vehicleType: string; plateNumber: string; rating: number }
      >();

      if (uniqueRiderIds.length > 0) {
        const [riderUsers, riderProfiles] = await Promise.all([
          User.find({ _id: { $in: uniqueRiderIds } }).select('fullName phone').lean(),
          RiderProfile.find({ userId: { $in: uniqueRiderIds } })
            .select('userId vehicleType plateNumber rating')
            .lean(),
        ]);

        const profileMap = new Map(riderProfiles.map((p: any) => [p.userId.toString(), p]));
        for (const ru of riderUsers as any[]) {
          const prof: any = profileMap.get(ru._id.toString());
          riderLookup.set(ru._id.toString(), {
            fullName: ru.fullName,
            phone: ru.phone,
            vehicleType: prof?.vehicleType || 'bike',
            plateNumber: prof?.plateNumber || 'LAG-RIDER',
            rating: prof?.rating || 4.9,
          });
        }
      }

      const formattedOrders = orders.map((order: any) => ({
        _id: order._id,
        trackingCode: order.trackingCode,
        status: order.status,
        vehicleType: order.vehicleType,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        estimatedDistanceKm: order.estimatedDistanceKm,
        totalFareKobo: order.totalFareKobo,
        platformCommissionKobo: order.platformCommissionKobo,
        riderEarningKobo: order.riderEarningKobo,
        assignedRider: order.riderId ? riderLookup.get(order.riderId.toString()) : undefined,
        pickup: {
          address: order.pickup.address,
          landmark: order.pickup.landmark,
          location: fromGeoJsonPoint(order.pickup.location as any),
          contactName: order.pickup.contactName,
          contactPhone: order.pickup.contactPhone,
          pickupPin: order.pickup.pickupPin,
        },
        stops: order.stops.map((s: any) => ({
          _id: s._id,
          sequenceNumber: s.sequenceNumber,
          recipientName: s.recipientName,
          recipientPhone: s.recipientPhone,
          dropoffAddress: s.dropoffAddress,
          dropoffLandmark: s.dropoffLandmark,
          dropoffLocation: fromGeoJsonPoint(s.dropoffLocation as any),
          packageDescription: s.packageDescription,
          deliveryPin: s.deliveryPin,
          status: s.status,
          proofOfDeliveryPhotoUrl: s.proofOfDeliveryPhotoUrl,
          deliveredAt: s.deliveredAt,
        })),
        encodedRoutePolyline: order.encodedRoutePolyline,
        scheduledFor: order.scheduledFor,
        deliveredAt: order.deliveredAt,
        cancelledAt: order.cancelledAt,
        riderRating: order.riderRating,
        createdAt: order.createdAt,
      }));

      res.status(200).json({ orders: formattedOrders });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/orders/:orderId/messages
 * Retrieves in-app chat message thread for an order.
 */
orderRouter.get(
  '/:orderId/messages',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId } = req.params;
      const order = await Order.findOne({
        $or: [
          ...(mongoose.isValidObjectId(orderId) ? [{ _id: orderId }] : []),
          { trackingCode: orderId?.toUpperCase() },
        ],
      }).lean();

      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      // BOLA Guard: only the customer who booked, the assigned rider, or admin can read messages
      const isSender = order.senderId.toString() === req.user!.id;
      const isAssignedRider = order.riderId && order.riderId.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';

      if (!isSender && !isAssignedRider && !isAdmin) {
        res.status(403).json({ error: 'Unauthorized to view messages for this order', code: 'FORBIDDEN' });
        return;
      }

      res.status(200).json({
        orderId: order._id,
        trackingCode: order.trackingCode,
        messages: order.messages || [],
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/orders/:orderId/messages
 * Sends a message in the order chat thread and broadcasts in real-time.
 */
orderRouter.post(
  '/:orderId/messages',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId } = req.params;
      const { text, senderName } = req.body;

      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Message text is required' });
        return;
      }

      const order = await Order.findOne({
        $or: [
          ...(mongoose.isValidObjectId(orderId) ? [{ _id: orderId }] : []),
          { trackingCode: orderId?.toUpperCase() },
        ],
      });

      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      // BOLA Guard: only the customer who booked, the assigned rider, or admin can send messages
      const isSender = order.senderId.toString() === req.user!.id;
      const isAssignedRider = order.riderId && order.riderId.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';

      if (!isSender && !isAssignedRider && !isAdmin) {
        res.status(403).json({ error: 'Unauthorized to post messages to this order', code: 'FORBIDDEN' });
        return;
      }

      const role = req.user?.role === 'rider' ? 'rider' : 'customer';
      const name = senderName || req.user?.phone || (role === 'rider' ? 'Courier' : 'Customer');

      const messageDoc = {
        senderId: new mongoose.Types.ObjectId(req.user!.id),
        senderRole: role as 'rider' | 'customer',
        senderName: name,
        text: text.trim(),
        createdAt: new Date(),
      };

      order.messages.push(messageDoc as any);
      await order.save();

      const createdMsg = order.messages[order.messages.length - 1];

      // Broadcast to socket rooms (order, tracking, customer, and assigned rider)
      emitChatMessageToOrder(
        order._id.toString(),
        order.trackingCode,
        {
          _id: (createdMsg as any)?._id?.toString(),
          orderId: order._id.toString(),
          trackingCode: order.trackingCode,
          senderRole: (createdMsg as any)?.senderRole || role,
          senderName: (createdMsg as any)?.senderName || name,
          text: (createdMsg as any)?.text || text.trim(),
          createdAt: (createdMsg as any)?.createdAt || new Date(),
        },
        order.senderId.toString(),
        order.riderId ? order.riderId.toString() : undefined
      );

      res.status(201).json({
        message: 'Message delivered',
        chatMessage: createdMsg,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/orders/:orderId/rate-passenger
 * Protected: Assigned rider submits 1-5 star customer rating & optional feedback.
 */
orderRouter.post(
  '/:orderId/rate-passenger',
  requireAuth,
  requireRoles('rider'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId } = req.params;
      const rating = Number(req.body?.rating);
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : undefined;

      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
        return;
      }

      const order = await Order.findOne({
        $or: [
          ...(mongoose.isValidObjectId(orderId) ? [{ _id: orderId }] : []),
          { trackingCode: orderId?.toUpperCase() },
        ],
      });

      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      if (!order.riderId || order.riderId.toString() !== req.user!.id) {
        res.status(403).json({ error: 'Unauthorized to rate passenger for this order', code: 'FORBIDDEN' });
        return;
      }

      order.passengerRating = {
        rating,
        ...(comment ? { comment } : {}),
        ratedByRiderId: new mongoose.Types.ObjectId(req.user!.id),
        ratedAt: new Date(),
      };
      await order.save();

      res.status(200).json({
        message: 'Passenger rating recorded',
        passengerRating: order.passengerRating,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/orders/:orderId/rate-rider
 * Protected: Customer (sender) or Admin submits 1-5 star rider rating & optional comment,
 * updating Order.riderRating and recomputing RiderProfile.rating.
 */
orderRouter.post(
  '/:orderId/rate-rider',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId } = req.params;
      const rating = Number(req.body?.rating);
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 500) : undefined;

      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
        return;
      }

      const order = await findOrderByIdOrCode(orderId || '');
      if (!order) {
        res.status(404).json({ error: 'Order not found', code: 'ORDER_NOT_FOUND' });
        return;
      }

      const isSender = order.senderId.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';
      if (!isSender && !isAdmin) {
        res.status(403).json({ error: 'Unauthorized to rate courier for this order', code: 'FORBIDDEN' });
        return;
      }

      if (!order.riderId) {
        res.status(400).json({ error: 'Order does not have an assigned courier to rate', code: 'NO_RIDER_ASSIGNED' });
        return;
      }

      if (order.status !== 'delivered') {
        res.status(400).json({
          error: 'Order must be delivered before rating the courier',
          code: 'ORDER_NOT_DELIVERED',
        });
        return;
      }

      order.riderRating = {
        rating,
        ...(comment ? { comment } : {}),
        ratedByCustomerId: new mongoose.Types.ObjectId(req.user!.id),
        ratedAt: new Date(),
      };
      await order.save();

      const ratedOrders = await Order.find({
        riderId: order.riderId,
        'riderRating.rating': { $gte: 1 },
      })
        .select('riderRating.rating')
        .lean();

      let updatedRiderRating = rating;
      if (ratedOrders.length > 0) {
        const sum = ratedOrders.reduce(
          (acc: number, doc: any) => acc + Number(doc.riderRating?.rating || 0),
          0
        );
        updatedRiderRating = Math.round((sum / ratedOrders.length) * 100) / 100;
      }

      await RiderProfile.findOneAndUpdate(
        { userId: order.riderId },
        { $set: { rating: updatedRiderRating } }
      );

      res.status(200).json({
        message: 'Rider rating recorded',
        riderRating: order.riderRating,
        updatedRiderRating,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/orders/:orderId/disputes
 * Protected: Opens a trip support / billing dispute ticket attached to an order.
 */
orderRouter.post(
  '/:orderId/disputes',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId } = req.params;
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
      const details = typeof req.body?.details === 'string' ? req.body.details.trim() : undefined;

      if (!topic) {
        res.status(400).json({ error: 'Support topic is required' });
        return;
      }

      const order = await Order.findOne({
        $or: [
          ...(mongoose.isValidObjectId(orderId) ? [{ _id: orderId }] : []),
          { trackingCode: orderId?.toUpperCase() },
        ],
      });

      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      const isSender = order.senderId.toString() === req.user!.id;
      const isAssignedRider = order.riderId && order.riderId.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';
      if (!isSender && !isAssignedRider && !isAdmin) {
        res.status(403).json({ error: 'Unauthorized to open dispute for this order', code: 'FORBIDDEN' });
        return;
      }

      const ticketId = `DIS-${Date.now().toString().slice(-6)}`;
      order.disputes.push({
        riderId: new mongoose.Types.ObjectId(req.user!.id),
        topic,
        ...(details ? { details } : {}),
        status: 'open',
        createdAt: new Date(),
      });
      await order.save();

      res.status(201).json({
        message: `Support ticket opened for "${topic}"`,
        ticketId,
        topic,
        status: 'open',
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/orders/:orderId
 * Protected: Customer (sender), assigned rider, or admin retrieves full order state including paymentStatus.
 */
orderRouter.get(
  '/:orderId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await findOrderByIdOrCode(req.params.orderId || '');
      if (!order) {
        res.status(404).json({ error: 'Order not found', code: 'ORDER_NOT_FOUND' });
        return;
      }

      const isSender = order.senderId.toString() === req.user!.id;
      const isAssignedRider = order.riderId && order.riderId.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';
      if (!isSender && !isAssignedRider && !isAdmin) {
        res.status(403).json({ error: 'Unauthorized to view this order', code: 'FORBIDDEN' });
        return;
      }

      let assignedRider:
        | { fullName: string; phone: string; vehicleType: any; plateNumber: string; rating: number }
        | undefined;
      if (order.riderId) {
        const [riderUser, riderProfile] = await Promise.all([
          User.findById(order.riderId).lean(),
          RiderProfile.findOne({ userId: order.riderId }).lean(),
        ]);
        if (riderUser) {
          assignedRider = {
            fullName: riderUser.fullName,
            phone: riderUser.phone,
            vehicleType: riderProfile?.vehicleType || order.vehicleType,
            plateNumber: riderProfile?.plateNumber || 'LAG-RIDER',
            rating: riderProfile?.rating || 4.9,
          };
        }
      }

      res.status(200).json({
        order: {
          _id: order._id,
          trackingCode: order.trackingCode,
          status: order.status,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          totalFareKobo: order.totalFareKobo,
          estimatedDistanceKm: order.estimatedDistanceKm,
          assignedRider,
          pickup: {
            address: order.pickup.address,
            landmark: order.pickup.landmark,
            location: fromGeoJsonPoint(order.pickup.location as any),
            contactName: order.pickup.contactName,
            contactPhone: order.pickup.contactPhone,
            ...(isSender || isAdmin ? { pickupPin: order.pickup.pickupPin } : {}),
          },
          stops: order.stops.map((s: any) => ({
            _id: s._id,
            sequenceNumber: s.sequenceNumber,
            recipientName: s.recipientName,
            recipientPhone: s.recipientPhone,
            dropoffAddress: s.dropoffAddress,
            dropoffLandmark: s.dropoffLandmark,
            dropoffLocation: fromGeoJsonPoint(s.dropoffLocation as any),
            packageDescription: s.packageDescription,
            status: s.status,
            proofOfDeliveryPhotoUrl: s.proofOfDeliveryPhotoUrl,
            ...(isSender || isAdmin ? { deliveryPin: s.deliveryPin } : {}),
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/orders/:orderId/pay/initialize
 * Protected: Initializes Paystack card/bank transfer checkout session for an unpaid order.
 */
orderRouter.post(
  '/:orderId/pay/initialize',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await findOrderByIdOrCode(req.params.orderId || '');
      if (!order) {
        res.status(404).json({ error: 'Order not found', code: 'ORDER_NOT_FOUND' });
        return;
      }

      const isSender = order.senderId.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';
      if (!isSender && !isAdmin) {
        res.status(403).json({ error: 'Unauthorized to pay for this order', code: 'FORBIDDEN' });
        return;
      }

      if (order.paymentStatus === 'paid') {
        res.status(409).json({
          error: 'Order is already paid',
          code: 'ORDER_ALREADY_PAID',
          orderId: order._id,
          trackingCode: order.trackingCode,
        });
        return;
      }

      const channel = req.body?.channel === 'bank_transfer' ? 'bank_transfer' : 'card';
      const callbackUrl =
        typeof req.body?.callbackUrl === 'string' && req.body.callbackUrl.startsWith('http')
          ? req.body.callbackUrl
          : undefined;

      const [user, wallet] = await Promise.all([
        User.findById(order.senderId),
        getWalletService().getOrCreateWallet(order.senderId),
      ]);

      const paystack = getPaystackProvider();
      const reference = `PSK-ORD-${Date.now()}-${crypto.randomInt(1000, 9999)}`;
      const session = await paystack.initializeTransaction({
        email: user?.email || `${(user?.phone || req.user!.phone).replace('+', '')}@logistics.ng`,
        amountKobo: order.totalFareKobo,
        reference,
        metadata: {
          type: 'order_payment',
          orderId: order._id.toString(),
          trackingCode: order.trackingCode,
          userId: order.senderId.toString(),
          channel,
        },
        callbackUrl,
      });

      res.status(200).json({
        orderId: order._id,
        trackingCode: order.trackingCode,
        reference: session.reference,
        authorizationUrl: session.authorizationUrl,
        amountKobo: order.totalFareKobo,
        channel,
        dedicatedAccount: wallet.paystackDedicatedAccountNumber
          ? {
              accountNumber: wallet.paystackDedicatedAccountNumber,
              bankName: wallet.paystackBankName || 'Wema Bank / Titan-Paystack',
            }
          : undefined,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/orders/:orderId/pay/verify
 * Protected: Verifies Paystack payment reference server-side, locks order escrow, and starts rider dispatch.
 */
orderRouter.post(
  '/:orderId/pay/verify',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';
      if (!reference) {
        res.status(400).json({ error: 'Payment reference is required', code: 'MISSING_REFERENCE' });
        return;
      }

      const order = await findOrderByIdOrCode(req.params.orderId || '');
      if (!order) {
        res.status(404).json({ error: 'Order not found', code: 'ORDER_NOT_FOUND' });
        return;
      }

      const isSender = order.senderId.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';
      if (!isSender && !isAdmin) {
        res.status(403).json({ error: 'Unauthorized to verify payment for this order', code: 'FORBIDDEN' });
        return;
      }

      if (order.paymentStatus === 'paid' && order.status !== 'pending') {
        res.status(200).json({
          verified: true,
          alreadyPaid: true,
          order,
        });
        return;
      }

      const paystack = getPaystackProvider();
      const verification = await paystack.verifyTransaction(reference);
      if (!verification.verified) {
        res.status(402).json({
          error: 'Payment transaction is not yet verified by Paystack',
          code: 'PAYMENT_NOT_VERIFIED',
        });
        return;
      }

      if (
        typeof verification.amountKobo === 'number' &&
        verification.amountKobo < order.totalFareKobo
      ) {
        res.status(400).json({
          error: 'Verified payment amount is less than order fare',
          code: 'UNDERPAID_TRANSACTION',
        });
        return;
      }

      if (
        verification.metadata?.orderId &&
        String(verification.metadata.orderId) !== order._id.toString()
      ) {
        res.status(400).json({
          error: 'Payment reference does not belong to this order',
          code: 'ORDER_REFERENCE_MISMATCH',
        });
        return;
      }

      const walletService = getWalletService();
      const settledAmount = verification.amountKobo ?? order.totalFareKobo;
      await walletService.creditWalletIdempotent({
        userId: order.senderId,
        amountKobo: settledAmount,
        reference: verification.reference,
        orderId: order._id,
      });

      const escrowResult = await walletService.lockOrderEscrowFromWallet({
        userId: order.senderId,
        orderId: order._id,
        paymentMethod: 'card_bank',
      });

      const isFutureSchedule =
        Boolean(escrowResult.order.scheduledFor) &&
        new Date(escrowResult.order.scheduledFor as any).getTime() - Date.now() > 15 * 60 * 1000;
      if (isFutureSchedule) {
        emitScheduledOrdersUpdated({
          orderId: escrowResult.order._id.toString(),
          trackingCode: escrowResult.order.trackingCode,
          action: 'created',
          scheduledFor: escrowResult.order.scheduledFor
            ? new Date(escrowResult.order.scheduledFor as any).toISOString()
            : null,
        });
      } else {
        dispatchService.dispatchOrderToNearestRiders(order._id.toString()).catch(() => {});
      }
      try {
        emitOrderStatusToCustomer(order.senderId.toString(), {
          orderId: escrowResult.order._id.toString(),
          trackingCode: escrowResult.order.trackingCode,
          status: escrowResult.order.status,
          paymentStatus: escrowResult.order.paymentStatus,
        });
      } catch {
        // Non-fatal if socket gateway is inactive in unit test
      }

      res.status(200).json({
        verified: true,
        order: escrowResult.order,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/orders/:orderId/cancel
 * Protected: Sender (before in_transit), assigned rider (with reason), or admin cancels an order,
 * atomically refunds wallet escrow if paid, releases rider availability, and emits order:status_update.
 */
orderRouter.post(
  '/:orderId/cancel',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await dispatchService.cancelOrder({
        orderIdOrCode: req.params.orderId || '',
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      });

      res.status(200).json({
        ok: true,
        alreadyCancelled: Boolean(result.alreadyCancelled),
        order: result.order,
      });
    } catch (error) {
      if (error instanceof DispatchError) {
        res.status(error.statusCode).json({
          error: error.message,
          code: error.code,
        });
        return;
      }
      next(error);
    }
  }
);


