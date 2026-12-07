import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { toGeoJsonPoint } from '@logistics/shared-types';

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

import { connectMongo, disconnectMongo } from '../config/db';
import { createApp } from '../app';
import { User, Order } from '../models';
import { authService } from '../services/auth.service';

describe('Stage R5: Object Storage Image Upload & POD URL Persistence', () => {
  let mongoServer: MongoMemoryReplSet;
  let app: ReturnType<typeof createApp>;
  let riderToken: string;
  let customerToken: string;
  let riderId: string;
  let customerId: string;

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();

    app = createApp();

    const rider = await User.create({
      phone: '+2348077112233',
      email: 'r5rider@bayniks.ng',
      fullName: 'R5 Rider',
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

    const customer = await User.create({
      phone: '+2348077112244',
      email: 'r5customer@bayniks.ng',
      fullName: 'R5 Customer',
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
  }, 60000);

  afterAll(async () => {
    await disconnectMongo();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('requires auth, rejects >500KB/invalid MIME, and stores valid compressed image upload', async () => {
    // 1. Unauthenticated -> 401
    const unauth = await request(app)
      .post('/api/v1/uploads/image')
      .send({ imageBase64: 'data:image/jpeg;base64,aGVsbG8=' });
    expect(unauth.status).toBe(401);

    // 2. Non-image MIME -> 400
    const badMime = await request(app)
      .post('/api/v1/uploads/image')
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ imageBase64: 'data:application/pdf;base64,aGVsbG8=' });
    expect(badMime.status).toBe(400);

    // 3. Oversized >500KB -> 400
    const oversizedBase64 = Buffer.alloc(520 * 1024, 1).toString('base64');
    const tooBig = await request(app)
      .post('/api/v1/uploads/image')
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ imageBase64: `data:image/jpeg;base64,${oversizedBase64}` });
    expect(tooBig.status).toBe(400);

    // 4. Valid <500KB JPEG -> 201 with hosted /uploads URL
    const sampleBytes = Buffer.from('stage-r5-jpeg-bytes-ok').toString('base64');
    const okRes = await request(app)
      .post('/api/v1/uploads/image')
      .set('Authorization', `Bearer ${riderToken}`)
      .send({
        imageBase64: `data:image/jpeg;base64,${sampleBytes}`,
        filename: 'rider-card.jpg',
        folder: 'kyc',
      });

    expect(okRes.status).toBe(201);
    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.url).toMatch(/\/uploads\/kyc\/.*rider-card\.jpg$/);
    expect(okRes.body.mimeType).toBe('image/jpeg');
  });

  it('returns proofOfDeliveryPhotoUrl in GET /track/:trackingCode and GET /orders/my-orders', async () => {
    const podUrl = 'http://localhost:4000/uploads/pod/stop-1-proof.jpg';
    await Order.create({
      trackingCode: 'LGS-505101',
      senderId: customerId,
      riderId,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'delivered',
      estimatedDistanceKm: 4.5,
      totalFareKobo: 220000,
      platformCommissionKobo: 33000,
      riderEarningKobo: 187000,
      pickup: {
        address: 'Yaba Tech Gate',
        landmark: 'Herbert Macaulay Way',
        location: toGeoJsonPoint({ lat: 6.5186, lng: 3.3712 }),
        contactName: 'R5 Customer',
        contactPhone: '+2348077112244',
        pickupPin: '1234',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Ade Recipient',
          recipientPhone: '+2348077112255',
          dropoffAddress: 'Victoria Island',
          dropoffLandmark: 'Adeola Odeku',
          dropoffLocation: toGeoJsonPoint({ lat: 6.4294, lng: 3.4167 }),
          packageDescription: 'Signed Document',
          deliveryPin: '5678',
          proofOfDeliveryPhotoUrl: podUrl,
          status: 'delivered',
          deliveredAt: new Date(),
        },
      ],
    });

    const trackRes = await request(app).get('/api/v1/orders/track/LGS-505101');
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.stops[0].proofOfDeliveryPhotoUrl).toBe(podUrl);

    const myOrdersRes = await request(app)
      .get('/api/v1/orders/my-orders')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(myOrdersRes.status).toBe(200);
    expect(myOrdersRes.body.orders[0].stops[0].proofOfDeliveryPhotoUrl).toBe(podUrl);
  });
});

