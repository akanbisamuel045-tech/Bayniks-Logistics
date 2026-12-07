import { Queue, Worker, Job } from 'bullmq';
import { getBullMqConnectionOptions, getRedisClient } from '../config/redis';
import { Order } from '../models';

export const DISPATCH_TIMEOUT_QUEUE = 'dispatch-offer-timeouts';
export const JOB_OFFER_TIMEOUT = 'job-offer-timeout';

export interface OfferTimeoutJobData {
  orderId: string;
  offeredRiders: string[];
}

export interface OfferTimeoutResult {
  cascaded: boolean;
  reason?: string;
  matched?: boolean;
}

export interface DispatchQueueLike {
  add: (
    name: string,
    data: OfferTimeoutJobData,
    opts?: { jobId?: string; delay?: number }
  ) => Promise<{ id?: string; remove?: () => Promise<void> }>;
  getJob?: (jobId: string) => Promise<{ remove: () => Promise<void> } | null | undefined>;
  close?: () => Promise<void>;
}

let dispatchTimeoutQueue: DispatchQueueLike | null = null;
let dispatchTimeoutWorker: Worker<OfferTimeoutJobData, OfferTimeoutResult> | null = null;
let hasCustomQueueOverride = false;
let registeredCascadeHandler: ((orderId: string) => Promise<{ matched: boolean }>) | null = null;

/** Registers the default cascade dispatcher without introducing a circular runtime import. */
export function registerCascadeDispatchHandler(
  handler: (orderId: string) => Promise<{ matched: boolean }>
): void {
  registeredCascadeHandler = handler;
}

// Fallback handle registry used strictly inside unit tests when BullMQ Redis is unavailable/mocked
const testFallbackTimers = new Map<string, NodeJS.Timeout>();

function isUnitTestRuntime(): boolean {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
}

/**
 * Allows Stage R11 integration/unit tests to inject an in-memory or spied BullMQ queue implementation.
 */
export function setDispatchQueueForTesting(queue: DispatchQueueLike | null): void {
  dispatchTimeoutQueue = queue;
  hasCustomQueueOverride = Boolean(queue);
}

export function getDispatchTimeoutQueue(): DispatchQueueLike {
  if (!dispatchTimeoutQueue) {
    dispatchTimeoutQueue = new Queue<OfferTimeoutJobData, OfferTimeoutResult>(DISPATCH_TIMEOUT_QUEUE, {
      connection: getBullMqConnectionOptions(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 500,
        removeOnFail: 200,
      },
    }) as unknown as DispatchQueueLike;
  }
  return dispatchTimeoutQueue;
}

/**
 * Idempotent BullMQ job handler executed when a 30s rider offer window expires.
 * Strictly guards against racing an order that was already accepted, cancelled, or delivered.
 */
export async function processOfferTimeoutJob(
  data: OfferTimeoutJobData,
  deps?: {
    onCascadeDispatch?: (orderId: string) => Promise<{ matched: boolean }>;
  }
): Promise<OfferTimeoutResult> {
  const { orderId, offeredRiders } = data;
  const order = await Order.findById(orderId);

  if (!order) {
    return { cascaded: false, reason: 'ORDER_NOT_FOUND' };
  }

  if (order.status !== 'searching_rider' || order.riderId) {
    return { cascaded: false, reason: 'ORDER_ALREADY_ASSIGNED_OR_CLOSED' };
  }

  const redis = getRedisClient();
  if (offeredRiders.length > 0) {
    await redis.sadd(`dispatch:declined:${orderId}`, ...offeredRiders);
    await redis.expire(`dispatch:declined:${orderId}`, 3600);
  }

  if (deps?.onCascadeDispatch) {
    const res = await deps.onCascadeDispatch(orderId);
    return { cascaded: true, matched: res.matched };
  }

  if (!registeredCascadeHandler) {
    return { cascaded: false, reason: 'NO_CASCADE_HANDLER_REGISTERED' };
  }

  const res = await registeredCascadeHandler(orderId);
  return { cascaded: true, matched: res.matched };
}

function getOfferJobId(orderId: string): string {
  return `offer-timeout-${orderId}`;
}

/**
 * Schedules a durable BullMQ delayed `job-offer-timeout` job (with unit-test-only timer fallback when Redis is absent).
 */
export async function scheduleOfferTimeoutJob(
  orderId: string,
  offeredRiders: string[],
  timeoutMs = 30000
): Promise<void> {
  await cancelOfferTimeoutJob(orderId);

  if (isUnitTestRuntime() && !hasCustomQueueOverride) {
    const timer = setTimeout(() => {
      void processOfferTimeoutJob({ orderId, offeredRiders })
        .catch(() => {})
        .finally(() => {
          testFallbackTimers.delete(orderId);
        });
    }, timeoutMs);
    timer.unref();
    testFallbackTimers.set(orderId, timer);
    return;
  }

  const queue = getDispatchTimeoutQueue();
  await queue.add(
    JOB_OFFER_TIMEOUT,
    { orderId, offeredRiders },
    {
      jobId: getOfferJobId(orderId),
      delay: timeoutMs,
    }
  );
}

/**
 * Cancels any pending `job-offer-timeout` delayed job for an order.
 */
export async function cancelOfferTimeoutJob(orderId: string): Promise<void> {
  if (testFallbackTimers.has(orderId)) {
    clearTimeout(testFallbackTimers.get(orderId)!);
    testFallbackTimers.delete(orderId);
  }

  if (isUnitTestRuntime() && !hasCustomQueueOverride) {
    return;
  }

  try {
    const queue = getDispatchTimeoutQueue();
    if (queue.getJob) {
      const existing = await queue.getJob(getOfferJobId(orderId));
      if (existing) {
        await existing.remove();
      }
    }
  } catch {
    // Non-fatal if job already processed or Redis unavailable
  }
}

/**
 * Clears all fallback handles during unit test teardown.
 */
export async function cancelAllOfferTimeoutJobs(): Promise<void> {
  for (const timer of testFallbackTimers.values()) {
    clearTimeout(timer);
  }
  testFallbackTimers.clear();
}

export function startDispatchTimeoutWorker(): Worker<OfferTimeoutJobData, OfferTimeoutResult> | null {
  if (isUnitTestRuntime() && !hasCustomQueueOverride) {
    return null;
  }

  if (!dispatchTimeoutWorker) {
    dispatchTimeoutWorker = new Worker<OfferTimeoutJobData, OfferTimeoutResult>(
      DISPATCH_TIMEOUT_QUEUE,
      async (job: Job<OfferTimeoutJobData, OfferTimeoutResult>) => {
        return processOfferTimeoutJob(job.data);
      },
      {
        connection: getBullMqConnectionOptions(),
        concurrency: 5,
      }
    );

    dispatchTimeoutWorker.on('failed', (job, err) => {
      console.error(
        `[BullMQ DispatchWorker] Job ${job?.id || 'unknown'} failed (attempt ${job?.attemptsMade}):`,
        err.message
      );
    });
  }

  return dispatchTimeoutWorker;
}

export async function stopDispatchTimeoutWorker(): Promise<void> {
  await cancelAllOfferTimeoutJobs();
  if (dispatchTimeoutWorker) {
    await dispatchTimeoutWorker.close();
    dispatchTimeoutWorker = null;
  }
  if (dispatchTimeoutQueue && dispatchTimeoutQueue.close) {
    await dispatchTimeoutQueue.close();
  }
  if (!hasCustomQueueOverride) {
    dispatchTimeoutQueue = null;
  }
}
