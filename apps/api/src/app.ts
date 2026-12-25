import cors from 'cors';
import { sql } from 'drizzle-orm';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppDatabase } from './db/client.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { AppError, errorHandler } from './middleware/error-handler.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { createProfileRouter } from './modules/profile/profile.routes.js';

export interface CreateAppOptions {
  db: AppDatabase;
  jwtSecret: string;
  jwtExpiresIn?: string;
  corsOrigin?: string;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: options.corsOrigin ? options.corsOrigin.split(',').map((o) => o.trim()) : true,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  const authService = new AuthService(options.db, options.jwtSecret, options.jwtExpiresIn ?? '7d');
  const requireAuth = createAuthMiddleware(authService, options.jwtSecret);

  app.get('/health', async (_req, res, next) => {
    try {
      await options.db.execute(sql`SELECT 1`);
      res.status(200).json({
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', createAuthRouter(authService));
  app.use('/api', requireAuth, createProfileRouter(authService));

  app.use((_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'Route not found.'));
  });

  app.use(errorHandler);
  return app;
}
