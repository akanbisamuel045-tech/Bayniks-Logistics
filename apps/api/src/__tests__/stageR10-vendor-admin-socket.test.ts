import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import http from 'http';
import { AddressInfo } from 'net';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { SOCKET_EVENTS, toGeoJsonPoint } from '@logistics/shared-types';

const mockRedisClient = {
  set: vi.fn(async () => 'OK'),
  get: vi.fn(async () => null),
  del: vi.fn(async () => 1),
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
import {
  initSocketGateway,
  closeSocketGateway,
  emitOrderStatusToCustomer,
  emitToTrackingRoom,
  emitEmergencySosAlert,
  emitToAdminFleet,
} from '../socket/socket.gateway';
import { Order, User } from '../models';
import { authService } from '../services/auth.service';

describe('Stage R10: Vendor Room & Admin Fleet Socket Broadcasts', () => {
  let mongoServer: MongoMemoryReplSet;
  let httpServer: http.Server;
  let port: number;
  let vendorId: string;
  let vendorToken: string;
  let adminToken: string;
  const trackingCode = 'LGS-R10VND';
  const clients: ClientSocket[] = [];

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();

    const vendor = await User.create({
      fullName: 'Stage R10 Vendor',
      phone: '+2348091112233',
      passwordHash: 'hashed',
      role: 'vendor',
      isVerified: true,
    });
    const admin = await User.create({
      fullName: 'Stage R10 Admin',
      phone: '+2348094445566',
      passwordHash: 'hashed',
      role: 'admin',
      isVerified: true,
    });

    vendorId = vendor._id.toString();

    await Order.create({
      trackingCode,
      senderId: vendor._id,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'in_transit',
      estimatedDistanceKm: 5.5,
      totalFareKobo: 220000,
      platformCommissionKobo: 33000,
      riderEarningKobo: 187000,
      pickup: {
        address: 'Ikeja Hub',
        landmark: 'Slot Gate',
        location: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
        contactName: 'Vendor Hub',
        contactPhone: '+2348091112233',
        pickupPin: '2468',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Ada',
          recipientPhone: '+2348097778899',
          dropoffAddress: 'VI Towers',
          dropoffLandmark: 'Civic Gate',
          dropoffLocation: toGeoJsonPoint({ lat: 6.4281, lng: 3.4219 }),
          packageDescription: 'Fashion Box',
          deliveryPin: '1357',
          status: 'en_route',
        },
      ],
    });

    vendorToken = (
      await authService.createTokens({
        id: vendorId,
        role: 'vendor',
        phone: vendor.phone,
        isVerified: true,
      })
    ).accessToken;

    adminToken = (
      await authService.createTokens({
        id: admin._id.toString(),
        role: 'admin',
        phone: admin.phone,
        isVerified: true,
      })
    ).accessToken;

    httpServer = http.createServer();
    await initSocketGateway(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    port = (httpServer.address() as AddressInfo).port;
  }, 60000);

  afterAll(async () => {
    clients.forEach((c) => c.disconnect());
    await closeSocketGateway();
    await new Promise<void>((resolve) => httpServer?.close(() => resolve()));
    await disconnectMongo();
    await mongoServer?.stop();
  }, 30000);

  it('delivers order:status_update and live tracking:update to connected vendor dashboard socket', async () => {
    const vendorClient = ioClient(`http://127.0.0.1:${port}`, {
      auth: { token: vendorToken },
      transports: ['websocket'],
    });
    clients.push(vendorClient);

    await new Promise<void>((resolve) => vendorClient.on('connect', () => resolve()));
    // Wait briefly for async active vendor order tracking room join
    await new Promise((r) => setTimeout(r, 150));

    const statusPromise = new Promise<any>((resolve) => {
      vendorClient.once(SOCKET_EVENTS.ORDER_STATUS_UPDATE, resolve);
    });
    const trackingPromise = new Promise<any>((resolve) => {
      vendorClient.once(SOCKET_EVENTS.TRACKING_UPDATE, resolve);
    });

    emitOrderStatusToCustomer(vendorId, {
      trackingCode: 'BYN-OTHER-ROOM',
      status: 'delivered',
    });

    emitToTrackingRoom(trackingCode, {
      trackingCode,
      riderId: 'rider-r10',
      lat: 6.5123,
      lng: 3.3812,
      bearing: 95,
      speed: 34,
      status: 'in_transit',
      updatedAt: Date.now(),
    });

    const [statusPayload, trackPayload] = await Promise.all([statusPromise, trackingPromise]);
    expect(statusPayload.status).toBe('delivered');
    expect(trackPayload.lat).toBeCloseTo(6.5123);
    expect(trackPayload.lng).toBeCloseTo(3.3812);
  });

  it('broadcasts rider:emergency_sos and admin:order_reassigned events to connected admin:fleet socket', async () => {
    const adminClient = ioClient(`http://127.0.0.1:${port}`, {
      auth: { token: adminToken },
      transports: ['websocket'],
    });
    clients.push(adminClient);

    await new Promise<void>((resolve) => adminClient.on('connect', () => resolve()));

    const sosPromise = new Promise<any>((resolve) => {
      adminClient.once(SOCKET_EVENTS.RIDER_EMERGENCY_SOS, resolve);
    });
    const reassignPromise = new Promise<any>((resolve) => {
      adminClient.once('admin:order_reassigned', resolve);
    });

    emitEmergencySosAlert({
      riderUserId: 'rider-sos',
      riderName: 'Tariq Danladi',
      trackingCode,
      message: 'Brake issue at Maryland',
    });
    emitToAdminFleet('admin:order_reassigned', {
      trackingCode,
      newRiderId: 'rider-new',
    });

    const [sosPayload, reassignPayload] = await Promise.all([sosPromise, reassignPromise]);
    expect(sosPayload.message).toBe('Brake issue at Maryland');
    expect(reassignPayload.newRiderId).toBe('rider-new');
  });
});

