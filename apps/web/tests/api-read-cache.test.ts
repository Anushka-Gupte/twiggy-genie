import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearApiReadCache,
  fetchRestaurantMenu,
  fetchRestaurants,
  patchProfile,
  setApiReadCacheScope,
} from '../src/lib/api-client';

describe('Client API read cache (api-client.ts)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearApiReadCache();
    setApiReadCacheScope('user_1|veg|peanut|500|Bengaluru');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearApiReadCache();
  });

  it('serves repeated catalog reads from cache and invalidates on scope change or profile patch', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({
            profile: {
              user_id: 'user_1',
              email: 'u@twiggy.local',
              name: 'Test',
              address: 'MG Road',
              city: 'Bengaluru',
              lat: 12.97,
              lng: 77.59,
              diet: 'jain',
              allergens: ['peanut'],
              budget: 500,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          city: 'Bengaluru',
          applied_diet: 'veg',
          excluded_allergens: ['peanut'],
          total_matches: 1,
          restaurants: [],
          url,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    // 1. First read hits network; second identical read returns cached instantly
    await fetchRestaurants('token-abc', { city: 'Bengaluru', open_only: true });
    await fetchRestaurants('token-abc', { city: 'Bengaluru', open_only: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 2. Concurrent identical menu reads deduplicate into a single network request
    await Promise.all([
      fetchRestaurantMenu('token-abc', 'R001', { include_unsafe: false }),
      fetchRestaurantMenu('token-abc', 'R001', { include_unsafe: false }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 3. Changing user/diet/allergen scope invalidates cache so next read fetches fresh data
    setApiReadCacheScope('user_1|jain|peanut,dairy|500|Bengaluru');
    await fetchRestaurants('token-abc', { city: 'Bengaluru', open_only: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // 4. Patching profile clears cached reads automatically
    await patchProfile('token-abc', { diet: 'jain' });
    await fetchRestaurants('token-abc', { city: 'Bengaluru', open_only: true });
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
});
