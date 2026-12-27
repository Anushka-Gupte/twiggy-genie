import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppWithServices, type AppServices } from '../src/app.js';
import { seedCatalog } from '../src/db/seed.js';
import { createTestDb, type TestDbContext } from './helpers/test-db.js';

const TEST_JWT_SECRET = 'observability-security-test-secret-32chars';

describe('Production Engineering: Health, Readiness, Security Headers, Logging & Rate Limiting', () => {
  let emptyCtx: TestDbContext;
  let seededCtx: TestDbContext;
  let emptyApp: ReturnType<typeof createAppWithServices>['app'];
  let seededApp: ReturnType<typeof createAppWithServices>['app'];
  let emptyServices: AppServices;
  let seededServices: AppServices;
  const capturedLogs: Array<Record<string, unknown>> = [];

  beforeAll(async () => {
    emptyCtx = await createTestDb();
    const builtEmpty = createAppWithServices({
      db: emptyCtx.db,
      jwtSecret: TEST_JWT_SECRET,
      enableRateLimit: false,
    });
    emptyApp = builtEmpty.app;
    emptyServices = builtEmpty.services;

    seededCtx = await createTestDb();
    await seedCatalog(seededCtx.db);
    const builtSeeded = createAppWithServices({
      db: seededCtx.db,
      jwtSecret: TEST_JWT_SECRET,
      enableRateLimit: true,
      rateLimitOverrides: {
        windowMs: 60_000,
        authMax: 3,
        evalTokenMax: 20,
        chatMax: 10,
        mcpMax: 3,
      },
      enableRequestLogging: true,
      requestLogSink: (entry) => capturedLogs.push(entry),
    });
    seededApp = builtSeeded.app;
    seededServices = builtSeeded.services;
  });

  afterAll(async () => {
    emptyServices.orderSimulator.stop();
    seededServices.orderSimulator.stop();
    await emptyCtx.close();
    await seededCtx.close();
  });

  it('reports /health with DB latency + catalog cache warmth and /ready 503 when unseeded vs 200 when seeded', async () => {
    // Unseeded DB -> /ready returns 503 not_ready
    const unseededReady = await request(emptyApp).get('/ready');
    expect(unseededReady.status).toBe(503);
    expect(unseededReady.body.status).toBe('not_ready');
    expect(unseededReady.body.seeded.restaurants).toBe(0);

    // Seeded DB -> /ready returns 200 ready with 120 restaurants & 3,000 dishes
    await seededServices.catalogService.warmCatalogCache();
    const seededReady = await request(seededApp).get('/ready');
    expect(seededReady.status).toBe(200);
    expect(seededReady.body.status).toBe('ready');
    expect(seededReady.body.seeded).toEqual({
      ready: true,
      restaurants: 120,
      dishes: 3000,
    });

    // /health returns live DB latency, catalog cache stats, and uptime
    const health = await request(seededApp).get('/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.database).toBe('connected');
    expect(typeof health.body.db_latency_ms).toBe('number');
    expect(health.body.catalog_cache).toBeDefined();
    expect(typeof health.body.uptime_seconds).toBe('number');
  });

  it('sets Helmet security headers, echoes X-Request-Id, and emits structured JSON logs', async () => {
    capturedLogs.length = 0;
    const res = await request(seededApp)
      .get('/health')
      .set('X-Request-Id', 'req-custom-trace-123');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('req-custom-trace-123');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');

    const logEntry = capturedLogs.find((e) => e.request_id === 'req-custom-trace-123');
    expect(logEntry).toBeDefined();
    expect(logEntry?.event).toBe('http_request');
    expect(logEntry?.method).toBe('GET');
    expect(logEntry?.path).toBe('/health');
    expect(logEntry?.status).toBe(200);
    expect(typeof logEntry?.duration_ms).toBe('number');
  });

  it('enforces per-IP rate limiting on /api/auth/* and per-token rate limiting on /mcp with Retry-After headers', async () => {
    // 1. Per-IP rate limit on /api/auth/login (limit=3 in this test instance)
    for (let i = 0; i < 3; i++) {
      const r = await request(seededApp)
        .post('/api/auth/login')
        .send({ email: 'nobody@twiggy.app', password: 'wrongpassword' });
      expect(r.status).toBe(401);
      expect(r.headers['x-ratelimit-limit']).toBe('3');
    }
    const blockedAuth = await request(seededApp)
      .post('/api/auth/login')
      .send({ email: 'nobody@twiggy.app', password: 'wrongpassword' });
    expect(blockedAuth.status).toBe(429);
    expect(blockedAuth.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(Number(blockedAuth.headers['retry-after'])).toBeGreaterThanOrEqual(1);

    // 2. Per-token rate limit on /mcp (limit=3 per Bearer token; separate tokens are isolated!)
    const token1 = (
      await request(seededApp)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 })
    ).body.token as string;
    const token2 = (
      await request(seededApp)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 })
    ).body.token as string;

    const initBody = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'rl-test', version: '1.0' },
      },
    };

    for (let i = 0; i < 3; i++) {
      const r = await request(seededApp)
        .post('/mcp')
        .set('Authorization', `Bearer ${token1}`)
        .set('Accept', 'application/json, text/event-stream')
        .send(initBody);
      expect(r.status).not.toBe(429);
    }

    // 4th request with token1 -> 429 RATE_LIMIT_EXCEEDED
    const blockedMcp = await request(seededApp)
      .post('/mcp')
      .set('Authorization', `Bearer ${token1}`)
      .set('Accept', 'application/json, text/event-stream')
      .send(initBody);
    expect(blockedMcp.status).toBe(429);
    expect(blockedMcp.body.error.code).toBe('RATE_LIMIT_EXCEEDED');

    // token2 still succeeds immediately (isolated bucket)
    const token2Mcp = await request(seededApp)
      .post('/mcp')
      .set('Authorization', `Bearer ${token2}`)
      .set('Accept', 'application/json, text/event-stream')
      .send(initBody);
    expect(token2Mcp.status).not.toBe(429);
  });
});
