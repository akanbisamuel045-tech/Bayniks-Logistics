import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { PLATFORM_COMMISSION_RATE, toGeoJsonPoint } from '@logistics/shared-types';

const kvStore = new Map<string, string>();
const hashStore = new Map<string, Record<string, string>>();
const listStore = new Map<string, string[]>();
const setStore = new Map<string, Set<string>>();
const geoStore = new Map<string, Map<string, { lng: number; lat: number }>>();

const mockRedisClient: any = {
  set: vi.fn(async (k: string, v: any, ...args: any[]) => {
    if (args.includes('NX') && kvStore.has(k)) return null;
    kvStore.set(k, String(v));
    return 'OK';
  }),
  get: vi.fn(async (k: string) => kvStore.get(k) || null),
  del: vi.fn(async (...keys: string[]) => {
    keys.forEach((k) => {
      kvStore.delete(k);
      hashStore.delete(k);
      listStore.delete(k);
      setStore.delete(k);
    });
    return keys.length;
  }),
  incr: vi.fn(async (k: string) => {
    const next = Number(kvStore.get(k) || '0') + 1;
    kvStore.set(k, String(next));
    return next;
  }),
  expire: vi.fn(async () => 1),
  hset: vi.fn(async (k: string, ...args: any[]) => {
    const obj = hashStore.get(k) || {};
    if (args.length === 1 && typeof args[0] === 'object') {
      for (const [fk, fv] of Object.entries(args[0])) obj[fk] = String(fv);
    } else {
      for (let i = 0; i < args.length; i += 2) obj[String(args[i])] = String(args[i + 1]);
    }
    hashStore.set(k, obj);
    return 1;
  }),
  hgetall: vi.fn(async (k: string) => hashStore.get(k) || {}),
  hget: vi.fn(async (k: string, f: string) => hashStore.get(k)?.[f] || null),
  geoadd: vi.fn(async (k: string, lng: number, lat: number, member: string) => {
    const m = geoStore.get(k) || new Map();
    m.set(member, { lng, lat });
    geoStore.set(k, m);
    return 1;
  }),
  geosearch: vi.fn(async (k: string) => Array.from((geoStore.get(k) || new Map()).keys())),
  zrem: vi.fn(async (k: string, member: string) => {
    geoStore.get(k)?.delete(member);
    return 1;
  }),
  rpush: vi.fn(async (k: string, val: string) => {
    const arr = listStore.get(k) || [];
    arr.push(val);
    listStore.set(k, arr);
    return arr.length;
  }),
  lrange: vi.fn(async (k: string, start: number, stop: number) => {
    const arr = listStore.get(k) || [];
    return stop === -1 ? arr.slice(start) : arr.slice(start, stop + 1);
  }),
  sadd: vi.fn(async (k: string, ...members: string[]) => {
    const s = setStore.get(k) || new Set<string>();
    members.forEach((m) => s.add(m));
    setStore.set(k, s);
    return members.length;
  }),
  smembers: vi.fn(async (k: string) => Array.from(setStore.get(k) || [])),
  pipeline: vi.fn(() => {
    const ops: Array<() => Promise<any>> = [];
    const pipe: any = {
      geoadd: (...args: any[]) => {
        ops.push(() => mockRedisClient.geoadd(...args));
        return pipe;
      },
      zrem: (...args: any[]) => {
        ops.push(() => mockRedisClient.zrem(...args));
        return pipe;
      },
      rpush: (...args: any[]) => {
        ops.push(() => mockRedisClient.rpush(...args));
        return pipe;
      },
      expire: (...args: any[]) => {
        ops.push(() => mockRedisClient.expire(...args));
        return pipe;
      },
      hset: (...args: any[]) => {
        ops.push(() => mockRedisClient.hset(...args));
        return pipe;
      },
      exec: async () => {
        const res = [];
        for (const fn of ops) res.push([null, await fn()]);
        return res;
      },
    };
    return pipe;
  }),
  multi: vi.fn(() => ({
    incr: vi.fn().mockReturnThis(),
    pexpire: vi.fn().mockReturnThis(),
    exec: vi.fn(async () => [[null, 1], [null, 1]]),
  })),
  duplicate: vi.fn(() => mockRedisClient),
  quit: vi.fn(async () => 'OK'),
  status: 'ready',
};

vi.mock('../config/redis', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/redis')>();
  return {
    ...actual,
    getRedisClient: () => mockRedisClient,
    closeRedis: vi.fn().mockResolvedValue(undefined),
    checkRedisHealth: vi.fn().mockResolvedValue({ status: 'ok' }),
  };
});

import { createApp } from '../app';
import { connectMongo, disconnectMongo } from '../config/db';
import { Order, RiderProfile, User, Wallet } from '../models';
import { authService } from '../services/auth.service';
import { mockSentOtps, clearMockNotifications } from '../providers/termii.provider';
import { dispatchService } from '../services/dispatch.service';

const app = createApp();

describe('Stage R12: Full-Stack Multi-Actor E2E Delivery Walkthrough', () => {
  let mongoServer: MongoMemoryReplSet;

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();
    await RiderProfile.syncIndexes();
  }, 60000);

  afterAll(async () => {
    dispatchService.clearAllTimers();
    await disconnectMongo();
    await mongoServer?.stop();
  }, 30000);

  it('completes full lifecycle: customer signup -> booking -> escrow -> rider online -> accept -> telemetry -> PIN/POD -> payout & receipt', async () => {
    clearMockNotifications();

    // 1. Customer Signup + 6-Digit OTP Verification
    const regRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Adaeze Okonkwo',
      phone: '+2348091002001',
      email: 'adaeze.e2e@bayniks.ng',
      password: 'Password123!',
      role: 'customer',
    });
    expect(regRes.status).toBe(201);

    const otpEntry = mockSentOtps.find((o) => o.to === '+2348091002001');
    expect(otpEntry?.otp).toMatch(/^\d{6}$/);

    const verifyRes = await request(app).post('/api/v1/auth/verify-otp').send({
      phone: '+2348091002001',
      otp: otpEntry!.otp,
    });
    expect(verifyRes.status).toBe(200);
    const customerToken = verifyRes.body.accessToken;
    const customerId = verifyRes.body.user.id;
    expect(customerToken).toBeTruthy();

    // Credit customer wallet balance for escrow hold
    await Wallet.findOneAndUpdate({ userId: customerId }, { balanceKobo: 2000000 });

    // 2. Customer creates delivery order with Lagos landmarks (paid via wallet escrow)
    const createOrderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        paymentMethod: 'wallet',
        pickup: {
          address: '14 Allen Avenue, Ikeja, Lagos',
          landmark: 'Opposite Alade Market',
          location: { lat: 6.5933, lng: 3.3421 },
          contactName: 'Adaeze Okonkwo',
          contactPhone: '+2348091002001',
        },
        stops: [
          {
            recipientName: 'Chidi Obi',
            recipientPhone: '+2348091003002',
            dropoffAddress: 'Plot 5 Adeola Odeku, VI, Lagos',
            dropoffLandmark: 'Beside Zenith Towers',
            dropoffLocation: { lat: 6.4281, lng: 3.4219 },
            packageDescription: 'Sealed Legal Box',
            packageWeightKg: 2.5,
          },
        ],
      });
    expect(createOrderRes.status).toBe(201);
    const orderId = createOrderRes.body.order._id;
    const trackingCode = createOrderRes.body.order.trackingCode;

    // Lock wallet escrow via /wallet/pay-order when order starts pending
    const createdOrderDoc = await Order.findById(orderId).lean();
    if (createdOrderDoc?.status === 'pending') {
      const payRes = await request(app)
        .post('/api/v1/wallet/pay-order')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ orderId });
      expect(payRes.status).toBe(200);
    }

    const paidOrderDoc = await Order.findById(orderId).lean();
    expect(paidOrderDoc?.paymentStatus).toBe('paid');
    const pickupPin = paidOrderDoc!.pickup.pickupPin;
    const deliveryPin = paidOrderDoc!.stops[0]!.deliveryPin;
    expect(pickupPin).toBe(deliveryPin); // Only one Delivery PIN generated per stop
    const totalFareKobo = paidOrderDoc!.totalFareKobo;

    // 3. Create Verified Dispatch Rider, go Online, and Dispatch Nearest Match
    const rider = await User.create({
      fullName: 'Tariq Danladi',
      phone: '+2348091004003',
      passwordHash: 'hashed',
      role: 'rider',
      isVerified: true,
    });
    const riderId = rider._id.toString();
    await Wallet.create({ userId: rider._id, balanceKobo: 0, isDebtLocked: false });
    await RiderProfile.create({
      userId: rider._id,
      vehicleType: 'bike',
      plateNumber: 'KJA-E2E-12',
      ridersCardNumber: 'RC-E2E-12',
      ridersCardDocumentUrl: 'https://cdn.bayniks.ng/kyc/e2e.jpg',
      kycStatus: 'approved',
      status: 'offline',
      lastLocation: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
    });
    const riderToken = (
      await authService.createTokens({
        id: riderId,
        role: 'rider',
        phone: rider.phone,
        isVerified: true,
      })
    ).accessToken;

    const onlineRes = await request(app)
      .patch('/api/v1/riders/status')
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ status: 'available', lat: 6.5933, lng: 3.3421 });
    expect(onlineRes.status).toBe(200);

    const dispatchRes = await request(app)
      .post(`/api/v1/dispatch/trigger/${orderId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send();
    expect(dispatchRes.status).toBe(200);
    expect(dispatchRes.body.result.matched).toBe(true);

    // 4. Rider Accepts Job Offer
    const acceptRes = await request(app)
      .post('/api/v1/dispatch/respond')
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ orderId, action: 'accept' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.order.status).toBe('rider_assigned');
    expect(acceptRes.body.order.pickup.pickupPin).toBeUndefined(); // Anti-fraud redaction

    // 5. Rider Arrives at Pickup -> Starts Trip directly (NO pickup PIN used at pickup)
    const arrivePickupRes = await request(app)
      .patch(`/api/v1/dispatch/orders/${orderId}/state`)
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ status: 'arrived_pickup' });
    expect(arrivePickupRes.status).toBe(200);

    const startTransitRes = await request(app)
      .patch(`/api/v1/dispatch/orders/${orderId}/state`)
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ status: 'in_transit' });
    expect(startTransitRes.status).toBe(200);
    expect(startTransitRes.body.order.status).toBe('in_transit');

    const prePingDoc = await Order.findById(orderId).lean();

    // 6. Live GPS Telemetry Ping -> Redis RAM Only (Golden Rule 5)
    const pingRes = await request(app)
      .post('/api/v1/telemetry/ping')
      .set('Authorization', `Bearer ${riderToken}`)
      .send({
        orderId,
        trackingCode,
        lat: 6.5122,
        lng: 3.3811,
        bearing: 145,
        speed: 36,
        accuracy: 6,
        timestamp: Date.now(),
      });
    expect(pingRes.status).toBe(200);
    expect(pingRes.body.ok).toBe(true);
    expect(pingRes.body.result?.accepted).toBe(true);
    const inTransitDoc = await Order.findById(orderId).lean();
    expect(inTransitDoc?.updatedAt?.toISOString()).toBe(prePingDoc?.updatedAt?.toISOString());
    expect(inTransitDoc?.encodedRoutePolyline).toBe(prePingDoc?.encodedRoutePolyline);

    // 7. Rider Arrives at Drop-off -> Verifies <300KB Photo POD + Delivery PIN -> Delivered + Payout
    const arriveDropRes = await request(app)
      .patch(`/api/v1/dispatch/orders/${orderId}/state`)
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ status: 'arrived_dropoff' });
    expect(arriveDropRes.status).toBe(200);

    const deliverRes = await request(app)
      .post(`/api/v1/dispatch/orders/${orderId}/verify-delivery`)
      .set('Authorization', `Bearer ${riderToken}`)
      .send({
        stopSequenceNumber: 1,
        deliveryPin,
        proofOfDeliveryBase64OrUrl: 'https://cdn.bayniks.ng/pod/e2e-delivered.jpg',
        byteSize: 82400,
      });
    expect(deliverRes.status).toBe(200);
    expect(deliverRes.body.order.status).toBe('delivered');
    expect(deliverRes.body.order.encodedRoutePolyline).toBeTruthy();

    // 8. Verify Escrow Settled to Rider Wallet & Public Tracking Receipt Matches
    const riderWallet = await Wallet.findOne({ userId: rider._id }).lean();
    const expectedNet = Math.round(totalFareKobo * (1 - PLATFORM_COMMISSION_RATE));
    expect(riderWallet?.balanceKobo).toBe(expectedNet);

    const trackRes = await request(app).get(`/api/v1/orders/track/${trackingCode}`);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.status).toBe('delivered');
    expect(trackRes.body.stops[0].proofOfDeliveryPhotoUrl).toBe(
      'https://cdn.bayniks.ng/pod/e2e-delivered.jpg'
    );
  });
});

