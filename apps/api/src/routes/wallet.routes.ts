import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import {
  WalletTopupInitRequestSchema,
  OrderEscrowPayRequestSchema,
  PaystackWebhookEventSchema,
} from '@logistics/shared-types';
import { User, Wallet, WalletTransaction, Order } from '../models';
import { requireAuth } from '../middleware/auth.middleware';
import { getPaystackProvider, verifyPaystackSignature } from '../providers/paystack.provider';
import {
  getWalletService,
  InsufficientBalanceError,
  OrderNotFoundError,
} from '../services/wallet.service';
import { dispatchService } from '../services/dispatch.service';
import { payoutService } from '../services/payout.service';
import { emitOrderStatusToCustomer, emitScheduledOrdersUpdated } from '../socket/socket.gateway';

export const walletRouter = Router();
export const webhookRouter = Router();

/**
 * GET /api/v1/wallet/me
 * Protected: Returns user's wallet balance, escrow balance, dedicated virtual account, and transaction ledger.
 */
walletRouter.get(
  '/me',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const walletService = getWalletService();
      const [wallet, userRecord, recentTransactions] = await Promise.all([
        walletService.getOrCreateWallet(req.user!.id),
        User.findById(req.user!.id).select('fullName').lean(),
        WalletTransaction.find({
          walletUserId: req.user!.id,
        })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
      ]);

      const orderIds = recentTransactions
        .map((t: any) => t.orderId)
        .filter((id: any) => Boolean(id));
      const orders = orderIds.length
        ? await Order.find({ _id: { $in: orderIds } })
            .select('trackingCode pickup stops')
            .lean()
        : [];
      const orderMap = new Map(orders.map((o: any) => [o._id.toString(), o]));

      const enrichedTransactions = recentTransactions.map((t: any) => {
        const order = t.orderId ? orderMap.get(t.orderId.toString()) : null;
        const trackingCode = order?.trackingCode as string | undefined;
        const pickupLandmark = order?.pickup?.landmark || order?.pickup?.address;
        const dropoffLandmark =
          order?.stops?.[0]?.dropoffLandmark || order?.stops?.[0]?.dropoffAddress;
        const isDvaRef = String(t.reference || '').startsWith('DVA-');

        return {
          ...t,
          trackingCode,
          pickupLandmark,
          dropoffLandmark,
          routeSummary:
            order && pickupLandmark && dropoffLandmark
              ? `${pickupLandmark} to ${dropoffLandmark}`
              : isDvaRef
              ? 'Dedicated Virtual Account Transfer'
              : t.type === 'credit'
              ? 'Paystack Wallet Deposit'
              : 'Bayniks Wallet Settlement',
          description: trackingCode
            ? `Delivery Dispatch #${trackingCode}`
            : t.type === 'credit'
            ? isDvaRef
              ? 'Wallet Deposit via Virtual Account'
              : 'Wallet Deposit via Paystack'
            : undefined,
          channel: isDvaRef
            ? 'Virtual Account'
            : t.type === 'credit'
            ? 'Paystack Instant'
            : 'Bayniks Wallet',
        };
      });

      res.status(200).json({
        balanceKobo: wallet.balanceKobo,
        escrowLockedKobo: wallet.escrowLockedKobo,
        isDebtLocked: !!wallet.isDebtLocked,
        paystackDedicatedAccountNumber: wallet.paystackDedicatedAccountNumber,
        paystackBankName: wallet.paystackBankName,
        accountHolderName: userRecord?.fullName || undefined,
        recentTransactions: enrichedTransactions,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/wallet/topup/initialize
 * Protected: Initializes Paystack transaction to fund user's wallet.
 */
walletRouter.post(
  '/topup/initialize',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = WalletTopupInitRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          issues: parsed.error.issues,
        });
        return;
      }

      const user = await User.findById(req.user!.id);
      const paystack = getPaystackProvider();
      const rawOrderId =
        typeof req.body?.orderId === 'string'
          ? req.body.orderId
          : typeof req.body?.metadata?.orderId === 'string'
          ? req.body.metadata.orderId
          : undefined;
      const reference = rawOrderId
        ? `PSK-ORD-${Date.now()}-${crypto.randomInt(1000, 9999)}`
        : `PSK-TOPUP-${Date.now()}-${crypto.randomInt(1000, 9999)}`;

      const session = await paystack.initializeTransaction({
        email: user?.email || `${req.user!.phone.replace('+', '')}@logistics.ng`,
        amountKobo: parsed.data.amountKobo,
        reference,
        metadata: rawOrderId
          ? {
              type: 'order_payment',
              orderId: rawOrderId,
              userId: req.user!.id,
            }
          : {
              type: 'wallet_topup',
              userId: req.user!.id,
            },
        callbackUrl: parsed.data.callbackUrl,
      });

      res.status(200).json({
        reference: session.reference,
        authorizationUrl: session.authorizationUrl,
        amountKobo: parsed.data.amountKobo,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/wallet/pay-order
 * Protected: Atomically locks order fare from wallet balance into escrow.
 */
walletRouter.post(
  '/pay-order',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = OrderEscrowPayRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          issues: parsed.error.issues,
        });
        return;
      }

      const walletService = getWalletService();
      const result = await walletService.lockOrderEscrowFromWallet({
        userId: req.user!.id,
        orderId: parsed.data.orderId,
      });

      const isFutureSchedule =
        Boolean(result.order.scheduledFor) &&
        new Date(result.order.scheduledFor as any).getTime() - Date.now() > 15 * 60 * 1000;
      if (isFutureSchedule) {
        emitScheduledOrdersUpdated({
          orderId: result.order._id.toString(),
          trackingCode: result.order.trackingCode,
          action: 'created',
          scheduledFor: result.order.scheduledFor
            ? new Date(result.order.scheduledFor as any).toISOString()
            : null,
        });
      } else {
        // Automatically trigger nearest-rider geospatial dispatch worker
        dispatchService.dispatchOrderToNearestRiders(parsed.data.orderId).catch(() => {});
      }

      res.status(200).json({
        message: 'Escrow locked successfully',
        order: result.order,
        wallet: result.wallet,
      });
    } catch (error: any) {
      if (error instanceof InsufficientBalanceError) {
        res.status(402).json({
          error: error.message,
          code: error.code,
        });
        return;
      }
      if (error instanceof OrderNotFoundError) {
        res.status(404).json({
          error: error.message,
          code: error.code,
        });
        return;
      }
      next(error);
    }
  }
);

/**
 * POST /api/v1/webhooks/paystack
 * Public webhook endpoint: Verified via HMAC SHA-512 x-paystack-signature header.
 */
webhookRouter.post(
  '/paystack',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawBody = (req as any).rawBody || JSON.stringify(req.body);
      const signature = req.headers['x-paystack-signature'];

      const isValid = verifyPaystackSignature(rawBody, signature as string);
      if (!isValid) {
        res.status(401).json({
          error: 'Invalid or forged webhook signature',
          code: 'INVALID_SIGNATURE',
        });
        return;
      }

      const parsedEvent = PaystackWebhookEventSchema.safeParse(req.body);
      if (!parsedEvent.success) {
        res.status(400).json({
          error: 'Invalid webhook payload structure',
          issues: parsedEvent.error.issues,
        });
        return;
      }

      const { event, data } = parsedEvent.data;

      if (event === 'charge.success') {
        const walletService = getWalletService();
        const { reference, amount, metadata } = data;

        if (metadata?.type === 'order_payment' && metadata?.orderId && metadata?.userId) {
          // Idempotent Topup + Escrow lock for the order
          await walletService.creditWalletIdempotent({
            userId: metadata.userId as string,
            amountKobo: amount,
            reference: reference || `PSK-ORD-${Date.now()}`,
            orderId: metadata.orderId as string,
          });
          const escrowResult = await walletService.lockOrderEscrowFromWallet({
            userId: metadata.userId as string,
            orderId: metadata.orderId as string,
            paymentMethod: 'card_bank',
          });
          const isFutureSchedule =
            Boolean(escrowResult.order.scheduledFor) &&
            new Date(escrowResult.order.scheduledFor as any).getTime() - Date.now() > 15 * 60 * 1000;
          if (isFutureSchedule) {
            emitScheduledOrdersUpdated({
              orderId: escrowResult.order._id.toString(),
              trackingCode: escrowResult.order.trackingCode,
              action: 'created',
              scheduledFor: escrowResult.order.scheduledFor
                ? new Date(escrowResult.order.scheduledFor as any).toISOString()
                : null,
            });
          } else {
            dispatchService.dispatchOrderToNearestRiders(metadata.orderId as string).catch(() => {});
          }
          try {
            emitOrderStatusToCustomer(metadata.userId as string, {
              orderId: escrowResult.order._id.toString(),
              trackingCode: escrowResult.order.trackingCode,
              status: escrowResult.order.status,
              paymentStatus: escrowResult.order.paymentStatus,
            });
          } catch {
            // Gateway may not be initialized in standalone HTTP test runs
          }
        } else if (metadata?.userId) {
          // Standard wallet topup
          await walletService.creditWalletIdempotent({
            userId: metadata.userId as string,
            amountKobo: amount,
            reference: reference || `PSK-REF-${Date.now()}`,
          });
        } else {
          // Match Paystack Dedicated Virtual Account (DVA) bank transfers via account number or customer profile
          const dvaAccountNumber =
            (data.authorization?.receiver_bank_account_number as string | undefined) ||
            (data.dedicated_account?.account_number as string | undefined);

          let matchedUserId: string | null = null;
          if (dvaAccountNumber) {
            const dvaWallet = await Wallet.findOne({
              paystackDedicatedAccountNumber: dvaAccountNumber.trim(),
            }).lean();
            if (dvaWallet?.userId) {
              matchedUserId = dvaWallet.userId.toString();
            }
          }

          if (!matchedUserId && (data.customer?.email || data.customer?.phone)) {
            const customerFilters: Array<Record<string, string>> = [];
            if (data.customer?.email) customerFilters.push({ email: data.customer.email });
            if (data.customer?.phone) customerFilters.push({ phone: data.customer.phone });
            const matchedUser = await User.findOne({ $or: customerFilters }).lean();
            if (matchedUser?._id) {
              matchedUserId = matchedUser._id.toString();
            }
          }

          if (matchedUserId) {
            await walletService.creditWalletIdempotent({
              userId: matchedUserId,
              amountKobo: amount,
              reference: reference || `DVA-${Date.now()}`,
            });
          }
        }
      } else if (event.startsWith('transfer.')) {
        await payoutService.handlePaystackTransferWebhook(event, data);
      }

      res.status(200).json({ status: 'success', received: true });
    } catch (error) {
      next(error);
    }
  }
);

