import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import http from 'http';
import { AddressInfo } from 'net';
import request from 'supertest';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { SOCKET_EVENTS, toGeoJsonPoint } from '@logistics/shared-types';

const redisHashStore = new Map<string, Record<string, string>>();
const redisKvStore = new Map<string, string>();

const mockRedisClient = {
  set: vi.fn(async (k: string, v: any) => {
    redisKvStore.set(k, String(v));
    return 'OK';
  }),
  get: vi.fn(async (k: string) => redisKvStore.get(k) || null),
  del: vi.fn(async (...keys: string[]) => {
    keys.forEach((k) => {
      redisKvStore.delete(k);
      redisHashStore.delete(k);
    });
    return keys.length;
  }),
  ttl: vi.fn(async () => 60),
  hset: vi.fn(async () => 1),
  hgetall: vi.fn(async () => ({})),
  hget: vi.fn(async () => null),
  expire: vi.fn(async () => 1),
  geoadd: vi.fn(async () => 1),
  zrem: vi.fn(async () => 1),
  rpush: vi.fn(async () => 1),
  lrange: vi.fn(async () => []),
  duplicate: vi.fn(() => mockRedisClient),
  quit: vi.fn(async () => 'OK'),
  status: 'ready',
};

vi.mock('../config/redis', () => ({
  DEFAULT_REDIS_URL: 'redis://127.0.0.1:6379',
  getRedisClient: () => mockRedisClient,
  closeRedis: vi.fn().mockResolvedValue(undefined),
  checkRedisHealth: vi.fn().mockResolvedValue({ status: 'ok' }),
}));

vi.mock('ioredis', () => ({
  default: vi.fn(() => mockRedisClient),
}));

vi.mock('@socket.io/redis-adapter', async () => {
  const { Adapter } = await import('socket.io-adapter');
  return {
    createAdapter: vi.fn(() => Adapter),
  };
});

import { connectMongo, disconnectMongo } from '../config/db';
import { createApp } from '../app';
import { initSocketGateway, closeSocketGateway } from '../socket/socket.gateway';
import { Order, RiderProfile, User, WalletTransaction } from '../models';
import { authService } from '../services/auth.service';

const app = createApp();

describe('Stage R7: Socket Chat Auth/BOLA, Rider Rating, Disputes & Notifications API', () => {
  let mongoServer: MongoMemoryReplSet;
  let httpServer: http.Server;
  let port: number;
  let customerId: string;
  let customerToken: string;
  let riderId: string;
  let riderToken: string;
  let outsiderToken: string;
  let activeOrderId: string;
  let deliveredOrderId: string;
  const activeTrackingCode = 'LGS-R7ACTV';
  const deliveredTrackingCode = 'LGS-R7DONE';
  const clients: ClientSocket[] = [];

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();

    const customer = await User.create({
      fullName: 'Adaeze Customer',
      phone: '+2348010001001',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });
    const rider = await User.create({
      fullName: 'Tunde Rider',
      phone: '+2348020002002',
      passwordHash: 'hashed',
      role: 'rider',
      isVerified: true,
    });
    const outsider = await User.create({
      fullName: 'Outsider User',
      phone: '+2348030003003',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });

    customerId = customer._id.toString();
    riderId = rider._id.toString();

    await RiderProfile.create({
      userId: rider._id,
      vehicleType: 'bike',
      plateNumber: 'LAG-700-R7',
      ridersCardNumber: 'RC-700-R7',
      ridersCardDocumentUrl: 'https://cdn.bayniks.ng/kyc/rc-700-r7.jpg',
      kycStatus: 'approved',
      status: 'busy',
      rating: 4.9,
      lastLocation: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
    });

    const activeOrder = await Order.create({
      trackingCode: activeTrackingCode,
      senderId: customer._id,
      riderId: rider._id,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'rider_assigned',
      estimatedDistanceKm: 5.5,
      totalFareKobo: 220000,
      platformCommissionKobo: 33000,
      riderEarningKobo: 187000,
      pickup: {
        address: 'Sabo Yaba Hub',
        landmark: 'Ozone Mall',
        location: toGeoJsonPoint({ lat: 6.5162, lng: 3.3775 }),
        contactName: 'Adaeze Customer',
        contactPhone: '+2348010001001',
        pickupPin: '4829',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Chidi Okafor',
          recipientPhone: '+2348099988877',
          dropoffAddress: 'Victoria Island',
          dropoffLandmark: 'Adeola Odeku',
          dropoffLocation: toGeoJsonPoint({ lat: 6.4281, lng: 3.4219 }),
          packageDescription: 'Electronics Parcel',
          deliveryPin: '9912',
          status: 'pending',
        },
      ],
    });
    activeOrderId = activeOrder._id.toString();

    const priorRatedDeliveredOrder = await Order.create({
      trackingCode: 'LGS-R7PREV',
      senderId: customer._id,
      riderId: rider._id,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'delivered',
      estimatedDistanceKm: 4.0,
      totalFareKobo: 180000,
      platformCommissionKobo: 27000,
      riderEarningKobo: 153000,
      pickup: {
        address: 'Surulere Hub',
        landmark: 'Leisure Mall',
        location: toGeoJsonPoint({ lat: 6.4972, lng: 3.356 }),
        contactName: 'Adaeze Customer',
        contactPhone: '+2348010001001',
        pickupPin: '1122',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Bola',
          recipientPhone: '+2348091112223',
          dropoffAddress: 'Ikoyi',
          dropoffLandmark: 'Falomo',
          dropoffLocation: toGeoJsonPoint({ lat: 6.445, lng: 3.435 }),
          packageDescription: 'Docs',
          deliveryPin: '3344',
          status: 'delivered',
        },
      ],
      riderRating: {
        rating: 5,
        comment: 'Super fast',
        ratedByCustomerId: customer._id,
        ratedAt: new Date(),
      },
    });
    expect(priorRatedDeliveredOrder).toBeTruthy();

    const deliveredOrder = await Order.create({
      trackingCode: deliveredTrackingCode,
      senderId: customer._id,
      riderId: rider._id,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'delivered',
      estimatedDistanceKm: 3.2,
      totalFareKobo: 150000,
      platformCommissionKobo: 22500,
      riderEarningKobo: 127500,
      pickup: {
        address: 'Lekki Phase 1',
        landmark: 'Admiralty Way',
        location: toGeoJsonPoint({ lat: 6.4478, lng: 3.4723 }),
        contactName: 'Adaeze Customer',
        contactPhone: '+2348010001001',
        pickupPin: '2233',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Ngozi',
          recipientPhone: '+2348092223334',
          dropoffAddress: 'Ikoyi Link',
          dropoffLandmark: 'Toll Gate',
          dropoffLocation: toGeoJsonPoint({ lat: 6.455, lng: 3.45 }),
          packageDescription: 'Box',
          deliveryPin: '4455',
          status: 'delivered',
        },
      ],
    });
    deliveredOrderId = deliveredOrder._id.toString();

    await WalletTransaction.create({
      walletUserId: customer._id,
      type: 'credit',
      amountKobo: 500000,
      reference: 'PSK-R7-TEST-CR1',
      status: 'success',
    });

    customerToken = (
      await authService.createTokens({
        id: customerId,
        role: 'customer',
        phone: customer.phone,
        isVerified: true,
      })
    ).accessToken;

    riderToken = (
      await authService.createTokens({
        id: riderId,
        role: 'rider',
        phone: rider.phone,
        isVerified: true,
      })
    ).accessToken;

    outsiderToken = (
      await authService.createTokens({
        id: outsider._id.toString(),
        role: 'customer',
        phone: outsider.phone,
        isVerified: true,
      })
    ).accessToken;

    httpServer = http.createServer(app);
    initSocketGateway(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        port = (httpServer.address() as AddressInfo).port;
        resolve();
      });
    });
  }, 40000);

  afterAll(async () => {
    clients.forEach((c) => {
      if (c.connected) c.disconnect();
    });
    await closeSocketGateway();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await disconnectMongo();
    if (mongoServer) await mongoServer.stop();
  }, 30000);

  const connectClient = async (token?: string): Promise<ClientSocket> => {
    const client = ioClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      ...(token ? { auth: { token } } : {}),
    });
    clients.push(client);
    await new Promise<void>((resolve, reject) => {
      client.on('connect', () => resolve());
      client.on('connect_error', (err) => reject(err));
    });
    return client;
  };

  it('1. rejects unauthenticated socket chat:send_message and blocks BOLA order access', async () => {
    const anonSocket = await connectClient();
    const anonErr = await new Promise<any>((resolve) => {
      anonSocket.emit(
        SOCKET_EVENTS.CHAT_SEND_MESSAGE,
        {
          orderId: activeOrderId,
          senderRole: 'customer',
          senderName: 'Anon',
          text: 'Spoof attempt',
          timestamp: Date.now(),
        },
        resolve
      );
    });
    expect(anonErr.ok).toBe(false);
    expect(anonErr.code).toBe('UNAUTHORIZED');

    const outsiderSocket = await connectClient(outsiderToken);
    const joinErr = await new Promise<any>((resolve) => {
      outsiderSocket.emit(
        SOCKET_EVENTS.ROOM_JOIN_PRIVATE,
        { room: `order:${activeOrderId}` },
        resolve
      );
    });
    expect(joinErr.ok).toBe(false);
    expect(joinErr.code).toBe('FORBIDDEN_ROOM_ACCESS');

    const chatErr = await new Promise<any>((resolve) => {
      outsiderSocket.emit(
        SOCKET_EVENTS.CHAT_SEND_MESSAGE,
        {
          orderId: activeOrderId,
          senderRole: 'customer',
          senderName: 'Outsider',
          text: 'Hijack attempt',
          timestamp: Date.now(),
        },
        resolve
      );
    });
    expect(chatErr.ok).toBe(false);
    expect(chatErr.code).toBe('FORBIDDEN');
  });

  it('2. persists authenticated chat:send_message and broadcasts chat:message_received between customer and rider', async () => {
    const customerSocket = await connectClient(customerToken);
    const riderSocket = await connectClient(riderToken);

    const receivedByRiderPromise = new Promise<any>((resolve) => {
      riderSocket.once(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, resolve);
    });

    const ack = await new Promise<any>((resolve) => {
      customerSocket.emit(
        SOCKET_EVENTS.CHAT_SEND_MESSAGE,
        {
          orderId: activeOrderId,
          senderRole: 'rider', // Server must ignore spoofed role and force 'customer'
          senderName: 'Adaeze Customer',
          text: 'Hello Tunde, I am at the reception desk.',
          timestamp: Date.now(),
        },
        resolve
      );
    });
    expect(ack.ok).toBe(true);

    const receivedMsg = await receivedByRiderPromise;
    expect(receivedMsg.orderId).toBe(activeOrderId);
    expect(receivedMsg.senderRole).toBe('customer');
    expect(receivedMsg.text).toBe('Hello Tunde, I am at the reception desk.');

    const freshOrder = await Order.findById(activeOrderId).lean();
    expect(freshOrder?.messages?.length).toBe(1);
    expect(freshOrder?.messages?.[0]?.senderRole).toBe('customer');
  });

  it('3. rates delivered courier via POST /api/v1/orders/:id/rate-rider and updates RiderProfile.rating average', async () => {
    const forbiddenRes = await request(app)
      .post(`/api/v1/orders/${deliveredOrderId}/rate-rider`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ rating: 1 });
    expect(forbiddenRes.status).toBe(403);

    const undeliveredRes = await request(app)
      .post(`/api/v1/orders/${activeOrderId}/rate-rider`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rating: 5 });
    expect(undeliveredRes.status).toBe(400);
    expect(undeliveredRes.body.code).toBe('ORDER_NOT_DELIVERED');

    const rateRes = await request(app)
      .post(`/api/v1/orders/${deliveredTrackingCode}/rate-rider`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rating: 3, comment: 'Good delivery overall' });

    expect(rateRes.status).toBe(200);
    expect(rateRes.body.riderRating?.rating).toBe(3);
    // Average of prior 5-star and current 3-star = 4.0
    expect(rateRes.body.updatedRiderRating).toBe(4);

    const updatedProfile = await RiderProfile.findOne({ userId: riderId }).lean();
    expect(updatedProfile?.rating).toBe(4);
  });

  it('4. opens order dispute ticket via POST /api/v1/orders/:id/disputes', async () => {
    const res = await request(app)
      .post(`/api/v1/orders/${activeOrderId}/disputes`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ topic: 'Courier delayed', details: 'Waiting 20 mins past ETA at gate.' });

    expect(res.status).toBe(201);
    expect(res.body.ticketId).toMatch(/^DIS-/);
    expect(res.body.status).toBe('open');
  });

  it('5. returns persistent notification feed and saves Web Push subscription to User & Redis', async () => {
    const feedRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(feedRes.status).toBe(200);
    expect(Array.isArray(feedRes.body.notifications)).toBe(true);
    expect(feedRes.body.notifications.some((n: any) => n.type === 'security' && n.otpCode === '4829')).toBe(true);
    expect(feedRes.body.notifications.some((n: any) => n.type === 'wallet')).toBe(true);

    const subRes = await request(app)
      .post('/api/v1/notifications/push-subscription')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-sub-123',
          keys: { p256dh: 'key-p256dh', auth: 'key-auth' },
        },
        token: 'browser-push:https://fcm.googleapis.com/fcm/send/sample-sub-123',
      });

    expect(subRes.status).toBe(200);
    expect(subRes.body.subscribed).toBe(true);

    const userDoc = await User.findById(customerId).lean();
    expect(userDoc?.webPushSubscription?.endpoint).toBe(
      'https://fcm.googleapis.com/fcm/send/sample-sub-123'
    );
    expect(redisKvStore.get(`user:webpush:${customerId}`)).toContain('sample-sub-123');
  });
});
