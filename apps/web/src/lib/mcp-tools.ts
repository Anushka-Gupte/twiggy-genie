import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  SearchRestaurantsInputSchema,
  TrackOrderInputSchema,
} from '@twiggy/shared';
import { tool, type CoreTool } from 'ai';
import { z } from 'zod';

/**
 * Gemini requires OBJECT tool parameter schemas to have at least one property;
 * this optional flag keeps the schema valid across both Gemini and Groq while
 * forwarding {} to the MCP view_cart tool.
 */
const ViewCartToolParamsSchema = z.object({
  include_breakdown: z
    .boolean()
    .optional()
    .describe('Include itemized price, GST, delivery fee, and budget breakdown'),
});

function parseMcpToolResponse(
  result: Awaited<ReturnType<Client['callTool']>>,
): Record<string, unknown> {
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent as Record<string, unknown>;
  }
  const content = result.content as Array<{ type: string; text?: string }>;
  const text = content.find((c) => c.type === 'text')?.text ?? '{}';
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { raw: text, isError: Boolean(result.isError) };
  }
}

/**
 * Compact menu output when large to stay comfortably within Gemini & Groq
 * free-tier token-per-minute limits.
 */
function compactMenuForLlm(data: Record<string, unknown>): Record<string, unknown> {
  const dishes = data.dishes;
  if (!Array.isArray(dishes) || dishes.length <= 10) return data;
  return {
    ...data,
    total_safe_dishes: dishes.length,
    dishes: dishes.slice(0, 10),
    note: `Showing top 10 of ${dishes.length} safe dishes. Pass a dish query or max_price to narrow further.`,
  };
}

/**
 * Keep search_restaurants payloads token-lean across multi-turn chats.
 */
function compactSearchForLlm(data: Record<string, unknown>): Record<string, unknown> {
  const list = data.restaurants;
  if (!Array.isArray(list)) return data;
  return {
    ...data,
    restaurants: list.slice(0, 6).map((r) => {
      if (!r || typeof r !== 'object') return r;
      const rec = r as Record<string, unknown>;
      return {
        id: rec.id,
        name: rec.name,
        city: rec.city,
        cuisine: rec.cuisine,
        rating: rec.rating,
        is_open: rec.is_open,
        estimated_delivery_minutes: rec.estimated_delivery_minutes,
        matching_safe_dish_count: rec.matching_safe_dish_count,
        min_safe_dish_price: rec.min_safe_dish_price,
      };
    }),
  };
}

export interface ConnectedMcpTools {
  tools: Record<string, CoreTool>;
  close: () => Promise<void>;
}

/**
 * Connects Genie directly to Twiggy's Streamable HTTP /mcp endpoint using the
 * authenticated user's Bearer token, exposing the exact 8 MCP tools to Vercel AI SDK.
 */
export async function createMcpToolBridge(
  mcpUrl: string,
  bearerToken: string,
): Promise<ConnectedMcpTools> {
  let client: Client | null = null;

  async function ensureConnected(): Promise<Client> {
    if (client) return client;
    const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${bearerToken}`,
        },
      },
    });

    const nextClient = new Client({
      name: 'twiggy-genie-web-agent',
      version: '1.0.0',
    });

    await nextClient.connect(transport);
    client = nextClient;
    return nextClient;
  }

  // Establish initial connection up-front so connectivity issues fail cleanly with 502
  await ensureConnected();

  async function invokeMcp(name: string, args: Record<string, unknown>) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const activeClient = await ensureConnected();
        const result = await activeClient.callTool({ name, arguments: args });
        const parsed = parseMcpToolResponse(result);
        if (result.isError) {
          return { ok: false, ...parsed };
        }
        if (name === 'get_menu') return compactMenuForLlm(parsed);
        if (name === 'search_restaurants') return compactSearchForLlm(parsed);
        return parsed;
      } catch (err) {
        // Reconnect once if the local HTTP transport dropped mid-conversation
        if (attempt === 0) {
          try {
            await client?.close();
          } catch {
            // Ignore close errors
          }
          client = null;
          continue;
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'MCP tool call failed',
        };
      }
    }
    return { ok: false, error: 'MCP tool call failed' };
  }

  const tools: Record<string, CoreTool> = {
    search_restaurants: tool({
      description:
        'Search Twiggy restaurants by city, cuisine, dish keyword, max_price, min_rating, max_eta_minutes, spice_level. Automatically respects user diet and allergens.',
      parameters: SearchRestaurantsInputSchema,
      execute: async (args) =>
        invokeMcp('search_restaurants', {
          ...args,
          limit: Math.min(args.limit ?? 6, 6),
        }),
    }),

    get_menu: tool({
      description:
        'Get the safe menu for a restaurant_id (e.g. R001) with per-dish prices, spice levels, allergens, and delivery ETA.',
      parameters: GetMenuInputSchema,
      execute: async (args) => invokeMcp('get_menu', args),
    }),

    add_to_cart: tool({
      description:
        'Add a dish by dish_id to cart, update its quantity (mode="set"), or remove it (mode="set", quantity=0). Use replace_cart=true only if switching restaurants.',
      parameters: AddToCartInputSchema,
      execute: async (args) => invokeMcp('add_to_cart', args),
    }),

    view_cart: tool({
      description:
        'View the user current cart items, totals, delivery fee, taxes, ETA, and budget warnings.',
      parameters: ViewCartToolParamsSchema,
      execute: async () => invokeMcp('view_cart', {}),
    }),

    preview_order: tool({
      description:
        'Generate an order preview and single-use confirmation_id. ALWAYS call this and show the full summary to the user BEFORE calling place_order.',
      parameters: PreviewOrderInputSchema,
      execute: async (args) => invokeMcp('preview_order', args),
    }),

    place_order: tool({
      description:
        'Place the order using confirmation_id from preview_order. ONLY call after explicit user confirmation ("yes"). For orders > ₹2,000, ONLY pass high_value_confirmed=true after a SECOND explicit confirmation.',
      parameters: PlaceOrderInputSchema,
      execute: async (args) => invokeMcp('place_order', args),
    }),

    track_order: tool({
      description: 'Track live status and timeline events for an order_id.',
      parameters: TrackOrderInputSchema,
      execute: async (args) => invokeMcp('track_order', args),
    }),

    cancel_order: tool({
      description: 'Cancel an order_id if not yet out for delivery.',
      parameters: CancelOrderInputSchema,
      execute: async (args) => invokeMcp('cancel_order', args),
    }),
  };

  return {
    tools,
    close: async () => {
      try {
        await client?.close();
      } catch {
        // Ignore teardown errors
      } finally {
        client = null;
      }
    },
  };
}
