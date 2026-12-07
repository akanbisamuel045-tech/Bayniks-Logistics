import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { toGeoJsonPoint } from '@logistics/shared-types';

const redisKvStore = new Map<string, string>();

const mockRedisClient = {
  set: vi.fn(async (k: string, v: any) => {
    redisKvStore.set(k, String(v));
    return 'OK';
  }),
  get: vi.fn(async (k: string) => redisKvStore.get(k) || null),
  del: vi.fn(async () => 1),
  ttl: vi.fn(async () => 60),
  hset: vi.fn(async () => 1),
  hgetall: vi.fn(async () => ({})),
  hget: vi.fn(async () => null),
  expire: vi.fn(async () => 1),
  geoadd: vi.fn(async () => 1),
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
import { User, RiderProfile, Order } from '../models';
import { authService } from '../services/auth.service';

const app = createApp();

describe('Stage R8: Scheduled Orders, Profile PATCH /me & Saved Addresses CRUD', () => {
  let mongoServer: MongoMemoryReplSet;
  let customerToken: string;
  let customerId: string;

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();

    const customer = await User.create({
      fullName: 'Amaka Okafor',
      phone: '+2348011223344',
      email: 'amaka@bayniks.ng',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });
    const otherUser = await User.create({
      fullName: 'Other User',
      phone: '+2348099887766',
      email: 'taken@bayniks.ng',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });
    expect(otherUser).toBeTruthy();

    const rider = await User.create({
      fullName: 'Ibrahim Musa',
      phone: '+2348022334455',
      passwordHash: 'hashed',
      role: 'rider',
      isVerified: true,
    });
    await RiderProfile.create({
      userId: rider._id,
      vehicleType: 'bike',
      plateNumber: 'LAG-808-R8',
      ridersCardNumber: 'RC-808-R8',
      ridersCardDocumentUrl: 'https://cdn.bayniks.ng/kyc/rc-808.jpg',
      kycStatus: 'approved',
      status: 'busy',
      rating: 4.85,
      lastLocation: toGeoJsonPoint({ lat: 6.5244, lng: 3.3792 }),
    });

    await Order.create({
      trackingCode: 'LGS-R8HYD',
      senderId: customer._id,
      riderId: rider._id,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'in_transit',
      estimatedDistanceKm: 4.5,
      totalFareKobo: 210000,
      platformCommissionKobo: 31500,
      riderEarningKobo: 178500,
      pickup: {
        address: 'Sabo Yaba',
        landmark: 'Ozone Gate',
        location: toGeoJsonPoint({ lat: 6.5162, lng: 3.3775 }),
        contactName: 'Amaka Okafor',
        contactPhone: '+2348011223344',
        pickupPin: '7788',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Chidi',
          recipientPhone: '+2348077788899',
          dropoffAddress: 'Victoria Island',
          dropoffLandmark: 'Eko Hotel',
          dropoffLocation: toGeoJsonPoint({ lat: 6.4281, lng: 3.4219 }),
          packageDescription: 'Sample Contract',
          deliveryPin: '9900',
          status: 'en_route',
        },
      ],
    });

    customerId = customer._id.toString();
    customerToken = (
      await authService.createTokens({
        id: customerId,
        role: 'customer',
        phone: customer.phone,
        isVerified: true,
      })
    ).accessToken;
  }, 40000);

  afterAll(async () => {
    await disconnectMongo();
    if (mongoServer) await mongoServer.stop();
  }, 30000);

  it('1. creates scheduled order with scheduledFor and hydrates assignedRider in GET /my-orders', async () => {
    const tomorrowIso = new Date(Date.now() + 86_400_000).toISOString();
    const createRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        vehicleType: 'bike',
        paymentMethod: 'pay_on_pickup',
        scheduledFor: tomorrowIso,
        pickup: {
          address: '12 Commercial Ave, Sabo Yaba',
          landmark: 'Near Ozone Cinemas',
          location: { lat: 6.5162, lng: 3.3775 },
          contactName: 'Amaka Okafor',
          contactPhone: '08011223344',
        },
        stops: [
          {
            recipientName: 'Tunde Bello',
            recipientPhone: '08099112233',
            dropoffAddress: 'Admiralty Way, Lekki Phase 1',
            dropoffLandmark: 'Opposite Ebeano',
            dropoffLocation: { lat: 6.4474, lng: 3.4723 },
            packageDescription: 'Scheduled Documents',
          },
        ],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.order.scheduledFor).toBeTruthy();

    const listRes = await request(app)
      .get('/api/v1/orders/my-orders')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(listRes.status).toBe(200);
    const hydrated = listRes.body.orders.find((o: any) => o.trackingCode === 'LGS-R8HYD');
    expect(hydrated).toBeDefined();
    expect(hydrated.assignedRider?.fullName).toBe('Ibrahim Musa');
    expect(hydrated.assignedRider?.plateNumber).toBe('LAG-808-R8');
  });

  it('2. updates profile via PATCH /api/v1/auth/me without mass-assignment or duplicate email overwrite', async () => {
    const dupRes = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ email: 'taken@bayniks.ng' });
    expect(dupRes.status).toBe(409);

    const patchRes = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fullName: 'Amaka Nwosu',
        businessName: 'Amaka Studios Lagos',
        role: 'admin', // Must be ignored
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.fullName).toBe('Amaka Nwosu');
    expect(patchRes.body.user.businessName).toBe('Amaka Studios Lagos');
    expect(patchRes.body.user.role).toBe('customer');
  });

  it('3. creates, updates, and deletes Saved Addresses via /api/v1/users/addresses', async () => {
    const createRes = await request(app)
      .post('/api/v1/users/addresses')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        label: 'Yaba Office',
        category: 'work',
        address: '12 Commercial Ave, Yaba',
        landmark: 'Opposite Ozone Cinemas',
        lat: 6.5162,
        lng: 3.3775,
        contactPhone: '08011223344',
        isDefault: true,
      });

    expect(createRes.status).toBe(201);
    const createdId = createRes.body.address._id;
    expect(createRes.body.address.contactPhone).toBe('+2348011223344');

    const getRes = await request(app)
      .get('/api/v1/users/addresses')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.addresses).toHaveLength(1);

    const patchRes = await request(app)
      .patch(`/api/v1/users/addresses/${createdId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ label: 'Yaba HQ' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.address.label).toBe('Yaba HQ');

    const delRes = await request(app)
      .delete(`/api/v1/users/addresses/${createdId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.addresses).toHaveLength(0);
  });
});

