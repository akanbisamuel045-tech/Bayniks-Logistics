import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { toGeoJsonPoint } from '@logistics/shared-types';

const redisKvStore = new Map<string, string>();
const redisSets = new Map<string, Set<string>>();

const mockRedisClient = {
  set: vi.fn(async (key: string, value: any, ...args: any[]) => {
    const isNx = args.includes('NX');
    if (isNx && redisKvStore.has(key)) return null;
    redisKvStore.set(key, String(value));
    return 'OK';
  }),
  get: vi.fn(async (key: string) => redisKvStore.get(key) || null),
  del: vi.fn(async (...keys: string[]) => {
    keys.forEach((k) => {
      redisKvStore.delete(k);
      redisSets.delete(k);
    });
    return keys.length;
  }),
  sadd: vi.fn(async (key: string, ...members: string[]) => {
    const set = redisSets.get(key) || new Set<string>();
    let added = 0;
    for (const m of members) {
      if (!set.has(m)) {
        set.add(m);
        added++;
      }
    }
    redisSets.set(key, set);
    return added;
  }),
  smembers: vi.fn(async (key: string) => Array.from(redisSets.get(key) || [])),
  expire: vi.fn(async () => 1),
  geosearch: vi.fn(async () => []),
  zrem: vi.fn(async () => 1),
  hset: vi.fn(async () => 1),
  hgetall: vi.fn(async () => ({})),
  quit: vi.fn(async () => 'OK'),
  status: 'ready',
};

vi.mock('../config/redis', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/redis')>();
  return {
    ...actual,
    getRedisClient: () => mockRedisClient as any,
    closeRedis: vi.fn().mockResolvedValue(undefined),
    checkRedisHealth: vi.fn().mockResolvedValue({ status: 'ok' }),
  };
});

import { connectMongo, disconnectMongo } from '../config/db';
import { Order, RiderProfile, User, Wallet } from '../models';
import { TermiiProvider, termiiProvider, clearMockNotifications } from '../providers/termii.provider';
import { notificationService } from '../services/notification.service';
import { dispatchService } from '../services/dispatch.service';
import {
  DISPATCH_NOTIFICATION_JOB,
  NOTIFICATIONS_QUEUE,
  NotificationsQueueLike,
  processNotificationJob,
  setNotificationsQueueForTesting,
} from '../queues/notifications.queue';
import {
  DispatchQueueLike,
  JOB_OFFER_TIMEOUT,
  cancelOfferTimeoutJob,
  processOfferTimeoutJob,
  setDispatchQueueForTesting,
} from '../queues/dispatch.queue';

describe('Stage R11: Durable BullMQ Workers & Termii WhatsApp Notification Pipeline', () => {
  let mongoServer: MongoMemoryReplSet;
  let customerId: any;
  let riderId: any;

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();
    await RiderProfile.syncIndexes();

    const customer = await User.create({
      fullName: 'Stage R11 Sender',
      phone: '+2348011122233',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });
    const rider = await User.create({
      fullName: 'Stage R11 Courier',
      phone: '+2348022233344',
      passwordHash: 'hashed',
      role: 'rider',
      isVerified: true,
    });

    customerId = customer._id;
    riderId = rider._id;

    await RiderProfile.create({
      userId: riderId,
      vehicleType: 'bike',
      plateNumber: 'KJA-R11-BQ',
      ridersCardNumber: 'RC-R11-BQ',
      ridersCardDocumentUrl: 'https://cdn.bayniks.ng/kyc/r11.jpg',
      kycStatus: 'approved',
      status: 'available',
      lastLocation: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
    });

    await Wallet.create({
      userId: riderId,
      balanceKobo: 50000,
      isDebtLocked: false,
    });
  }, 60000);

  afterAll(async () => {
    setNotificationsQueueForTesting(null);
    setDispatchQueueForTesting(null);
    await disconnectMongo();
    await mongoServer?.stop();
  }, 30000);

  beforeEach(() => {
    redisKvStore.clear();
    redisSets.clear();
    clearMockNotifications();
    setNotificationsQueueForTesting(null);
    setDispatchQueueForTesting(null);
    vi.restoreAllMocks();
  });

  it('installs bullmq dependency and eliminates in-process setTimeout activeTimers from dispatch.service.ts', () => {
    const pkgJson = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8')
    );
    expect(pkgJson.dependencies.bullmq).toBeDefined();

    const dispatchSrc = fs.readFileSync(
      path.resolve(__dirname, '../services/dispatch.service.ts'),
      'utf8'
    );
    expect(dispatchSrc).not.toContain('activeTimers');
    expect(dispatchSrc).not.toMatch(/\bsetTimeout\s*\(/);
    expect(dispatchSrc).toContain('scheduleOfferTimeoutJob');
    expect(dispatchSrc).toContain('cancelOfferTimeoutJob');
  });

  it('enqueues BOTH DND SMS and WhatsApp PIN notifications via BullMQ with exponential backoff and idempotency', async () => {
    const addedJobs: Array<{ name: string; data: any; opts: any }> = [];
    const fakeQueue: NotificationsQueueLike = {
      add: vi.fn(async (name, data, opts) => {
        addedJobs.push({ name, data, opts });
        return { id: opts?.jobId || `job-${addedJobs.length}` };
      }),
    };
    setNotificationsQueueForTesting(fakeQueue);

    const order = await Order.create({
      trackingCode: 'LGS-R11NOTIF',
      senderId: customerId,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'searching_rider',
      estimatedDistanceKm: 4.5,
      totalFareKobo: 180000,
      platformCommissionKobo: 27000,
      riderEarningKobo: 153000,
      pickup: {
        address: 'Allen Avenue, Ikeja',
        landmark: 'Opposite Alade Market',
        location: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
        contactName: 'Stage R11 Sender',
        contactPhone: '+2348011122233',
        pickupPin: '4912',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Seyi',
          recipientPhone: '+2348033344455',
          dropoffAddress: 'Victoria Island',
          dropoffLandmark: 'Eko Hotel Gate',
          dropoffLocation: toGeoJsonPoint({ lat: 6.4281, lng: 3.4219 }),
          packageDescription: 'Fragile Parcel',
          deliveryPin: '8371',
          status: 'pending',
        },
      ],
    });

    await notificationService.notifyOrderCreatedToSender(order as any, {
      includeWhatsapp: true,
    });

    expect(addedJobs).toHaveLength(2);
    expect(addedJobs[0]!.name).toBe(DISPATCH_NOTIFICATION_JOB);
    expect(addedJobs[0]!.data.channel).toBe('sms_dnd');
    expect(addedJobs[1]!.data.channel).toBe('whatsapp');
    expect(addedJobs[1]!.data.message).toContain('4912');
    expect(addedJobs[1]!.opts.attempts).toBe(4);
    expect(addedJobs[1]!.opts.backoff).toEqual({ type: 'exponential', delay: 1000 });
    expect(NOTIFICATIONS_QUEUE).toBe('notifications');

    // Second call must be blocked by 24h Redis idempotency lock across both channels
    await notificationService.notifyOrderCreatedToSender(order as any, {
      includeWhatsapp: true,
    });
    expect(addedJobs).toHaveLength(2);
  });

  it('throws retryable error from processNotificationJob on Termii failure and calls WhatsApp template endpoint in prod', async () => {
    const spy = vi
      .spyOn(termiiProvider, 'sendTransactionalAlert')
      .mockResolvedValueOnce(null);

    await expect(
      processNotificationJob({
        to: '+2348011122233',
        message: 'PIN 8371',
        channel: 'whatsapp',
        metadata: { trackingCode: 'LGS-R11FAIL' },
      })
    ).rejects.toThrow(/TERMII_NOTIFICATION_FAILED:whatsapp:LGS-R11FAIL/);
    expect(spy).toHaveBeenCalledTimes(1);

    // Verify WhatsApp template endpoint payload in production mode
    const prevEnv = process.env.NODE_ENV;
    const prevKey = process.env.TERMII_API_KEY;
    const prevDev = process.env.TERMII_WHATSAPP_DEVICE_ID;
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => 'ok',
      json: async () => ({ message_id: 'wa-msg-1' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      process.env.NODE_ENV = 'production';
      process.env.TERMII_API_KEY = 'termii-live-secret';
      process.env.TERMII_WHATSAPP_DEVICE_ID = 'wa-device-ng-01';

      const prodTermii = new TermiiProvider();
      const record = await prodTermii.sendTransactionalAlert({
        to: '+2348011122233',
        message: 'Your delivery PIN is 8371',
        channel: 'whatsapp',
        templateId: 'bayniks-pin-tmpl',
        templateData: { deliveryPin: '8371' },
        metadata: { trackingCode: 'LGS-R11WA' },
      });

      expect(record?.channel).toBe('whatsapp');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.ng.termii.com/api/send/template',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            phone_number: '2348011122233',
            device_id: 'wa-device-ng-01',
            template_id: 'bayniks-pin-tmpl',
            data: { deliveryPin: '8371' },
            api_key: 'termii-live-secret',
          }),
        })
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.TERMII_API_KEY = prevKey;
      process.env.TERMII_WHATSAPP_DEVICE_ID = prevDev;
    }
  });

  it('schedules BullMQ delayed job-offer-timeout, cancels on accept, and runs idempotent cascade only when unassigned', async () => {
    const delayedJobs: Array<{ name: string; data: any; opts: any }> = [];
    const removeMock = vi.fn(async () => {});

    const fakeDispatchQueue: DispatchQueueLike = {
      add: vi.fn(async (name, data, opts) => {
        delayedJobs.push({ name, data, opts });
        return { id: opts?.jobId };
      }),
      getJob: vi.fn(async () => ({ remove: removeMock })),
    };
    setDispatchQueueForTesting(fakeDispatchQueue);

    const order = await Order.create({
      trackingCode: 'LGS-R11DISP',
      senderId: customerId,
      vehicleType: 'bike',
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      status: 'searching_rider',
      estimatedDistanceKm: 3.1,
      totalFareKobo: 140000,
      platformCommissionKobo: 21000,
      riderEarningKobo: 119000,
      pickup: {
        address: 'Ikeja Hub',
        landmark: 'Opposite Slot',
        location: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }),
        contactName: 'Sender',
        contactPhone: '+2348011122233',
        pickupPin: '1122',
      },
      stops: [
        {
          sequenceNumber: 1,
          recipientName: 'Recip',
          recipientPhone: '+2348033344455',
          dropoffAddress: 'Yaba Tech',
          dropoffLandmark: 'Main Gate',
          dropoffLocation: toGeoJsonPoint({ lat: 6.5177, lng: 3.3748 }),
          packageDescription: 'Box',
          deliveryPin: '3344',
          status: 'pending',
        },
      ],
    });

    const match = await dispatchService.dispatchOrderToNearestRiders(order._id.toString());
    expect(match.matched).toBe(true);
    expect(delayedJobs).toHaveLength(1);
    expect(delayedJobs[0]!.name).toBe(JOB_OFFER_TIMEOUT);
    expect(delayedJobs[0]!.opts).toEqual({
      jobId: `offer-timeout-${order._id.toString()}`,
      delay: 30000,
    });

    // Timeout execution while searching_rider cascades cleanly and blacklists timed-out riders
    const cascadeMock = vi.fn(async () => ({ matched: false }));
    const resSearching = await processOfferTimeoutJob(
      {
        orderId: order._id.toString(),
        offeredRiders: [riderId.toString()],
      },
      { onCascadeDispatch: cascadeMock }
    );
    expect(resSearching).toEqual({ cascaded: true, matched: false });
    expect(cascadeMock).toHaveBeenCalledWith(order._id.toString());
    expect(redisSets.get(`dispatch:declined:${order._id.toString()}`)?.has(riderId.toString())).toBe(
      true
    );

    // Timeout execution after rider already accepted must be 100% idempotent no-op
    order.status = 'rider_assigned';
    order.riderId = riderId;
    await order.save();

    const cascadeSkipMock = vi.fn(async () => ({ matched: true }));
    const resAssigned = await processOfferTimeoutJob(
      {
        orderId: order._id.toString(),
        offeredRiders: [riderId.toString()],
      },
      { onCascadeDispatch: cascadeSkipMock }
    );
    expect(resAssigned).toEqual({
      cascaded: false,
      reason: 'ORDER_ALREADY_ASSIGNED_OR_CLOSED',
    });
    expect(cascadeSkipMock).not.toHaveBeenCalled();

    // Cancel timeout removes queued delayed BullMQ job
    removeMock.mockClear();
    await cancelOfferTimeoutJob(order._id.toString());
    expect(removeMock).toHaveBeenCalledTimes(1);
  });
});
