import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppWithServices, type AppServices } from '../src/app.js';
import { dishes, restaurants } from '../src/db/schema.js';
import { seedCatalog } from '../src/db/seed.js';
import { allocateGroupFeeShares } from '../src/modules/group-orders/group-order.service.js';
import { createTestDb, type TestDbContext } from './helpers/test-db.js';

const TEST_JWT_SECRET = 'group-orders-test-jwt-secret-32chars';

describe('Bonus: Group Orders via Shared Link', () => {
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

  it('allocates proportional fee shares with exact integer sum matching total fees', () => {
    const shares = allocateGroupFeeShares([100, 100, 100], 55);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(55);
    expect(shares).toEqual([19, 18, 18]);

    const unequal = allocateGroupFeeShares([0, 250, 500], 63);
    expect(unequal[0]).toBe(0);
    expect(unequal.reduce((a, b) => a + b, 0)).toBe(63);
  });

  it('supports end-to-end shared-link group ordering with per-person guardrails, exact split bill, lock, and host checkout', async () => {
    // Pick an open restaurant that has both Jain-safe veg dishes and non-veg/peanut dishes
    const openRests = await ctx.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.isOpen, true));

    let chosenRestId: string | null = null;
    let jainSafeDishId: string | null = null;
    let nonVegOrNonJainDishId: string | null = null;

    for (const r of openRests) {
      const rDishes = await ctx.db
        .select()
        .from(dishes)
        .where(eq(dishes.restaurantId, r.id));
      const jainDish = rDishes.find(
        (d) => d.jainFriendly && d.vegType === 'veg' && d.allergens.length === 0,
      );
      const nonJainDish = rDishes.find((d) => !d.jainFriendly && d.vegType === 'nonveg');
      if (jainDish && nonJainDish) {
        chosenRestId = r.id;
        jainSafeDishId = jainDish.id;
        nonVegOrNonJainDishId = nonJainDish.id;
        break;
      }
    }

    expect(chosenRestId).toBeTruthy();
    expect(jainSafeDishId).toBeTruthy();
    expect(nonVegOrNonJainDishId).toBeTruthy();

    // 1. Host (veg) adds a safe dish to personal cart, then starts a group order importing cart
    const hostToken = await createUserToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 1500,
    });

    const addHostCart = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ dish_id: jainSafeDishId, quantity: 1 });
    expect(addHostCart.status).toBe(200);

    const createRes = await request(app)
      .post('/api/group-orders')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ restaurant_id: chosenRestId, import_host_cart: true });
    expect(createRes.status).toBe(201);
    const shareCode = createRes.body.group.share_code as string;
    expect(shareCode).toMatch(/^TWG-/);
    expect(createRes.body.group.items).toHaveLength(1);

    // 2. Friend #1 (Jain, no auth!) joins via shared link — blocked on non-veg dish (422)
    const blockedRes = await request(app)
      .post(`/api/group-orders/${shareCode}/items`)
      .send({
        participant_name: 'Meera',
        diet: 'jain',
        allergens: [],
        dish_id: nonVegOrNonJainDishId,
        quantity: 1,
      });
    expect(blockedRes.status).toBe(422);
    expect(blockedRes.body.error.code).toBe('DIET_VIOLATION');

    // 3. Friend #1 adds a Jain-friendly dish successfully without logging in
    const meeraRes = await request(app)
      .post(`/api/group-orders/${shareCode}/items`)
      .send({
        participant_name: 'Meera',
        diet: 'jain',
        allergens: [],
        dish_id: jainSafeDishId,
        quantity: 2,
      });
    expect(meeraRes.status).toBe(200);
    expect(meeraRes.body.participant_token).toMatch(/^gpt_/);

    // 4. Friend #2 (Non-Veg, no auth!) adds the non-veg dish to the SAME group order!
    const rohanRes = await request(app)
      .post(`/api/group-orders/${shareCode}/items`)
      .send({
        participant_name: 'Rohan',
        diet: 'nonveg',
        allergens: [],
        dish_id: nonVegOrNonJainDishId,
        quantity: 1,
      });
    expect(rohanRes.status).toBe(200);

    const group = rohanRes.body.group;
    expect(group.participants).toHaveLength(3);
    expect(group.item_count).toBe(4);

    // Verify exact split-bill total sum === group.total
    const sumOfShares = (group.participants as Array<{ total_share: number }>).reduce(
      (sum, p) => sum + p.total_share,
      0,
    );
    expect(sumOfShares).toBe(group.total);

    // 5. Non-host cannot lock or checkout (403)
    const otherUserToken = await createUserToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });
    const forbiddenLock = await request(app)
      .patch(`/api/group-orders/${shareCode}/lock`)
      .set('Authorization', `Bearer ${otherUserToken}`)
      .send({ locked: true });
    expect(forbiddenLock.status).toBe(403);

    // 6. Host locks bag → friends cannot add more items (409)
    const lockRes = await request(app)
      .patch(`/api/group-orders/${shareCode}/lock`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ locked: true });
    expect(lockRes.status).toBe(200);
    expect(lockRes.body.group.status).toBe('LOCKED');

    const lockedAddRes = await request(app)
      .post(`/api/group-orders/${shareCode}/items`)
      .send({
        participant_token: rohanRes.body.participant_token,
        dish_id: nonVegOrNonJainDishId,
        quantity: 1,
      });
    expect(lockedAddRes.status).toBe(409);
    expect(lockedAddRes.body.error.code).toBe('GROUP_ORDER_NOT_OPEN');

    // 7. Host places the combined real order
    const checkoutRes = await request(app)
      .post(`/api/group-orders/${shareCode}/checkout`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ high_value_confirmed: true });
    expect(checkoutRes.status).toBe(201);
    expect(checkoutRes.body.group.status).toBe('PLACED');
    expect(checkoutRes.body.group.placed_order_id).toBe(checkoutRes.body.order.order_id);
    expect(checkoutRes.body.order.total).toBe(group.total);

    // Confirm real order appears in host's /api/orders
    const listOrdersRes = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${hostToken}`);
    expect(listOrdersRes.status).toBe(200);
    expect(
      (listOrdersRes.body.orders as Array<{ order_id: string }>).some(
        (o) => o.order_id === checkoutRes.body.order.order_id,
      ),
    ).toBe(true);
  });

  it('enforces high-value (> ₹2,000) confirmation guardrail on group checkout', async () => {
    const openRest = (
      await ctx.db.select().from(restaurants).where(eq(restaurants.isOpen, true)).limit(1)
    )[0]!;
    const expensiveDish = (
      await ctx.db.select().from(dishes).where(eq(dishes.restaurantId, openRest.id))
    ).sort((a, b) => b.price - a.price)[0]!;

    const hostToken = await createUserToken({
      diet: 'nonveg',
      allergens: [],
      city: openRest.city,
      budget: 5000,
    });

    const createRes = await request(app)
      .post('/api/group-orders')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ restaurant_id: openRest.id, import_host_cart: false });
    const shareCode = createRes.body.group.share_code as string;

    const qtyNeeded = Math.max(2, Math.ceil(2200 / expensiveDish.price));
    const addRes = await request(app)
      .post(`/api/group-orders/${shareCode}/items`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ dish_id: expensiveDish.id, quantity: Math.min(20, qtyNeeded) });
    expect(addRes.status).toBe(200);
    expect(addRes.body.group.requires_high_value_confirmation).toBe(true);

    // Without high_value_confirmed -> 428
    const blockedCheckout = await request(app)
      .post(`/api/group-orders/${shareCode}/checkout`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ high_value_confirmed: false });
    expect(blockedCheckout.status).toBe(428);
    expect(blockedCheckout.body.error.code).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    // With high_value_confirmed: true -> 201
    const okCheckout = await request(app)
      .post(`/api/group-orders/${shareCode}/checkout`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ high_value_confirmed: true });
    expect(okCheckout.status).toBe(201);
  });
});
