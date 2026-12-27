import { Router, type RequestHandler } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import type { GroupOrderService } from './group-order.service.js';

export function createGroupOrderRouter(
  groupOrderService: GroupOrderService,
  requireAuth: RequestHandler,
  optionalAuth: RequestHandler,
): Router {
  const router = Router();

  // Host creates a shareable group order for a restaurant
  router.post('/group-orders', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await groupOrderService.createGroupOrder(req.auth.profile, req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Host lists their active & recent group orders
  router.get('/group-orders', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const group_orders = await groupOrderService.listHostGroupOrders(req.auth.id);
      res.status(200).json({ group_orders });
    } catch (err) {
      next(err);
    }
  });

  // Public: anyone with the shared link can view the group order + live split bill
  router.get('/group-orders/:code', async (req, res, next) => {
    try {
      const group = await groupOrderService.getGroupOrderByCode(String(req.params.code));
      res.status(200).json({ group });
    } catch (err) {
      next(err);
    }
  });

  // Public SSE stream: real-time updates as friends add/edit items or host places the order
  router.get('/group-orders/:code/stream', async (req, res, next) => {
    try {
      const code = String(req.params.code);
      const snapshot = await groupOrderService.getGroupOrderByCode(code);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);

      if (snapshot.status === 'PLACED' || snapshot.status === 'CANCELLED') {
        res.end();
        return;
      }

      const unsubscribe = groupOrderService.subscribe(snapshot.share_code, (updated) => {
        res.write(`event: update\ndata: ${JSON.stringify(updated)}\n\n`);
        if (updated.status === 'PLACED' || updated.status === 'CANCELLED') {
          unsubscribe();
          clearInterval(heartbeat);
          res.end();
        }
      });

      const heartbeat = setInterval(() => {
        res.write(': heartbeat\n\n');
      }, 15_000);

      req.on('close', () => {
        unsubscribe();
        clearInterval(heartbeat);
      });
    } catch (err) {
      next(err);
    }
  });

  // Public (optional auth): friend or host adds/updates/removes a dish with per-person guardrails
  router.post(
    '/group-orders/:code/items',
    optionalAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const result = await groupOrderService.upsertGroupItem(
          String(req.params.code),
          req.body,
          req.auth?.profile,
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  // Host only: lock or unlock additions before placing
  router.patch(
    '/group-orders/:code/lock',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
        const locked = Boolean(req.body?.locked);
        const group = await groupOrderService.setGroupLock(
          req.auth.profile,
          String(req.params.code),
          locked,
        );
        res.status(200).json({ group });
      } catch (err) {
        next(err);
      }
    },
  );

  // Host only: place the combined group order into the real order simulator
  router.post(
    '/group-orders/:code/checkout',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
        const result = await groupOrderService.checkoutGroupOrder(
          req.auth.profile,
          String(req.params.code),
          req.body,
        );
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
