import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import http from 'http';
import request from 'supertest';
import { AddressInfo } from 'net';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { SOCKET_EVENTS, toGeoJsonPoint } from '@logistics/shared-types';

const redisKvStore = new Map<string, string>();
const redisZSets = new Map<string, Set<string>>();

const mockRedisClient = {
  set: vi.fn(async (k: string, v: any) => {
    redisKvStore.set(k, String(v));
    return 'OK';
  }),
  get: vi.fn(async (k: string) => redisKvStore.get(k) || null),
  del: vi.fn(async () => 1),
  incr: vi.fn(async () => 1),
  ttl: vi.fn(async () => 60),
  expire: vi.fn(async () => 1),
  hset: vi.fn(async () => 1),
  hgetall: vi.fn(async () => ({})),
  hget: vi.fn(async () => null),
  geoadd: vi.fn(async (k: string, _lng: number, _lat: number, m: string) => {
    const s = redisZSets.get(k) || new Set();
    s.add(m);
    redisZSets.set(k, s);
    return 1;
  }),
  geosearch: vi.fn(async () => []),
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
import { User, Order, Wallet, RiderProfile } from '../models';
import { authService } from '../services/auth.service';
import { orderRouter } from '../routes/order.routes';
import { initSocketGateway, closeSocketGateway } from '../socket/socket.gateway';

describe('Stage R4: Order Cancel Endpoint, Escrow Refund, Rider Release & Status Broadcast', () => {
  let mongoServer: MongoMemoryReplSet;
  let app: express.Express;
  let httpServer: http.Server;
  let socketPort: number;
  let customerId: string;
  let riderId: string;
  let customerToken: string;
  let riderToken: string;
  let outsiderToken: string;
  const clients: ClientSocket[] = [];

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();

    const customer = await User.create({
      phone: '+2348088110011',
      email: 'r4sender@bayniks.ng',
      fullName: 'R4 Sender',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });
    customerId = customer._id.toString();
    customerToken = (
      await authService.createTokens({
        id: customerId,
        phone: customer.phone,
        role: 'customer',
        isVerified: true,
      })
    ).accessToken;

    const rider = await User.create({
      phone: '+2348088110022',
      email: 'r4rider@bayniks.ng',
      fullName: 'R4 Rider',
      passwordHash: 'hashed',
      role: 'rider',
      isVerified: true,
    });
    riderId = rider._id.toString();
    riderToken = (
      await authService.createTokens({
        id: riderId,
        phone: rider.phone,
        role: 'rider',
        isVerified: true,
      })
    ).accessToken;

    await RiderProfile.create({
      userId: rider._id,
      vehicleType: 'bike',
      plateNumber: 'KJA-404-R4',
      ridersCardNumber: 'RC-404-R4',
      ridersCardDocumentUrl: 'https://cdn.bayniks.ng/kyc/rc-404-r4.jpg',
      kycStatus: 'approved',
      status: 'busy',
      lastLocation: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
    });

    const outsider = await User.create({
      phone: '+2348088110033',
      email: 'r4outsider@bayniks.ng',
      fullName: 'R4 Outsider',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });
    outsiderToken = (
      await authService.createTokens({
        id: outsider._id.toString(),
        phone: outsider.phone,
        role: 'customer',
        isVerified: true,
      })
    ).accessToken;

    app = express();
    app.use(express.json());
    app.use('/api/v1/orders', orderRouter);

    httpServer = http.createServer(app);
    initSocketGateway(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        socketPort = (httpServer.address() as AddressInfo).port;
        resolve();
      });
    });
  }, 60000);

  afterAll(async () => {
    clients.forEach((c) => c.disconnect());
    await closeSocketGateway();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await disconnectMongo();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('refunds paid wallet escrow, releases busy rider, restores Redis GEO, and emits order:status_update on sender cancel', async () => {
    await Wallet.create({
      userId: customerId,
      balanceKobo: 100000,
      escrowLockedKobo: 250000,
    });

    const order = await Order.create({
      trackingCode: 'LGS-404101',
      senderId: customerId,
      riderId,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'arrived_pickup',
      estimatedDistanceKm: 5.0,
      totalFareKobo: 250000,
      platformCommissionKobo: 37500,
      riderEarningKobo: 212500,
      pickup: {
        address: 'Yaba Hub',
        landmark: 'Sabo Market',
        location: toGeoJsonPoint({ lat: 6.5186, lng: 3.3712 }),
        contactName: 'R4 Sender',
        contactPhone: '+2348088110011',
        pickupPin: '1234',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'VI Client',
          recipientPhone: '+2348088110099',
          dropoffAddress: 'Victoria Island',
          dropoffLandmark: 'Adeola Odeku',
          dropoffLocation: toGeoJsonPoint({ lat: 6.4294, lng: 3.4167 }),
          packageDescription: 'Box',
          deliveryPin: '5678',
          status: 'pending',
        },
      ],
    });

    // Outsider cannot cancel (403)
    const forbiddenRes = await request(app)
      .post(`/api/v1/orders/${order._id}/cancel`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ reason: 'Unauthorized attempt' });
    expect(forbiddenRes.status).toBe(403);

    // Subscribe tracking listener
    const trackClient = ioClient(`http://127.0.0.1:${socketPort}`, {
      transports: ['websocket'],
      forceNew: true,
    });
    clients.push(trackClient);

    const statusUpdatePromise = new Promise<any>((resolve) => {
      trackClient.on(SOCKET_EVENTS.ORDER_STATUS_UPDATE, (p) => resolve(p));
    });

    await new Promise<void>((resolve) => {
      trackClient.on('connect', () => {
        trackClient.emit(
          SOCKET_EVENTS.TRACK_SUBSCRIBE,
          { trackingCode: 'LGS-404101' },
          () => resolve()
        );
      });
    });

    const cancelRes = await request(app)
      .post(`/api/v1/orders/${order._id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'Sender delayed parcel readiness' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.ok).toBe(true);
    expect(cancelRes.body.order.status).toBe('cancelled');
    expect(cancelRes.body.order.paymentStatus).toBe('refunded');

    // Wallet escrow unlocked back to active balance
    const updatedWallet = await Wallet.findOne({ userId: customerId }).lean();
    expect(updatedWallet?.escrowLockedKobo).toBe(0);
    expect(updatedWallet?.balanceKobo).toBe(350000);

    // Rider released back to available
    const updatedRider = await RiderProfile.findOne({ userId: riderId }).lean();
    expect(updatedRider?.status).toBe('available');
    expect(mockRedisClient.geoadd).toHaveBeenCalledWith(
      'riders:available:locations',
      3.3421,
      6.5933,
      riderId
    );

    const broadcast = await statusUpdatePromise;
    expect(broadcast.trackingCode).toBe('LGS-404101');
    expect(broadcast.status).toBe('cancelled');
    expect(broadcast.paymentStatus).toBe('refunded');
  });

  it('blocks sender cancel while in_transit, requires rider reason, and allows rider cancel with reason', async () => {
    await RiderProfile.updateOne({ userId: riderId }, { $set: { status: 'busy' } });

    const inTransitOrder = await Order.create({
      trackingCode: 'LGS-404202',
      senderId: customerId,
      riderId,
      vehicleType: 'bike',
      paymentMethod: 'pay_on_pickup',
      paymentStatus: 'unpaid',
      status: 'in_transit',
      estimatedDistanceKm: 4.5,
      totalFareKobo: 200000,
      platformCommissionKobo: 30000,
      riderEarningKobo: 170000,
      pickup: {
        address: 'Ikeja',
        landmark: 'Allen',
        location: toGeoJsonPoint({ lat: 6.6018, lng: 3.3515 }),
        contactName: 'R4 Sender',
        contactPhone: '+2348088110011',
        pickupPin: '1111',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Lekki Receiver',
          recipientPhone: '+2348088110077',
          dropoffAddress: 'Admiralty Way',
          dropoffLandmark: 'Lekki Phase 1 Gate',
          dropoffLocation: toGeoJsonPoint({ lat: 6.4474, lng: 3.4723 }),
          packageDescription: 'Envelope',
          deliveryPin: '2222',
          status: 'en_route',
        },
      ],
    });

    // Sender blocked once in_transit (409)
    const senderDenied = await request(app)
      .post(`/api/v1/orders/${inTransitOrder._id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'Changed mind' });
    expect(senderDenied.status).toBe(409);

    // Rider without reason blocked (400)
    const riderNoReason = await request(app)
      .post(`/api/v1/orders/${inTransitOrder._id}/cancel`)
      .set('Authorization', `Bearer ${riderToken}`)
      .send({});
    expect(riderNoReason.status).toBe(400);

    // Rider with valid reason succeeds and releases rider
    const riderOk = await request(app)
      .post(`/api/v1/orders/${inTransitOrder._id}/cancel`)
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ reason: 'Tire puncture on 3rd Mainland Bridge' });
    expect(riderOk.status).toBe(200);
    expect(riderOk.body.order.status).toBe('cancelled');
    expect(riderOk.body.order.paymentStatus).toBe('unpaid');

    const releasedRider = await RiderProfile.findOne({ userId: riderId }).lean();
    expect(releasedRider?.status).toBe('available');
  });
});

