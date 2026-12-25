import { FREE_TIER_DEFAULT_MODELS, getConfiguredProviders } from '@/lib/llm';

export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  const configured = getConfiguredProviders();
  return Response.json({
    configured,
    defaultProvider: process.env.LLM_PROVIDER || 'auto',
    models: {
      gemini: process.env.GEMINI_MODEL || FREE_TIER_DEFAULT_MODELS.gemini,
      groq: process.env.GROQ_MODEL || FREE_TIER_DEFAULT_MODELS.groq,
    },
  });
}
