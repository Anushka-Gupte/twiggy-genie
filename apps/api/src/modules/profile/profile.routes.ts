import { Router } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import type { AuthService } from '../auth/auth.service.js';

export function createProfileRouter(authService: AuthService): Router {
  const router = Router();

  router.get('/profile', (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }
      res.status(200).json({ profile: req.auth.profile });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/profile', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }
      const profile = await authService.updateProfile(req.auth.id, req.body);
      res.status(200).json({ profile });
    } catch (err) {
      next(err);
    }
  });

  router.get('/profile/favourites', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }
      const favourites = await authService.getFavourites(req.auth.id, req.auth.profile);
      res.status(200).json(favourites);
    } catch (err) {
      next(err);
    }
  });

  router.post('/profile/favourites/toggle', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }
      const result = await authService.toggleFavourite(req.auth.id, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.put('/profile/favourites', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }
      const result = await authService.syncFavourites(req.auth.id, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
