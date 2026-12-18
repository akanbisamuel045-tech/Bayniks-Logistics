import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { connectMongo, disconnectMongo } from '../config/db';
import { closeRedis } from '../config/redis';
import { User, RiderProfile, Order } from '../models';
import { authService } from '../services/auth.service';
import { buildNigerianQueryVariants, extractNigerianHousePrefix } from '../providers/maps.provider';

const app = createApp();

describe('Nigerian Street Search Normalization & Scheduled Order Rider Pipeline', () => {
  let customerToken: string;
  let customerId: string;
  let riderToken: string;
  let riderId: string;

  beforeAll(async () => {
    await connectMongo();
    await User.deleteMany({ phone: { $in: ['+2348188881111', '+2348188882222'] } });
    await RiderProfile.deleteMany({ plateNumber: 'SCH-888-LG' });
    await Order.deleteMany({ 'pickup.contactPhone': '+2348188881111' });

    const customer = await User.create({
      fullName: 'Schedule Customer Tester',
      phone: '+2348188881111',
      role: 'customer',
      isVerified: true,
      passwordHash: 'hashed',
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

    const rider = await User.create({
      fullName: 'Schedule Rider Tester',
      phone: '+2348188882222',
      role: 'rider',
      isVerified: true,
      passwordHash: 'hashed',
    });
    riderId = rider._id.toString();
    await RiderProfile.create({
      userId: rider._id,
      vehicleType: 'bike',
      plateNumber: 'SCH-888-LG',
      ridersCardNumber: 'RC-SCH-888',
      ridersCardDocumentUrl: 'https://cdn.bayniks.ng/test-card.jpg',
      vehiclePhotoUrl: 'https://cdn.bayniks.ng/test-bike.jpg',
      kycStatus: 'approved',
      status: 'offline', // Approved rider who has not toggled online yet
      lastLocation: { type: 'Point', coordinates: [3.3635, 6.572] },
    });
    riderToken = (
      await authService.createTokens({
        id: riderId,
        role: 'rider',
        phone: rider.phone,
        isVerified: true,
      })
    ).accessToken;
  });

  afterAll(async () => {
    await Order.deleteMany({ senderId: customerId });
    await RiderProfile.deleteMany({ userId: riderId });
    await User.deleteMany({ _id: { $in: [customerId, riderId] } });
    await disconnectMongo();
    await closeRedis();
  });

  it('normalizes house-prefixed Nigerian street addresses cleanly', () => {
    const query = 'no 8, ajegunle street, onigbongbo, ikeja, lagos';
    expect(extractNigerianHousePrefix(query)?.toLowerCase()).toBe('no 8');

    const variants = buildNigerianQueryVariants(query);
    expect(variants[0]).toBe(query);
    expect(variants).toContain('ajegunle street, onigbongbo, ikeja, lagos');
    expect(variants).toContain('ajegunle street, onigbongbo, ikeja');
  });

  it('publishes scheduled order to GET /riders/scheduled-orders and lets approved offline rider accept it', async () => {
    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const createRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        vehicleType: 'bike',
        paymentMethod: 'pay_on_pickup',
        scheduledFor: futureIso,
        pickup: {
          address: 'No 8, Ajegunle Street, Onigbongbo, Ikeja, Lagos',
          landmark: 'Near Onigbongbo Health Center',
          location: { lat: 6.572, lng: 3.3635 },
          contactName: 'Schedule Customer Tester',
          contactPhone: '+2348188881111',
        },
        stops: [
          {
            recipientName: 'Bola Ade',
            recipientPhone: '+2348099991111',
            dropoffAddress: 'Victoria Island Towers, Plot 4, Adeola Odeku, Lagos',
            dropoffLandmark: 'Opposite Zenith Bank',
            dropoffLocation: { lat: 6.4281, lng: 3.4219 },
            packageDescription: 'Scheduled box',
          },
        ],
      });

    expect(createRes.status).toBe(201);
    const createdOrderId = createRes.body.order._id;
    const trackingCode = createRes.body.order.trackingCode;

    // Rider fetches scheduled orders pool and finds the newly scheduled order with enriched details
    const listRes = await request(app)
      .get('/api/v1/riders/scheduled-orders')
      .set('Authorization', `Bearer ${riderToken}`);
    expect(listRes.status).toBe(200);
    const match = listRes.body.orders.find((o: any) => o.orderId === createdOrderId);
    expect(match).toBeDefined();
    expect(match.trackingCode).toBe(trackingCode);
    expect(match.senderName).toBe('Schedule Customer Tester');
    expect(match.pickupLandmark).toBe('Near Onigbongbo Health Center');

    // Offline approved rider claims scheduled job cleanly via dispatch/respond
    const claimRes = await request(app)
      .post('/api/v1/dispatch/respond')
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ orderId: createdOrderId, action: 'accept' });
    expect(claimRes.status).toBe(200);
    expect(claimRes.body.order.status).toBe('rider_assigned');

    // Order is removed from open scheduled pool after being claimed
    const listAfter = await request(app)
      .get('/api/v1/riders/scheduled-orders')
      .set('Authorization', `Bearer ${riderToken}`);
    expect(listAfter.status).toBe(200);
    expect(listAfter.body.orders.some((o: any) => o.orderId === createdOrderId)).toBe(false);
  });
});

