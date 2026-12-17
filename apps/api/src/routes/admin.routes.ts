import { Router, Request, Response, NextFunction } from 'express';
import {
  AdminReassignOrderRequestSchema,
  AdminReviewKycRequestSchema,
} from '@logistics/shared-types';
import { requireAuth, requireRoles } from '../middleware/auth.middleware';
import { adminService, AdminOperationError } from '../services/admin.service';
import { RiderProfile } from '../models';

export const adminRouter = Router();

/**
 * GET /api/v1/admin/fleet/live
 * Protected: Super-Admin & Fleet Owners.
 * God's Eye real-time fleet snapshot. Scoped to fleetOwnerId for fleet owners,
 * unconstrained for Super-Admins.
 */
adminRouter.get(
  '/fleet/live',
  requireAuth,
  requireRoles('admin', 'fleet_owner', 'dispatcher', 'finance_officer', 'support_agent'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await adminService.getGodsEyeFleetSnapshot({
        userId: req.user!.id,
        role: req.user!.role,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/orders/:orderId/reassign
 * Protected: Super-Admin only.
 * Performs atomic emergency mid-trip motorcycle order reassignment.
 */
adminRouter.post(
  '/orders/:orderId/reassign',
  requireAuth,
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = AdminReassignOrderRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          issues: parsed.error.issues,
        });
        return;
      }

      const { orderId } = req.params;
      const { newRiderUserId, reason } = parsed.data;

      const result = await adminService.reassignActiveOrder({
        orderId: orderId!,
        newRiderUserId,
        reason,
        adminUserId: req.user!.id,
      });

      res.status(200).json({
        message: 'Order successfully reassigned to new rider',
        order: result.order,
        previousRiderId: result.previousRiderId,
        newRiderId: result.newRiderId,
      });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
        });
        return;
      }
      next(err);
    }
  }
);

/**
 * GET /api/v1/admin/kyc/pending
 * Protected: Super-Admin only.
 * Lists all pending rider KYC applications.
 */
adminRouter.get(
  '/kyc/pending',
  requireAuth,
  requireRoles('admin'),
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const queue = await adminService.getPendingKycQueue();
      res.json({
        pendingCount: queue.length,
        riders: queue,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/kyc/:riderProfileId
 * Protected: Super-Admin only.
 * 1-click KYC approval or rejection by Rider Profile ID.
 */
adminRouter.patch(
  '/kyc/:riderProfileId',
  requireAuth,
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = AdminReviewKycRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          issues: parsed.error.issues,
        });
        return;
      }

      const { riderProfileId } = req.params;
      const { decision, rejectionReason } = parsed.data;

      const profile = await adminService.reviewRiderKyc({
        riderProfileId: riderProfileId!,
        decision,
        rejectionReason,
        actor: { id: req.user!.id, role: req.user!.role },
      });

      res.status(200).json({
        message: `Rider KYC status updated to '${profile.kycStatus}'`,
        profile,
      });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
        });
        return;
      }
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/riders/:riderUserId/kyc
 * Protected: Super-Admin only (Legacy/alternative route by rider user ID).
 */
adminRouter.patch(
  '/riders/:riderUserId/kyc',
  requireAuth,
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { riderUserId } = req.params;
      const profile = await RiderProfile.findOne({ userId: riderUserId });
      if (!profile) {
        res.status(404).json({ error: 'Rider profile not found' });
        return;
      }

      const action = req.body.action || (req.body.decision === 'approved' ? 'approve' : 'reject');
      const decision = action === 'approve' ? 'approved' : 'rejected';
      const rejectionReason = req.body.reason || req.body.rejectionReason;

      const updated = await adminService.reviewRiderKyc({
        riderProfileId: profile._id.toString(),
        decision,
        rejectionReason,
      });

      res.status(200).json({
        message: `Rider KYC status updated to '${updated.kycStatus}'`,
        profile: updated,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/admin/dashboard/snapshot
 * Protected: Super-Admin & Fleet Owners.
 * Returns single-source-of-truth live MongoDB + Redis snapshot for all 11 Admin modules.
 */
adminRouter.get(
  '/dashboard/snapshot',
  requireAuth,
  requireRoles('admin', 'fleet_owner', 'dispatcher', 'finance_officer', 'support_agent'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const range = typeof req.query.range === 'string' ? req.query.range : 'all';
      const from = typeof req.query.from === 'string' ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' ? req.query.to : undefined;
      const snapshot = await adminService.getAdminDashboardSnapshot({
        requesterUser: {
          userId: req.user!.id,
          role: req.user!.role,
        },
        range,
        from,
        to,
      });
      res.status(200).json(snapshot);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/config
 * Protected: Super-Admin only.
 * Persists Service Areas, Pricing & Promotions, or Settings updates in MongoDB.
 */
adminRouter.patch(
  '/config',
  requireAuth,
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const updated = await adminService.updateAdminConfig({
        serviceAreas: Array.isArray(req.body?.serviceAreas) ? req.body.serviceAreas : undefined,
        pricing: req.body?.pricing,
        settings: req.body?.settings,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({
        message: 'Platform configuration saved',
        config: updated,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/disputes/:orderId/:disputeId
 * Protected: Super-Admin only.
 */
adminRouter.patch(
  '/disputes/:orderId/:disputeId',
  requireAuth,
  requireRoles('admin', 'support_agent'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const note =
        typeof req.body?.resolutionNote === 'string'
          ? req.body.resolutionNote
          : typeof req.body?.resolutionNotes === 'string'
            ? req.body.resolutionNotes
            : undefined;
      const order = await adminService.resolveOrderDispute({
        orderId: req.params.orderId!,
        disputeId: req.params.disputeId!,
        resolutionNote: note,
        kind: req.body?.kind === 'incident' ? 'incident' : undefined,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: 'Dispute marked as resolved', order });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/payouts/:payoutId
 * Protected: Super-Admin only.
 */
adminRouter.patch(
  '/payouts/:payoutId',
  requireAuth,
  requireRoles('admin', 'finance_officer'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const status = req.body?.status;
      if (!['pending', 'processing', 'success', 'failed'].includes(status)) {
        res.status(400).json({ error: 'Invalid payout status' });
        return;
      }
      const payout = await adminService.updatePayoutStatus({
        payoutId: req.params.payoutId!,
        status,
        failureReason: typeof req.body?.failureReason === 'string' ? req.body.failureReason : undefined,
        paystackTransferReference:
          typeof req.body?.paystackTransferReference === 'string'
            ? req.body.paystackTransferReference
            : undefined,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: 'Payout status updated', payout });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/orders/:orderId/cancel
 * Protected: Super-Admin only.
 */
adminRouter.patch(
  '/orders/:orderId/cancel',
  requireAuth,
  requireRoles('admin', 'dispatcher'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await adminService.cancelOrderByAdmin({
        orderId: req.params.orderId!,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: 'Order cancelled by Admin', order });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/riders/:riderProfileId/status
 * Protected: Super-Admin only.
 */
adminRouter.patch(
  '/riders/:riderProfileId/status',
  requireAuth,
  requireRoles('admin', 'dispatcher'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawAction = req.body?.action;
      const action: 'activate' | 'suspend' | 'force_offline' =
        rawAction === 'force_offline' || req.body?.currentStatus === 'offline'
          ? 'force_offline'
          : rawAction === 'suspend'
            ? 'suspend'
            : 'activate';
      const profile = await adminService.updateRiderAccountStatus({
        riderProfileId: req.params.riderProfileId!,
        action,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: `Rider status action '${action}' completed`, profile });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/orders/manual
 * Protected: Admin & Dispatcher. Creates a manual phone/WhatsApp dispatch order.
 */
adminRouter.post(
  '/orders/manual',
  requireAuth,
  requireRoles('admin', 'dispatcher'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await adminService.createManualOrderByAdmin({
        customerName: String(req.body?.customerName || ''),
        customerPhone: String(req.body?.customerPhone || ''),
        pickupAddress: String(req.body?.pickupAddress || ''),
        pickupLandmark: String(req.body?.pickupLandmark || ''),
        dropoffAddress: String(req.body?.dropoffAddress || ''),
        dropoffLandmark: String(req.body?.dropoffLandmark || ''),
        recipientName: String(req.body?.recipientName || ''),
        recipientPhone: String(req.body?.recipientPhone || ''),
        packageDescription: String(req.body?.packageDescription || ''),
        totalFareKobo: Number(req.body?.totalFareKobo || 0),
        paymentMethod: req.body?.paymentMethod,
        paymentStatus: req.body?.paymentStatus,
        riderUserId: typeof req.body?.riderUserId === 'string' && req.body.riderUserId ? req.body.riderUserId : undefined,
        pickupCoords: req.body?.pickupCoords,
        dropoffCoords: req.body?.dropoffCoords,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(201).json({ message: 'Manual dispatch order created', order });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/orders/:orderId/refund
 * Protected: Admin & Finance Officer. Atomic refund back to customer wallet.
 */
adminRouter.post(
  '/orders/:orderId/refund',
  requireAuth,
  requireRoles('admin', 'finance_officer'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await adminService.refundOrderByAdmin({
        orderId: req.params.orderId!,
        reason: String(req.body?.reason || 'Manual refund by Admin'),
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: 'Order refunded to customer wallet', order });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/riders
 * Protected: Super-Admin only. Onboards a new rider account + profile + wallet.
 */
adminRouter.post(
  '/riders',
  requireAuth,
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await adminService.onboardRiderByAdmin({
        fullName: String(req.body?.fullName || ''),
        phone: String(req.body?.phone || ''),
        email: typeof req.body?.email === 'string' ? req.body.email : undefined,
        plateNumber: String(req.body?.plateNumber || ''),
        ridersCardNumber: String(req.body?.ridersCardNumber || ''),
        homeDepot: typeof req.body?.homeDepot === 'string' ? req.body.homeDepot : undefined,
        kycStatus: req.body?.kycStatus === 'pending_review' ? 'pending_review' : 'approved',
        password: typeof req.body?.password === 'string' ? req.body.password : undefined,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(201).json({ message: 'Rider onboarded successfully', ...result });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/riders/:riderProfileId/debt-lock
 * Protected: Admin & Finance Officer. Clears or sets rider debt lock.
 */
adminRouter.patch(
  '/riders/:riderProfileId/debt-lock',
  requireAuth,
  requireRoles('admin', 'finance_officer'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const wallet = await adminService.setRiderDebtLock({
        riderProfileId: req.params.riderProfileId!,
        isDebtLocked: Boolean(req.body?.isDebtLocked),
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: 'Rider debt lock updated', wallet });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/wallets/:userId/adjust
 * Protected: Admin & Finance Officer. Atomic wallet credit/debit adjustment.
 */
adminRouter.post(
  '/wallets/:userId/adjust',
  requireAuth,
  requireRoles('admin', 'finance_officer'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const direction = req.body?.direction === 'debit' ? 'debit' : 'credit';
      const wallet = await adminService.adjustUserWallet({
        userId: req.params.userId!,
        direction,
        amountKobo: Number(req.body?.amountKobo || 0),
        reason: String(req.body?.reason || ''),
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: `Wallet ${direction} adjustment applied`, wallet });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/customers/:userId/status
 * Protected: Admin & Support Agent. Verify/unverify or suspend/reactivate customer account.
 */
adminRouter.patch(
  '/customers/:userId/status',
  requireAuth,
  requireRoles('admin', 'support_agent'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await adminService.updateCustomerAccountStatus({
        userId: req.params.userId!,
        isVerified: typeof req.body?.isVerified === 'boolean' ? req.body.isVerified : undefined,
        isSuspended: typeof req.body?.isSuspended === 'boolean' ? req.body.isSuspended : undefined,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: 'Customer status updated', user });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/payouts/initiate
 * Protected: Admin & Finance Officer. Atomically debits rider wallet and creates payout record.
 */
adminRouter.post(
  '/payouts/initiate',
  requireAuth,
  requireRoles('admin', 'finance_officer'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payout = await adminService.initiateRiderPayoutByAdmin({
        riderUserId: String(req.body?.riderUserId || ''),
        amountKobo: Number(req.body?.amountKobo || 0),
        bankName: typeof req.body?.bankName === 'string' ? req.body.bankName : undefined,
        accountNumber: typeof req.body?.accountNumber === 'string' ? req.body.accountNumber : undefined,
        accountName: typeof req.body?.accountName === 'string' ? req.body.accountName : undefined,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(201).json({ message: 'Rider payout initiated', payout });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/support/tickets
 * Protected: Admin, Support Agent, Dispatcher. Logs a support dispute or incident on an order.
 */
adminRouter.post(
  '/support/tickets',
  requireAuth,
  requireRoles('admin', 'support_agent', 'dispatcher'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const kind = req.body?.kind === 'incident' ? 'incident' : 'dispute';
      const order = await adminService.createSupportTicketByAdmin({
        orderId: String(req.body?.orderId || ''),
        kind,
        topic: String(req.body?.topic || ''),
        details: String(req.body?.details || ''),
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(201).json({ message: `Support ${kind} logged`, order });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/disputes/:orderId/:caseId/reply
 * Protected: Admin & Support Agent. Adds a reply/note to a dispute or incident thread.
 */
adminRouter.post(
  '/disputes/:orderId/:caseId/reply',
  requireAuth,
  requireRoles('admin', 'support_agent'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await adminService.addSupportCaseNote({
        orderId: req.params.orderId!,
        caseId: req.params.caseId!,
        text: String(req.body?.text || ''),
        resolve: Boolean(req.body?.resolve),
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: 'Case note added', order });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/staff
 * Protected: Super-Admin only. Invites/creates a new staff operator.
 */
adminRouter.post(
  '/staff',
  requireAuth,
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const staff = await adminService.createStaffAccountByAdmin({
        fullName: String(req.body?.fullName || ''),
        phone: String(req.body?.phone || ''),
        email: String(req.body?.email || ''),
        role: req.body?.role,
        password: String(req.body?.password || ''),
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(201).json({ message: 'Staff account created', staff });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/admin/staff/:userId
 * Protected: Super-Admin only. Updates staff role or suspended status.
 */
adminRouter.patch(
  '/staff/:userId',
  requireAuth,
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const staff = await adminService.updateStaffAccountByAdmin({
        userId: req.params.userId!,
        role: req.body?.role,
        isSuspended: typeof req.body?.isSuspended === 'boolean' ? req.body.isSuspended : undefined,
        actor: { id: req.user!.id, role: req.user!.role },
      });
      res.status(200).json({ message: 'Staff account updated', staff });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

