import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppWithServices, type AppServices } from '../src/app.js';
import { dishes, restaurants } from '../src/db/schema.js';
import { seedCatalog } from '../src/db/seed.js';
import { createTestDb, type TestDbContext } from './helpers/test-db.js';

const TEST_JWT_SECRET = 'smart-reorder-test-jwt-secret-32chars';

describe('G2: Smart Reorder with Live Safety, Price & Open-Kitchen Checks', () => {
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

  it('re-validates updated diet/allergens, skips newly unsafe items, detects closed kitchens, and enforces user isolation', async () => {
    // Find an open restaurant that has both a veg dish (no allergens) and a non-veg dish
    const openRests = await ctx.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.isOpen, true));

    let chosenRestId: string | null = null;
    let vegDishId: string | null = null;
    let nonVegDishId: string | null = null;

    for (const r of openRests) {
      const rDishes = await ctx.db
        .select()
        .from(dishes)
        .where(eq(dishes.restaurantId, r.id));
      const vDish = rDishes.find((d) => d.vegType === 'veg' && d.allergens.length === 0);
      const nvDish = rDishes.find((d) => d.vegType === 'nonveg');
      if (vDish && nvDish) {
        chosenRestId = r.id;
        vegDishId = vDish.id;
        nonVegDishId = nvDish.id;
        break;
      }
    }

    expect(chosenRestId).toBeTruthy();
    expect(vegDishId).toBeTruthy();
    expect(nonVegDishId).toBeTruthy();

    // 1. User places an order as nonveg containing both veg + non-veg dishes
    const tokenRes = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
    const token = tokenRes.body.token as string;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: vegDishId, quantity: 1 });
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: nonVegDishId, quantity: 1 });

    const previewRes = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    const placeRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmation_id: previewRes.body.confirmation_id, high_value_confirmed: true });
    expect(placeRes.status).toBe(201);
    const orderId = placeRes.body.order.order_id as string;

    // 2. User switches their profile diet to 'veg'
    const patchRes = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ diet: 'veg' });
    expect(patchRes.status).toBe(200);

    // 3. Smart reorder adds ONLY the veg dish and safely skips the non-veg dish!
    const reorderRes = await request(app)
      .post(`/api/orders/${orderId}/reorder`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(reorderRes.status).toBe(200);
    expect(reorderRes.body.added_items).toHaveLength(1);
    expect(reorderRes.body.added_items[0].dish_id).toBe(vegDishId);
    expect(reorderRes.body.skipped_items).toHaveLength(1);
    expect(reorderRes.body.skipped_items[0].dish_id).toBe(nonVegDishId);
    expect(reorderRes.body.cart.items).toHaveLength(1);

    // 4. Another user cannot reorder someone else's order (404)
    const otherToken = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 })
    ).body.token as string;
    const otherRes = await request(app)
      .post(`/api/orders/${orderId}/reorder`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({});
    expect(otherRes.status).toBe(404);

    // 5. If restaurant closes, smart reorder is blocked cleanly with 422 RESTAURANT_CLOSED
    await ctx.db
      .update(restaurants)
      .set({ isOpen: false })
      .where(eq(restaurants.id, chosenRestId!));
    try {
      const closedRes = await request(app)
        .post(`/api/orders/${orderId}/reorder`)
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(closedRes.status).toBe(422);
      expect(closedRes.body.error.code).toBe('RESTAURANT_CLOSED');
    } finally {
      await ctx.db
        .update(restaurants)
        .set({ isOpen: true })
        .where(eq(restaurants.id, chosenRestId!));
    }
  });
});
