import { Queue, Worker, Job } from 'bullmq';
import {
  DispatchNotificationRecord,
  NotificationChannel,
  NotificationEventType,
} from '@logistics/shared-types';
import { getBullMqConnectionOptions } from '../config/redis';
import { termiiProvider } from '../providers/termii.provider';

export const NOTIFICATIONS_QUEUE = 'notifications';
export const DISPATCH_NOTIFICATION_JOB = 'dispatch-notification';

export interface NotificationJobPayload {
  jobId?: string;
  to: string;
  message: string;
  channel: NotificationChannel;
  templateId?: string;
  templateData?: Record<string, string>;
  metadata?: {
    orderId?: string;
    trackingCode?: string;
    eventType?: NotificationEventType;
    trackingUrl?: string;
  };
}

export interface NotificationsQueueLike {
  add: (
    name: string,
    data: NotificationJobPayload,
    opts?: {
      jobId?: string;
      attempts?: number;
      backoff?: { type: 'exponential' | 'fixed'; delay: number };
    }
  ) => Promise<{ id?: string }>;
  close?: () => Promise<void>;
}

let notificationsQueue: NotificationsQueueLike | null = null;
let notificationsWorker: Worker<NotificationJobPayload, DispatchNotificationRecord> | null = null;
let hasCustomQueueOverride = false;

function isUnitTestRuntime(): boolean {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
}

/**
 * Allows automated tests to inject a spied/in-memory BullMQ queue without a local Redis server.
 */
export function setNotificationsQueueForTesting(queue: NotificationsQueueLike | null): void {
  notificationsQueue = queue;
  hasCustomQueueOverride = Boolean(queue);
}

export function getNotificationsQueue(): NotificationsQueueLike {
  if (!notificationsQueue) {
    notificationsQueue = new Queue<NotificationJobPayload, DispatchNotificationRecord>(
      NOTIFICATIONS_QUEUE,
      {
        connection: getBullMqConnectionOptions(),
        defaultJobOptions: {
          attempts: 4,
          backoff: {
            type: 'exponential',
            delay: 1000,
          },
          removeOnComplete: 500,
          removeOnFail: 200,
        },
      }
    ) as unknown as NotificationsQueueLike;
  }
  return notificationsQueue;
}

/**
 * Executes a queued Termii SMS/WhatsApp notification job inside the BullMQ worker.
 * Throws on provider failure so BullMQ retries cleanly with exponential backoff.
 */
export async function processNotificationJob(
  payload: NotificationJobPayload
): Promise<DispatchNotificationRecord> {
  const result = await termiiProvider.sendTransactionalAlert({
    to: payload.to,
    message: payload.message,
    channel: payload.channel,
    templateId: payload.templateId,
    templateData: payload.templateData,
    metadata: payload.metadata,
  });

  if (!result) {
    throw new Error(
      `TERMII_NOTIFICATION_FAILED:${payload.channel}:${payload.metadata?.trackingCode || 'unknown'}`
    );
  }

  return result;
}

/**
 * Enqueues a transactional alert onto the durable BullMQ `notifications` queue
 * with exponential backoff retries. Falls back to inline execution strictly under unit tests.
 */
export async function enqueueNotificationJob(
  payload: NotificationJobPayload
): Promise<DispatchNotificationRecord | null> {
  if (isUnitTestRuntime() && !hasCustomQueueOverride) {
    try {
      return await processNotificationJob(payload);
    } catch {
      return null;
    }
  }

  const queue = getNotificationsQueue();
  await queue.add(DISPATCH_NOTIFICATION_JOB, payload, {
    jobId: payload.jobId,
    attempts: 4,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
  });

  // Construct an accepted dispatch tracking record for immediate caller confirmation
  return {
    id: payload.jobId || `queued_${Date.now()}`,
    orderId: payload.metadata?.orderId || 'unknown',
    trackingCode: (payload.metadata?.trackingCode || 'LGS-000000') as any,
    eventType: payload.metadata?.eventType || 'order_created_sender',
    channel: payload.channel,
    recipientPhone: payload.to,
    message: payload.message,
    trackingUrl: payload.metadata?.trackingUrl || '',
    sentAt: Date.now(),
  };
}

export function startNotificationsWorker(): Worker<
  NotificationJobPayload,
  DispatchNotificationRecord
> | null {
  if (isUnitTestRuntime() && !hasCustomQueueOverride) {
    return null;
  }

  if (!notificationsWorker) {
    notificationsWorker = new Worker<NotificationJobPayload, DispatchNotificationRecord>(
      NOTIFICATIONS_QUEUE,
      async (job: Job<NotificationJobPayload, DispatchNotificationRecord>) => {
        return processNotificationJob(job.data);
      },
      {
        connection: getBullMqConnectionOptions(),
        concurrency: 10,
      }
    );

    notificationsWorker.on('failed', (job, err) => {
      console.error(
        `[BullMQ NotificationsWorker] Job ${job?.id || 'unknown'} failed (attempt ${job?.attemptsMade}):`,
        err.message
      );
    });
  }

  return notificationsWorker;
}

export async function stopNotificationsWorker(): Promise<void> {
  if (notificationsWorker) {
    await notificationsWorker.close();
    notificationsWorker = null;
  }
  if (notificationsQueue && notificationsQueue.close) {
    await notificationsQueue.close();
  }
  if (!hasCustomQueueOverride) {
    notificationsQueue = null;
  }
}

