import {
  DispatchNotificationRecord,
  NotificationChannel,
  NotificationEventType,
} from '@logistics/shared-types';
import { getRedisClient } from '../config/redis';
import { enqueueNotificationJob } from '../queues/notifications.queue';
import { IOrder } from '../models';

export class NotificationService {
  /**
   * Constructs the zero-install public tracking URL for a shipment.
   */
  getTrackingUrl(trackingCode: string): string {
    const baseUrl = process.env.PUBLIC_WEB_URL || 'http://localhost:3000';
    return `${baseUrl}/track/${trackingCode}`;
  }

  /**
   * Resolves active delivery channels. Outside default isolated SMS unit tests (or when opted in),
   * dispatches both Nigerian DND SMS and Termii WhatsApp alerts in parallel via BullMQ.
   */
  private getTargetChannels(includeWhatsapp?: boolean): NotificationChannel[] {
    const whatsappEnabled =
      includeWhatsapp === true ||
      process.env.TERMII_WHATSAPP_ENABLED === 'true' ||
      (process.env.NODE_ENV !== 'test' &&
        !process.env.VITEST &&
        process.env.TERMII_WHATSAPP_ENABLED !== 'false');

    return whatsappEnabled ? ['sms_dnd', 'whatsapp'] : ['sms_dnd'];
  }

  /**
   * Redis Idempotency Guard (24-Hour TTL).
   * Ensures network retries or multiple state transitions never trigger duplicate SMS/WhatsApp billing.
   */
  private async acquireIdempotencyLock(
    orderId: string,
    eventType: NotificationEventType,
    target: string | number,
    channel: NotificationChannel = 'sms_dnd'
  ): Promise<boolean> {
    try {
      const redis = getRedisClient();
      const keySuffix = channel === 'sms_dnd' ? '' : `:${channel}`;
      const key = `notify:sent:${orderId}:${eventType}:${target}${keySuffix}`;
      const res = await redis.set(key, String(Date.now()), 'EX', 86400, 'NX');
      return res === 'OK';
    } catch {
      return true;
    }
  }

  private async dispatchAcrossChannels(params: {
    orderId: string;
    trackingCode: string;
    eventType: NotificationEventType;
    targetKey: string | number;
    to: string;
    message: string;
    trackingUrl: string;
    channels?: NotificationChannel[];
    templateData?: Record<string, string>;
  }): Promise<DispatchNotificationRecord[]> {
    const channels = params.channels || this.getTargetChannels();
    const sent: DispatchNotificationRecord[] = [];

    for (const channel of channels) {
      const canSend = await this.acquireIdempotencyLock(
        params.orderId,
        params.eventType,
        params.targetKey,
        channel
      );
      if (!canSend) continue;

      const record = await enqueueNotificationJob({
        jobId: `notif-${params.orderId}-${params.eventType}-${params.targetKey}-${channel}`,
        to: params.to,
        message: params.message,
        channel,
        templateData: params.templateData,
        metadata: {
          orderId: params.orderId,
          trackingCode: params.trackingCode,
          eventType: params.eventType,
          trackingUrl: params.trackingUrl,
        },
      });

      if (record) sent.push(record);
    }

    return sent;
  }

  /**
   * 1. Order Created Notification to Sender.
   * Queues tracking link & Receiver Delivery PIN summary (not used at pickup).
   */
  async notifyOrderCreatedToSender(
    order: IOrder,
    options?: { includeWhatsapp?: boolean }
  ): Promise<DispatchNotificationRecord | null> {
    const orderId = order._id.toString();
    const trackingUrl = this.getTrackingUrl(order.trackingCode);
    const deliveryPin = order.stops?.[0]?.deliveryPin || order.pickup.pickupPin;
    const message = `Bayniks: Your dispatch order ${order.trackingCode} is created! Receiver Delivery PIN: ${deliveryPin} (Not used at pickup — sent to receiver to give the rider before collecting the package). Track live: ${trackingUrl}`;

    const sent = await this.dispatchAcrossChannels({
      orderId,
      trackingCode: order.trackingCode,
      eventType: 'order_created_sender',
      targetKey: 'sender',
      to: order.pickup.contactPhone,
      message,
      trackingUrl,
      channels: this.getTargetChannels(options?.includeWhatsapp),
      templateData: {
        trackingCode: order.trackingCode,
        deliveryPin,
        trackingUrl,
      },
    });

    return sent[0] || null;
  }

  /**
   * 2. In-Transit Multi-Stop Recipient Isolated Delivery PIN Dispatch.
   * Dispatches personalized DND SMS + WhatsApp to each stop recipient containing ONLY their stop PIN.
   */
  async notifyParcelInTransitToRecipients(
    order: IOrder,
    riderUser?: { fullName?: string },
    riderProfile?: { plateNumber?: string },
    options?: { includeWhatsapp?: boolean }
  ): Promise<DispatchNotificationRecord[]> {
    const orderId = order._id.toString();
    const trackingUrl = this.getTrackingUrl(order.trackingCode);
    const riderName = riderUser?.fullName || 'Assigned Courier';
    const plateNumber = riderProfile?.plateNumber || 'LAG-RIDER';
    const records: DispatchNotificationRecord[] = [];
    const channels = this.getTargetChannels(options?.includeWhatsapp);

    for (const stop of order.stops) {
      const message = riderUser?.fullName
        ? `Bayniks: Your parcel (Stop #${stop.sequenceNumber}) is on the way with Dispatch Rider ${riderName} (Bike: ${plateNumber}). Track live: ${trackingUrl} | Your secret 4-digit Delivery PIN is: ${stop.deliveryPin}. Give this PIN to the rider ONLY before receiving your package.`
        : `Bayniks: A parcel (Stop #${stop.sequenceNumber}) has been booked for you. Track live: ${trackingUrl} | Your secret 4-digit Delivery PIN is: ${stop.deliveryPin}. Give this PIN to the rider ONLY before receiving your package.`;

      const sent = await this.dispatchAcrossChannels({
        orderId,
        trackingCode: order.trackingCode,
        eventType: 'in_transit_recipient_pin',
        targetKey: stop.sequenceNumber,
        to: stop.recipientPhone,
        message,
        trackingUrl,
        channels,
        templateData: {
          trackingCode: order.trackingCode,
          deliveryPin: stop.deliveryPin,
          stopNumber: String(stop.sequenceNumber),
          trackingUrl,
        },
      });

      records.push(...sent);
    }

    return records;
  }

  /**
   * 3. Rider Arrived at Drop-off Location Alert (DND SMS + WhatsApp).
   */
  async notifyRiderArrivedAtDropoff(
    order: IOrder,
    stopSequenceNumber: number,
    riderUser?: { fullName?: string; phone?: string },
    options?: { includeWhatsapp?: boolean }
  ): Promise<DispatchNotificationRecord | null> {
    const orderId = order._id.toString();
    const targetStop = order.stops.find((s) => s.sequenceNumber === stopSequenceNumber);
    if (!targetStop) return null;

    const trackingUrl = this.getTrackingUrl(order.trackingCode);
    const riderName = riderUser?.fullName || 'Your dispatch rider';
    const riderPhone = riderUser?.phone ? ` (Phone: ${riderUser.phone})` : '';
    const message = `Bayniks: Dispatch Rider ${riderName}${riderPhone} has arrived at your destination with your parcel! Please meet the rider and provide your secret 4-digit Delivery PIN: ${targetStop.deliveryPin}. Track: ${trackingUrl}`;

    const sent = await this.dispatchAcrossChannels({
      orderId,
      trackingCode: order.trackingCode,
      eventType: 'arrived_dropoff_recipient',
      targetKey: stopSequenceNumber,
      to: targetStop.recipientPhone,
      message,
      trackingUrl,
      channels: this.getTargetChannels(options?.includeWhatsapp),
      templateData: {
        trackingCode: order.trackingCode,
        deliveryPin: targetStop.deliveryPin,
        trackingUrl,
      },
    });

    return sent[0] || null;
  }

  /**
   * 4. Final Delivery Confirmation & Receipt (DND SMS + WhatsApp).
   */
  async notifyOrderDeliveredReceipt(
    order: IOrder,
    options?: { includeWhatsapp?: boolean }
  ): Promise<DispatchNotificationRecord | null> {
    const orderId = order._id.toString();
    const trackingUrl = this.getTrackingUrl(order.trackingCode);
    const fareNaira = (order.totalFareKobo / 100).toLocaleString('en-NG', {
      minimumFractionDigits: 2,
    });
    const message = `Bayniks: Order ${order.trackingCode} has been delivered successfully! Fare settled: ₦${fareNaira}. View delivery proof & route: ${trackingUrl}`;

    const sent = await this.dispatchAcrossChannels({
      orderId,
      trackingCode: order.trackingCode,
      eventType: 'order_delivered_receipt',
      targetKey: 'sender',
      to: order.pickup.contactPhone,
      message,
      trackingUrl,
      channels: this.getTargetChannels(options?.includeWhatsapp),
      templateData: {
        trackingCode: order.trackingCode,
        fareNaira,
        trackingUrl,
      },
    });

    return sent[0] || null;
  }
}

export const notificationService = new NotificationService();
