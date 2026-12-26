import type { OrderView, UserProfile } from '@twiggy/shared';
import { describe, expect, it } from 'vitest';
import {
  FREE_TIER_DEFAULT_MODELS,
  getConfiguredProviders,
  isRetryableProviderError,
  resolveProviderOrder,
} from '../src/lib/llm';
import { buildGenieSystemPrompt, summarizePastOrders } from '../src/lib/prompt';

describe('Phase 5: Gemini + Groq Free-Tier LLM Router & Prompt Builder', () => {
  it('resolves Gemini -> Groq fallback order cleanly in auto mode and respects explicit overrides', () => {
    const bothEnv = {
      GOOGLE_GENERATIVE_AI_API_KEY: 'gem-key',
      GROQ_API_KEY: 'groq-key',
    };

    expect(getConfiguredProviders(bothEnv)).toEqual(['gemini', 'groq']);
    expect(resolveProviderOrder('auto', bothEnv)).toEqual(['gemini', 'groq']);
    expect(resolveProviderOrder('groq', bothEnv)).toEqual(['groq', 'gemini']);
    expect(resolveProviderOrder('gemini', bothEnv)).toEqual(['gemini', 'groq']);

    expect(resolveProviderOrder('auto', { GROQ_API_KEY: 'groq-key' })).toEqual(['groq']);
    expect(resolveProviderOrder('auto', {})).toEqual([]);
    expect(FREE_TIER_DEFAULT_MODELS).toEqual({
      gemini: 'gemini-3.5-flash-lite',
      groq: 'openai/gpt-oss-120b',
    });
  });

  it('detects 429/rate-limit/quota errors for automatic free-tier fallback', () => {
    expect(isRetryableProviderError(new Error('429 Too Many Requests'))).toBe(true);
    expect(isRetryableProviderError(new Error('RESOURCE_EXHAUSTED: quota exceeded'))).toBe(true);
    expect(isRetryableProviderError(new Error('Invalid JSON syntax'))).toBe(false);
  });

  it('embeds user safety profile and past-order preference memory (G2) into system prompt', () => {
    const profile: UserProfile = {
      user_id: 'usr_1',
      email: 'anushka@example.com',
      name: 'Anushka',
      address: 'Indiranagar, Bengaluru',
      city: 'Bengaluru',
      lat: 12.97,
      lng: 77.59,
      diet: 'jain',
      allergens: ['peanut', 'dairy'],
      budget: 350,
    };

    const pastOrders: OrderView[] = [
      {
        order_id: 'ord_1',
        restaurant_id: 'R001',
        restaurant_name: 'Chaat Hub 1',
        status: 'DELIVERED',
        items: [
          {
            dish_id: 'D0001',
            dish_name: 'Jain Masala Dosa',
            restaurant_id: 'R001',
            veg_type: 'veg',
            jain_friendly: true,
            spice_level: 2,
            allergens: [],
            unit_price: 180,
            quantity: 1,
            line_total: 180,
            prep_minutes: 12,
          },
        ],
        subtotal: 180,
        delivery_fee: 15,
        taxes: 9,
        total: 204,
        delivery_address: 'Indiranagar, Bengaluru',
        estimated_delivery_minutes: 25,
        created_at: '2026-12-24T12:00:00.000Z',
        updated_at: '2026-12-24T12:30:00.000Z',
        events: [],
      },
    ];

    const summary = summarizePastOrders(pastOrders);
    expect(summary).toContain('Chaat Hub 1');
    expect(summary).toContain('1x Jain Masala Dosa');

    const prompt = buildGenieSystemPrompt(profile, pastOrders);
    expect(prompt).toContain('Diet: jain');
    expect(prompt).toContain('Allergens: peanut, dairy');
    expect(prompt).toContain('₹2,000');
    expect(prompt).toContain('221B Baker Street');
    expect(prompt).toContain('Chaat Hub 1');
  });
});
