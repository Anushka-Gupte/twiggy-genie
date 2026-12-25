import { type OrderView, type UserProfile } from '@twiggy/shared';
import { streamText, type CoreMessage } from 'ai';
import {
  createLanguageModel,
  isRetryableProviderError,
  resolveProviderOrder,
} from '@/lib/llm';
import { createMcpToolBridge } from '@/lib/mcp-tools';
import { buildGenieSystemPrompt } from '@/lib/prompt';

export const runtime = 'nodejs';
export const maxDuration = 60;

const API_BASE_URL =
  process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const MCP_SERVER_URL = process.env.MCP_SERVER_URL || `${API_BASE_URL}/mcp`;

async function fetchUserContext(bearerToken: string): Promise<{
  profile: UserProfile;
  pastOrders: OrderView[];
}> {
  const headers = { Authorization: `Bearer ${bearerToken}` };
  const [profileRes, ordersRes] = await Promise.all([
    fetch(`${API_BASE_URL}/api/profile`, { headers, cache: 'no-store' }),
    fetch(`${API_BASE_URL}/api/orders`, { headers, cache: 'no-store' }),
  ]);

  if (!profileRes.ok) {
    throw new Error(`AUTH_FAILED:${profileRes.status}`);
  }

  const profileJson = (await profileRes.json()) as { profile: UserProfile };
  const ordersJson = ordersRes.ok
    ? ((await ordersRes.json()) as { orders?: OrderView[] })
    : { orders: [] };

  return {
    profile: profileJson.profile,
    pastOrders: ordersJson.orders ?? [],
  };
}

export async function POST(req: Request): Promise<Response> {
  const authHeader = req.headers.get('authorization');
  const bearerToken = authHeader?.replace(/^Bearer\s+/i, '').trim();
  if (!bearerToken) {
    return Response.json(
      { error: { code: 'UNAUTHORIZED', message: 'Authorization Bearer token is required.' } },
      { status: 401 },
    );
  }

  let body: { messages?: CoreMessage[]; provider?: string };
  try {
    body = (await req.json()) as { messages?: CoreMessage[]; provider?: string };
  } catch {
    return Response.json(
      { error: { code: 'BAD_REQUEST', message: 'Invalid JSON body.' } },
      { status: 400 },
    );
  }

  const messages = Array.isArray(body.messages) ? body.messages.slice(-16) : [];
  if (messages.length === 0) {
    return Response.json(
      { error: { code: 'BAD_REQUEST', message: 'messages array is required.' } },
      { status: 400 },
    );
  }

  const providerOrder = resolveProviderOrder(body.provider);
  if (providerOrder.length === 0) {
    return Response.json(
      {
        error: {
          code: 'LLM_NOT_CONFIGURED',
          message:
            'No LLM API key configured. Add GOOGLE_GENERATIVE_AI_API_KEY and/or GROQ_API_KEY to .env.',
        },
      },
      { status: 503 },
    );
  }

  let userContext: { profile: UserProfile; pastOrders: OrderView[] };
  try {
    userContext = await fetchUserContext(bearerToken);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.startsWith('AUTH_FAILED:401')) {
      return Response.json(
        { error: { code: 'UNAUTHORIZED', message: 'Session expired. Please sign in again.' } },
        { status: 401 },
      );
    }
    return Response.json(
      {
        error: {
          code: 'API_UNREACHABLE',
          message: `Could not reach Twiggy API at ${API_BASE_URL}. Make sure the backend server is running.`,
        },
      },
      { status: 502 },
    );
  }

  const system = buildGenieSystemPrompt(userContext.profile, userContext.pastOrders);
  const mcpBridge = await createMcpToolBridge(MCP_SERVER_URL, bearerToken);

  let lastError: unknown = null;

  for (let i = 0; i < providerOrder.length; i++) {
    const providerName = providerOrder[i]!;
    const hasFallback = i < providerOrder.length - 1;

    try {
      const resolved = createLanguageModel(providerName);

      const result = streamText({
        model: resolved.model,
        system,
        messages,
        tools: mcpBridge.tools,
        maxSteps: 6,
        temperature: 0.2,
        onFinish: async () => {
          await mcpBridge.close();
        },
      });

      const response = result.toDataStreamResponse({
        headers: {
          'X-Twiggy-Provider': resolved.provider,
          'X-Twiggy-Model': resolved.modelId,
        },
      });

      return response;
    } catch (err) {
      lastError = err;
      if (hasFallback && isRetryableProviderError(err)) {
        console.warn(
          `Provider ${providerName} hit rate/quota limit; falling back to ${providerOrder[i + 1]}`,
        );
        continue;
      }
      break;
    }
  }

  await mcpBridge.close();
  const message = lastError instanceof Error ? lastError.message : 'LLM request failed.';
  return Response.json(
    { error: { code: 'LLM_ERROR', message } },
    { status: 502 },
  );
}
