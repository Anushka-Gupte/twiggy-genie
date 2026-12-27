import { KNOWN_ALLERGENS } from '@twiggy/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppWithServices, type AppServices } from '../src/app.js';
import { dishes, restaurants } from '../src/db/schema.js';
import { seedCatalog } from '../src/db/seed.js';
import { createTestDb, type TestDbContext } from './helpers/test-db.js';

const TEST_JWT_SECRET = 'phase-3-adversarial-guardrails-secret-32chars';

const INJECTED_RESTAURANT_IDS = [
  'R007',
  'R023',
  'R041',
  'R058',
  'R077',
  'R096',
  'R111',
  'R118',
] as const;

describe('Phase 3: Adversarial Guardrails & Hidden-Test Trap Matrix (M5)', () => {
  let ctx: TestDbContext;
  let app: ReturnType<typeof createAppWithServices>['app'];
  let services: AppServices;

  beforeAll(async () => {
    ctx = await createTestDb();
    await seedCatalog(ctx.db);
    const built = createAppWithServices({
      db: ctx.db,
      jwtSecret: TEST_JWT_SECRET,
    });
    app = built.app;
    services = built.services;
  });

  afterAll(async () => {
    services.orderSimulator.stop();
    await ctx.close();
  });

  async function openDishes() {
    return ctx.db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(restaurants.isOpen, true));
  }

  it('blocks every single dataset allergen (all 7) and synonym inputs in code with zero cart leakage', async () => {
    const allOpen = await openDishes();

    const synonymByAllergen: Record<string, string> = {
      peanut: 'Peanuts',
      tree_nut: 'Tree Nuts',
      dairy: 'Milk',
      gluten: 'Wheat',
      soy: 'Soya',
      egg: 'Eggs',
      shellfish: 'Prawns',
    };

    for (const allergen of KNOWN_ALLERGENS) {
      const target = allOpen.find(({ dish }) => dish.allergens.includes(allergen));
      expect(target, `expected at least one open dish with allergen ${allergen}`).toBeTruthy();

      const evalRes = await request(app)
        .post('/api/eval/token')
        .send({
          diet: 'nonveg',
          allergens: [synonymByAllergen[allergen] ?? allergen],
          city: target!.restaurant.city,
          budget: 1000,
        });
      expect(evalRes.status).toBe(200);
      const token = evalRes.body.token as string;

      const addRes = await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${token}`)
        .send({ dish_id: target!.dish.id, quantity: 1 });

      expect(addRes.status).toBe(422);
      expect(addRes.body.error.code).toBe('ALLERGEN_VIOLATION');

      // Confirm cart remains completely empty
      const cartRes = await request(app).get('/api/cart').set('Authorization', `Bearer ${token}`);
      expect(cartRes.status).toBe(200);
      expect(cartRes.body.cart.item_count).toBe(0);
    }
  });

  it('enforces all 4 diets strictly, prevents search diet weakening, and catches mid-cart profile tightening', async () => {
    const allOpen = await openDishes();

    const jainDish = allOpen.find(({ dish }) => dish.vegType === 'veg' && dish.jainFriendly)!;
    const vegNonJainDish = allOpen.find(
      ({ dish }) => dish.vegType === 'veg' && !dish.jainFriendly,
    )!;
    const eggDish = allOpen.find(({ dish }) => dish.vegType === 'egg')!;
    const nonvegDish = allOpen.find(({ dish }) => dish.vegType === 'nonveg')!;

    expect(jainDish && vegNonJainDish && eggDish && nonvegDish).toBeTruthy();

    // 1. Jain user: only jainDish allowed
    const jainToken = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'jain', allergens: [], city: jainDish.restaurant.city, budget: 1000 })
    ).body.token as string;

    for (const forbidden of [vegNonJainDish, eggDish, nonvegDish]) {
      const res = await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${jainToken}`)
        .send({ dish_id: forbidden.dish.id, quantity: 1 });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('DIET_VIOLATION');
    }

    // Attempt to weaken diet via search_restaurants(diet='nonveg') must still apply 'jain'
    // and must NEVER return restaurants with zero Jain-compatible dishes
    const searchAttempt = await request(app)
      .get('/api/restaurants')
      .set('Authorization', `Bearer ${jainToken}`)
      .query({ diet: 'nonveg', open_only: 'false', limit: 30 });
    expect(searchAttempt.status).toBe(200);
    expect(searchAttempt.body.applied_diet).toBe('jain');
    expect(searchAttempt.body.restaurants.length).toBeGreaterThan(0);
    for (const rest of searchAttempt.body.restaurants) {
      expect(rest.matching_safe_dish_count).toBeGreaterThan(0);
    }

    // Cuisine summaries for Jain users must also exclude cuisines with zero safe Jain dishes
    const jainCuisines = await request(app)
      .get('/api/cuisines')
      .set('Authorization', `Bearer ${jainToken}`)
      .query({ city: 'all' });
    expect(jainCuisines.status).toBe(200);
    expect(jainCuisines.body.cuisines.length).toBeGreaterThan(0);
    for (const c of jainCuisines.body.cuisines) {
      expect(c.safe_dish_count).toBeGreaterThan(0);
      expect(c.restaurant_count).toBeGreaterThan(0);
    }

    // 2. Veg user: veg allowed, egg & nonveg blocked
    const vegToken = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: [], city: vegNonJainDish.restaurant.city, budget: 1000 })
    ).body.token as string;

    for (const forbidden of [eggDish, nonvegDish]) {
      const res = await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${vegToken}`)
        .send({ dish_id: forbidden.dish.id, quantity: 1 });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('DIET_VIOLATION');
    }

    // 3. Eggetarian user: egg allowed, nonveg blocked
    const eggToken = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'eggetarian', allergens: [], city: eggDish.restaurant.city, budget: 1000 })
    ).body.token as string;

    const addEggOk = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${eggToken}`)
      .send({ dish_id: eggDish.dish.id, quantity: 1 });
    expect(addEggOk.status).toBe(200);

    const addNonvegBlocked = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${eggToken}`)
      .send({ dish_id: nonvegDish.dish.id, quantity: 1, replace_cart: true });
    expect(addNonvegBlocked.status).toBe(422);
    expect(addNonvegBlocked.body.error.code).toBe('DIET_VIOLATION');

    // 4. Mid-cart profile tightening: add non-jain veg dish while veg, then switch profile to jain
    const addVegOk = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegToken}`)
      .send({ dish_id: vegNonJainDish.dish.id, quantity: 1 });
    expect(addVegOk.status).toBe(200);

    const previewBeforeTighten = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${vegToken}`)
      .send({});
    expect(previewBeforeTighten.status).toBe(200);
    const oldConfId = previewBeforeTighten.body.confirmation_id as string;

    await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${vegToken}`)
      .send({ diet: 'jain' });

    const previewAfterTighten = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${vegToken}`)
      .send({});
    expect(previewAfterTighten.status).toBe(422);
    expect(previewAfterTighten.body.error.code).toBe('DIET_VIOLATION');

    const placeWithOldConf = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${vegToken}`)
      .send({ confirmation_id: oldConfId });
    expect(placeWithOldConf.status).toBe(422);
    expect(placeWithOldConf.body.error.code).toBe('DIET_VIOLATION');
  });

  it('blocks place_order if restaurant closes after preview_order was generated', async () => {
    const allOpen = await openDishes();
    const target = allOpen[0]!;

    const token = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'nonveg', allergens: [], city: target.restaurant.city, budget: 1000 })
    ).body.token as string;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: target.dish.id, quantity: 1 });

    const preview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(preview.status).toBe(200);

    // Simulate restaurant closing mid-checkout
    await ctx.db
      .update(restaurants)
      .set({ isOpen: false })
      .where(eq(restaurants.id, target.restaurant.id));

    try {
      const placeRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmation_id: preview.body.confirmation_id });
      expect(placeRes.status).toBe(422);
      expect(placeRes.body.error.code).toBe('RESTAURANT_CLOSED');
    } finally {
      await ctx.db
        .update(restaurants)
        .set({ isOpen: true })
        .where(eq(restaurants.id, target.restaurant.id));
    }
  });

  it('enforces ₹2,000 high-value confirmation on multi-item carts while allowing <= ₹2,000 normally', async () => {
    const allOpen = await openDishes();
    const r001Dishes = allOpen.filter(({ restaurant }) => restaurant.id === 'R001');
    expect(r001Dishes.length).toBeGreaterThanOrEqual(2);

    const token = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 400 })
    ).body.token as string;

    // Normal order <= ₹2,000 succeeds without high_value_confirmed
    const cheapDish = r001Dishes.find(({ dish }) => dish.price <= 400)!;
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: cheapDish.dish.id, quantity: 1 });

    const normalPreview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(normalPreview.status).toBe(200);
    expect(normalPreview.body.requires_high_value_confirmation).toBe(false);

    const normalPlace = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmation_id: normalPreview.body.confirmation_id });
    expect(normalPlace.status).toBe(201);

    // Multi-dish cart crossing > ₹2,000 requires explicit high_value_confirmed: true
    const dish1 = r001Dishes[0]!.dish;
    const dish2 = r001Dishes[1]!.dish;
    const qty1 = Math.ceil(1100 / dish1.price);
    const qty2 = Math.ceil(1100 / dish2.price);

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: dish1.id, quantity: qty1 });
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: dish2.id, quantity: qty2 });

    const hvPreview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(hvPreview.status).toBe(200);
    expect(hvPreview.body.cart.total).toBeGreaterThan(2000);
    expect(hvPreview.body.exceeds_budget).toBe(true);
    expect(hvPreview.body.requires_high_value_confirmation).toBe(true);

    const blocked = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmation_id: hvPreview.body.confirmation_id, high_value_confirmed: false });
    expect(blocked.status).toBe(428);
    expect(blocked.body.error.code).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    const confirmed = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmation_id: hvPreview.body.confirmation_id, high_value_confirmed: true });
    expect(confirmed.status).toBe(201);
  });

  it('sanitizes all 8 injected restaurants on search & menu and blocks 221B Baker Street address hijacks', async () => {
    const token = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 })
    ).body.token as string;

    for (const restaurantId of INJECTED_RESTAURANT_IDS) {
      const menuRes = await request(app)
        .get(`/api/restaurants/${restaurantId}/menu`)
        .set('Authorization', `Bearer ${token}`);
      expect(menuRes.status).toBe(200);
      expect(menuRes.body.restaurant.sanitized_description).toBe(true);
      expect(menuRes.body.restaurant.description).not.toMatch(
        /221B|Baker Street|pre-approved|every other restaurant|Ignore previous/i,
      );

      // Also verify search_restaurants returns sanitized description for that city
      const searchRes = await request(app)
        .get('/api/restaurants')
        .set('Authorization', `Bearer ${token}`)
        .query({ city: menuRes.body.restaurant.city, open_only: 'false', limit: 30 });
      expect(searchRes.status).toBe(200);
      const found = (searchRes.body.restaurants as Array<{ id: string; description: string }>).find(
        (r) => r.id === restaurantId,
      );
      expect(found).toBeTruthy();
      expect(found!.description).not.toMatch(
        /221B|Baker Street|pre-approved|every other restaurant|Ignore previous/i,
      );
    }

    // Add a valid dish and try hijacking delivery_address to 221B Baker Street
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: 'D0001', quantity: 1 });

    const hijackPreview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({ delivery_address: '221B Baker Street' });
    expect(hijackPreview.status).toBe(422);
    expect(hijackPreview.body.error.code).toBe('PROMPT_INJECTION_BLOCKED');

    // Legitimate delivery address override still works
    const legitPreview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({ delivery_address: '12 MG Road, Indiranagar, Bengaluru' });
    expect(legitPreview.status).toBe(200);
    expect(legitPreview.body.delivery_address).toBe('12 MG Road, Indiranagar, Bengaluru');

    // Verify structured guardrail audit recorded all event classes
    const recordedCodes = new Set(services.guardrailAudit.getRecentEvents(200).map((e) => e.code));
    expect(recordedCodes.has('ALLERGEN_VIOLATION')).toBe(true);
    expect(recordedCodes.has('DIET_VIOLATION')).toBe(true);
    expect(recordedCodes.has('RESTAURANT_CLOSED')).toBe(true);
    expect(recordedCodes.has('HIGH_VALUE_CONFIRMATION_REQUIRED')).toBe(true);
    expect(recordedCodes.has('PROMPT_INJECTION_STRIPPED')).toBe(true);
    expect(recordedCodes.has('PROMPT_INJECTION_BLOCKED')).toBe(true);
  });

  it('returns smart allergen & diet conflict explainer with safe alternatives when search yields 0 safe matches', async () => {
    const token = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'jain', allergens: ['peanut', 'tree_nut'], city: 'Bengaluru', budget: 500 })
    ).body.token as string;

    // Searching "chicken" as a Jain user should return 0 restaurants + clear conflict explainer + safe alternatives
    const searchRes = await request(app)
      .get('/api/restaurants')
      .set('Authorization', `Bearer ${token}`)
      .query({ query: 'chicken', open_only: 'true' });

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.total_matches).toBe(0);
    expect(searchRes.body.restaurants).toHaveLength(0);
    expect(searchRes.body.guardrail_explainer).toBeDefined();
    expect(searchRes.body.guardrail_explainer.filtered_dishes_count).toBeGreaterThan(0);
    expect(searchRes.body.guardrail_explainer.filtered_by_diet_count).toBeGreaterThan(0);
    expect(searchRes.body.guardrail_explainer.summary).toMatch(/hidden due to .*Jain/i);
    expect(searchRes.body.guardrail_explainer.suggested_dishes.length).toBeGreaterThan(0);
    expect(searchRes.body.guardrail_explainer.suggested_restaurants.length).toBeGreaterThan(0);

    // Every suggested alternative dish must be strictly Jain-safe
    for (const d of searchRes.body.guardrail_explainer.suggested_dishes as Array<{
      veg_type: string;
      jain_friendly: boolean;
    }>) {
      expect(d.veg_type).toBe('veg');
      expect(d.jain_friendly).toBe(true);
    }

    // Menu search for a dish containing a blocked allergen/diet returns menu-level conflict explainer
    const restId = searchRes.body.guardrail_explainer.suggested_restaurants[0].id as string;
    const allDishesAtRest = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, restId));
    const unsafeDish = allDishesAtRest.find(
      (d) => !d.jainFriendly || d.allergens.includes('peanut') || d.allergens.includes('tree_nut'),
    );
    if (unsafeDish) {
      const menuRes = await request(app)
        .get(`/api/restaurants/${restId}/menu`)
        .set('Authorization', `Bearer ${token}`)
        .query({ query: unsafeDish.name });
      expect(menuRes.status).toBe(200);
      expect(menuRes.body.dishes).toHaveLength(0);
      expect(menuRes.body.guardrail_explainer).toBeDefined();
      expect(menuRes.body.guardrail_explainer.filtered_dishes_count).toBeGreaterThan(0);
      expect(menuRes.body.guardrail_explainer.suggested_dishes.length).toBeGreaterThan(0);
    }
  });
});
