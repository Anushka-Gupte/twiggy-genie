import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import type { LanguageModelV1 } from 'ai';

export type LlmProviderChoice = 'auto' | 'gemini' | 'groq';
export type ConcreteLlmProvider = 'gemini' | 'groq';

export interface ResolvedModel {
  provider: ConcreteLlmProvider;
  modelId: string;
  model: LanguageModelV1;
}

export const FREE_TIER_DEFAULT_MODELS: Record<ConcreteLlmProvider, string> = {
  gemini: 'gemini-3.5-flash-lite',
  groq: 'openai/gpt-oss-120b',
};

function cleanKey(value: string | undefined): string {
  return (value ?? '').trim().replace(/^['"]|['"]$/g, '').trim();
}

function isTransientNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /fetch failed|network|econnreset|etimedout|socket|terminated|undici|aborted/i.test(msg);
}

/**
 * Lightweight fetch wrapper with 1 automatic retry on transient socket/5xx errors
 * before any response body is consumed. Keeps connections reliable without burning quota.
 */
async function resilientFetch(
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(input, init);
      if (attempt === 0 && (res.status === 502 || res.status === 503 || res.status === 504)) {
        await res.body?.cancel().catch(() => {});
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt === 0 && !init?.signal?.aborted && isTransientNetworkError(err)) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

/**
 * Gemini 3 / 3.5 models require each tool `functionCall` part sent back in
 * multi-step conversations to carry its `thoughtSignature`.
 *
 * Uses a zero-tee TransformStream (instead of `res.clone()`) so Node undici
 * never hits backpressure/stream-abort "network error" during long multi-step
 * SSE responses.
 */
function createGeminiThoughtSignatureFetch(): typeof fetch {
  const sigByCallKey = new Map<string, string>();
  const makeKey = (fc: { name?: unknown; args?: unknown }) =>
    `${String(fc.name ?? '')}:${JSON.stringify(fc.args ?? {})}`;

  const captureFromJson = (payload: unknown) => {
    if (!payload || typeof payload !== 'object') return;
    const candidates = (payload as { candidates?: unknown[] }).candidates;
    if (!Array.isArray(candidates)) return;
    for (const candidate of candidates) {
      const parts = (candidate as { content?: { parts?: unknown[] } })?.content?.parts;
      if (!Array.isArray(parts)) continue;
      for (const part of parts) {
        if (!part || typeof part !== 'object') continue;
        const rec = part as {
          functionCall?: { name?: unknown; args?: unknown };
          thoughtSignature?: unknown;
        };
        if (rec.functionCall && typeof rec.thoughtSignature === 'string') {
          sigByCallKey.set(makeKey(rec.functionCall), rec.thoughtSignature);
          if (sigByCallKey.size > 100) {
            const firstKey = sigByCallKey.keys().next().value;
            if (firstKey !== undefined) sigByCallKey.delete(firstKey);
          }
        }
      }
    }
  };

  return async (input, init) => {
    let nextInit = init;
    if (init?.body && typeof init.body === 'string') {
      try {
        const parsed = JSON.parse(init.body) as {
          contents?: Array<{
            parts?: Array<{
              functionCall?: { name?: unknown; args?: unknown };
              thoughtSignature?: string;
            }>;
          }>;
        };
        if (Array.isArray(parsed.contents)) {
          let modified = false;
          for (const content of parsed.contents) {
            if (!Array.isArray(content.parts)) continue;
            for (const part of content.parts) {
              if (part?.functionCall && !part.thoughtSignature) {
                part.thoughtSignature =
                  sigByCallKey.get(makeKey(part.functionCall)) ??
                  'skip_thought_signature_validator';
                modified = true;
              }
            }
          }
          if (modified) {
            nextInit = { ...init, body: JSON.stringify(parsed) };
          }
        }
      } catch {
        // Non-JSON body; forward unchanged
      }
    }

    const res = await resilientFetch(input, nextInit);
    if (!res.ok || !res.body) {
      return res;
    }

    // Pass-through TransformStream observes SSE lines inline with zero stream teeing
    const decoder = new TextDecoder();
    let lineBuffer = '';
    const observer = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        try {
          lineBuffer += decoder.decode(chunk, { stream: true });
          const lines = lineBuffer.split(/\r?\n/);
          lineBuffer = lines.pop() ?? '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;
            try {
              captureFromJson(JSON.parse(jsonStr));
            } catch {
              // Partial or non-JSON SSE line
            }
          }
        } catch {
          // Never interrupt pass-through stream on parse error
        }
      },
      flush() {
        const trimmed = lineBuffer.trim();
        if (trimmed.startsWith('data:')) {
          const jsonStr = trimmed.slice(5).trim();
          if (jsonStr && jsonStr !== '[DONE]') {
            try {
              captureFromJson(JSON.parse(jsonStr));
            } catch {
              // Ignore trailing fragment
            }
          }
        }
      },
    });

    return new Response(res.body.pipeThrough(observer), {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  };
}

export function getConfiguredProviders(
  env: Record<string, string | undefined> = process.env,
): ConcreteLlmProvider[] {
  const configured: ConcreteLlmProvider[] = [];
  if (cleanKey(env.GOOGLE_GENERATIVE_AI_API_KEY)) {
    configured.push('gemini');
  }
  if (cleanKey(env.GROQ_API_KEY)) {
    configured.push('groq');
  }
  return configured;
}

/**
 * Returns an ordered list of configured free-tier LLM providers to try.
 * - "auto" tries Gemini first, then falls back to Groq on 429/quota or error.
 * - Explicit "gemini" or "groq" tries that provider first, with fallback to the other if configured.
 */
export function resolveProviderOrder(
  requested?: string,
  env: Record<string, string | undefined> = process.env,
): ConcreteLlmProvider[] {
  const configured = getConfiguredProviders(env);
  if (configured.length === 0) return [];

  const choice = (requested ?? env.LLM_PROVIDER ?? 'auto').toLowerCase() as LlmProviderChoice;

  if (choice === 'groq') {
    return [
      ...(configured.includes('groq') ? (['groq'] as const) : []),
      ...(configured.includes('gemini') ? (['gemini'] as const) : []),
    ];
  }

  return [
    ...(configured.includes('gemini') ? (['gemini'] as const) : []),
    ...(configured.includes('groq') ? (['groq'] as const) : []),
  ];
}

export function createLanguageModel(
  provider: ConcreteLlmProvider,
  env: Record<string, string | undefined> = process.env,
): ResolvedModel {
  if (provider === 'gemini') {
    const apiKey = cleanKey(env.GOOGLE_GENERATIVE_AI_API_KEY);
    if (!apiKey) {
      throw new Error('GOOGLE_GENERATIVE_AI_API_KEY is not configured.');
    }
    const modelId = env.GEMINI_MODEL?.trim() || FREE_TIER_DEFAULT_MODELS.gemini;
    const google = createGoogleGenerativeAI({
      apiKey,
      fetch: createGeminiThoughtSignatureFetch(),
    });
    return { provider: 'gemini', modelId, model: google(modelId) };
  }

  const apiKey = cleanKey(env.GROQ_API_KEY);
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured.');
  }
  const modelId = env.GROQ_MODEL?.trim() || FREE_TIER_DEFAULT_MODELS.groq;
  const groq = createGroq({
    apiKey,
    fetch: resilientFetch,
  });
  return { provider: 'groq', modelId, model: groq(modelId) };
}

export function isRetryableProviderError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /429|rate.?limit|quota|resource_exhausted|too many requests|overloaded|503|network|econnreset/i.test(
    message,
  );
}
