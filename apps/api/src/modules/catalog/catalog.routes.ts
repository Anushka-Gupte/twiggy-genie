import { Router } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import type { CatalogService } from './catalog.service.js';

function optionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

function optionalBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return undefined;
}

export function createCatalogRouter(catalogService: CatalogService): Router {
  const router = Router();

  router.get('/restaurants', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const q = req.query;
      const result = await catalogService.searchRestaurants(req.auth.profile, {
        query: typeof q.query === 'string' ? q.query : undefined,
        city: typeof q.city === 'string' ? q.city : undefined,
        cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
        diet: typeof q.diet === 'string' ? q.diet : undefined,
        max_price: optionalNumber(q.max_price),
        min_rating: optionalNumber(q.min_rating),
        max_eta_minutes: optionalNumber(q.max_eta_minutes),
        min_spice_level: optionalNumber(q.min_spice_level),
        max_spice_level: optionalNumber(q.max_spice_level),
        open_only: optionalBoolean(q.open_only),
        limit: optionalNumber(q.limit),
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/restaurants/:id/menu', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const q = req.query;
      const result = await catalogService.getMenu(req.auth.profile, {
        restaurant_id: req.params.id,
        query: typeof q.query === 'string' ? q.query : undefined,
        max_price: optionalNumber(q.max_price),
        min_spice_level: optionalNumber(q.min_spice_level),
        max_spice_level: optionalNumber(q.max_spice_level),
        include_unsafe: optionalBoolean(q.include_unsafe),
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
