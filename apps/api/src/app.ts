import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import crypto from 'crypto';
import path from 'path';
import { authRouter } from './routes/auth.routes';
import { riderRouter, fleetRouter } from './routes/rider.routes';
import { adminRouter } from './routes/admin.routes';
import { mapsRouter, pricingRouter } from './routes/pricing.routes';
import { orderRouter } from './routes/order.routes';
import { walletRouter, webhookRouter } from './routes/wallet.routes';
import { telemetryRouter } from './routes/telemetry.routes';
import { dispatchRouter } from './routes/dispatch.routes';
import { vendorRouter } from './routes/vendor.routes';
import { payoutRouter, fleetSplitRouter } from './routes/payout.routes';
import { uploadRouter } from './routes/upload.routes';
import { notificationRouter } from './routes/notification.routes';
import { userRouter } from './routes/user.routes';
import { healthRouter } from './routes/health.routes';
import { sanitizeNoSqlInputs } from './middleware/sanitize.middleware';
import { checkMongoHealth } from './config/db';
import { checkRedisHealth } from './config/redis';
import { UploadedAsset } from './models';

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  // Security Headers & Request Correlation Middleware
  app.use((req: Request, res: Response, next: NextFunction): void => {
    const requestId =
      (req.headers['x-request-id'] as string) ||
      `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    (req as any).id = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Core Middleware
  app.use(cors());
  app.use(
    express.json({
      limit: '1mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(sanitizeNoSqlInputs);


  // Mount Health Probes (Live & Deep Readiness)
  app.use('/api/v1/health', healthRouter);

  // Healthcheck fallback endpoint
  app.get('/api/v1/health', async (_req: Request, res: Response): Promise<void> => {
    const mongoHealth = await checkMongoHealth();
    const redisHealth = await checkRedisHealth();

    const isHealthy = mongoHealth.status === 'ok' && redisHealth.status === 'ok';
    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? 'healthy' : 'degraded',
      mongo: mongoHealth,
      redis: redisHealth,
      timestamp: new Date().toISOString(),
    });
  });

  // Mount Feature Routes
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/riders', riderRouter);
  app.use('/api/v1/fleet', fleetRouter);
  app.use('/api/v1/fleet', fleetSplitRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/maps', mapsRouter);
  app.use('/api/v1/pricing', pricingRouter);
  app.use('/api/v1/orders', orderRouter);
  app.use('/api/v1/wallet', walletRouter);
  app.use('/api/v1/wallet', payoutRouter);
  app.use('/api/v1/payout', payoutRouter);
  app.use('/api/v1/webhooks', webhookRouter);
  app.use('/api/v1/telemetry', telemetryRouter);
  app.use('/api/v1/dispatch', dispatchRouter);
  app.use('/api/v1/vendor', vendorRouter);
  app.use('/api/v1/uploads', uploadRouter);
  app.use('/api/v1/notifications', notificationRouter);
  app.use('/api/v1/users', userRouter);

  if (process.env.NODE_ENV !== 'production' || process.env.ALLOW_LOCAL_STORAGE_FALLBACK) {
    app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));
  }

  // Persistent MongoDB asset fallback for uploaded KYC / POD photos across container restarts
  app.get('/uploads/*', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = decodeURIComponent(req.path.replace(/^\/uploads\//, ''));
      if (!key) {
        res.status(404).json({ error: 'Asset not found' });
        return;
      }
      const asset = await UploadedAsset.findOne({ key }).lean();
      if (!asset || !asset.data) {
        res.status(404).json({ error: 'Asset not found' });
        return;
      }
      const buf = Buffer.isBuffer(asset.data)
        ? asset.data
        : Buffer.from((asset.data as any).buffer || asset.data);
      res.setHeader('Content-Type', asset.mimeType || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.status(200).send(buf);
    } catch (error) {
      next(error);
    }
  });

  // 404 Handler
  app.use((_req: Request, res: Response): void => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  // Global Error Handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction): void => {
    const rawMsg = String(err?.message || '');
    let statusCode = err?.statusCode || err?.status || 500;
    let message = 'Something went wrong on our server. Please try again.';
    let code: string | number | undefined = err?.code;

    if (err?.code === 11000 || /E11000/i.test(rawMsg)) {
      statusCode = 409;
      code = 'DUPLICATE_KEY';
      const keySource = `${Object.keys(err?.keyPattern || err?.keyValue || {}).join(' ')} ${rawMsg}`.toLowerCase();
      if (keySource.includes('email')) {
        message = 'This email address is already registered. Please sign in or use another email.';
      } else if (keySource.includes('phone')) {
        message = 'This phone number is already registered. Please sign in instead.';
      } else if (keySource.includes('platenumber')) {
        message = 'This vehicle plate number is already registered.';
      } else if (keySource.includes('riderscardnumber')) {
        message = 'This rider card number is already registered.';
      } else {
        message = 'An account with these details already exists.';
      }
    } else if (err?.name === 'ValidationError' && err?.errors) {
      statusCode = 400;
      const firstErr = Object.values(err.errors)[0] as any;
      message = firstErr?.message || 'Please check the information you entered and try again.';
    } else if (err?.name === 'CastError') {
      statusCode = 400;
      message = 'Invalid ID or request format.';
    } else if (err?.name === 'TokenExpiredError' || err?.name === 'JsonWebTokenError') {
      statusCode = 401;
      message = 'Your session has expired. Please sign in again.';
    } else if (err instanceof SyntaxError && statusCode === 400) {
      statusCode = 400;
      message = 'Invalid request payload.';
    } else if (statusCode < 500 && rawMsg) {
      message = rawMsg;
    }

    if (process.env.NODE_ENV !== 'test') {
      console.error('[API Error]', err);
    }

    res.status(statusCode).json({
      error: message,
      ...(code !== undefined ? { code } : {}),
      ...(process.env.NODE_ENV === 'development' && { stack: err?.stack }),
    });
  });

  return app;
}

