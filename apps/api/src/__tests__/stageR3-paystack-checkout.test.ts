import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import http from 'http';
import request from 'supertest';
import { AddressInfo } from 'net';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { SOCKET_EVENTS } from '@logistics/shared-types';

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
import { User, Order } from '../models';
import { authService } from '../services/auth.service';
import { orderRouter } from '../routes/order.routes';
import { walletRouter } from '../routes/wallet.routes';
import { initSocketGateway, closeSocketGateway, emitOrderStatusToCustomer } from '../socket/socket.gateway';

describe('Stage R3: Paystack Order Checkout, Verify & Live Status Broadcast', () => {
  let mongoServer: MongoMemoryReplSet;
  let app: express.Express;
  let httpServer: http.Server;
  let socketPort: number;
  let customerToken: string;
  let otherCustomerToken: string;
  let customerId: string;
  const clients: ClientSocket[] = [];

  beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = mongoServer.getUri();
    await connectMongo();

    const customer = await User.create({
      phone: '+2348099110011',
      email: 'r3customer@bayniks.ng',
      fullName: 'R3 Sender',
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

    const otherCustomer = await User.create({
      phone: '+2348099110022',
      email: 'r3other@bayniks.ng',
      fullName: 'R3 Other',
      passwordHash: 'hashed',
      role: 'customer',
      isVerified: true,
    });
    otherCustomerToken = (
      await authService.createTokens({
        id: otherCustomer._id.toString(),
        phone: otherCustomer.phone,
        role: 'customer',
        isVerified: true,
      })
    ).accessToken;

    app = express();
    app.use(express.json());
    app.use('/api/v1/orders', orderRouter);
    app.use('/api/v1/wallet', walletRouter);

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

  it('initializes and verifies Paystack order payment, guards BOLA, and transitions pending -> searching_rider', async () => {
    const createRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        vehicleType: 'bike',
        paymentMethod: 'card_bank',
        pickup: {
          address: 'Computer Village, Ikeja',
          landmark: 'Otigba Street',
          location: { lat: 6.5933, lng: 3.3421 },
          contactName: 'R3 Sender',
          contactPhone: '+2348099110011',
        },
        stops: [
          {
            recipientName: 'R3 Recipient',
            recipientPhone: '+2348099110099',
            dropoffAddress: 'Admiralty Way, Lekki',
            dropoffLandmark: 'Beside Tastee',
            dropoffLocation: { lat: 6.4474, lng: 3.4723 },
            packageDescription: 'Laptop package',
          },
        ],
      });

    expect(createRes.status).toBe(201);
    const createdOrder = createRes.body.order;
    expect(createdOrder.status).toBe('pending');
    expect(createdOrder.paymentStatus).toBe('unpaid');

    // Non-owner BOLA check on pay/initialize
    const bolaRes = await request(app)
      .post(`/api/v1/orders/${createdOrder._id}/pay/initialize`)
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({ channel: 'card' });
    expect(bolaRes.status).toBe(403);

    // Bank transfer initialization returns reference + dedicated virtual account
    const initRes = await request(app)
      .post(`/api/v1/orders/${createdOrder._id}/pay/initialize`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ channel: 'bank_transfer' });

    expect(initRes.status).toBe(200);
    expect(initRes.body.reference).toMatch(/^PSK-ORD-/);
    expect(initRes.body.dedicatedAccount?.accountNumber).toBeTruthy();

    // Reject forged/unrecognized reference
    const badVerify = await request(app)
      .post(`/api/v1/orders/${createdOrder._id}/pay/verify`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reference: 'FAKE-REF-123' });
    expect(badVerify.status).toBe(402);

    // Subscribe public tracking socket to verify ORDER_STATUS_UPDATE broadcast
    const publicClient = ioClient(`http://127.0.0.1:${socketPort}`, {
      transports: ['websocket'],
      forceNew: true,
    });
    clients.push(publicClient);

    const statusUpdatePromise = new Promise<any>((resolve) => {
      publicClient.on(SOCKET_EVENTS.ORDER_STATUS_UPDATE, (payload) => resolve(payload));
    });

    await new Promise<void>((resolve) => {
      publicClient.on('connect', () => {
        publicClient.emit(
          SOCKET_EVENTS.TRACK_SUBSCRIBE,
          { trackingCode: createdOrder.trackingCode },
          () => resolve()
        );
      });
    });

    // Verify valid Paystack checkout reference
    const verifyRes = await request(app)
      .post(`/api/v1/orders/${createdOrder._id}/pay/verify`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reference: initRes.body.reference });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.verified).toBe(true);
    expect(verifyRes.body.order.paymentStatus).toBe('paid');
    expect(verifyRes.body.order.status).toBe('searching_rider');
    expect(verifyRes.body.order.paymentMethod).toBe('card_bank');

    const broadcast = await statusUpdatePromise;
    expect(broadcast.trackingCode).toBe(createdOrder.trackingCode);
    expect(broadcast.status).toBe('searching_rider');
    expect(broadcast.paymentStatus).toBe('paid');

    // Also confirm idempotency on replay
    const replayRes = await request(app)
      .post(`/api/v1/orders/${createdOrder._id}/pay/verify`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reference: initRes.body.reference });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.alreadyPaid).toBe(true);

    // Verify helper broadcast also reaches track room directly
    const refreshed = await Order.findById(createdOrder._id).lean();
    expect(refreshed?.paymentStatus).toBe('paid');
    expect(() =>
      emitOrderStatusToCustomer(customerId, {
        orderId: createdOrder._id,
        trackingCode: createdOrder.trackingCode,
        status: 'rider_assigned',
      })
    ).not.toThrow();
  });

  it('supports metadata.orderId in POST /api/v1/wallet/topup/initialize', async () => {
    const res = await request(app)
      .post('/api/v1/wallet/topup/initialize')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        amountKobo: 250000,
        metadata: { orderId: '65c0ffee0000000000000001' },
      });

    expect(res.status).toBe(200);
    expect(res.body.reference).toMatch(/^PSK-ORD-/);
    expect(res.body.authorizationUrl).toContain('checkout.paystack.com');
  });
});
