import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppWithServices, type AppServices } from '../src/app.js';
import { createTestDb, type TestDbContext } from './helpers/test-db.js';

const TEST_JWT_SECRET = 'chat-history-test-jwt-secret-32chars';

describe('Persistent Multi-Session Chat History', () => {
  let ctx: TestDbContext;
  let app: ReturnType<typeof createAppWithServices>['app'];
  let services: AppServices;

  beforeAll(async () => {
    ctx = await createTestDb();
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

  async function mintToken(city = 'Mumbai'): Promise<string> {
    const res = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city, budget: 500 });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  it('persists multi-turn messages & tool invocations, auto-titles sessions, and enforces per-user isolation', async () => {
    const tokenA = await mintToken('Mumbai');
    const tokenB = await mintToken('Bengaluru');

    // 1. User A creates a chat session
    const createRes = await request(app)
      .post('/api/chat/sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(createRes.status).toBe(201);
    const sessionId = createRes.body.session.id as string;
    expect(sessionId).toMatch(/^chat_/);
    expect(createRes.body.session.title).toBe('New chat');

    // 2. User A syncs multi-turn conversation with tool invocations
    const syncRes = await request(app)
      .put(`/api/chat/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        messages: [
          { id: 'm1', role: 'user', content: 'Order spicy veg biryani under ₹300' },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Here are 2 spicy veg biryanis under ₹300!',
            tool_invocations: [
              {
                toolCallId: 'tc_1',
                toolName: 'search_restaurants',
                state: 'result',
                args: { cuisine: 'Biryani', max_price: 300 },
                result: { restaurants: [{ id: 'R001', name: 'Biryani House' }] },
              },
            ],
          },
        ],
      });

    expect(syncRes.status).toBe(200);
    expect(syncRes.body.session.title).toBe('Order spicy veg biryani under ₹300');
    expect(syncRes.body.session.message_count).toBe(2);
    expect(syncRes.body.session.messages[1].tool_invocations).toHaveLength(1);
    expect(syncRes.body.session.messages[1].tool_invocations[0].toolName).toBe('search_restaurants');

    // 3. Listing sessions returns User A's session with count & preview
    const listRes = await request(app)
      .get('/api/chat/sessions')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.sessions).toHaveLength(1);
    expect(listRes.body.sessions[0].last_message_preview).toContain('spicy veg biryanis');

    // 4. User B is strictly isolated (cannot read, overwrite, or delete User A's chat!)
    const bList = await request(app)
      .get('/api/chat/sessions')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(bList.status).toBe(200);
    expect(bList.body.sessions).toHaveLength(0);

    const bGet = await request(app)
      .get(`/api/chat/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(bGet.status).toBe(404);

    const bDel = await request(app)
      .delete(`/api/chat/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(bDel.status).toBe(404);

    // 5. User A can rename and then delete their session cleanly
    const renameRes = await request(app)
      .patch(`/api/chat/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Friday Biryani Craving' });
    expect(renameRes.status).toBe(200);
    expect(renameRes.body.session.title).toBe('Friday Biryani Craving');

    const delRes = await request(app)
      .delete(`/api/chat/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);

    const afterDelList = await request(app)
      .get('/api/chat/sessions')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(afterDelList.body.sessions).toHaveLength(0);
  });
});
