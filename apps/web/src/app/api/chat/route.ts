import { type OrderView, type UserProfile } from '@twiggy/shared';
import { convertToCoreMessages, streamText, type Message } from 'ai';
import { createLanguageModel, resolveProviderOrder } from '@/lib/llm';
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

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return 'Unknown provider error';
  }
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

  let body: { messages?: Message[]; provider?: string };
  try {
    body = (await req.json()) as { messages?: Message[]; provider?: string };
  } catch {
    return Response.json(
      { error: { code: 'BAD_REQUEST', message: 'Invalid JSON body.' } },
      { status: 400 },
    );
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages.slice(-16) : [];
  if (rawMessages.length === 0) {
    return Response.json(
      { error: { code: 'BAD_REQUEST', message: 'messages array is required.' } },
      { status: 400 },
    );
  }

  const coreMessages = convertToCoreMessages(rawMessages);
  const providerOrder = resolveProviderOrder(body.provider);
  if (providerOrder.length === 0) {
    return Response.json(
      {
        error: {
          code: 'LLM_NOT_CONFIGURED',
          message:
            'No LLM API key configured. Add GOOGLE_GENERATIVE_AI_API_KEY and/or GROQ_API_KEY to apps/web/.env.local.',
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
  let mcpBridge: Awaited<ReturnType<typeof createMcpToolBridge>>;
  try {
    mcpBridge = await createMcpToolBridge(MCP_SERVER_URL, bearerToken);
  } catch (err) {
    console.error('Failed to connect to Twiggy MCP server:', err);
    return Response.json(
      {
        error: {
          code: 'MCP_UNREACHABLE',
          message: `Could not connect to Twiggy MCP server at ${MCP_SERVER_URL}: ${formatError(err)}`,
        },
      },
      { status: 502 },
    );
  }

  const providerErrors: string[] = [];

  for (let i = 0; i < providerOrder.length; i++) {
    const providerName = providerOrder[i]!;
    let streamError: unknown = null;

    try {
      const resolved = createLanguageModel(providerName);

      const result = streamText({
        model: resolved.model,
        system,
        messages: coreMessages,
        tools: mcpBridge.tools,
        maxSteps: 6,
        temperature: 0.2,
        onError: ({ error }) => {
          streamError = error;
          console.error(`[Twiggy Genie] Provider ${providerName} (${resolved.modelId}) error:`, error);
        },
      });

      const dataStream = result.toDataStream({
        getErrorMessage: (err) => {
          streamError = err;
          return `${providerName} (${resolved.modelId}): ${formatError(err)}`;
        },
      });

      // Peek the first data frame so async provider errors (429/401/400/404) cleanly trigger fallback
      // to the next configured free-tier provider before committing the HTTP stream.
      const reader = dataStream.getReader();
      const first = await reader.read();
      const decoder = new TextDecoder();
      const firstText = first.value ? decoder.decode(first.value, { stream: true }) : '';

      if (streamError || firstText.trimStart().startsWith('3:')) {
        await reader.cancel();
        const reason = streamError
          ? formatError(streamError)
          : firstText.replace(/^3:/, '').trim();
        providerErrors.push(`${providerName}: ${reason}`);
        console.warn(
          `[Twiggy Genie] Falling back from ${providerName} after stream error: ${reason}`,
        );
        continue;
      }

      const passthrough = new ReadableStream<Uint8Array>({
        start(controller) {
          if (!first.done && first.value) {
            controller.enqueue(first.value);
          }
          if (first.done) {
            controller.close();
            void mcpBridge.close();
          }
        },
        async pull(controller) {
          try {
            const next = await reader.read();
            if (next.done) {
              controller.close();
              await mcpBridge.close();
              return;
            }
            controller.enqueue(next.value);
          } catch (err) {
            controller.error(err);
            await mcpBridge.close();
          }
        },
        async cancel() {
          await reader.cancel();
          await mcpBridge.close();
        },
      });

      return new Response(passthrough, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Vercel-AI-Data-Stream': 'v1',
          'X-Twiggy-Provider': resolved.provider,
          'X-Twiggy-Model': resolved.modelId,
        },
      });
    } catch (err) {
      const reason = formatError(err);
      providerErrors.push(`${providerName}: ${reason}`);
      console.error(`[Twiggy Genie] Provider ${providerName} threw:`, err);
    }
  }

  await mcpBridge.close();
  return Response.json(
    {
      error: {
        code: 'LLM_ERROR',
        message: `All configured LLM providers failed — ${providerErrors.join(' | ')}`,
      },
    },
    { status: 502 },
  );
}
