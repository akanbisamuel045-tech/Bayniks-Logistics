import { Router, Request, Response, NextFunction } from 'express';
import { formatNaira } from '@logistics/shared-types';
import { Order, User, WalletTransaction } from '../models';
import { requireAuth } from '../middleware/auth.middleware';
import { getRedisClient } from '../config/redis';

export const notificationRouter = Router();

function resolveGroup(dateValue?: Date | string): 'TODAY' | 'YESTERDAY' | 'EARLIER' {
  if (!dateValue) return 'TODAY';
  const dt = new Date(dateValue);
  if (Number.isNaN(dt.getTime())) return 'TODAY';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;
  const targetDay = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  if (targetDay >= todayStart) return 'TODAY';
  if (targetDay >= yesterdayStart) return 'YESTERDAY';
  return 'EARLIER';
}

/**
 * GET /api/v1/notifications
 * Protected: Returns persistent customer notifications derived from orders and wallet transactions.
 */
notificationRouter.get(
  '/',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id;
      const [orders, transactions] = await Promise.all([
        Order.find({ senderId: userId })
          .sort({ updatedAt: -1 })
          .limit(20)
          .lean(),
        WalletTransaction.find({ walletUserId: userId })
          .sort({ createdAt: -1 })
          .limit(15)
          .lean(),
      ]);

      const feed: Array<{
        id: string;
        title: string;
        message: string;
        type: 'delivery' | 'security' | 'wallet' | 'promo';
        time: string;
        group: 'TODAY' | 'YESTERDAY' | 'EARLIER';
        unread: boolean;
        actionType?: 'track' | 'otp' | 'wallet' | 'receipt';
        actionLabel?: string;
        waybillId?: string;
        otpCode?: string;
        sortTs: number;
      }> = [];

      for (const order of orders as any[]) {
        const ts = new Date(order.updatedAt || order.createdAt || Date.now());
        const timeStr = ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const group = resolveGroup(ts);
        const isActive = !['delivered', 'cancelled'].includes(order.status);

        if (order.status === 'delivered') {
          feed.push({
            id: `notif-ord-del-${order._id}`,
            title: `Parcel Delivered (#${order.trackingCode})`,
            message: `Waybill #${order.trackingCode} was delivered to ${order.stops?.[0]?.recipientName || 'recipient'}.`,
            type: 'delivery',
            time: timeStr,
            group,
            unread: false,
            actionType: 'receipt',
            actionLabel: 'View Delivery',
            waybillId: order.trackingCode,
            sortTs: ts.getTime(),
          });
        } else if (order.status === 'cancelled') {
          feed.push({
            id: `notif-ord-can-${order._id}`,
            title: `Order Cancelled (#${order.trackingCode})`,
            message: order.cancellationReason || `Waybill #${order.trackingCode} has been cancelled.`,
            type: 'delivery',
            time: timeStr,
            group,
            unread: false,
            actionType: 'track',
            actionLabel: 'View Order',
            waybillId: order.trackingCode,
            sortTs: ts.getTime(),
          });
        } else {
          feed.push({
            id: `notif-ord-act-${order._id}`,
            title: `Delivery ${String(order.status).replace(/_/g, ' ')}`,
            message: `Waybill #${order.trackingCode} from ${order.pickup?.landmark || order.pickup?.address || 'Pickup'} is currently ${String(order.status).replace(/_/g, ' ')}.`,
            type: 'delivery',
            time: timeStr,
            group,
            unread: isActive,
            actionType: 'track',
            actionLabel: 'Track Live',
            waybillId: order.trackingCode,
            sortTs: ts.getTime(),
          });

          if (order.pickup?.pickupPin && order.status === 'rider_assigned') {
            feed.push({
              id: `notif-pin-${order._id}`,
              title: 'Pickup Security PIN (OTP)',
              message: `Share this 4-digit verification code with your courier before handover for #${order.trackingCode}.`,
              type: 'security',
              time: timeStr,
              group,
              unread: true,
              actionType: 'otp',
              actionLabel: 'View Handover Pass',
              otpCode: order.pickup.pickupPin,
              waybillId: order.trackingCode,
              sortTs: ts.getTime() - 1000,
            });
          }
        }
      }

      for (const tx of transactions as any[]) {
        const ts = new Date(tx.createdAt || Date.now());
        const isCredit = tx.type === 'credit' || tx.type === 'escrow_release';
        feed.push({
          id: `notif-tx-${tx._id}`,
          title: isCredit
            ? `Wallet Credited (+${formatNaira(Math.abs(tx.amountKobo || 0))})`
            : `Wallet Payment (${formatNaira(Math.abs(tx.amountKobo || 0))})`,
          message: `Reference ${tx.reference} • ${isCredit ? 'Funds settled to Bayniks Wallet' : 'Escrow debit processed'}.`,
          type: 'wallet',
          time: ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          group: resolveGroup(ts),
          unread: false,
          actionType: 'wallet',
          actionLabel: 'View Wallet',
          sortTs: ts.getTime(),
        });
      }

      feed.sort((a, b) => b.sortTs - a.sortTs);

      res.status(200).json({
        notifications: feed.map(({ sortTs: _sortTs, ...item }) => item),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/notifications/push-subscription
 * Protected: Saves customer browser Web Push subscription / token for live delivery alerts.
 */
notificationRouter.post(
  '/push-subscription',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const subscription = req.body?.subscription;
      const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';

      const endpoint =
        typeof subscription?.endpoint === 'string' ? subscription.endpoint.trim() : '';

      if (!endpoint && token.length < 6) {
        res.status(400).json({
          error: 'Valid Web Push subscription endpoint or notification token is required',
        });
        return;
      }

      await User.findByIdAndUpdate(req.user!.id, {
        $set: {
          ...(endpoint
            ? {
                webPushSubscription: {
                  endpoint,
                  keys: {
                    p256dh:
                      typeof subscription?.keys?.p256dh === 'string'
                        ? subscription.keys.p256dh
                        : undefined,
                    auth:
                      typeof subscription?.keys?.auth === 'string'
                        ? subscription.keys.auth
                        : undefined,
                  },
                },
              }
            : {}),
          ...(token ? { pushToken: token } : {}),
        },
      });

      const redis = getRedisClient();
      await redis.set(
        `user:webpush:${req.user!.id}`,
        JSON.stringify({ endpoint, token, updatedAt: Date.now() }),
        'EX',
        60 * 60 * 24 * 30
      );

      res.status(200).json({
        ok: true,
        subscribed: true,
        message: 'Push alerts enabled for live parcel updates',
      });
    } catch (error) {
      next(error);
    }
  }
);

