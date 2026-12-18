import http from 'http';
import { Server, Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import mongoose from 'mongoose';
import {
  SOCKET_EVENTS,
  TrackingUpdate,
  JobNewOffer,
  RiderLocationPingSchema,
  TrackSubscribePayloadSchema,
  DispatchOfferRespondSchema,
  ChatMessagePayloadSchema,
  RiderEmergencySosPayloadSchema,
  RiderIncidentReportPayloadSchema,
  getRiderRoom,
  getCustomerRoom,
  getVendorRoom,
  getTrackingRoom,
  getAdminFleetRoom,
  getOrderRoom,
  getEmergencySosRoom,
  fromGeoJsonPoint,
  UserRole,
} from '@logistics/shared-types';
import { DEFAULT_REDIS_URL, getRedisClient } from '../config/redis';
import { authService, AccessTokenPayload } from '../services/auth.service';
import { Order, RiderProfile } from '../models';
import { telemetryService } from '../services/telemetry.service';
import { dispatchService } from '../services/dispatch.service';

export interface AuthenticatedSocketData {
  user: {
    id: string;
    role: UserRole;
    phone: string;
    isVerified: boolean;
  } | null;
  isGuest: boolean;
}

let ioInstance: Server | null = null;
let pubClientInstance: Redis | null = null;
let subClientInstance: Redis | null = null;

/**
 * Initializes the Socket.io Gateway with Redis Pub/Sub adapter and dual-mode handshake auth.
 */
export function initSocketGateway(httpServer: http.Server): Server {
  const io = new Server(httpServer, {
    // Nigerian 3G/4G mobile network resilience settings
    pingInterval: 10000, // 10s heartbeat
    pingTimeout: 5000,   // 5s timeout to detect dropped bike connections quickly
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  // Attach Redis Pub/Sub adapter for horizontal clustering
  pubClientInstance = new Redis(DEFAULT_REDIS_URL, { maxRetriesPerRequest: 3 });
  subClientInstance = pubClientInstance.duplicate();
  io.adapter(createAdapter(pubClientInstance, subClientInstance));

  // Dual-mode handshake authentication middleware
  io.use((socket: Socket<any, any, any, AuthenticatedSocketData>, next) => {
    const rawAuth = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
    const token = typeof rawAuth === 'string'
      ? rawAuth.startsWith('Bearer ')
        ? rawAuth.slice(7).trim()
        : rawAuth.trim()
      : null;

    if (!token) {
      // Allow unauthenticated guest connections for zero-install recipient tracking
      socket.data.isGuest = true;
      socket.data.user = null;
      return next();
    }

    try {
      const payload: AccessTokenPayload = authService.verifyAccessToken(token);
      socket.data.isGuest = false;
      socket.data.user = {
        id: payload.sub,
        role: payload.role,
        phone: payload.phone,
        isVerified: payload.isVerified,
      };
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED_SOCKET_TOKEN'));
    }
  });

  // Connection & Room Management
  io.on('connection', (socket: Socket<any, any, any, AuthenticatedSocketData>) => {
    const { user, isGuest } = socket.data;

    // Auto-join isolated private rooms synchronously, then hydrate active order rooms asynchronously
    // so socket.on(...) handlers are registered in the current synchronous tick (no race on 'connect').
    if (!isGuest && user) {
      if (user.role === 'rider') {
        socket.join(getRiderRoom(user.id));
        void Order.find({
          riderId: user.id,
          status: { $nin: ['delivered', 'cancelled'] },
        })
          .select('_id')
          .lean()
          .then((activeRiderOrders) => {
            for (const o of activeRiderOrders) {
              socket.join(getOrderRoom(o._id.toString()));
            }
          })
          .catch(() => {});
      } else if (user.role === 'customer') {
        socket.join(getCustomerRoom(user.id));
        void Order.find({
          senderId: user.id,
          status: { $nin: ['delivered', 'cancelled'] },
        })
          .select('_id')
          .lean()
          .then((activeCustomerOrders) => {
            for (const o of activeCustomerOrders) {
              socket.join(getOrderRoom(o._id.toString()));
            }
          })
          .catch(() => {});
      } else if (user.role === 'vendor') {
        socket.join(getVendorRoom(user.id));
        void Order.find({
          senderId: user.id,
          status: { $nin: ['delivered', 'cancelled'] },
        })
          .select('trackingCode')
          .lean()
          .then((activeVendorOrders) => {
            for (const o of activeVendorOrders) {
              if (o.trackingCode) {
                socket.join(getTrackingRoom(String(o.trackingCode).toUpperCase()));
              }
            }
          })
          .catch(() => {});
      } else if (user.role === 'admin' || user.role === 'fleet_owner') {
        socket.join(getAdminFleetRoom());
      }
    }

    // EVENT: track:subscribe (Public or Authenticated)
    socket.on(
      SOCKET_EVENTS.TRACK_SUBSCRIBE,
      async (rawPayload: unknown, callback?: (res: { ok: boolean; room?: string; error?: string; code?: string }) => void) => {
        try {
          const parsed = TrackSubscribePayloadSchema.safeParse(rawPayload);
          if (!parsed.success) {
            callback?.({
              ok: false,
              code: 'INVALID_PAYLOAD',
              error: 'Invalid tracking code format',
            });
            return;
          }

          const trackingCode = parsed.data.trackingCode.toUpperCase();
          const order = await Order.findOne({ trackingCode }).lean();
          if (!order) {
            callback?.({
              ok: false,
              code: 'ORDER_NOT_FOUND',
              error: 'Order with provided tracking code not found',
            });
            return;
          }

          const room = getTrackingRoom(trackingCode);
          socket.join(room);

          callback?.({ ok: true, room });

          let liveTelemetry = null;
          if (order.riderId) {
            liveTelemetry = await telemetryService.getRiderLiveTelemetry(order.riderId.toString());
            if (!liveTelemetry) {
              const riderProf = await RiderProfile.findOne({ userId: order.riderId })
                .select('lastLocation lastSeenAt')
                .lean();
              if (riderProf?.lastLocation?.coordinates?.length === 2) {
                const coords = fromGeoJsonPoint(riderProf.lastLocation as any);
                liveTelemetry = {
                  lat: coords.lat,
                  lng: coords.lng,
                  bearing: 0,
                  speed: 0,
                  accuracy: 15,
                  updatedAt: riderProf.lastSeenAt
                    ? new Date(riderProf.lastSeenAt).getTime()
                    : Date.now(),
                };
              }
            }
          }

          // Send immediate initial status + live telemetry snapshot to the subscriber
          socket.emit(SOCKET_EVENTS.TRACK_SNAPSHOT, {
            trackingCode: order.trackingCode,
            status: order.status,
            vehicleType: order.vehicleType,
            estimatedDistanceKm: order.estimatedDistanceKm,
            totalFareKobo: order.totalFareKobo,
            pickup: {
              address: order.pickup.address,
              landmark: order.pickup.landmark,
              location: fromGeoJsonPoint(order.pickup.location as any),
            },
            stops: order.stops.map((s: any) => ({
              sequenceNumber: s.sequenceNumber,
              recipientName: s.recipientName,
              dropoffAddress: s.dropoffAddress,
              dropoffLandmark: s.dropoffLandmark,
              dropoffLocation: fromGeoJsonPoint(s.dropoffLocation as any),
              status: s.status,
            })),
            encodedRoutePolyline: order.encodedRoutePolyline,
            telemetry: liveTelemetry,
          });
        } catch (error: any) {
          callback?.({
            ok: false,
            code: 'INTERNAL_ERROR',
            error: error?.message || 'Failed to subscribe to tracking room',
          });
        }
      }
    );

    // EVENT: track:unsubscribe
    socket.on(
      SOCKET_EVENTS.TRACK_UNSUBSCRIBE,
      (rawPayload: unknown, callback?: (res: { ok: boolean }) => void) => {
        if (typeof rawPayload === 'object' && rawPayload && 'trackingCode' in rawPayload) {
          const code = String((rawPayload as any).trackingCode).toUpperCase();
          socket.leave(getTrackingRoom(code));
        }
        callback?.({ ok: true });
      }
    );

    // EVENT: room:join_private (Security Guard: Prevents cross-tenant room sniffing)
    socket.on(
      SOCKET_EVENTS.ROOM_JOIN_PRIVATE,
      async (rawPayload: { room?: string }, callback?: (res: { ok: boolean; code?: string; error?: string }) => void) => {
        const targetRoom = rawPayload?.room;
        if (!targetRoom || isGuest || !user) {
          callback?.({ ok: false, code: 'FORBIDDEN_ROOM_ACCESS', error: 'Unauthenticated clients cannot join private rooms' });
          return;
        }

        // Only allow a user to join their own room, authorized order room, or admins to join admin room
        const allowedRider = user.role === 'rider' && targetRoom === getRiderRoom(user.id);
        const allowedCustomer = user.role === 'customer' && targetRoom === getCustomerRoom(user.id);
        const allowedVendor = user.role === 'vendor' && targetRoom === getVendorRoom(user.id);
        const allowedAdmin = (user.role === 'admin' || user.role === 'fleet_owner') && targetRoom === getAdminFleetRoom();

        let allowedOrderRoom = false;
        if (targetRoom.startsWith('order:')) {
          const orderId = targetRoom.slice('order:'.length).trim();
          if (mongoose.isValidObjectId(orderId)) {
            const ord = await Order.findById(orderId).select('senderId riderId').lean();
            if (
              ord &&
              (ord.senderId.toString() === user.id ||
                (ord.riderId && ord.riderId.toString() === user.id) ||
                user.role === 'admin')
            ) {
              allowedOrderRoom = true;
            }
          }
        }

        if (allowedRider || allowedCustomer || allowedVendor || allowedAdmin || allowedOrderRoom) {
          socket.join(targetRoom);
          callback?.({ ok: true });
        } else {
          callback?.({ ok: false, code: 'FORBIDDEN_ROOM_ACCESS', error: 'Unauthorized to join private room' });
        }
      }
    );

    // EVENT: rider:location_ping (High-Frequency 5s Telemetry Ingestion)
    socket.on(
      SOCKET_EVENTS.RIDER_LOCATION_PING,
      async (
        rawPayload: unknown,
        callback?: (res: { ok: boolean; result?: any; error?: string; code?: string }) => void
      ) => {
        if (isGuest || !user || user.role !== 'rider') {
          callback?.({
            ok: false,
            code: 'FORBIDDEN_ROLE',
            error: 'Only authenticated riders can transmit location pings',
          });
          return;
        }

        const parsed = RiderLocationPingSchema.safeParse(rawPayload);
        if (!parsed.success) {
          callback?.({
            ok: false,
            code: 'INVALID_PAYLOAD',
            error: 'Invalid rider location ping payload',
          });
          return;
        }

        try {
          const result = await telemetryService.ingestRiderPing(user.id, parsed.data);
          callback?.({ ok: true, result });
        } catch (error: any) {
          callback?.({
            ok: false,
            code: 'INGEST_ERROR',
            error: error?.message || 'Failed to ingest telemetry ping',
          });
        }
      }
    );

    // EVENT: job:respond_offer (Rider accepts or declines offer over WebSocket)
    socket.on(
      SOCKET_EVENTS.JOB_RESPOND_OFFER,
      async (
        rawPayload: unknown,
        callback?: (res: { ok: boolean; action?: string; order?: any; error?: string; code?: string }) => void
      ) => {
        if (isGuest || !user || user.role !== 'rider') {
          callback?.({
            ok: false,
            code: 'FORBIDDEN_ROLE',
            error: 'Only authenticated riders can respond to job offers',
          });
          return;
        }

        const parsed = DispatchOfferRespondSchema.safeParse(rawPayload);
        if (!parsed.success) {
          callback?.({
            ok: false,
            code: 'INVALID_PAYLOAD',
            error: 'Invalid dispatch offer response payload',
          });
          return;
        }

        try {
          if (parsed.data.action === 'accept') {
            const sanitizedOrder = await dispatchService.acceptOrderOffer(user.id, parsed.data.orderId);
            callback?.({ ok: true, action: 'accept', order: sanitizedOrder });
          } else {
            const result = await dispatchService.declineOrderOffer(user.id, parsed.data.orderId);
            callback?.({ action: 'decline', ...result });
          }
        } catch (error: any) {
          callback?.({
            ok: false,
            code: error.code || 'DISPATCH_ERROR',
            error: error.message || 'Failed to process offer response',
          });
        }
      }
    );

    // EVENT: chat:send_message (Authenticated & BOLA-guarded Customer/Rider live message)
    socket.on(
      SOCKET_EVENTS.CHAT_SEND_MESSAGE,
      async (
        rawPayload: unknown,
        callback?: (res: { ok: boolean; message?: any; code?: string; error?: string }) => void
      ) => {
        if (isGuest || !user) {
          callback?.({ ok: false, code: 'UNAUTHORIZED', error: 'Authentication required to send chat messages' });
          return;
        }

        const parsed = ChatMessagePayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          callback?.({ ok: false, code: 'INVALID_PAYLOAD', error: 'Invalid chat message payload' });
          return;
        }

        try {
          const { orderId, senderName, text } = parsed.data;
          const order = await Order.findById(orderId);
          if (!order) {
            callback?.({ ok: false, code: 'ORDER_NOT_FOUND', error: 'Order not found' });
            return;
          }

          const isSender = order.senderId.toString() === user.id;
          const isAssignedRider = Boolean(order.riderId && order.riderId.toString() === user.id);
          const isAdmin = user.role === 'admin';
          if (!isSender && !isAssignedRider && !isAdmin) {
            callback?.({ ok: false, code: 'FORBIDDEN', error: 'Unauthorized to send chat messages for this order' });
            return;
          }

          const resolvedRole = isAssignedRider || user.role === 'rider' ? 'rider' : 'customer';
          const msg = {
            senderId: new mongoose.Types.ObjectId(user.id),
            senderRole: resolvedRole,
            senderName,
            text,
            createdAt: new Date(),
          };

          order.messages.push(msg as any);
          await order.save();

          const created = order.messages[order.messages.length - 1] as any;
          const broadcastPayload = {
            _id: created?._id?.toString(),
            orderId: order._id.toString(),
            trackingCode: order.trackingCode,
            senderRole: resolvedRole,
            senderName,
            text,
            createdAt: msg.createdAt,
          };

          io.to(getOrderRoom(order._id.toString())).emit(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, broadcastPayload);
          io.to(getTrackingRoom(order.trackingCode)).emit(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, broadcastPayload);
          io.to(getCustomerRoom(order.senderId.toString())).emit(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, broadcastPayload);
          if (order.riderId) {
            io.to(getRiderRoom(order.riderId.toString())).emit(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, broadcastPayload);
          }

          callback?.({ ok: true, message: broadcastPayload });
        } catch (error: any) {
          callback?.({ ok: false, error: error?.message || 'Failed to send message' });
        }
      }
    );

    // EVENT: rider:emergency_sos (High-priority SOS trigger)
    socket.on(
      SOCKET_EVENTS.RIDER_EMERGENCY_SOS,
      async (
        rawPayload: unknown,
        callback?: (res: { ok: boolean; sosTicket?: string; error?: string }) => void
      ) => {
        const parsed = RiderEmergencySosPayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          callback?.({ ok: false, error: 'Invalid SOS payload' });
          return;
        }

        try {
          const riderId = user?.id || 'unknown';
          const sosTicket = `SOS-${Date.now().toString().slice(-6)}`;
          const redis = getRedisClient();

          await redis.set(
            `rider:emergency:${riderId}`,
            JSON.stringify({ ...parsed.data, riderId, sosTicket, timestamp: Date.now() }),
            'EX',
            86400
          );

          const alertPayload = {
            sosTicket,
            riderId,
            riderPhone: user?.phone,
            ...parsed.data,
          };

          io.to(getEmergencySosRoom()).emit(SOCKET_EVENTS.RIDER_EMERGENCY_SOS, alertPayload);
          io.to(getAdminFleetRoom()).emit(SOCKET_EVENTS.RIDER_EMERGENCY_SOS, alertPayload);

          callback?.({ ok: true, sosTicket });
        } catch (error: any) {
          callback?.({ ok: false, error: error?.message || 'Failed to log SOS alert' });
        }
      }
    );

    // EVENT: rider:incident_report (Real-time traffic / weather / breakdown incident log)
    socket.on(
      SOCKET_EVENTS.RIDER_INCIDENT_REPORT,
      async (
        rawPayload: unknown,
        callback?: (res: { ok: boolean; incidentId?: string; error?: string }) => void
      ) => {
        if (isGuest || !user || user.role !== 'rider') {
          callback?.({ ok: false, error: 'Only authenticated riders can report road incidents' });
          return;
        }

        const parsed = RiderIncidentReportPayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          callback?.({ ok: false, error: 'Invalid incident report payload' });
          return;
        }

        try {
          const incidentId = `INC-${Date.now().toString().slice(-6)}`;
          const incidentDoc = {
            riderId: new mongoose.Types.ObjectId(user.id),
            incidentType: parsed.data.incidentType,
            description: parsed.data.description,
            loggedAt: new Date(),
          };

          if (parsed.data.orderId && mongoose.isValidObjectId(parsed.data.orderId)) {
            await Order.findByIdAndUpdate(parsed.data.orderId, {
              $push: { incidents: incidentDoc },
            });
          }

          io.to(getAdminFleetRoom()).emit(SOCKET_EVENTS.RIDER_INCIDENT_REPORT, {
            incidentId,
            riderId: user.id,
            incidentType: parsed.data.incidentType,
            description: parsed.data.description,
            lat: parsed.data.lat,
            lng: parsed.data.lng,
            orderId: parsed.data.orderId,
            loggedAt: incidentDoc.loggedAt.toISOString(),
          });
          callback?.({ ok: true, incidentId });
        } catch (error: any) {
          callback?.({ ok: false, error: error?.message || 'Failed to submit incident report' });
        }
      }
    );

    socket.on('disconnect', () => {
      // Auto cleans up socket rooms
    });
  });

  ioInstance = io;
  return io;
}

/**
 * Retrieves the active Socket.io server instance.
 */
export function getIO(): Server {
  if (!ioInstance) {
    throw new Error('Socket.io gateway has not been initialized. Call initSocketGateway(httpServer) first.');
  }
  return ioInstance;
}

/**
 * Broadcasts sub-second GPS coordinate telemetry to subscribers of a tracking code.
 */
export function emitToTrackingRoom(trackingCode: string, payload: TrackingUpdate): void {
  const io = getIO();
  io.to(getTrackingRoom(trackingCode)).emit(SOCKET_EVENTS.TRACKING_UPDATE, payload);
}

/**
 * Broadcasts events to the admin / fleet owner room for God's Eye live fleet map.
 */
export function emitToAdminFleet(event: string, payload: unknown): void {
  const io = getIO();
  io.to(getAdminFleetRoom()).emit(event, payload);
}

/**
 * Dispatches a new job offer with a 30s countdown to an individual idle rider.
 */
export function emitJobOfferToRider(riderUserId: string, payload: JobNewOffer): void {
  const io = getIO();
  io.to(getRiderRoom(riderUserId)).emit(SOCKET_EVENTS.JOB_NEW_OFFER, payload);
}

/**
 * Dispatches order lifecycle status changes to the customer and vendor rooms.
 */
export function emitOrderStatusToCustomer(customerUserId: string, payload: unknown): void {
  const io = getIO();
  io.to(getCustomerRoom(customerUserId)).emit(SOCKET_EVENTS.ORDER_STATUS_UPDATE, payload);
  io.to(getVendorRoom(customerUserId)).emit(SOCKET_EVENTS.ORDER_STATUS_UPDATE, payload);
  const trackingCode =
    payload && typeof payload === 'object' && 'trackingCode' in payload
      ? String((payload as { trackingCode?: unknown }).trackingCode || '').toUpperCase()
      : '';
  if (trackingCode) {
    io.to(getTrackingRoom(trackingCode)).emit(SOCKET_EVENTS.ORDER_STATUS_UPDATE, payload);
  }
}

/**
 * Broadcasts events directly to a merchant/vendor's private dashboard room (`vendor:<id>`).
 */
export function emitToVendorRoom(vendorUserId: string, event: string, payload: unknown): void {
  const io = getIO();
  io.to(getVendorRoom(vendorUserId)).emit(event, payload);
}

/**
 * Dispatches order lifecycle status changes (such as cancellation) to the assigned rider.
 */
export function emitOrderStatusToRider(riderUserId: string, payload: unknown): void {
  const io = getIO();
  io.to(getRiderRoom(riderUserId)).emit(SOCKET_EVENTS.ORDER_STATUS_UPDATE, payload);
}

/**
 * Notifies a rider app instance when Admin forces them offline or suspends their account.
 */
export function emitRiderStatusUpdate(riderUserId: string, payload: unknown): void {
  try {
    const io = getIO();
    io.to(getRiderRoom(riderUserId)).emit('rider:status_updated', payload);
  } catch {
    // Non-fatal if gateway not active
  }
}

/**
 * Notifies a rider app instance when Admin sets or clears a debt lock.
 */
export function emitRiderDebtLockUpdate(riderUserId: string, payload: unknown): void {
  try {
    const io = getIO();
    io.to(getRiderRoom(riderUserId)).emit('rider:debt_lock_updated', payload);
  } catch {
    // Non-fatal if gateway not active
  }
}

/**
 * Broadcasts scheduled delivery pool updates to all connected Rider App instances.
 */
export function emitScheduledOrdersUpdated(payload: {
  orderId: string;
  trackingCode: string;
  action: 'created' | 'claimed' | 'cancelled';
  scheduledFor?: string | null;
}): void {
  try {
    const io = getIO();
    io.emit('scheduled_orders:updated', payload);
  } catch {
    // Non-fatal if gateway not active
  }
}

/**
 * Broadcasts in-app chat message to order, tracking, customer, and assigned rider rooms.
 */
export function emitChatMessageToOrder(
  orderId: string,
  trackingCode: string,
  payload: unknown,
  customerUserId?: string,
  riderUserId?: string
): void {
  try {
    const io = getIO();
    io.to(getOrderRoom(orderId)).emit(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, payload);
    io.to(getTrackingRoom(trackingCode)).emit(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, payload);
    if (customerUserId) {
      io.to(getCustomerRoom(customerUserId)).emit(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, payload);
    }
    if (riderUserId) {
      io.to(getRiderRoom(riderUserId)).emit(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, payload);
    }
  } catch {
    // Non-fatal if gateway not active
  }
}

/**
 * Broadcasts emergency SOS alerts to dispatch ops room.
 */
export function emitEmergencySosAlert(payload: unknown): void {
  try {
    const io = getIO();
    io.to(getEmergencySosRoom()).emit(SOCKET_EVENTS.RIDER_EMERGENCY_SOS, payload);
    io.to(getAdminFleetRoom()).emit(SOCKET_EVENTS.RIDER_EMERGENCY_SOS, payload);
  } catch {
    // Non-fatal if gateway not active
  }
}

/**
 * Cleanly shuts down the socket gateway and closes Redis pub/sub connections (for testing and teardown).
 */
export async function closeSocketGateway(): Promise<void> {
  if (ioInstance) {
    await new Promise<void>((resolve) => {
      ioInstance!.close(() => resolve());
    });
    ioInstance = null;
  }

  if (pubClientInstance) {
    await pubClientInstance.quit();
    pubClientInstance = null;
  }

  if (subClientInstance) {
    await subClientInstance.quit();
    subClientInstance = null;
  }
}

