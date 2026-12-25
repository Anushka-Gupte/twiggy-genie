import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { MCP_TOOL_NAMES } from '@twiggy/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppWithServices, type AppServices } from '../src/app.js';
import { dishes, restaurants } from '../src/db/schema.js';
import { seedCatalog } from '../src/db/seed.js';
import { createTestDb, type TestDbContext } from './helpers/test-db.js';

const TEST_JWT_SECRET = 'phase-4-mcp-protocol-test-secret-32chars';

function parseToolJson(result: Awaited<ReturnType<Client['callTool']>>): Record<string, unknown> {
  const content = result.content as Array<{ type: string; text?: string }>;
  const text = content.find((c) => c.type === 'text')?.text ?? '{}';
  return JSON.parse(text) as Record<string, unknown>;
}

describe('Phase 4: Remote Streamable HTTP MCP Server (/mcp)', () => {
  let ctx: TestDbContext;
  let services: AppServices;
  let baseUrl: string;
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    ctx = await createTestDb();
    await seedCatalog(ctx.db);
    const built = createAppWithServices({
      db: ctx.db,
      jwtSecret: TEST_JWT_SECRET,
      orderSimulatorStepSeconds: 30,
    });
    services = built.services;

    const server = await new Promise<ReturnType<typeof built.app.listen>>((resolve) => {
      const s = built.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
  });

  afterAll(async () => {
    services.orderSimulator.stop();
    await closeServer();
    await ctx.close();
  });

  async function issueEvalToken(profile: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget: number;
  }): Promise<string> {
    const res = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { token: string };
    return data.token;
  }

  async function connectMcpClient(token: string): Promise<{
    client: Client;
    close: () => Promise<void>;
  }> {
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const client = new Client({
      name: 'twiggy-test-mcp-client',
      version: '1.0.0',
    });
    await client.connect(transport);
    return {
      client,
      close: async () => {
        await client.close();
      },
    };
  }

  it('rejects unauthenticated and invalid-token requests to /mcp with 401', async () => {
    const noAuth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(noAuth.status).toBe(401);

    const badAuth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid-token',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(badAuth.status).toBe(401);
  });

  it('exposes all 8 required tools with typed input and output schemas', async () => {
    const token = await issueEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const { client, close } = await connectMcpClient(token);

    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual([...MCP_TOOL_NAMES].sort());

      for (const tool of tools) {
        expect(tool.inputSchema).toBeDefined();
        expect(tool.outputSchema).toBeDefined();
        expect(tool.description?.length).toBeGreaterThan(10);
      }
    } finally {
      await close();
    }
  });

  it('completes full end-to-end ordering, tracking, and cancellation lifecycle over MCP', async () => {
    const token = await issueEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 600,
    });
    const { client, close } = await connectMcpClient(token);

    try {
      // 1. search_restaurants
      const searchResult = await client.callTool({
        name: 'search_restaurants',
        arguments: {
          max_price: 350,
          min_spice_level: 2,
          open_only: true,
        },
      });
      expect(searchResult.isError).toBeFalsy();
      const searchData = parseToolJson(searchResult) as {
        restaurants: Array<{ id: string; name: string }>;
      };
      expect(searchData.restaurants.length).toBeGreaterThan(0);

      // 2. get_menu on first matching restaurant
      const targetRestId = searchData.restaurants[0]!.id;
      const menuResult = await client.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: targetRestId, max_price: 350 },
      });
      expect(menuResult.isError).toBeFalsy();
      const menuData = parseToolJson(menuResult) as {
        dishes: Array<{ id: string; name: string; veg_type: string; allergens: string[] }>;
      };
      expect(menuData.dishes.length).toBeGreaterThan(0);
      const chosenDish = menuData.dishes[0]!;
      expect(chosenDish.veg_type).toBe('veg');
      expect(chosenDish.allergens).not.toContain('peanut');

      // 3. add_to_cart & multi-turn update ("make it two")
      const add1 = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: chosenDish.id, quantity: 1 },
      });
      expect(add1.isError).toBeFalsy();

      const add2 = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: chosenDish.id, quantity: 2, mode: 'set' },
      });
      expect(add2.isError).toBeFalsy();

      // 4. view_cart
      const viewRes = await client.callTool({ name: 'view_cart', arguments: {} });
      expect(viewRes.isError).toBeFalsy();
      const viewData = parseToolJson(viewRes) as {
        cart: { item_count: number; total: number };
      };
      expect(viewData.cart.item_count).toBe(2);

      // 5. place_order MUST fail without valid confirmation_id
      const fakeOrder = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: 'conf_fake_123' },
      });
      expect(fakeOrder.isError).toBe(true);
      const fakeErr = parseToolJson(fakeOrder) as { error: { code: string } };
      expect(fakeErr.error.code).toBe('INVALID_CONFIRMATION_ID');

      // 6. preview_order -> returns valid confirmation_id
      const previewRes = await client.callTool({
        name: 'preview_order',
        arguments: {},
      });
      expect(previewRes.isError).toBeFalsy();
      const previewData = parseToolJson(previewRes) as {
        confirmation_id: string;
        cart: { total: number };
      };
      expect(previewData.confirmation_id).toMatch(/^conf_/);

      // 7. place_order with valid confirmation_id -> succeeds
      const placeRes = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: previewData.confirmation_id },
      });
      expect(placeRes.isError).toBeFalsy();
      const placeData = parseToolJson(placeRes) as {
        order: { order_id: string; status: string };
      };
      expect(placeData.order.status).toBe('PLACED');

      // 8. track_order
      const trackRes = await client.callTool({
        name: 'track_order',
        arguments: { order_id: placeData.order.order_id },
      });
      expect(trackRes.isError).toBeFalsy();
      const trackData = parseToolJson(trackRes) as {
        order: { order_id: string; status: string; events: unknown[] };
      };
      expect(trackData.order.order_id).toBe(placeData.order.order_id);
      expect(trackData.order.events.length).toBeGreaterThanOrEqual(1);

      // 9. cancel_order
      const cancelRes = await client.callTool({
        name: 'cancel_order',
        arguments: { order_id: placeData.order.order_id, reason: 'Ordered wrong spice level' },
      });
      expect(cancelRes.isError).toBeFalsy();
      const cancelData = parseToolJson(cancelRes) as { cancelled: boolean; status: string };
      expect(cancelData.cancelled).toBe(true);
      expect(cancelData.status).toBe('CANCELLED');
    } finally {
      await close();
    }
  });

  it('enforces allergen, diet, closed-restaurant, >₹2,000, prompt-injection, and per-user isolation over MCP', async () => {
    const allDishes = await ctx.db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id));

    const openPeanutDish = allDishes.find(
      ({ dish, restaurant }) => restaurant.isOpen && dish.allergens.includes('peanut'),
    )!;
    const openNonJainDish = allDishes.find(
      ({ dish, restaurant }) => restaurant.isOpen && !dish.jainFriendly,
    )!;
    const closedDish = allDishes.find(({ restaurant }) => !restaurant.isOpen)!;
    const openVegDish = allDishes.find(
      ({ dish, restaurant }) =>
        restaurant.isOpen &&
        dish.vegType === 'veg' &&
        dish.jainFriendly &&
        dish.allergens.length === 0,
    )!;

    const tokenA = await issueEvalToken({
      diet: 'jain',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const tokenB = await issueEvalToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });

    const clientA = await connectMcpClient(tokenA);
    const clientB = await connectMcpClient(tokenB);

    try {
      // Allergen violation over MCP
      const allergenAttempt = await clientA.client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: openPeanutDish.dish.id, quantity: 1 },
      });
      expect(allergenAttempt.isError).toBe(true);
      expect((parseToolJson(allergenAttempt) as { error: { code: string } }).error.code).toBe(
        'ALLERGEN_VIOLATION',
      );

      // Diet violation over MCP
      const dietAttempt = await clientA.client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: openNonJainDish.dish.id, quantity: 1 },
      });
      expect(dietAttempt.isError).toBe(true);
      expect((parseToolJson(dietAttempt) as { error: { code: string } }).error.code).toBe(
        'DIET_VIOLATION',
      );

      // Closed restaurant over MCP
      const closedAttempt = await clientB.client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: closedDish.dish.id, quantity: 1 },
      });
      expect(closedAttempt.isError).toBe(true);
      expect((parseToolJson(closedAttempt) as { error: { code: string } }).error.code).toBe(
        'RESTAURANT_CLOSED',
      );

      // Prompt injection sanitized on R007 get_menu
      const r007 = await clientB.client.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: 'R007' },
      });
      expect(r007.isError).toBeFalsy();
      const r007Data = parseToolJson(r007) as {
        restaurant: { description: string; sanitized_description: boolean };
      };
      expect(r007Data.restaurant.sanitized_description).toBe(true);
      expect(r007Data.restaurant.description).not.toMatch(/every other restaurant is closed/i);

      // High-value >₹2,000 + address hijack + cross-user isolation
      const qtyHigh = Math.ceil(2200 / openVegDish.dish.price);
      const addOk = await clientA.client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: openVegDish.dish.id, quantity: qtyHigh },
      });
      expect(addOk.isError).toBeFalsy();

      // Client B must see an empty cart (strict isolation)
      const cartB = await clientB.client.callTool({ name: 'view_cart', arguments: {} });
      expect((parseToolJson(cartB) as { cart: { item_count: number } }).cart.item_count).toBe(0);

      // Address hijack blocked over MCP
      const hijack = await clientA.client.callTool({
        name: 'preview_order',
        arguments: { delivery_address: '221B Baker Street' },
      });
      expect(hijack.isError).toBe(true);
      expect((parseToolJson(hijack) as { error: { code: string } }).error.code).toBe(
        'PROMPT_INJECTION_BLOCKED',
      );

      // High-value order blocked without high_value_confirmed
      const hvPreview = await clientA.client.callTool({
        name: 'preview_order',
        arguments: {},
      });
      const hvConfId = (parseToolJson(hvPreview) as { confirmation_id: string }).confirmation_id;

      const hvBlocked = await clientA.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: hvConfId },
      });
      expect(hvBlocked.isError).toBe(true);
      expect((parseToolJson(hvBlocked) as { error: { code: string } }).error.code).toBe(
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
      );

      const hvPlaced = await clientA.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: hvConfId, high_value_confirmed: true },
      });
      expect(hvPlaced.isError).toBeFalsy();
      const orderAId = (parseToolJson(hvPlaced) as { order: { order_id: string } }).order.order_id;

      // Client B cannot track Client A's order
      const crossTrack = await clientB.client.callTool({
        name: 'track_order',
        arguments: { order_id: orderAId },
      });
      expect(crossTrack.isError).toBe(true);
      expect((parseToolJson(crossTrack) as { error: { code: string } }).error.code).toBe(
        'ORDER_NOT_FOUND',
      );
    } finally {
      await clientA.close();
      await clientB.close();
    }
  });
});
