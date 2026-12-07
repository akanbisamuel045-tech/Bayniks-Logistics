import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import http from 'http';
import { AddressInfo } from 'net';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { SOCKET_EVENTS, toGeoJsonPoint } from '@logistics/shared-types';

const redisHashStore = new Map<string, Record<string, string>>();
const redisKvStore = new Map<string, string>();
const redisZSets = new Map<string, Set<string>>();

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
  hset: vi.fn(async (k: string, ...args: any[]) => {
    const obj = redisHashStore.get(k) || {};
    if (args.length === 1 && typeof args[0] === 'object') {
      for (const [fk, fv] of Object.entries(args[0])) obj[fk] = String(fv);
    } else {
      for (let i = 0; i < args.length; i += 2) obj[String(args[i])] = String(args[i + 1]);
    }
    redisHashStore.set(k, obj);
    return 1;
  }),
  hgetall: vi.fn(async (k: string) => redisHashStore.get(k) || {}),
  hget: vi.fn(async (k: string, f: string) => redisHashStore.get(k)?.[f] || null),
  expire: vi.fn(async () => 1),
  geoadd: vi.fn(async (k: string, _lng: number, _lat: number, m: string) => {
    const s = redisZSets.get(k) || new Set();
    s.add(m);
    redisZSets.set(k, s);
    return 1;
  }),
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
import { initSocketGateway, closeSocketGateway } from '../socket/socket.gateway';
import { Order, RiderProfile, User } from '../models';
import { authService } from '../services/auth.service';

describe('Stage R2: Socket tracking:snapshot Telemetry & rider:incident_report', () => {
  let mongoServer: MongoMemoryReplSet;
  let httpServer: http.Server;
  let port: number;
  let riderId: string;
  let riderToken: string;
  let adminToken: string;
  let orderId: string;
  const trackingCode = 'LGS-R2LIVE';
  const clients: ClientSocket[] = [];

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();

    const customer = await User.create({
      fullName: 'Stage R2 Customer',
      phone: '+2348011122233',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });
    const rider = await User.create({
      fullName: 'Stage R2 Rider',
      phone: '+2348022233344',
      passwordHash: 'hashed',
      role: 'rider',
      isVerified: true,
    });
    const admin = await User.create({
      fullName: 'Stage R2 Admin',
      phone: '+2348033344455',
      passwordHash: 'hashed',
      role: 'admin',
      isVerified: true,
    });

    riderId = rider._id.toString();
    await RiderProfile.create({
      userId: rider._id,
      vehicleType: 'bike',
      plateNumber: 'KJA-909-R2',
      ridersCardNumber: 'RC-909-R2',
      ridersCardDocumentUrl: 'https://cdn.bayniks.ng/kyc/rc-909-r2.jpg',
      kycStatus: 'approved',
      status: 'busy',
      lastLocation: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
    });

    const order = await Order.create({
      trackingCode,
      senderId: customer._id,
      riderId: rider._id,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'in_transit',
      estimatedDistanceKm: 6.2,
      totalFareKobo: 250000,
      platformCommissionKobo: 37500,
      riderEarningKobo: 212500,
      pickup: {
        address: 'Ikeja Hub',
        landmark: 'Slot Gate',
        location: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
        contactName: 'Customer',
        contactPhone: '+2348011122233',
        pickupPin: '1234',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Receiver',
          recipientPhone: '+2348044455566',
          dropoffAddress: 'VI Towers',
          dropoffLandmark: 'Civic Gate',
          dropoffLocation: toGeoJsonPoint({ lat: 6.4281, lng: 3.4219 }),
          packageDescription: 'Box',
          deliveryPin: '5678',
          status: 'en_route',
        },
      ],
    });
    orderId = order._id.toString();

    redisHashStore.set(`rider:telemetry:${riderId}`, {
      lat: '6.5881',
      lng: '3.3502',
      bearing: '120',
      speed: '32',
      accuracy: '4.5',
      batteryLevel: '88',
      updatedAt: String(Date.now()),
    });

    riderToken = (await authService.createTokens({ id: riderId, role: 'rider', phone: rider.phone, isVerified: true })).accessToken;
    adminToken = (await authService.createTokens({ id: admin._id.toString(), role: 'admin', phone: admin.phone, isVerified: true })).accessToken;

    httpServer = http.createServer();
    initSocketGateway(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        port = (httpServer.address() as AddressInfo).port;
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
    if (mongoServer) await mongoServer.stop();
  }, 30000);

  it('includes live rider telemetry inside tracking:snapshot on track:subscribe', async () => {
    const guest = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'] });
    clients.push(guest);
    await new Promise<void>((resolve) => guest.on('connect', resolve));

    const snapshot = await new Promise<any>((resolve) => {
      guest.once(SOCKET_EVENTS.TRACK_SNAPSHOT, (data) => resolve(data));
      guest.emit(SOCKET_EVENTS.TRACK_SUBSCRIBE, { trackingCode });
    });

    expect(snapshot.trackingCode).toBe(trackingCode);
    expect(snapshot.telemetry).toBeDefined();
    expect(snapshot.telemetry.lat).toBe(6.5881);
    expect(snapshot.telemetry.lng).toBe(3.3502);
    expect(snapshot.telemetry.speed).toBe(32);
  });

  it('persists rider:incident_report into Order.incidents and broadcasts to admin:fleet', async () => {
    const riderClient = ioClient(`http://127.0.0.1:${port}`, {
      auth: { token: riderToken },
      transports: ['websocket'],
    });
    const adminClient = ioClient(`http://127.0.0.1:${port}`, {
      auth: { token: adminToken },
      transports: ['websocket'],
    });
    clients.push(riderClient, adminClient);

    await Promise.all([
      new Promise<void>((resolve) => riderClient.on('connect', resolve)),
      new Promise<void>((resolve) => adminClient.on('connect', resolve)),
    ]);

    const adminAlertPromise = new Promise<any>((resolve) => {
      adminClient.once(SOCKET_EVENTS.RIDER_INCIDENT_REPORT, (data) => resolve(data));
    });

    const ack = await new Promise<any>((resolve) => {
      riderClient.emit(
        SOCKET_EVENTS.RIDER_INCIDENT_REPORT,
        {
          orderId,
          incidentType: 'traffic_gridlock',
          description: 'Third Mainland standstill',
          lat: 6.51,
          lng: 3.39,
          timestamp: Date.now(),
        },
        (res: any) => resolve(res)
      );
    });

    expect(ack.ok).toBe(true);
    expect(ack.incidentId).toMatch(/^INC-/);

    const adminAlert = await adminAlertPromise;
    expect(adminAlert.incidentType).toBe('traffic_gridlock');
    expect(adminAlert.riderId).toBe(riderId);

    const refreshedOrder = await Order.findById(orderId).lean();
    expect(refreshedOrder?.incidents?.length).toBeGreaterThanOrEqual(1);
    expect(refreshedOrder?.incidents?.[0]?.incidentType).toBe('traffic_gridlock');
  });
});
