import { createHash, randomUUID } from 'node:crypto';
import { type OrderView, type UserProfile } from '@twiggy/shared';
import { convertToCoreMessages, generateText, streamText, type Message } from 'ai';
import { createLanguageModel, resolveProviderOrder } from '@/lib/llm';
import { createMcpToolBridge } from '@/lib/mcp-tools';
import { buildGenieSystemPrompt } from '@/lib/prompt';
import { fetchLiveCityWeather, formatWeatherForPrompt } from '@/lib/weather';

export const runtime = 'nodejs';
export const maxDuration = 60;

const API_BASE_URL =
  process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const MCP_SERVER_URL = process.env.MCP_SERVER_URL || `${API_BASE_URL}/mcp`;

// Per-token sliding-window rate limiter on POST /api/chat (30 turns / minute)
const CHAT_RATE_WINDOW_MS = 60_000;
const CHAT_RATE_MAX = 30;
const chatRateBuckets = new Map<string, number[]>();

function checkChatRateLimit(bearerToken: string): {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
} {
  const key = createHash('sha256').update(bearerToken).digest('hex').slice(0, 16);
  const now = Date.now();
  const cutoff = now - CHAT_RATE_WINDOW_MS;
  const recent = (chatRateBuckets.get(key) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= CHAT_RATE_MAX) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + CHAT_RATE_WINDOW_MS - now) / 1000));
    chatRateBuckets.set(key, recent);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  chatRateBuckets.set(key, recent);
  return {
    allowed: true,
    remaining: Math.max(0, CHAT_RATE_MAX - recent.length),
    retryAfterSeconds: 0,
  };
}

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

/**
 * Compacts older turns in multi-turn chat history before sending to the LLM so
 * long sessions stay well within Gemini & Groq free-tier token-per-minute limits
 * and never bloat payloads with stale search/menu JSON blobs.
 *
 * - Keeps at most the last 10 messages (~5 full turns).
 * - Strips bulky `toolInvocations` from messages older than the most recent 2
 *   messages (preserving the assistant's natural-language reply, while keeping
 *   the latest turn's tool invocations intact for confirmation_id / follow-ups).
 */
function compactChatHistory(messages: Message[]): Message[] {
  const recent = messages.slice(-10);
  const keepToolsFromIdx = Math.max(0, recent.length - 2);

  return recent
    .map((msg, idx) => {
      if (idx >= keepToolsFromIdx) {
        return msg;
      }
      if (msg.role === 'assistant' && msg.toolInvocations && msg.toolInvocations.length > 0) {
        const text =
          msg.content?.trim() ||
          `[Used tools: ${msg.toolInvocations.map((t) => t.toolName).join(', ')}]`;
        return {
          id: msg.id,
          role: msg.role,
          content: text,
        } satisfies Message;
      }
      return msg;
    })
    .filter((msg) => Boolean(msg.content?.trim()) || Boolean(msg.toolInvocations?.length));
}

export async function POST(req: Request): Promise<Response> {
  const requestId = `chat_${randomUUID()}`;
  const authHeader = req.headers.get('authorization');
  const bearerToken = authHeader?.replace(/^Bearer\s+/i, '').trim();
  if (!bearerToken) {
    return Response.json(
      {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authorization Bearer token is required.',
          request_id: requestId,
        },
      },
      { status: 401, headers: { 'X-Request-Id': requestId } },
    );
  }

  const rate = checkChatRateLimit(bearerToken);
  if (!rate.allowed) {
    return Response.json(
      {
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: `Too many Genie chat requests. Please retry in ${rate.retryAfterSeconds}s.`,
          retry_after_seconds: rate.retryAfterSeconds,
          request_id: requestId,
        },
      },
      {
        status: 429,
        headers: {
          'X-Request-Id': requestId,
          'Retry-After': String(rate.retryAfterSeconds),
          'X-RateLimit-Limit': String(CHAT_RATE_MAX),
          'X-RateLimit-Remaining': '0',
        },
      },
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

  const rawMessages = Array.isArray(body.messages) ? compactChatHistory(body.messages) : [];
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

  let mcpBridge: Awaited<ReturnType<typeof createMcpToolBridge>>;
  let weatherSnapshot: Awaited<ReturnType<typeof fetchLiveCityWeather>> = null;
  try {
    [mcpBridge, weatherSnapshot] = await Promise.all([
      createMcpToolBridge(MCP_SERVER_URL, bearerToken),
      fetchLiveCityWeather(userContext.profile.city).catch(() => null),
    ]);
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

  const system = buildGenieSystemPrompt(
    userContext.profile,
    userContext.pastOrders,
    formatWeatherForPrompt(weatherSnapshot),
  );

  const providerErrors: string[] = [];
  const encoder = new TextEncoder();

  for (let i = 0; i < providerOrder.length; i++) {
    const providerName = providerOrder[i]!;
    let streamError: unknown = null;

    try {
      const resolved = createLanguageModel(providerName);
      const stepToolResults: Array<{ toolName: string; result: unknown }> = [];

      const result = streamText({
        model: resolved.model,
        system,
        messages: coreMessages,
        tools: mcpBridge.tools,
        maxSteps: 8,
        maxRetries: 2,
        temperature: 0.2,
        onStepFinish: ({ toolResults }) => {
          const list = toolResults as unknown as Array<{ toolName?: string; result?: unknown }>;
          if (Array.isArray(list)) {
            for (const tr of list) {
              if (tr?.toolName) {
                stepToolResults.push({ toolName: tr.toolName, result: tr.result });
              }
            }
          }
        },
        onError: ({ error }) => {
          streamError = error;
          console.error(
            `[Twiggy Genie] Provider ${providerName} (${resolved.modelId}) error:`,
            error,
          );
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
        await reader.cancel().catch(() => {});
        const reason = streamError
          ? formatError(streamError)
          : firstText.replace(/^3:/, '').trim();
        providerErrors.push(`${providerName}: ${reason}`);
        console.warn(
          `[Twiggy Genie] Falling back from ${providerName} after stream error: ${reason}`,
        );
        continue;
      }

      let sawTextFrame = firstText.split('\n').some((line) => line.startsWith('0:'));
      const chunkDecoder = new TextDecoder();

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
              // If the model spent all maxSteps calling tools and ended without a text reply,
              // synthesize a concise final answer from the tool results so the user NEVER sees silence.
              if (!sawTextFrame && !streamError && stepToolResults.length > 0) {
                try {
                  const recentToolsJson = JSON.stringify(stepToolResults.slice(-3)).slice(0, 6000);
                  const fallbackSummary = await generateText({
                    model: resolved.model,
                    system,
                    messages: [
                      ...coreMessages,
                      {
                        role: 'user',
                        content:
                          `You just ran these Twiggy tools and got the results below. ` +
                          `Do NOT call any tools — directly answer my previous message clearly and concisely with concrete dishes, prices (₹), and ETAs, or suggest the best available safe alternatives:\n${recentToolsJson}`,
                      },
                    ],
                    temperature: 0.2,
                  });
                  const text = fallbackSummary.text.trim();
                  if (text) {
                    controller.enqueue(encoder.encode(`0:${JSON.stringify(text)}\n`));
                  }
                } catch (synthErr) {
                  console.error('[Twiggy Genie] Post-tool summary fallback failed:', synthErr);
                  controller.enqueue(
                    encoder.encode(
                      `0:${JSON.stringify(
                        'I checked the restaurants and menus for you, but ran into a hiccup summarizing the options. Could you tell me which cuisine or dish you prefer so I can pull it right up?',
                      )}\n`,
                    ),
                  );
                }
              }
              controller.close();
              await mcpBridge.close();
              return;
            }
            if (next.value) {
              const decoded = chunkDecoder.decode(next.value, { stream: true });
              if (!sawTextFrame && decoded.split('\n').some((line) => line.startsWith('0:'))) {
                sawTextFrame = true;
              }
              controller.enqueue(next.value);
            }
          } catch (err) {
            // Never call controller.error() on an active HTTP chunked response — that
            // causes browsers to surface an opaque "network error". Emit a clean AI SDK
            // error frame (`3:...`) and close the stream gracefully instead.
            const friendly = `${providerName} stream interrupted: ${formatError(err)}. Click Retry or switch provider.`;
            console.error('[Twiggy Genie] Mid-stream pull error:', err);
            try {
              controller.enqueue(encoder.encode(`3:${JSON.stringify(friendly)}\n`));
              controller.close();
            } catch {
              // Stream already closed by client
            }
            await mcpBridge.close();
          }
        },
        async cancel() {
          await reader.cancel().catch(() => {});
          await mcpBridge.close();
        },
      });

      return new Response(passthrough, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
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
