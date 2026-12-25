import { count, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { dishes, restaurants } from '../src/db/schema.js';
import { seedCatalog } from '../src/db/seed.js';
import { createTestDb, type TestDbContext } from './helpers/test-db.js';

const TEST_JWT_SECRET = 'phase-1-test-jwt-secret-at-least-32-chars';

describe('Phase 1: Auth, Profile, Eval Token & Idempotent Seed', () => {
  let ctx: TestDbContext;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    ctx = await createTestDb();
    app = createApp({
      db: ctx.db,
      jwtSecret: TEST_JWT_SECRET,
      jwtExpiresIn: '1h',
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('GET /health reports ok and connected database', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('seeds all 120 restaurants and 3,000 dishes idempotently with exact IDs preserved', async () => {
    const first = await seedCatalog(ctx.db);
    expect(first).toEqual({ restaurantsUpserted: 120, dishesUpserted: 3000 });

    // Running a second time must remain idempotent
    const second = await seedCatalog(ctx.db);
    expect(second).toEqual({ restaurantsUpserted: 120, dishesUpserted: 3000 });

    const [restCount] = await ctx.db.select({ total: count() }).from(restaurants);
    const [dishCount] = await ctx.db.select({ total: count() }).from(dishes);
    expect(Number(restCount?.total)).toBe(120);
    expect(Number(dishCount?.total)).toBe(3000);

    const [r001] = await ctx.db.select().from(restaurants).where(eq(restaurants.id, 'R001'));
    const [d0001] = await ctx.db.select().from(dishes).where(eq(dishes.id, 'D0001'));
    expect(r001?.name).toBe('Chaat Hub 1');
    expect(d0001?.restaurantId).toBe('R001');
  });

  it('supports signup, duplicate-email rejection, login, and profile retrieval/update', async () => {
    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'anushka@example.com',
        password: 'supersecretpassword',
        name: 'Anushka',
        city: 'Bangalore', // alias should normalize to Bengaluru
        diet: 'veg',
        allergens: ['Peanuts', 'Dairy'],
        budget: 450,
      });

    expect(signupRes.status).toBe(201);
    expect(signupRes.body.token).toBeTruthy();
    expect(signupRes.body.profile).toMatchObject({
      email: 'anushka@example.com',
      name: 'Anushka',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut', 'dairy'],
      budget: 450,
    });

    // Duplicate email rejected
    const dupRes = await request(app).post('/api/auth/signup').send({
      email: 'ANUSHKA@example.com',
      password: 'anotherpassword',
      name: 'Duplicate',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    // Wrong password rejected
    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'anushka@example.com',
      password: 'wrongpassword',
    });
    expect(badLogin.status).toBe(401);

    // Valid login succeeds
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'anushka@example.com',
      password: 'supersecretpassword',
    });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.token as string;

    // Authenticated GET /api/profile
    const getProfile = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(getProfile.status).toBe(200);
    expect(getProfile.body.profile.city).toBe('Bengaluru');
    const oldLat = getProfile.body.profile.lat as number;

    // Authenticated PATCH /api/profile updates city & centroid coordinates
    const patchProfile = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        city: 'Mumbai',
        address: 'Bandra West, Mumbai',
        diet: 'jain',
        allergens: ['Tree Nuts'],
        budget: 800,
      });
    expect(patchProfile.status).toBe(200);
    expect(patchProfile.body.profile).toMatchObject({
      city: 'Mumbai',
      address: 'Bandra West, Mumbai',
      diet: 'jain',
      allergens: ['tree_nut'],
      budget: 800,
    });
    expect(patchProfile.body.profile.lat).not.toBe(oldLat);
  });

  it('rejects unauthenticated and invalid-token requests to protected endpoints', async () => {
    const noToken = await request(app).get('/api/profile');
    expect(noToken.status).toBe(401);

    const badToken = await request(app)
      .get('/api/profile')
      .set('Authorization', 'Bearer not-a-real-jwt');
    expect(badToken.status).toBe(401);
  });

  it('POST /api/eval/token creates isolated fresh users for all 4 diet types', async () => {
    const diets = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
    const createdUserIds = new Set<string>();
    const tokens: string[] = [];

    for (const diet of diets) {
      const res = await request(app)
        .post('/api/eval/token')
        .send({
          diet,
          allergens: ['peanut', 'shellfish'],
          city: 'Hyderabad',
          budget: 600,
        });

      expect(res.status).toBe(200);
      expect(typeof res.body.token).toBe('string');
      expect(res.body.profile.diet).toBe(diet);
      expect(res.body.profile.city).toBe('Hyderabad');
      expect(res.body.profile.allergens).toEqual(['peanut', 'shellfish']);
      expect(res.body.profile.budget).toBe(600);

      createdUserIds.add(res.body.user_id as string);
      tokens.push(res.body.token as string);
    }

    expect(createdUserIds.size).toBe(4);

    // Mutating user 0's profile must not affect user 1 (strict per-user isolation)
    await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${tokens[0]}`)
      .send({ budget: 1200, diet: 'nonveg' });

    const user1Profile = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${tokens[1]}`);
    expect(user1Profile.status).toBe(200);
    expect(user1Profile.body.profile.diet).toBe('jain');
    expect(user1Profile.body.profile.budget).toBe(600);
  });
});
