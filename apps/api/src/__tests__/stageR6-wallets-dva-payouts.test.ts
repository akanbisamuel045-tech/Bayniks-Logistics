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

import { createApp } from '../app';
import { connectMongo, disconnectMongo } from '../config/db';
import {
  User,
  Wallet,
  WalletTransaction,
  Order,
  RiderProfile,
  FleetSplitRule,
} from '../models';
import { authService } from '../services/auth.service';
import { computePaystackSignature, PaystackProvider } from '../providers/paystack.provider';

const app = createApp();

describe('Stage R6: Wallets, Live DVA Webhooks, Fleet Split Mounting & Rider Shift Ledger', () => {
  let replSet: MongoMemoryReplSet;
  let customerToken: string;
  let customerId: string;
  let riderToken: string;
  let riderId: string;
  let fleetOwnerToken: string;
  let fleetOwnerId: string;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = replSet.getUri();
    await connectMongo();

    const customer = await User.create({
      fullName: 'Adaeze Okafor',
      phone: '+2348066001122',
      email: 'adaeze.r6@bayniks.ng',
      role: 'customer',
      isVerified: true,
      passwordHash: 'hashedpass',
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

    const fleetOwner = await User.create({
      fullName: 'Lagos Metro Fleet',
      phone: '+2348066001133',
      email: 'fleet.r6@bayniks.ng',
      role: 'fleet_owner',
      isVerified: true,
      passwordHash: 'hashedpass',
    });
    fleetOwnerId = fleetOwner._id.toString();
    fleetOwnerToken = (
      await authService.createTokens({
        id: fleetOwnerId,
        role: 'fleet_owner',
        phone: fleetOwner.phone,
        isVerified: true,
      })
    ).accessToken;

    const rider = await User.create({
      fullName: 'Tunde Bakare',
      phone: '+2348066001144',
      email: 'tunde.r6@bayniks.ng',
      role: 'rider',
      isVerified: true,
      passwordHash: 'hashedpass',
    });
    riderId = rider._id.toString();
    riderToken = (
      await authService.createTokens({
        id: riderId,
        role: 'rider',
        phone: rider.phone,
        isVerified: true,
      })
    ).accessToken;

    await RiderProfile.create({
      userId: rider._id,
      plateNumber: 'LND-906-R6',
      ridersCardNumber: 'RC-906',
      ridersCardDocumentUrl: 'https://cdn.bayniks.com/rc-906.jpg',
      vehicleType: 'bike',
      kycStatus: 'approved',
      status: 'available',
      fleetOwnerId: fleetOwner._id,
      lastLocation: toGeoJsonPoint({ lat: 6.5244, lng: 3.3792 }),
    });
  }, 60000);

  afterAll(async () => {
    delete process.env.PAYSTACK_ALLOW_LIVE_IN_TEST;
    await disconnectMongo();
    await replSet.stop();
  });

  it('calls Paystack customer + dedicated_account endpoints when live key is present', async () => {
    const originalFetch = globalThis.fetch;
    const prevAllow = process.env.PAYSTACK_ALLOW_LIVE_IN_TEST;
    const prevKey = process.env.PAYSTACK_SECRET_KEY;

    process.env.PAYSTACK_ALLOW_LIVE_IN_TEST = 'true';
    process.env.PAYSTACK_SECRET_KEY = 'sk_live_mocked_unit_key';

    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (url: any) => {
      const target = String(url);
      calls.push(target);
      if (target.endsWith('/customer')) {
        return {
          ok: true,
          json: async () => ({ status: true, data: { customer_code: 'CUS_r6live123' } }),
        } as any;
      }
      if (target.endsWith('/dedicated_account')) {
        return {
          ok: true,
          json: async () => ({
            status: true,
            data: { account_number: '7744112233', bank: { name: 'Titan-Paystack Bank' } },
          }),
        } as any;
      }
      return { ok: false, json: async () => ({}) } as any;
    }) as any;

    try {
      const provider = new PaystackProvider('sk_live_mocked_unit_key');
      const dva = await provider.assignDedicatedVirtualAccount(
        customerId,
        '+2348066001122',
        'Adaeze Okafor',
        'adaeze.r6@bayniks.ng'
      );

      expect(dva).toEqual({
        accountNumber: '7744112233',
        bankName: 'Titan-Paystack Bank',
      });
      expect(calls).toEqual([
        'https://api.paystack.co/customer',
        'https://api.paystack.co/dedicated_account',
      ]);
    } finally {
      globalThis.fetch = originalFetch;
      process.env.PAYSTACK_ALLOW_LIVE_IN_TEST = prevAllow;
      process.env.PAYSTACK_SECRET_KEY = prevKey;
    }
  });

  it('matches DVA charge.success webhooks without metadata.userId, unlocks debt, and returns enriched /wallet/me transactions', async () => {
    // Provision wallet & lock rider into negative debt
    await Wallet.create({
      userId: riderId,
      balanceKobo: -550000,
      escrowLockedKobo: 0,
      isDebtLocked: true,
      paystackDedicatedAccountNumber: '9966001144',
      paystackBankName: 'Wema Bank / Titan-Paystack',
    });

    const dvaWebhookPayload = {
      event: 'charge.success',
      data: {
        reference: 'DVA-TRANSFER-R6-001',
        amount: 600000,
        status: 'success',
        channel: 'dedicated_nuban',
        authorization: {
          receiver_bank_account_number: '9966001144',
          receiver_bank: 'Wema Bank',
          channel: 'dedicated_nuban',
        },
        customer: {
          email: 'tunde.r6@bayniks.ng',
        },
      },
    };
    const raw = JSON.stringify(dvaWebhookPayload);
    const sig = computePaystackSignature(raw);

    const whRes = await request(app)
      .post('/api/v1/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', sig)
      .send(raw);

    expect(whRes.status).toBe(200);

    const riderWallet = await Wallet.findOne({ userId: riderId }).lean();
    expect(riderWallet?.balanceKobo).toBe(50000);
    expect(riderWallet?.isDebtLocked).toBe(false);

    // Check /wallet/me enriched response for rider & customer
    const riderMeRes = await request(app)
      .get('/api/v1/wallet/me')
      .set('Authorization', `Bearer ${riderToken}`);
    expect(riderMeRes.status).toBe(200);
    expect(riderMeRes.body.accountHolderName).toBe('Tunde Bakare');
    expect(riderMeRes.body.recentTransactions[0].reference).toBe('DVA-TRANSFER-R6-001');
    expect(riderMeRes.body.recentTransactions[0].channel).toBe('Virtual Account');

    const custMeRes = await request(app)
      .get('/api/v1/wallet/me')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(custMeRes.status).toBe(200);
    expect(custMeRes.body.paystackDedicatedAccountNumber).toMatch(/^\d{10}$/);
    expect(custMeRes.body.accountHolderName).toBe('Adaeze Okafor');
  }, 15000);

  it('mounts /api/v1/fleet/split-rules directly under fleet namespace and includes Daily/Monthly/Balance in /riders/shift-summary', async () => {
    const splitRes = await request(app)
      .post('/api/v1/fleet/split-rules')
      .set('Authorization', `Bearer ${fleetOwnerToken}`)
      .send({
        fleetOwnerId,
        riderUserId: riderId,
        riderSharePercent: 75,
        fleetOwnerSharePercent: 25,
      });

    expect(splitRes.status).toBe(200);
    expect(splitRes.body.rule.riderSharePercent).toBe(75);

    const listRes = await request(app)
      .get('/api/v1/fleet/split-rules')
      .set('Authorization', `Bearer ${fleetOwnerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.rules.length).toBeGreaterThanOrEqual(1);

    await Order.create({
      senderId: customerId,
      riderId,
      trackingCode: 'BNX-R6-001',
      vehicleType: 'bike',
      status: 'delivered',
      deliveredAt: new Date(),
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      baseFareKobo: 200000,
      distanceFareKobo: 50000,
      surgeFareKobo: 0,
      totalFareKobo: 250000,
      platformCommissionKobo: 50000,
      riderEarningKobo: 200000,
      estimatedDistanceKm: 4.5,
      pickup: {
        address: 'Yaba Tech Gate',
        landmark: 'Opposite Main Gate',
        contactName: 'Adaeze',
        contactPhone: '+2348066001122',
        pickupPin: '1234',
        location: toGeoJsonPoint({ lat: 6.518, lng: 3.371 }),
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Chidi',
          recipientPhone: '+2348066009999',
          dropoffAddress: 'Victoria Island',
          dropoffLandmark: 'Adetokunbo Ademola',
          dropoffLocation: toGeoJsonPoint({ lat: 6.428, lng: 3.421 }),
          packageDescription: 'Box',
          deliveryPin: '4321',
          status: 'delivered',
          deliveredAt: new Date(),
        },
      ],
    });

    const summaryRes = await request(app)
      .get('/api/v1/riders/shift-summary')
      .set('Authorization', `Bearer ${riderToken}`);

    expect(summaryRes.status).toBe(200);
    expect(Array.isArray(summaryRes.body.dailyPeriods)).toBe(true);
    expect(summaryRes.body.dailyPeriods.length).toBe(3);
    expect(Array.isArray(summaryRes.body.monthlyPeriods)).toBe(true);
    expect(summaryRes.body.todayBreakdown.baseFaresKobo).toBeGreaterThanOrEqual(200000);
    expect(summaryRes.body.balanceSummary.endingKobo).toBe(50000);
    expect(summaryRes.body.balanceSummary.nextWeeklyPayoutLabel).toBeTruthy();

    await FleetSplitRule.deleteMany({ fleetOwnerId });
    await WalletTransaction.deleteMany({});
  }, 15000);
});

