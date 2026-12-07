import Redis from 'ioredis';
import type { ConnectionOptions } from 'bullmq';
import './env';

export function getRedisUrl(): string {
  return process.env.REDIS_URL || 'redis://127.0.0.1:6379';
}

export const DEFAULT_REDIS_URL = getRedisUrl();

let redisInstance: Redis | null = null;

export function getRedisClient(url?: string): Redis {
  if (!redisInstance) {
    const resolvedUrl = url || getRedisUrl();
    const isTls = resolvedUrl.startsWith('rediss://');

    redisInstance = new Redis(resolvedUrl, {
      maxRetriesPerRequest: 3,
      ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
      retryStrategy(times) {
        if (times > 5) {
          return null; // stop retrying
        }
        return Math.min(times * 100, 2000);
      },
    });
  }
  return redisInstance;
}

/**
 * Builds BullMQ-compatible Redis ConnectionOptions (requires maxRetriesPerRequest: null for blocking workers)
 * derived directly from the shared REDIS_URL configuration.
 */
export function getBullMqConnectionOptions(url?: string): ConnectionOptions {
  const resolvedUrl = url || getRedisUrl();
  try {
    const parsed = new URL(resolvedUrl);
    const isTls = parsed.protocol === 'rediss:';
    const dbNum =
      parsed.pathname && parsed.pathname.length > 1
        ? Number.parseInt(parsed.pathname.slice(1), 10)
        : undefined;

    return {
      host: parsed.hostname || '127.0.0.1',
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
      ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
      ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
      ...(Number.isFinite(dbNum) ? { db: dbNum } : {}),
      ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
      maxRetriesPerRequest: null,
    };
  } catch {
    return {
      host: '127.0.0.1',
      port: 6379,
      maxRetriesPerRequest: null,
    };
  }
}

export async function closeRedis(): Promise<void> {
  if (redisInstance) {
    await redisInstance.quit();
    redisInstance = null;
  }
}

export async function checkRedisHealth(client?: Redis): Promise<{ status: 'ok' | 'error'; details?: string }> {
  try {
    const redis = client || getRedisClient();
    const pong = await redis.ping();
    if (pong === 'PONG') {
      return { status: 'ok' };
    }
    return { status: 'error', details: `Unexpected response: ${pong}` };
  } catch (error) {
    return {
      status: 'error',
      details: error instanceof Error ? error.message : String(error),
    };
  }
}
