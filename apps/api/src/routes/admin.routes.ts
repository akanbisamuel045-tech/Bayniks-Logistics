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
  requireRoles('admin', 'fleet_owner'),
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
  requireRoles('admin', 'fleet_owner'),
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
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await adminService.resolveOrderDispute({
        orderId: req.params.orderId!,
        disputeId: req.params.disputeId!,
        resolutionNote: typeof req.body?.resolutionNote === 'string' ? req.body.resolutionNote : undefined,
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
  requireRoles('admin'),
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
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await adminService.cancelOrderByAdmin({
        orderId: req.params.orderId!,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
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
  requireRoles('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const action = req.body?.action === 'suspend' ? 'suspend' : 'activate';
      const profile = await adminService.updateRiderAccountStatus({
        riderProfileId: req.params.riderProfileId!,
        action,
      });
      res.status(200).json({ message: `Rider account ${action}d`, profile });
    } catch (err) {
      if (err instanceof AdminOperationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  }
);

