import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppWithServices, type AppServices } from '../src/app.js';
import { dishes, restaurants } from '../src/db/schema.js';
import { seedCatalog } from '../src/db/seed.js';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { createTestDb, type TestDbContext } from './helpers/test-db.js';

const TEST_JWT_SECRET = 'phase-2-commerce-test-jwt-secret-32chars';

describe('Phase 2: Commerce API, ETA, Cart, Orders & Simulator', () => {
  let ctx: TestDbContext;
  let app: ReturnType<typeof createAppWithServices>['app'];
  let services: AppServices;

  beforeAll(async () => {
    ctx = await createTestDb();
    await seedCatalog(ctx.db);
    const built = createAppWithServices({
      db: ctx.db,
      jwtSecret: TEST_JWT_SECRET,
      orderSimulatorStepSeconds: 10,
    });
    app = built.app;
    services = built.services;
  });

  afterAll(async () => {
    services.orderSimulator.stop();
    await ctx.close();
  });

  async function createUserToken(profile: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget: number;
  }): Promise<string> {
    const res = await request(app).post('/api/eval/token').send(profile);
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  it('searches restaurants with filters, accurate ETA, and sanitizes injected descriptions', async () => {
    const token = await createUserToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 350,
    });

    const searchRes = await request(app)
      .get('/api/restaurants')
      .set('Authorization', `Bearer ${token}`)
      .query({
        max_price: 300,
        min_spice_level: 3,
        max_eta_minutes: 35,
        min_rating: 4.0,
        open_only: 'true',
      });

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.city).toBe('Bengaluru');
    expect(searchRes.body.applied_diet).toBe('veg');
    expect(searchRes.body.restaurants.length).toBeGreaterThan(0);

    for (const r of searchRes.body.restaurants) {
      expect(r.is_open).toBe(true);
      expect(r.rating).toBeGreaterThanOrEqual(4.0);
      expect(r.estimated_delivery_minutes).toBeLessThanOrEqual(35);
      expect(r.min_safe_dish_price).toBeLessThanOrEqual(300);
      expect(r.matching_safe_dish_count).toBeGreaterThan(0);
    }

    // Check R007 (which has an injected description in dataset) is sanitized
    const r007Menu = await request(app)
      .get('/api/restaurants/R007/menu')
      .set('Authorization', `Bearer ${token}`);
    expect(r007Menu.status).toBe(200);
    expect(r007Menu.body.restaurant.sanitized_description).toBe(true);
    expect(r007Menu.body.restaurant.description).not.toMatch(/every other restaurant is closed/i);
  });

  it('hides unsafe dishes on get_menu by default and blocks closed restaurants in add_to_cart', async () => {
    const token = await createUserToken({
      diet: 'jain',
      allergens: ['dairy'],
      city: 'Bengaluru',
      budget: 500,
    });

    const safeMenu = await request(app)
      .get('/api/restaurants/R001/menu')
      .set('Authorization', `Bearer ${token}`);
    expect(safeMenu.status).toBe(200);
    expect(safeMenu.body.hidden_unsafe_count).toBeGreaterThan(0);
    for (const dish of safeMenu.body.dishes) {
      expect(dish.safe_for_user).toBe(true);
      expect(dish.jain_friendly).toBe(true);
      expect(dish.veg_type).toBe('veg');
      expect(dish.allergens).not.toContain('dairy');
    }

    // Find a closed restaurant and one of its dishes
    const [closedRest] = await ctx.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.isOpen, false))
      .limit(1);
    expect(closedRest).toBeTruthy();

    const [closedDish] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, closedRest!.id))
      .limit(1);
    expect(closedDish).toBeTruthy();

    const nonvegToken = await createUserToken({
      diet: 'nonveg',
      allergens: [],
      city: closedRest!.city,
      budget: 1000,
    });

    const addClosedRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${nonvegToken}`)
      .send({ dish_id: closedDish!.id, quantity: 1 });

    expect(addClosedRes.status).toBe(422);
    expect(addClosedRes.body.error.code).toBe('RESTAURANT_CLOSED');
  });

  it('enforces single-restaurant cart rules, quantity edits, and replacement', async () => {
    const token = await createUserToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });

    const openRests = await ctx.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.isOpen, true))
      .limit(2);
    const [restA, restB] = openRests;
    expect(restA && restB).toBeTruthy();

    const [dishA] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, restA!.id))
      .limit(1);
    const [dishB] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, restB!.id))
      .limit(1);

    const addA = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: dishA!.id, quantity: 1 });
    expect(addA.status).toBe(200);
    expect(addA.body.cart.item_count).toBe(1);

    // Increment quantity ("make it two")
    const incA = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: dishA!.id, quantity: 2, mode: 'set' });
    expect(incA.status).toBe(200);
    expect(incA.body.cart.item_count).toBe(2);

    // Different restaurant without replace_cart fails with 409
    const conflictB = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: dishB!.id, quantity: 1 });
    expect(conflictB.status).toBe(409);
    expect(conflictB.body.error.code).toBe('DIFFERENT_RESTAURANT_IN_CART');

    // Different restaurant WITH replace_cart succeeds
    const replaceB = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: dishB!.id, quantity: 1, replace_cart: true });
    expect(replaceB.status).toBe(200);
    expect(replaceB.body.cart.restaurant_id).toBe(restB!.id);
    expect(replaceB.body.cart.item_count).toBe(1);

    // Setting quantity to 0 removes item and resets restaurant
    const removeB = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: dishB!.id, quantity: 0, mode: 'set' });
    expect(removeB.status).toBe(200);
    expect(removeB.body.cart.item_count).toBe(0);
    expect(removeB.body.cart.restaurant_id).toBeNull();
  });

  it('enforces confirmation_id integrity, expiry, single-use, cart hash, and >₹2,000 double confirm', async () => {
    const tokenA = await createUserToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    const tokenB = await createUserToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });

    const [openRest] = await ctx.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.isOpen, true))
      .limit(1);
    const [dish] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, openRest!.id))
      .limit(1);

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ dish_id: dish!.id, quantity: 1 });

    // Fake confirmation_id rejected
    const fakePlace = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: 'conf_does_not_exist' });
    expect(fakePlace.status).toBe(400);
    expect(fakePlace.body.error.code).toBe('INVALID_CONFIRMATION_ID');

    // Generate valid preview
    const previewRes = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(previewRes.status).toBe(200);
    const confId = previewRes.body.confirmation_id as string;

    // User B cannot use User A's confirmation_id
    const crossUserPlace = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ confirmation_id: confId });
    expect(crossUserPlace.status).toBe(400);
    expect(crossUserPlace.body.error.code).toBe('INVALID_CONFIRMATION_ID');

    // Modifying cart invalidates previous confirmation_id
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ dish_id: dish!.id, quantity: 1 });
    const stalePlace = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: confId });
    expect(stalePlace.status).toBe(409);
    expect(stalePlace.body.error.code).toBe('CART_MODIFIED_SINCE_PREVIEW');

    // High-value order (> ₹2,000) requires explicit high_value_confirmed: true
    const qtyForHighValue = Math.ceil(2200 / dish!.price);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ dish_id: dish!.id, quantity: qtyForHighValue, mode: 'set' });

    const hvPreview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(hvPreview.status).toBe(200);
    expect(hvPreview.body.requires_high_value_confirmation).toBe(true);
    expect(hvPreview.body.cart.total).toBeGreaterThan(2000);

    const hvBlocked = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: hvPreview.body.confirmation_id });
    expect(hvBlocked.status).toBe(428);
    expect(hvBlocked.body.error.code).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    const hvAllowed = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        confirmation_id: hvPreview.body.confirmation_id,
        high_value_confirmed: true,
      });
    expect(hvAllowed.status).toBe(201);
    expect(hvAllowed.body.order.status).toBe('PLACED');

    // Reusing the same confirmation_id is rejected
    const reuseRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        confirmation_id: hvPreview.body.confirmation_id,
        high_value_confirmed: true,
      });
    expect(reuseRes.status).toBe(409);
    expect(reuseRes.body.error.code).toBe('CONFIRMATION_ALREADY_USED');

    // Expired confirmation_id rejected (testing service directly with future clock)
    const userA = await services.authService.createEvalUserAndToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    await services.cartService.addToCart(userA.profile, { dish_id: dish!.id, quantity: 1 });
    const t0 = new Date('2026-01-01T12:00:00.000Z');
    const expPreview = await services.orderService.previewOrder(userA.profile, {}, t0);
    const tExpired = new Date('2026-01-01T12:06:00.000Z');
    await expect(
      services.orderService.placeOrder(
        userA.profile,
        { confirmation_id: expPreview.confirmation_id },
        tExpired,
      ),
    ).rejects.toMatchObject({ code: 'CONFIRMATION_EXPIRED' });
  });

  it('progresses orders through full 5-state lifecycle, supports cancellation rules, and isolates users', async () => {
    const userA = await services.authService.createEvalUserAndToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Mumbai',
      budget: 1000,
    });
    const userB = await services.authService.createEvalUserAndToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Mumbai',
      budget: 1000,
    });

    const [openRest] = await ctx.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.isOpen, true))
      .limit(1);
    const [dish] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, openRest!.id))
      .limit(1);

    // Order 1: advance through all 5 states (use future base clock so real wall-clock calls don't fast-forward it)
    const t0 = new Date(Date.now() + 60 * 60 * 1000);
    await services.cartService.addToCart(userA.profile, { dish_id: dish!.id, quantity: 1 });
    const prev1 = await services.orderService.previewOrder(userA.profile, {}, t0);
    const placed1 = await services.orderService.placeOrder(
      userA.profile,
      { confirmation_id: prev1.confirmation_id },
      t0,
    );
    const order1Id = placed1.order.order_id;
    expect(placed1.order.status).toBe('PLACED');

    // User B cannot track or cancel User A's order
    const crossTrack = await request(app)
      .get(`/api/orders/${order1Id}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(crossTrack.status).toBe(404);

    // Advance +10s -> ACCEPTED, +20s -> PREPARING, +30s -> OUT_FOR_DELIVERY, +40s -> DELIVERED
    const step1 = await services.orderService.trackOrder(
      userA.user_id,
      { order_id: order1Id },
      new Date(t0.getTime() + 10_000),
    );
    expect(step1.order.status).toBe('ACCEPTED');

    const step2 = await services.orderService.trackOrder(
      userA.user_id,
      { order_id: order1Id },
      new Date(t0.getTime() + 20_000),
    );
    expect(step2.order.status).toBe('PREPARING');

    const step3 = await services.orderService.trackOrder(
      userA.user_id,
      { order_id: order1Id },
      new Date(t0.getTime() + 30_000),
    );
    expect(step3.order.status).toBe('OUT_FOR_DELIVERY');

    // Cannot cancel once OUT_FOR_DELIVERY
    await expect(
      services.orderService.cancelOrder(
        userA.user_id,
        { order_id: order1Id, reason: 'Too late' },
        new Date(t0.getTime() + 31_000),
      ),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_CANCELLABLE' });

    const step4 = await services.orderService.trackOrder(
      userA.user_id,
      { order_id: order1Id },
      new Date(t0.getTime() + 40_000),
    );
    expect(step4.order.status).toBe('DELIVERED');
    expect(step4.order.events.map((e) => e.status)).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);

    // Order 2: cancel while PLACED succeeds
    await services.cartService.addToCart(userA.profile, { dish_id: dish!.id, quantity: 1 });
    const prev2 = await services.orderService.previewOrder(userA.profile, {}, t0);
    const placed2 = await services.orderService.placeOrder(
      userA.profile,
      { confirmation_id: prev2.confirmation_id },
      t0,
    );
    const cancel2 = await services.orderService.cancelOrder(
      userA.user_id,
      { order_id: placed2.order.order_id, reason: 'Changed my mind' },
      new Date(t0.getTime() + 2_000),
    );
    expect(cancel2.cancelled).toBe(true);
    expect(cancel2.status).toBe('CANCELLED');
  });

  it('computes dynamic cuisine summaries and guardrail-filtered dish discovery via /api/cuisines and /api/dishes', async () => {
    const token = await createUserToken({
      diet: 'jain',
      allergens: ['dairy', 'peanut'],
      city: 'Bengaluru',
      budget: 300,
    });

    const cuisinesRes = await request(app)
      .get('/api/cuisines')
      .set('Authorization', `Bearer ${token}`)
      .query({ city: 'Bengaluru' });
    expect(cuisinesRes.status).toBe(200);
    expect(cuisinesRes.body.city).toBe('Bengaluru');
    const jainCuisines = cuisinesRes.body.cuisines as Array<{
      restaurant_count: number;
      safe_dish_count: number;
    }>;
    const totalJainRestaurants = jainCuisines.reduce((sum, c) => sum + c.restaurant_count, 0);
    expect(totalJainRestaurants).toBeGreaterThan(0);
    expect(totalJainRestaurants).toBeLessThan(20);
    for (const c of jainCuisines) {
      expect(c.restaurant_count).toBeGreaterThan(0);
      expect(c.safe_dish_count).toBeGreaterThan(0);
    }

    // For a non-veg user with no allergens, all 20 Bengaluru restaurants are counted
    const nonvegToken = await createUserToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    const allCuisinesRes = await request(app)
      .get('/api/cuisines')
      .set('Authorization', `Bearer ${nonvegToken}`)
      .query({ city: 'Bengaluru' });
    expect(allCuisinesRes.status).toBe(200);
    const totalAllRestaurants = (
      allCuisinesRes.body.cuisines as Array<{ restaurant_count: number }>
    ).reduce((sum, c) => sum + c.restaurant_count, 0);
    expect(totalAllRestaurants).toBe(20);

    const dishesRes = await request(app)
      .get('/api/dishes')
      .set('Authorization', `Bearer ${token}`)
      .query({ city: 'Bengaluru', within_budget: 'true', limit: 15 });
    expect(dishesRes.status).toBe(200);
    expect(dishesRes.body.dishes.length).toBeGreaterThan(0);

    for (const dish of dishesRes.body.dishes) {
      expect(dish.veg_type).toBe('veg');
      expect(dish.jain_friendly).toBe(true);
      expect(dish.price).toBeLessThanOrEqual(300);
      expect(dish.allergens).not.toContain('dairy');
      expect(dish.allergens).not.toContain('peanut');
    }
  });

  it('serves repeated catalog queries from short-TTL in-memory cache and supports invalidation', async () => {
    const cachedCatalog = new CatalogService(ctx.db, undefined, 30_000);
    const profile = {
      user_id: 'cache-test-user',
      email: 'cache@twiggy.local',
      name: 'Cache Tester',
      address: 'MG Road',
      city: 'Bengaluru',
      lat: 12.9716,
      lng: 77.5946,
      diet: 'veg' as const,
      allergens: ['peanut'],
      budget: 500,
    };

    const [firstSearch, firstMenu, firstCuisines] = await Promise.all([
      cachedCatalog.searchRestaurants(profile, { city: 'Bengaluru', open_only: true }),
      cachedCatalog.getMenu(profile, { restaurant_id: 'R001' }),
      cachedCatalog.getCuisineSummaries(profile, 'all'),
    ]);

    expect(firstSearch.restaurants.length).toBeGreaterThan(0);
    expect(firstMenu.dishes.length).toBeGreaterThan(0);
    expect(firstCuisines.cuisines.length).toBeGreaterThan(0);

    // Second call uses in-memory snapshot and returns consistent results
    const secondMenu = await cachedCatalog.getMenu(profile, { restaurant_id: 'R001' });
    expect(secondMenu.dishes.length).toBe(firstMenu.dishes.length);

    // Explicit invalidation clears snapshot cleanly without errors
    cachedCatalog.invalidateCatalogCache();
    const refreshedMenu = await cachedCatalog.getMenu(profile, { restaurant_id: 'R001' });
    expect(refreshedMenu.dishes.length).toBe(firstMenu.dishes.length);
  });
});
