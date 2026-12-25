import { Router } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import type { CartService } from './cart.service.js';

export function createCartRouter(cartService: CartService): Router {
  const router = Router();

  router.get('/cart', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await cartService.viewCart(req.auth.profile);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/cart/items', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await cartService.addToCart(req.auth.profile, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/cart', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      await cartService.clearCart(req.auth.id);
      const result = await cartService.viewCart(req.auth.profile);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
