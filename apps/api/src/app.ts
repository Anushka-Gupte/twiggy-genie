import cors from 'cors';
import { sql } from 'drizzle-orm';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppDatabase } from './db/client.js';
import { GuardrailAuditLog } from './guardrails/audit.js';
import { createMcpRouter } from './mcp/mcp.routes.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from './middleware/auth.js';
import { AppError, errorHandler } from './middleware/error-handler.js';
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

  const configuredOrigins = options.corsOrigin
    ? options.corsOrigin.split(',').map((o) => o.trim())
    : [];

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (configuredOrigins.length === 0 || configuredOrigins.includes(origin)) {
          return cb(null, true);
        }
        if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
          return cb(null, true);
        }
        return cb(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'Accept',
        'Mcp-Session-Id',
        'MCP-Protocol-Version',
      ],
      exposedHeaders: ['Mcp-Session-Id'],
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
  app.use('/api', optionalAuth, createCatalogRouter(catalogService));
  app.use('/api', createGroupOrderRouter(groupOrderService, requireAuth, optionalAuth));
  app.use('/api', requireAuth, createProfileRouter(authService));
  app.use('/api', requireAuth, createCartRouter(cartService));
  app.use('/api', requireAuth, createOrderRouter(orderService, orderSimulator));
  app.use('/api', requireAuth, createChatRouter(chatHistoryService));
  app.use(
    '/mcp',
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
