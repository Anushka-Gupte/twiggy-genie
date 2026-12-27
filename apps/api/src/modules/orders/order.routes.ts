import { Router } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import type { OrderSimulator } from '../../simulator/order-simulator.js';
import type { OrderService } from './order.service.js';

export function createOrderRouter(orderService: OrderService, simulator: OrderSimulator): Router {
  const router = Router();

  router.post('/orders/preview', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await orderService.previewOrder(req.auth.profile, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await orderService.placeOrder(req.auth.profile, req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const orders = await orderService.listOrders(req.auth.id);
      res.status(200).json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await orderService.trackOrder(req.auth.id, { order_id: req.params.id });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await orderService.cancelOrder(req.auth.id, {
        order_id: req.params.id,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  /**
   * Smart one-tap reorder (G2): re-validates restaurant open status, live prices,
   * and current diet/allergen profile before adding safe items to cart.
   */
  router.post('/orders/:id/reorder', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await orderService.smartReorder(req.auth.profile, String(req.params.id), {
        replace_cart: Boolean(req.body?.replace_cart),
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  /**
   * Live Server-Sent Events stream for real-time order tracking (G3).
   */
  router.get('/orders/:id/stream', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const { order } = await orderService.trackOrder(req.auth.id, { order_id: req.params.id });

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      res.write(`event: snapshot\ndata: ${JSON.stringify(order)}\n\n`);

      if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
        res.end();
        return;
      }

      const unsubscribe = simulator.subscribeToOrder(order.order_id, (update) => {
        res.write(`event: status\ndata: ${JSON.stringify(update)}\n\n`);
        if (update.status === 'DELIVERED' || update.status === 'CANCELLED') {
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

  return router;
}
