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
  gemini: 'gemini-2.5-flash',
  groq: 'llama-3.3-70b-versatile',
};

export function getConfiguredProviders(
  env: Record<string, string | undefined> = process.env,
): ConcreteLlmProvider[] {
  const configured: ConcreteLlmProvider[] = [];
  if (env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
    configured.push('gemini');
  }
  if (env.GROQ_API_KEY?.trim()) {
    configured.push('groq');
  }
  return configured;
}

/**
 * Returns an ordered list of configured free-tier LLM providers to try.
 * - "auto" tries Gemini first, then falls back to Groq on 429/quota or missing key.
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

  // Default ('auto' or 'gemini'): Gemini first, Groq fallback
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
    const apiKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('GOOGLE_GENERATIVE_AI_API_KEY is not configured.');
    }
    const modelId = env.GEMINI_MODEL?.trim() || FREE_TIER_DEFAULT_MODELS.gemini;
    const google = createGoogleGenerativeAI({ apiKey });
    return { provider: 'gemini', modelId, model: google(modelId) };
  }

  const apiKey = env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured.');
  }
  const modelId = env.GROQ_MODEL?.trim() || FREE_TIER_DEFAULT_MODELS.groq;
  const groq = createGroq({ apiKey });
  return { provider: 'groq', modelId, model: groq(modelId) };
}

export function isRetryableProviderError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /429|rate.?limit|quota|resource_exhausted|too many requests|overloaded|503/i.test(
    message,
  );
}
