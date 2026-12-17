import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { connectMongo, disconnectMongo } from '../config/db';
import { getRedisClient, closeRedis } from '../config/redis';
import { User, Order, RiderProfile, AdminConfig, Wallet, PayoutTransaction, AdminAuditLog } from '../models';
import mongoose from 'mongoose';
import { authService } from '../services/auth.service';
import { toGeoJsonPoint } from '@logistics/shared-types';

const app = createApp();

describe('Stage 18: Super-Admin & Fleet Command Center ("God\'s Eye" Radar & Reassignment)', () => {
  let adminToken: string;
  let adminUserId: string;
  let fleetOwnerToken: string;
  let fleetOwnerUserId: string;

  let riderAId: string;
  let riderBId: string;
  let riderIndependentId: string;

  let riderAProfileId: string;
  let riderBProfileId: string;
  let pendingRiderProfileId: string;
  let pendingRiderUserId: string;
  let savedAdminConfig: any = null;

  beforeAll(async () => {
    await connectMongo();
    savedAdminConfig = await AdminConfig.findOne({ key: 'platform_default' }).lean();
    await User.deleteMany({ phone: { $regex: /^\+23481[23]/ } });
    await Order.deleteMany({ trackingCode: { $regex: /^LGS-ADM/ } });
    await RiderProfile.deleteMany({
      plateNumber: { $in: ['KJA-101-AD', 'KJA-102-BF', 'KJA-202-BF', 'IKJ-999-SP', 'APP-777-YY', 'ADM-999-NG'] },
    });
    await PayoutTransaction.deleteMany({ payoutId: { $regex: /^PAY-ADM-/ } });

    // 1. Create Super-Admin
    const adminUser = await User.create({
      fullName: 'Super Admin Officer',
      phone: '+2348120000001',
      role: 'admin',
      isVerified: true,
      passwordHash: 'hashedpassword',
    });
    adminUserId = adminUser._id.toString();
    const adminTokens = await authService.createTokens({
      id: adminUserId,
      role: 'admin',
      phone: adminUser.phone,
      isVerified: true,
    });
    adminToken = adminTokens.accessToken;

    // 2. Create Fleet Owner
    const fleetOwnerUser = await User.create({
      fullName: 'Alhaji Danladi Fleet Logistics',
      phone: '+2348120000002',
      role: 'fleet_owner',
      isVerified: true,
      passwordHash: 'hashedpassword',
    });
    fleetOwnerUserId = fleetOwnerUser._id.toString();
    const fleetTokens = await authService.createTokens({
      id: fleetOwnerUserId,
      role: 'fleet_owner',
      phone: fleetOwnerUser.phone,
      isVerified: true,
    });
    fleetOwnerToken = fleetTokens.accessToken;

    // 3. Create Rider A (Assigned to Fleet Owner)
    const riderAUser = await User.create({
      fullName: 'Rider A Danladi',
      phone: '+2348120000003',
      role: 'rider',
      isVerified: true,
      passwordHash: 'hashedpassword',
    });
    riderAId = riderAUser._id.toString();

    const riderAProfile = await RiderProfile.create({
      userId: riderAUser._id,
      fleetOwnerId: fleetOwnerUser._id,
      vehicleType: 'bike',
      plateNumber: 'KJA-101-AD',
      ridersCardNumber: 'CARD-101',
      ridersCardDocumentUrl: 'https://cdn.bayniks.com/docs/card101.pdf',
      kycStatus: 'approved',
      status: 'busy',
      lastLocation: toGeoJsonPoint({ lat: 6.5933, lng: 3.3421 }), // Ikeja
      lastSeenAt: new Date(),
    });
    riderAProfileId = riderAProfile._id.toString();

    // 4. Create Rider B (Assigned to Fleet Owner, Available for Reassignment)
    const riderBUser = await User.create({
      fullName: 'Rider B Fast',
      phone: '+2348120000004',
      role: 'rider',
      isVerified: true,
      passwordHash: 'hashedpassword',
    });
    riderBId = riderBUser._id.toString();

    const riderBProfile = await RiderProfile.create({
      userId: riderBUser._id,
      fleetOwnerId: fleetOwnerUser._id,
      vehicleType: 'bike',
      plateNumber: 'KJA-102-BF',
      ridersCardNumber: 'CARD-102',
      ridersCardDocumentUrl: 'https://cdn.bayniks.com/docs/card102.pdf',
      kycStatus: 'approved',
      status: 'available',
      lastLocation: toGeoJsonPoint({ lat: 6.6000, lng: 3.3500 }), // Ikeja
      lastSeenAt: new Date(),
    });
    riderBProfileId = riderBProfile._id.toString();

    // 5. Create Independent Rider (NOT in Fleet Owner's fleet, Flagged with Mock Location)
    const indUser = await User.create({
      fullName: 'Independent Rider Spoof',
      phone: '+2348120000005',
      role: 'rider',
      isVerified: true,
      passwordHash: 'hashedpassword',
    });
    riderIndependentId = indUser._id.toString();

    await RiderProfile.create({
      userId: indUser._id,
      fleetOwnerId: null,
      vehicleType: 'bike',
      plateNumber: 'IKJ-999-SP',
      ridersCardNumber: 'CARD-999',
      ridersCardDocumentUrl: 'https://cdn.bayniks.com/docs/card999.pdf',
      kycStatus: 'approved',
      status: 'busy',
      lastLocation: toGeoJsonPoint({ lat: 6.5186, lng: 3.3712 }), // Yaba
      lastSeenAt: new Date(),
    });

    // 6. Create Pending KYC Applicant Rider
    const pendingUser = await User.create({
      fullName: 'Applicant Rider Ibrahim',
      phone: '+2348120000006',
      role: 'rider',
      isVerified: false,
      passwordHash: 'hashedpassword',
    });

    const pendingProfile = await RiderProfile.create({
      userId: pendingUser._id,
      fleetOwnerId: null,
      vehicleType: 'bike',
      plateNumber: 'APP-777-YY',
      ridersCardNumber: 'CARD-777',
      ridersCardDocumentUrl: 'https://cdn.bayniks.com/docs/card777.pdf',
      kycStatus: 'pending',
      status: 'offline',
      lastLocation: toGeoJsonPoint({ lat: 6.5244, lng: 3.3792 }),
      lastSeenAt: new Date(),
    });
    pendingRiderProfileId = pendingProfile._id.toString();
    pendingRiderUserId = pendingUser._id.toString();

    // Set Redis Telemetry states:
    const redis = getRedisClient();
    // Rider B in available locations pool
    await redis.geoadd('riders:available:locations', 3.3500, 6.6000, riderBId);

    // Rider A telemetry
    await redis.hset(`rider:telemetry:${riderAId}`, {
      lat: '6.5933',
      lng: '3.3421',
      bearing: '45',
      speed: '38',
      isMockLocation: 'false',
      updatedAt: String(Date.now()),
    });

    // Independent Rider telemetry (FLAGGED WITH FAKE GPS / MOCK LOCATION)
    await redis.hset(`rider:telemetry:${riderIndependentId}`, {
      lat: '6.5186',
      lng: '3.3712',
      bearing: '180',
      speed: '22',
      isMockLocation: 'true',
      updatedAt: String(Date.now()),
    });
  });

  afterAll(async () => {
    await User.deleteMany({ phone: { $regex: /^\+23481[23]/ } });
    await RiderProfile.deleteMany({ plateNumber: { $in: ['KJA-101-AD', 'KJA-102-BF', 'KJA-202-BF', 'IKJ-999-SP', 'APP-777-YY', 'ADM-999-NG'] } });
    await Order.deleteMany({ trackingCode: { $regex: /^LGS-ADM/ } });
    await PayoutTransaction.deleteMany({ payoutId: { $regex: /^PAY-ADM-/ } });
    if (savedAdminConfig) {
      await AdminConfig.findOneAndUpdate(
        { key: 'platform_default' },
        {
          serviceAreas: savedAdminConfig.serviceAreas,
          pricing: savedAdminConfig.pricing,
          settings: savedAdminConfig.settings,
        },
        { upsert: true }
      );
    }

    const redis = getRedisClient();
    await redis.del(`rider:telemetry:${riderAId}`);
    await redis.del(`rider:telemetry:${riderBId}`);
    await redis.del(`rider:telemetry:${riderIndependentId}`);
    await redis.zrem('riders:available:locations', riderAId, riderBId, riderIndependentId);

    await closeRedis();
    await disconnectMongo();
  });

  describe('Suite 1: "God\'s Eye" Fleet Snapshot & Mock GPS Flag Detection', () => {
    it('returns the entire Lagos fleet for Super-Admin and flags mock location spoofers', async () => {
      const res = await request(app)
        .get('/api/v1/admin/fleet/live')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.onlineCount).toBeGreaterThanOrEqual(3);
      expect(res.body.busyCount).toBeGreaterThanOrEqual(2);
      expect(res.body.mockLocationFlaggedCount).toBeGreaterThanOrEqual(1);
      expect(res.body.pendingKycCount).toBeGreaterThanOrEqual(1);

      // Verify bikes array
      const bikes = res.body.bikes;
      expect(Array.isArray(bikes)).toBe(true);

      const indBike = bikes.find((b: any) => b.riderUserId === riderIndependentId);
      expect(indBike).toBeDefined();
      expect(indBike.isMockLocation).toBe(true);
      expect(indBike.lat).toBeCloseTo(6.5186, 2);
      expect(indBike.lng).toBeCloseTo(3.3712, 2);

      const riderABike = bikes.find((b: any) => b.riderUserId === riderAId);
      expect(riderABike).toBeDefined();
      expect(riderABike.isMockLocation).toBe(false);
      expect(riderABike.plateNumber).toBe('KJA-101-AD');
    });
  });

  describe('Suite 2: Fleet Owner Role Scoping Isolation', () => {
    it('scopes God\'s Eye snapshot strictly to the Fleet Owner\'s own motorcycles', async () => {
      const res = await request(app)
        .get('/api/v1/admin/fleet/live')
        .set('Authorization', `Bearer ${fleetOwnerToken}`);

      expect(res.status).toBe(200);
      const bikes = res.body.bikes;

      // Fleet Owner owns Rider A and Rider B
      const riderAFound = bikes.some((b: any) => b.riderUserId === riderAId);
      const riderBFound = bikes.some((b: any) => b.riderUserId === riderBId);
      expect(riderAFound).toBe(true);
      expect(riderBFound).toBe(true);

      // Independent rider MUST NOT be visible to this Fleet Owner
      const indFound = bikes.some((b: any) => b.riderUserId === riderIndependentId);
      expect(indFound).toBe(false);
    });
  });

  describe('Suite 3: Atomic Mid-Trip Emergency Order Reassignment', () => {
    let orderToReassignId: string;

    beforeAll(async () => {
      // Create a 2-stop active order assigned to Rider A
      const order = await Order.create({
        trackingCode: 'LGS-ADM001',
        senderId: adminUserId,
        riderId: riderAId,
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        paymentStatus: 'paid',
        status: 'in_transit',
        estimatedDistanceKm: 12.5,
        totalFareKobo: 350000,
        platformCommissionKobo: 70000,
        riderEarningKobo: 280000,
        pickup: {
          address: 'Ikeja Plaza',
          landmark: 'Opposite Slot',
          location: { type: 'Point', coordinates: [3.3421, 6.5933] },
          contactName: 'Manager Tunde',
          contactPhone: '+2348120000001',
          pickupPin: '4455',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Delivered Customer',
            recipientPhone: '+2348011112222',
            dropoffAddress: 'Maryland Mall',
            dropoffLandmark: 'Inside Mall',
            dropoffLocation: { type: 'Point', coordinates: [3.3678, 6.5722] },
            packageDescription: 'Shirt',
            deliveryPin: '1122',
            status: 'delivered', // Stop 1 already completed!
          },
          {
            sequenceNumber: 2,
            recipientName: 'Pending Customer',
            recipientPhone: '+2348033334444',
            dropoffAddress: 'Admiralty Way, Lekki',
            dropoffLandmark: 'Near Ebeano',
            dropoffLocation: { type: 'Point', coordinates: [3.4723, 6.4474] },
            packageDescription: 'Jeans',
            deliveryPin: '3344',
            status: 'pending', // Stop 2 awaiting delivery
          },
        ],
      });
      orderToReassignId = order._id.toString();
    });

    it('rejects reassignment if replacement rider is not approved or not available', async () => {
      // Trying to assign to pending unverified applicant rider
      const res = await request(app)
        .post(`/api/v1/admin/orders/${orderToReassignId}/reassign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          newRiderUserId: pendingRiderUserId, // profile exists, but not approved
          reason: 'Emergency breakdown',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('RIDER_NOT_APPROVED');
    });

    it('atomically reassigns order from Rider A to Rider B, preserving delivered stops and PINs', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/orders/${orderToReassignId}/reassign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          newRiderUserId: riderBId,
          reason: 'Rider A flat tire on Mobolaji Bank Anthony Way',
        });

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('successfully reassigned');
      expect(res.body.previousRiderId).toBe(riderAId);
      expect(res.body.newRiderId).toBe(riderBId);

      // Verify Order document in MongoDB
      const updatedOrder = await Order.findById(orderToReassignId);
      expect(updatedOrder).not.toBeNull();
      expect(updatedOrder?.riderId?.toString()).toBe(riderBId);

      // CRITICAL PRESERVATION: Stop #1 remains delivered, Stop #2 remains pending with intact PINs
      expect(updatedOrder?.stops[0]?.status).toBe('delivered');
      expect(updatedOrder?.stops[0]?.deliveryPin).toBe('1122');
      expect(updatedOrder?.stops[1]?.status).toBe('pending');
      expect(updatedOrder?.stops[1]?.deliveryPin).toBe('3344');
      expect(updatedOrder?.pickup.pickupPin).toBe('4455');

      // Verify Rider Profiles updated
      const profileA = await RiderProfile.findOne({ userId: riderAId });
      expect(profileA?.status).toBe('available'); // Freed from busy

      const profileB = await RiderProfile.findOne({ userId: riderBId });
      expect(profileB?.status).toBe('busy'); // Locked to busy

      // Verify Redis: Rider B removed from available pool
      const redis = getRedisClient();
      const inPool = await redis.zscore('riders:available:locations', riderBId);
      expect(inPool).toBeNull();

      // Verify Redis telemetry activeOrderId set for Rider B
      const bTelemetry = await redis.hgetall(`rider:telemetry:${riderBId}`);
      expect(bTelemetry.activeOrderId).toBe(orderToReassignId);
      expect(bTelemetry.trackingCode).toBe('LGS-ADM001');
    });
  });

  describe('Suite 4: Admin KYC Approval & Rejection Queue', () => {
    it('GET /api/v1/admin/kyc/pending lists applicants in the verification queue', async () => {
      const res = await request(app)
        .get('/api/v1/admin/kyc/pending')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.pendingCount).toBeGreaterThanOrEqual(1);
      const found = res.body.riders.find((r: any) => r.id === pendingRiderProfileId);
      expect(found).toBeDefined();
      expect(found.plateNumber).toBe('APP-777-YY');
    });

    it('PATCH /api/v1/admin/kyc/:riderProfileId approves applicant rider KYC', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/kyc/${pendingRiderProfileId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'approved',
        });

      expect(res.status).toBe(200);
      expect(res.body.profile.kycStatus).toBe('approved');

      const profile = await RiderProfile.findById(pendingRiderProfileId);
      expect(profile?.kycStatus).toBe('approved');
    });
  });

  describe('Suite 5: Admin Dashboard Snapshot, Config Persistence & Dispute Resolution', () => {
    it('GET /api/v1/admin/dashboard/snapshot returns unified live KPIs, 8 service areas, and non-secret integrations', async () => {
      const res = await request(app)
        .get('/api/v1/admin/dashboard/snapshot?range=all')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const snap = res.body;
      expect(snap).toBeDefined();
      expect(snap.summary.totalDeliveries).toBeGreaterThanOrEqual(1);
      expect(snap.serviceAreas.length).toBeGreaterThanOrEqual(8);
      expect(snap.pricing.defaultBaseFareKobo).toBeGreaterThan(0);
      expect(Array.isArray(snap.integrations)).toBe(true);
      const serialized = JSON.stringify(snap.integrations);
      expect(serialized).not.toContain('test-secret');
    });

    it('PATCH /api/v1/admin/config persists pricing & service area updates in MongoDB', async () => {
      const res = await request(app)
        .patch('/api/v1/admin/config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          pricing: {
            defaultBaseFareKobo: 150000,
            perKmRateKobo: 20000,
            commissionPercent: 18,
            maxActiveOrdersPerRider: 3,
            weightSurcharges: [],
            promotions: [],
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.config.pricing.defaultBaseFareKobo).toBe(150000);
      expect(res.body.config.pricing.commissionPercent).toBe(18);
    });

    it('PATCH /api/v1/admin/disputes/:orderId/:disputeId resolves an open order dispute', async () => {
      const disputedOrder = await Order.create({
        trackingCode: 'LGS-ADMDSP01',
        senderId: adminUserId,
        riderId: riderBId,
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        paymentStatus: 'paid',
        status: 'delivered',
        estimatedDistanceKm: 4.2,
        totalFareKobo: 180000,
        platformCommissionKobo: 36000,
        riderEarningKobo: 144000,
        pickup: {
          address: 'Yaba Tech Gate',
          landmark: 'Main Gate',
          location: { type: 'Point', coordinates: [3.3741, 6.5178] },
          contactName: 'Ada',
          contactPhone: '+2348011110000',
          pickupPin: '1234',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Chidi',
            recipientPhone: '+2348022220000',
            dropoffAddress: 'Surulere Stadium',
            dropoffLandmark: 'National Stadium',
            dropoffLocation: { type: 'Point', coordinates: [3.3612, 6.4972] },
            packageDescription: 'Box',
            deliveryPin: '5678',
            status: 'delivered',
          },
        ],
        disputes: [
          {
            customerId: adminUserId,
            riderId: riderBId,
            topic: 'Late arrival',
            details: 'Traffic delay on corridor',
            status: 'open',
            createdAt: new Date(),
          },
        ],
      });

      const disputeId = (disputedOrder.disputes[0] as any)._id.toString();
      const res = await request(app)
        .patch(`/api/v1/admin/disputes/${disputedOrder._id.toString()}/${disputeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ resolutionNote: 'Credited wallet courtesy voucher' });

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('resolved');

      const reloaded = await Order.findById(disputedOrder._id);
      expect((reloaded?.disputes[0] as any).status).toBe('resolved');
    });

    it('POST /api/v1/admin/orders/:orderId/reassign manually assigns an available rider to a searching_rider order', async () => {
      const searchingOrder = await Order.create({
        trackingCode: 'LGS-ADMSRC01',
        senderId: adminUserId,
        riderId: null,
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        paymentStatus: 'paid',
        status: 'searching_rider',
        estimatedDistanceKm: 5.5,
        totalFareKobo: 220000,
        platformCommissionKobo: 44000,
        riderEarningKobo: 176000,
        pickup: {
          address: 'Allen Avenue',
          landmark: 'Roundabout',
          location: { type: 'Point', coordinates: [3.3512, 6.6018] },
          contactName: 'Tolu',
          contactPhone: '+2348011119999',
          pickupPin: '9012',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Bola',
            recipientPhone: '+2348022229999',
            dropoffAddress: 'Ikeja Mall',
            dropoffLandmark: 'Main Gate',
            dropoffLocation: { type: 'Point', coordinates: [3.358, 6.614] },
            packageDescription: 'Parcel',
            deliveryPin: '3456',
            status: 'pending',
          },
        ],
      });

      const res = await request(app)
        .post(`/api/v1/admin/orders/${searchingOrder._id.toString()}/reassign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          newRiderUserId: riderAId,
          reason: 'Manual dispatch assignment by Admin',
        });

      expect(res.status).toBe(200);
      expect(res.body.newRiderId).toBe(riderAId);

      const updatedOrder = await Order.findById(searchingOrder._id);
      expect(updatedOrder?.status).toBe('rider_assigned');
      expect(updatedOrder?.riderId?.toString()).toBe(riderAId);

      // Verify GET /fleet/live falls back to MongoDB activeOrderId even if Redis lacks activeOrderId
      const redis = getRedisClient();
      await redis.hdel(`rider:telemetry:${riderAId}`, 'activeOrderId', 'trackingCode');
      const liveRes = await request(app)
        .get('/api/v1/admin/fleet/live')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(liveRes.status).toBe(200);
      const bikeA = liveRes.body.bikes.find((b: any) => b.riderUserId === riderAId);
      expect(bikeA?.activeOrderId).toBe(searchingOrder._id.toString());
      expect(bikeA?.activeTrackingCode).toBe('LGS-ADMSRC01');
    });

    it('PATCH /api/v1/admin/config persists pricing.promotions and snapshot reconciles payouts & Paystack status', async () => {
      const cfgRes = await request(app)
        .patch('/api/v1/admin/config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          pricing: {
            defaultBaseFareKobo: 140000,
            perKmRateKobo: 18000,
            commissionPercent: 20,
            maxActiveOrdersPerRider: 3,
            weightSurcharges: [],
            promotions: [
              {
                id: 'lagos20',
                code: 'LAGOS20',
                description: '20% express promo',
                discountPercent: 20,
                maxDiscountKobo: 100000,
                status: 'active',
                usageCount: 0,
              },
            ],
          },
        });

      expect(cfgRes.status).toBe(200);
      expect(cfgRes.body.config.pricing.promotions).toHaveLength(1);
      expect(cfgRes.body.config.pricing.promotions[0].code).toBe('LAGOS20');

      const snapRes = await request(app)
        .get('/api/v1/admin/dashboard/snapshot?range=all')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(snapRes.status).toBe(200);
      expect(snapRes.body.pricing.promotions[0].code).toBe('LAGOS20');
      const trendPayoutTotal = snapRes.body.revenueTrend.reduce(
        (sum: number, p: any) => sum + Number(p.payoutKobo || 0),
        0
      );
      expect(trendPayoutTotal).toBeLessThanOrEqual(snapRes.body.summary.totalPayoutsPaidKobo);
      const paystackInteg = snapRes.body.integrations.find((i: any) => i.id === 'paystack');
      expect(paystackInteg).toBeDefined();
      expect(paystackInteg.details).not.toBe('Sandbox/Local Mode');
    });

    it('snapshot preserves Archived Courier fallback on deleted riderId and includes vendor senders in customers', async () => {
      const archivedRiderOid = new mongoose.Types.ObjectId();
      const vendorSender = await User.create({
        fullName: 'Kemi Vendor Hub Test',
        phone: '+2348129998877',
        email: 'vendor-admtest@bayniks.com',
        role: 'vendor',
        isVerified: true,
        passwordHash: 'hashedpassword',
      });

      await Order.create({
        trackingCode: 'LGS-ADMARCH01',
        senderId: vendorSender._id,
        riderId: archivedRiderOid,
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        paymentStatus: 'paid',
        status: 'delivered',
        estimatedDistanceKm: 3.1,
        totalFareKobo: 150000,
        platformCommissionKobo: 30000,
        riderEarningKobo: 120000,
        pickup: {
          address: 'Balogun Market',
          landmark: 'Marina Gate',
          location: { type: 'Point', coordinates: [3.3895, 6.453] },
          contactName: 'Kemi',
          contactPhone: '+2348129998877',
          pickupPin: '1122',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Ngozi',
            recipientPhone: '+2348120001122',
            dropoffAddress: 'Ikoyi Bridge',
            dropoffLandmark: 'Roundabout',
            dropoffLocation: { type: 'Point', coordinates: [3.434, 6.4549] },
            packageDescription: 'Box',
            deliveryPin: '9988',
            status: 'delivered',
          },
        ],
      });

      const archivedSenderOid = new mongoose.Types.ObjectId();
      await Order.create({
        trackingCode: 'LGS-ADMSND01',
        senderId: archivedSenderOid,
        riderId: archivedRiderOid,
        vehicleType: 'bike',
        paymentMethod: 'wallet',
        paymentStatus: 'paid',
        status: 'delivered',
        estimatedDistanceKm: 2.5,
        totalFareKobo: 120000,
        platformCommissionKobo: 24000,
        riderEarningKobo: 96000,
        pickup: {
          address: 'Yaba Hub',
          landmark: 'Herbert Macaulay Way',
          location: { type: 'Point', coordinates: [3.377, 6.5095] },
          contactName: 'Kainul Archived Test',
          contactPhone: '+2348121112233',
          pickupPin: '2233',
        },
        stops: [
          {
            sequenceNumber: 1,
            recipientName: 'Bola',
            recipientPhone: '+2348123334455',
            dropoffAddress: 'Surulere Stadium',
            dropoffLandmark: 'Main Gate',
            dropoffLocation: { type: 'Point', coordinates: [3.361, 6.497] },
            packageDescription: 'Envelope',
            deliveryPin: '4455',
            status: 'delivered',
          },
        ],
      });

      const snapRes = await request(app)
        .get('/api/v1/admin/dashboard/snapshot?range=all')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(snapRes.status).toBe(200);
      const delItem = snapRes.body.deliveries.find((d: any) => d.trackingCode === 'LGS-ADMARCH01');
      expect(delItem).toBeDefined();
      expect(delItem.riderId).toBe(archivedRiderOid.toString());
      expect(delItem.riderName).toMatch(/^Archived Courier \(#/);

      const vendorCustomer = snapRes.body.customers.find((c: any) => c.id === vendorSender._id.toString());
      expect(vendorCustomer).toBeDefined();
      expect(vendorCustomer.role).toBe('vendor');
      expect(vendorCustomer.totalOrders).toBe(1);

      const archivedCustomer = snapRes.body.customers.find((c: any) => c.id === archivedSenderOid.toString());
      expect(archivedCustomer).toBeDefined();
      expect(archivedCustomer.fullName).toBe('Kainul Archived Test');
      expect(archivedCustomer.totalOrders).toBe(1);
    });
  });

  describe('Suite 6: Full-Stack Section 4 Admin Operations, Finance, Support, Staff & Audit Logs', () => {
    it('supports manual order creation, atomic refund, rider onboarding, force_offline, debt-lock, wallet adjust, customer status, payout lifecycle, support notes, staff RBAC & audit logs', async () => {
      // 1. Onboard new rider
      const onboardRes = await request(app)
        .post('/api/v1/admin/riders')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Onboarded Rider Nine',
          phone: '+2348130009999',
          email: 'rider9-admtest@bayniks.com',
          plateNumber: 'ADM-999-NG',
          ridersCardNumber: 'LAG-ADM-999',
          homeDepot: 'Ikeja Hub',
          kycStatus: 'approved',
        });
      expect(onboardRes.status).toBe(201);
      const newRiderUserId = onboardRes.body.user._id;
      const newRiderProfileId = onboardRes.body.profile._id;

      // 2. Force offline without rejecting KYC, then debt-lock toggle
      await RiderProfile.findByIdAndUpdate(newRiderProfileId, { status: 'available' });
      const forceOffRes = await request(app)
        .patch(`/api/v1/admin/riders/${newRiderProfileId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'force_offline' });
      expect(forceOffRes.status).toBe(200);
      expect(forceOffRes.body.profile.status).toBe('offline');
      expect(forceOffRes.body.profile.kycStatus).toBe('approved');

      const lockRes = await request(app)
        .patch(`/api/v1/admin/riders/${newRiderProfileId}/debt-lock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isDebtLocked: true });
      expect(lockRes.status).toBe(200);
      expect(lockRes.body.wallet.isDebtLocked).toBe(true);

      const unlockRes = await request(app)
        .patch(`/api/v1/admin/riders/${newRiderProfileId}/debt-lock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isDebtLocked: false });
      expect(unlockRes.status).toBe(200);
      expect(unlockRes.body.wallet.isDebtLocked).toBe(false);

      // 3. Atomic Wallet credit + debit + insufficient balance check
      const creditRes = await request(app)
        .post(`/api/v1/admin/wallets/${newRiderUserId}/adjust`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ direction: 'credit', amountKobo: 500000, reason: 'Onboarding bonus' });
      expect(creditRes.status).toBe(200);
      expect(creditRes.body.wallet.balanceKobo).toBe(500000);

      const badDebitRes = await request(app)
        .post(`/api/v1/admin/wallets/${newRiderUserId}/adjust`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ direction: 'debit', amountKobo: 900000, reason: 'Too much' });
      expect(badDebitRes.status).toBe(400);

      // 4. Initiate rider payout + mark failed (refunds wallet atomically)
      const payoutInitRes = await request(app)
        .post('/api/v1/admin/payouts/initiate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ riderUserId: newRiderUserId, amountKobo: 200000 });
      expect(payoutInitRes.status).toBe(201);
      expect(payoutInitRes.body.payout.payoutId).toMatch(/^PAY-ADM-/);

      const walletAfterPayout = await Wallet.findOne({ userId: newRiderUserId });
      expect(walletAfterPayout?.balanceKobo).toBe(300000);

      const failPayoutRes = await request(app)
        .patch(`/api/v1/admin/payouts/${payoutInitRes.body.payout._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'failed', failureReason: 'Bank timeout' });
      expect(failPayoutRes.status).toBe(200);
      const walletAfterFail = await Wallet.findOne({ userId: newRiderUserId });
      expect(walletAfterFail?.balanceKobo).toBe(500000);

      // 5. Create Manual Dispatch Order & Refund it atomically
      const manualOrderRes = await request(app)
        .post('/api/v1/admin/orders/manual')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          customerName: 'Phone Booking Sender',
          customerPhone: '+2348130008888',
          pickupAddress: 'Ikeja City Mall',
          pickupLandmark: 'Alausa Gate',
          dropoffAddress: 'Victoria Island',
          dropoffLandmark: 'Adeola Odeku',
          recipientName: 'Ngozi',
          recipientPhone: '+2348130007777',
          packageDescription: 'Box of documents',
          totalFareKobo: 250000,
          paymentMethod: 'pay_on_pickup',
          paymentStatus: 'paid',
        });
      expect(manualOrderRes.status).toBe(201);
      const manualOrderId = manualOrderRes.body.order._id;
      const manualSenderId = manualOrderRes.body.order.senderId;

      // Mark order as LGS-ADM-MANUAL cleanup prefix not needed if we clean by id or refund test:
      const refundRes = await request(app)
        .post(`/api/v1/admin/orders/${manualOrderId}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Customer cancelled phone order' });
      expect(refundRes.status).toBe(200);
      expect(refundRes.body.order.paymentStatus).toBe('refunded');
      const senderWallet = await Wallet.findOne({ userId: manualSenderId });
      expect(senderWallet?.balanceKobo).toBe(250000);

      // 6. Customer status toggle (verify / suspend)
      const custToggleRes = await request(app)
        .patch(`/api/v1/admin/customers/${manualSenderId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isSuspended: true, isVerified: true });
      expect(custToggleRes.status).toBe(200);
      expect(custToggleRes.body.user.isSuspended).toBe(true);

      // 7. Support ticket log + reply note + resolve
      const ticketRes = await request(app)
        .post('/api/v1/admin/support/tickets')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          orderId: manualOrderId,
          kind: 'dispute',
          topic: 'Late pickup',
          details: 'Sender waited 20 mins',
        });
      expect(ticketRes.status).toBe(201);
      const newDispId = ticketRes.body.order.disputes[0]._id;

      const replyRes = await request(app)
        .post(`/api/v1/admin/disputes/${manualOrderId}/${newDispId}/reply`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ text: 'Called sender and issued refund', resolve: true });
      expect(replyRes.status).toBe(200);
      expect(replyRes.body.order.disputes[0].status).toBe('resolved');
      expect(replyRes.body.order.disputes[0].notes).toHaveLength(1);

      // 8. Staff invite & role/suspend update
      const inviteRes = await request(app)
        .post('/api/v1/admin/staff')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Dispatch Lead',
          phone: '+2348130006666',
          email: 'dispatcher-admtest@bayniks.com',
          role: 'dispatcher',
          password: 'Password123!',
        });
      expect(inviteRes.status).toBe(201);
      const staffId = inviteRes.body.staff._id;

      const staffUpdateRes = await request(app)
        .patch(`/api/v1/admin/staff/${staffId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'support_agent', isSuspended: true });
      expect(staffUpdateRes.status).toBe(200);
      expect(staffUpdateRes.body.staff.role).toBe('support_agent');
      expect(staffUpdateRes.body.staff.isSuspended).toBe(true);

      // 9. Snapshot includes analytics & auditLogs
      const snapRes = await request(app)
        .get('/api/v1/admin/dashboard/snapshot?range=all')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(snapRes.status).toBe(200);
      expect(snapRes.body.analytics).toBeDefined();
      expect(snapRes.body.analytics.sla).toBeDefined();
      expect(Array.isArray(snapRes.body.analytics.topCorridors)).toBe(true);
      expect(Array.isArray(snapRes.body.analytics.riderLeaderboard)).toBe(true);
      expect(Array.isArray(snapRes.body.auditLogs)).toBe(true);
      expect(snapRes.body.auditLogs.length).toBeGreaterThanOrEqual(5);

      // Clean up manual order
      await Order.findByIdAndDelete(manualOrderId);
    }, 30000);

    it('enforces customer suspension immediately across existing JWT, login, and refresh; persists full KYC docs; updates live pricing from AdminConfig; and handles rider status by userId or orphan profileId', async () => {
      // 1. Orphan RiderProfile (deleted User) still returns non-empty profileId and accepts suspend/force_offline
      const orphanUserId = new mongoose.Types.ObjectId();
      const orphanProfile = await RiderProfile.create({
        userId: orphanUserId,
        vehicleType: 'bike',
        plateNumber: 'KJA-ORP-91',
        ridersCardNumber: 'RC-ORPHAN-91',
        ridersCardDocumentUrl: 'https://cdn.bayniks.com/docs/orphan.pdf',
        kycStatus: 'approved',
        status: 'available',
      });

      const snapOrphan = await request(app)
        .get('/api/v1/admin/dashboard/snapshot?range=all')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(snapOrphan.status).toBe(200);
      const foundOrphan = snapOrphan.body.riders.find((r: any) => r.plateNumber === 'KJA-ORP-91');
      expect(foundOrphan).toBeDefined();
      expect(foundOrphan.profileId).toBe(orphanProfile._id.toString());

      const byUserIdRes = await request(app)
        .patch(`/api/v1/admin/riders/${orphanUserId.toString()}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'force_offline' });
      expect(byUserIdRes.status).toBe(200);
      expect(byUserIdRes.body.profile.status).toBe('offline');
      await RiderProfile.findByIdAndDelete(orphanProfile._id);

      // 2. Upload image -> MongoDB asset serving + Rider full 7-doc KYC onboarding
      const kycRiderPass = 'RiderDocPass2026!';
      const kycPhone = '+2348140008811';
      await RiderProfile.deleteMany({ plateNumber: { $in: ['KJA-777-DC', 'KJA-ORP-91'] } });
      await User.deleteMany({ phone: { $in: [kycPhone, '+2348140009922'] } });
      await request(app).post('/api/v1/auth/register').send({
        fullName: 'Full Doc Applicant',
        phone: kycPhone,
        email: 'fulldoc@bayniks.com',
        password: kycRiderPass,
        role: 'rider',
      });
      const kycRiderUser = await User.findOneAndUpdate(
        { phone: kycPhone },
        { isVerified: true },
        { new: true }
      );
      const kycLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: kycPhone, password: kycRiderPass });
      const kycToken = kycLogin.body.accessToken;

      const samplePngB64 =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const uploadRes = await request(app)
        .post('/api/v1/uploads/image')
        .set('Authorization', `Bearer ${kycToken}`)
        .send({ imageBase64: samplePngB64, filename: 'nin-test.png', folder: 'kyc' });
      expect(uploadRes.status).toBe(201);
      expect(uploadRes.body.url).toContain('/uploads/kyc/');

      const assetPath = new URL(uploadRes.body.url).pathname;
      const assetFetch = await request(app).get(assetPath);
      expect(assetFetch.status).toBe(200);
      expect(assetFetch.headers['content-type']).toContain('image/png');

      const onboardRes = await request(app)
        .post('/api/v1/riders/onboard')
        .set('Authorization', `Bearer ${kycToken}`)
        .send({
          vehicleType: 'bike',
          plateNumber: 'KJA-777-DC',
          ridersCardNumber: 'LASR-777-DOC',
          ridersCardDocumentUrl: uploadRes.body.url,
          vehiclePhotoUrl: uploadRes.body.url,
          nin: '12345678901',
          ninDocumentUrl: uploadRes.body.url,
          profilePhotoUrl: uploadRes.body.url,
          insuranceDocumentUrl: uploadRes.body.url,
          lasdriDocumentUrl: uploadRes.body.url,
          hackneyPermitUrl: uploadRes.body.url,
          residentialAddress: '12 Allen Avenue, Ikeja',
        });
      expect(onboardRes.status).toBe(201);

      const pendingRes = await request(app)
        .get('/api/v1/admin/kyc/pending')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pendingRes.status).toBe(200);
      const pendingDoc = pendingRes.body.riders.find((r: any) => r.plateNumber === 'KJA-777-DC');
      expect(pendingDoc).toBeDefined();
      expect(pendingDoc.kycDocuments.nin).toBe('12345678901');
      expect(pendingDoc.kycDocuments.hackneyPermitUrl).toBe(uploadRes.body.url);

      // 3. Customer Suspension Enforcement across existing JWT, login, refresh, and order creation
      const custPhone = '+2348140009922';
      const custPass = 'CustSuspend2026!';
      await request(app).post('/api/v1/auth/register').send({
        fullName: 'Suspendable Customer',
        phone: custPhone,
        email: 'suspendcust@bayniks.com',
        password: custPass,
        role: 'customer',
      });
      const custUser = await User.findOneAndUpdate(
        { phone: custPhone },
        { isVerified: true },
        { new: true }
      );
      const custLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: custPhone, password: custPass });
      expect(custLogin.status).toBe(200);
      const custToken = custLogin.body.accessToken;
      const custRefresh = custLogin.body.refreshToken;

      const suspendCustRes = await request(app)
        .patch(`/api/v1/admin/customers/${custUser!._id.toString()}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isSuspended: true });
      expect(suspendCustRes.status).toBe(200);

      // Existing JWT must be blocked with 403 ACCOUNT_SUSPENDED
      const blockedOrderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${custToken}`)
        .send({
          vehicleType: 'bike',
          paymentMethod: 'pay_on_pickup',
          pickup: {
            address: 'Computer Village, Ikeja',
            landmark: 'Otigba Street',
            location: { lat: 6.5933, lng: 3.3421 },
          },
          stops: [
            {
              recipientName: 'Jane',
              recipientPhone: '+2348099998888',
              dropoffAddress: 'Yaba Tech',
              dropoffLandmark: 'Main Gate',
              dropoffLocation: { lat: 6.5186, lng: 3.3712 },
              packageDescription: 'Box',
            },
          ],
        });
      expect(blockedOrderRes.status).toBe(403);
      expect(blockedOrderRes.body.code).toBe('ACCOUNT_SUSPENDED');

      const blockedLoginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: custPhone, password: custPass });
      expect(blockedLoginRes.status).toBe(403);
      expect(blockedLoginRes.body.code).toBe('ACCOUNT_SUSPENDED');

      const blockedRefreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: custRefresh });
      expect(blockedRefreshRes.status).toBe(403);
      expect(blockedRefreshRes.body.code).toBe('ACCOUNT_SUSPENDED');

      // Reactivate customer -> login succeeds again
      await request(app)
        .patch(`/api/v1/admin/customers/${custUser!._id.toString()}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isSuspended: false });
      const reactivatedLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: custPhone, password: custPass });
      expect(reactivatedLogin.status).toBe(200);

      // 4. Live Pricing Config & AdminConfig -> Customer Estimate integration
      const updatePriceRes = await request(app)
        .patch('/api/v1/admin/config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          pricing: {
            defaultBaseFareKobo: 250000,
            perKmRateKobo: 25000,
            commissionPercent: 18,
            maxActiveOrdersPerRider: 3,
            weightSurcharges: [],
            promotions: [],
          },
          serviceAreas: [
            {
              id: 'ZN-101',
              name: 'Ikeja',
              city: 'Lagos',
              zoneType: 'Core Metro',
              status: 'active',
              surgeMultiplier: 1.5,
              baseFareKobo: 250000,
              operatingHours: '06:00 - 22:00 WAT',
              center: { lat: 6.5933, lng: 3.3421 },
              radiusKm: 6,
            },
          ],
        });
      expect(updatePriceRes.status).toBe(200);

      const liveConfigRes = await request(app).get('/api/v1/pricing/config');
      expect(liveConfigRes.status).toBe(200);
      expect(liveConfigRes.body.defaultBaseFareKobo).toBe(250000);

      const estRes = await request(app)
        .post('/api/v1/pricing/estimate')
        .send({
          vehicleType: 'bike',
          pickup: { address: 'Ikeja', location: { lat: 6.5933, lng: 3.3421 } },
          stops: [{ address: 'Yaba', location: { lat: 6.5186, lng: 3.3712 } }],
        });
      expect(estRes.status).toBe(200);
      expect(estRes.body.baseFareKobo).toBe(250000);
      expect(estRes.body.surgeMultiplier).toBe(1.5);
      expect(estRes.body.appliedZoneName).toBe('Ikeja');

      await RiderProfile.findOneAndDelete({ userId: kycRiderUser!._id });
      await User.findByIdAndDelete(kycRiderUser!._id);
      await User.findByIdAndDelete(custUser!._id);
    }, 30000);
  });

  describe('Suite 7: Rider Reactivation Sync & Debt Lock Enforcement', () => {
    it('clears stale Redis suspension flag on reactivation/KYC approval and enforces debt lock offline state', async () => {
      const redis = getRedisClient();
      const riderUserDoc = await User.findById(riderAId);
      expect(riderUserDoc).not.toBeNull();
      const riderATokens = await authService.createTokens({
        id: riderAId,
        role: 'rider',
        phone: riderUserDoc!.phone,
        isVerified: true,
      });
      const riderAToken = riderATokens.accessToken;

      // 1. Seed a suspended rider with a stale Redis key
      await User.findByIdAndUpdate(riderAId, { isSuspended: true });
      await redis.set(`user:suspended:${riderAId}`, '1', 'EX', 3600);

      // Auth middleware blocks while MongoDB isSuspended is true
      const blockedMe = await request(app)
        .get('/api/v1/riders/me')
        .set('Authorization', `Bearer ${riderAToken}`);
      expect(blockedMe.status).toBe(403);
      expect(blockedMe.body.code).toBe('ACCOUNT_SUSPENDED');

      // 2. Reactivate rider via admin status endpoint -> clears MongoDB + Redis
      const activateRes = await request(app)
        .patch(`/api/v1/admin/riders/${riderAId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'activate', reason: 'Verified active' });
      expect(activateRes.status).toBe(200);

      const staleFlagAfterActivate = await redis.get(`user:suspended:${riderAId}`);
      expect(staleFlagAfterActivate).toBeNull();

      const unblockedMe = await request(app)
        .get('/api/v1/riders/me')
        .set('Authorization', `Bearer ${riderAToken}`);
      expect(unblockedMe.status).toBe(200);
      expect(unblockedMe.body.user.isSuspended).toBe(false);

      // 3. Even if a stale Redis suspension key lingers when MongoDB says false, auth middleware heals it
      await redis.set(`user:suspended:${riderAId}`, '1', 'EX', 3600);
      const selfHealedMe = await request(app)
        .get('/api/v1/riders/me')
        .set('Authorization', `Bearer ${riderAToken}`);
      expect(selfHealedMe.status).toBe(200);
      expect(await redis.get(`user:suspended:${riderAId}`)).toBeNull();

      // 4. Admin debt-lock forces rider offline and clears cleanly when unlocked
      await RiderProfile.findOneAndUpdate({ userId: riderAId }, { status: 'available' });
      const lockRes = await request(app)
        .patch(`/api/v1/admin/riders/${riderAId}/debt-lock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isDebtLocked: true, reason: 'Exceeded ₦5,000 COD commission threshold' });
      expect(lockRes.status).toBe(200);
      expect(lockRes.body.wallet.isDebtLocked).toBe(true);

      const lockedProfile = await RiderProfile.findOne({ userId: riderAId });
      expect(lockedProfile?.status).toBe('offline');

      const unlockRes = await request(app)
        .patch(`/api/v1/admin/riders/${riderAId}/debt-lock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isDebtLocked: false });
      expect(unlockRes.status).toBe(200);
      expect(unlockRes.body.wallet.isDebtLocked).toBe(false);
    });
  });
});
