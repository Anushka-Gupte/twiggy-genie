import cors from 'cors';
import { count, sql } from 'drizzle-orm';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppDatabase } from './db/client.js';
import { dishes, restaurants } from './db/schema.js';
import { GuardrailAuditLog } from './guardrails/audit.js';
import { createMcpRouter } from './mcp/mcp.routes.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from './middleware/auth.js';
import { AppError, errorHandler } from './middleware/error-handler.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import {
  createRequestLoggerMiddleware,
  type RequestWithId,
} from './middleware/request-logger.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { createCartRouter } from './modules/cart/cart.routes.js';
import { CartService } from './modules/cart/cart.service.js';
import { createCatalogRouter } from './modules/catalog/catalog.routes.js';
import { CatalogService } from './modules/catalog/catalog.service.js';
import { createChatRouter } from './modules/chat/chat.routes.js';
import { ChatHistoryService } from './modules/chat/chat.service.js';
import { createGroupOrderRouter } from './modules/group-orders/group-order.routes.js';
import { GroupOrderService } from './modules/group-orders/group-order.service.js';
import { createOrderRouter } from './modules/orders/order.routes.js';
import { OrderService } from './modules/orders/order.service.js';
import { createProfileRouter } from './modules/profile/profile.routes.js';
import { OrderSimulator } from './simulator/order-simulator.js';

export interface CreateAppOptions {
  db: AppDatabase;
  jwtSecret: string;
  jwtExpiresIn?: string;
  corsOrigin?: string;
  orderSimulatorStepSeconds?: number;
  enableRateLimit?: boolean;
  rateLimitOverrides?: {
    authMax?: number;
    evalTokenMax?: number;
    chatMax?: number;
    mcpMax?: number;
    windowMs?: number;
  };
  enableRequestLogging?: boolean;
  requestLogSink?: (entry: Record<string, unknown>) => void;
}

export interface AppServices {
  authService: AuthService;
  catalogService: CatalogService;
  cartService: CartService;
  orderService: OrderService;
  groupOrderService: GroupOrderService;
  chatHistoryService: ChatHistoryService;
  orderSimulator: OrderSimulator;
  guardrailAudit: GuardrailAuditLog;
}

export function createAppWithServices(options: CreateAppOptions): {
  app: Express;
  services: AppServices;
} {
  const app = express();
  const startedAtMs = Date.now();

  const configuredOrigins = options.corsOrigin
    ? options.corsOrigin.split(',').map((o) => o.trim())
    : [];

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xFrameOptions: { action: 'deny' },
    }),
  );
  app.use(
    createRequestLoggerMiddleware({
      enabled: options.enableRequestLogging,
      sink: options.requestLogSink,
    }),
  );
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (configuredOrigins.length === 0 || configuredOrigins.includes(origin)) {
          return cb(null, true);
        }
        if (
          process.env.NODE_ENV !== 'production' &&
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        ) {
          return cb(null, true);
        }
        return cb(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'Accept',
        'X-Request-Id',
        'Mcp-Session-Id',
        'MCP-Protocol-Version',
      ],
      exposedHeaders: [
        'Mcp-Session-Id',
        'X-Request-Id',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset',
        'Retry-After',
      ],
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  const guardrailAudit = new GuardrailAuditLog();
  const authService = new AuthService(options.db, options.jwtSecret, options.jwtExpiresIn ?? '7d');
  const catalogService = new CatalogService(options.db, guardrailAudit);
  const cartService = new CartService(options.db, guardrailAudit);
  const orderSimulator = new OrderSimulator(options.db, options.orderSimulatorStepSeconds ?? 15);
  const orderService = new OrderService(options.db, cartService, orderSimulator, guardrailAudit);
  const groupOrderService = new GroupOrderService(
    options.db,
    cartService,
    orderSimulator,
    guardrailAudit,
  );
  const chatHistoryService = new ChatHistoryService(options.db);

  const requireAuth = createAuthMiddleware(authService, options.jwtSecret);
  const optionalAuth = createOptionalAuthMiddleware(authService, options.jwtSecret);

  const rlWindowMs = options.rateLimitOverrides?.windowMs ?? 60_000;
  const authRateLimit = createRateLimiter({
    windowMs: rlWindowMs,
    maxRequests: options.rateLimitOverrides?.authMax ?? 30,
    keyScope: 'ip',
    label: '/api/auth',
    enabled: options.enableRateLimit,
  });
  const evalTokenRateLimit = createRateLimiter({
    windowMs: rlWindowMs,
    maxRequests: options.rateLimitOverrides?.evalTokenMax ?? 120,
    keyScope: 'ip',
    label: '/api/eval/token',
    enabled: options.enableRateLimit,
  });
  const chatRateLimit = createRateLimiter({
    windowMs: rlWindowMs,
    maxRequests: options.rateLimitOverrides?.chatMax ?? 60,
    keyScope: 'token_or_ip',
    label: '/api/chat',
    enabled: options.enableRateLimit,
  });
  const mcpRateLimit = createRateLimiter({
    windowMs: rlWindowMs,
    maxRequests: options.rateLimitOverrides?.mcpMax ?? 120,
    keyScope: 'token_or_ip',
    label: '/mcp',
    enabled: options.enableRateLimit,
  });

  // Liveness + DB latency + catalog cache warmth telemetry
  app.get('/health', async (req, res, next) => {
    try {
      const dbStart = process.hrtime.bigint();
      await options.db.execute(sql`SELECT 1`);
      const dbLatencyMs = Math.round((Number(process.hrtime.bigint() - dbStart) / 1_000_000) * 100) / 100;
      const cacheStats = catalogService.getCacheStats();

      res.status(200).json({
        status: 'ok',
        service: 'twiggy-api',
        database: 'connected',
        db_latency_ms: dbLatencyMs,
        catalog_cache: cacheStats,
        uptime_seconds: Math.floor((Date.now() - startedAtMs) / 1000),
        request_id: (req as RequestWithId).requestId,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // Readiness probe: verifies BOTH live Postgres AND non-empty seeded catalog
  app.get('/ready', async (req, res) => {
    try {
      const dbStart = process.hrtime.bigint();
      const [[restCountRow], [dishCountRow]] = await Promise.all([
        options.db.select({ value: count() }).from(restaurants),
        options.db.select({ value: count() }).from(dishes),
      ]);
      const dbLatencyMs = Math.round((Number(process.hrtime.bigint() - dbStart) / 1_000_000) * 100) / 100;
      const restaurantCount = Number(restCountRow?.value ?? 0);
      const dishCount = Number(dishCountRow?.value ?? 0);
      const isSeeded = restaurantCount > 0 && dishCount > 0;
      const cacheStats = catalogService.getCacheStats();

      res.status(isSeeded ? 200 : 503).json({
        status: isSeeded ? 'ready' : 'not_ready',
        service: 'twiggy-api',
        database: 'connected',
        db_latency_ms: dbLatencyMs,
        seeded: {
          ready: isSeeded,
          restaurants: restaurantCount,
          dishes: dishCount,
        },
        catalog_cache: cacheStats,
        request_id: (req as RequestWithId).requestId,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({
        status: 'not_ready',
        service: 'twiggy-api',
        database: 'disconnected',
        error: err instanceof Error ? err.message : 'Database readiness check failed',
        request_id: (req as RequestWithId).requestId,
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.use('/api/auth', authRateLimit);
  app.use('/api/eval/token', evalTokenRateLimit);
  app.use('/api/chat', chatRateLimit);

  app.use('/api', createAuthRouter(authService));
  app.use('/api', optionalAuth, createCatalogRouter(catalogService));
  app.use('/api', createGroupOrderRouter(groupOrderService, requireAuth, optionalAuth));
  app.use('/api', requireAuth, createProfileRouter(authService));
  app.use('/api', requireAuth, createCartRouter(cartService));
  app.use('/api', requireAuth, createOrderRouter(orderService, orderSimulator));
  app.use('/api', requireAuth, createChatRouter(chatHistoryService));
  app.use(
    '/mcp',
    mcpRateLimit,
    requireAuth,
    createMcpRouter({ catalogService, cartService, orderService }),
  );

  app.use((_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'Route not found.'));
  });

  app.use(errorHandler);
  return {
    app,
    services: {
      authService,
      catalogService,
      cartService,
      orderService,
      groupOrderService,
      chatHistoryService,
      orderSimulator,
      guardrailAudit,
    },
  };
}

export function createApp(options: CreateAppOptions): Express {
  return createAppWithServices(options).app;
}
