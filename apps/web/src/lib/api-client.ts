import type {
  AddToCartOutput,
  CancelOrderOutput,
  ChatSessionDetail,
  ChatSessionSummary,
  ChatToolInvocation,
  DietType,
  GetMenuOutput,
  GroupOrderView,
  OrderView,
  PlaceOrderOutput,
  PreviewOrderOutput,
  SavedAddress,
  SearchRestaurantsOutput,
  TrackOrderOutput,
  UserProfile,
  VegType,
  ViewCartOutput,
} from '@twiggy/shared';

export const PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export interface AuthResponse {
  token: string;
  user: { id: string; email: string; name: string };
  profile: UserProfile;
}

export interface CuisineSummaryItem {
  cuisine: string;
  restaurant_count: number;
  open_restaurant_count: number;
  safe_dish_count: number;
}

export interface DiscoverDishItem {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  restaurant_cuisine: string;
  restaurant_is_open: boolean;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  estimated_delivery_minutes: number;
  rating: number;
}

export interface DiscoverDishesResponse {
  city: string;
  applied_diet: DietType;
  excluded_allergens: string[];
  total_matches: number;
  dishes: DiscoverDishItem[];
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${PUBLIC_API_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  };

  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      data.error?.code || 'REQUEST_FAILED',
      data.error?.message || `Request failed (${res.status})`,
    );
  }

  return data as T;
}

const READ_CACHE_TTL_MS = 30_000;
const READ_CACHE_MAX_ENTRIES = 160;

interface ReadCacheEntry {
  expiresAt: number;
  data: unknown;
}

const readCache = new Map<string, ReadCacheEntry>();
const inflightReadRequests = new Map<string, Promise<unknown>>();
let readCacheScope = 'guest';

/**
 * Updates the active user/profile cache scope (user_id, diet, allergens, budget, city).
 * Changing scope immediately prevents stale reads from a previous profile from being served.
 */
export function setApiReadCacheScope(scope: string): void {
  if (scope !== readCacheScope) {
    readCacheScope = scope;
    readCache.clear();
  }
}

/**
 * Clears all cached read responses (called on profile updates, login, and logout).
 */
export function clearApiReadCache(): void {
  readCache.clear();
  inflightReadRequests.clear();
}

function buildReadCacheKey(path: string, token: string | null): string {
  const authTag = token ? `tok:${token.slice(-16)}` : 'guest';
  return `${readCacheScope}::${authTag}::${path}`;
}

async function cachedApiGet<T>(path: string, token: string | null): Promise<T> {
  const key = buildReadCacheKey(path, token);
  const now = Date.now();
  const cached = readCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const inflight = inflightReadRequests.get(key);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const promise = apiFetch<T>(path, { token: token ?? undefined })
    .then((data) => {
      // Only store if scope did not change while request was in flight
      if (key.startsWith(`${readCacheScope}::`)) {
        if (readCache.size >= READ_CACHE_MAX_ENTRIES) {
          const oldestKey = readCache.keys().next().value;
          if (oldestKey) readCache.delete(oldestKey);
        }
        readCache.set(key, {
          expiresAt: Date.now() + READ_CACHE_TTL_MS,
          data,
        });
      }
      return data;
    })
    .finally(() => {
      if (inflightReadRequests.get(key) === promise) {
        inflightReadRequests.delete(key);
      }
    });

  inflightReadRequests.set(key, promise);
  return promise;
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export async function signupUser(payload: {
  email: string;
  password: string;
  name: string;
  city: string;
  address?: string;
  diet: DietType;
  allergens: string[];
  budget: number;
}): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function requestPasswordReset(email: string): Promise<{
  ok: true;
  email: string;
  reset_code: string;
  expires_in_minutes: number;
  message: string;
}> {
  return apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetUserPassword(payload: {
  email: string;
  reset_code: string;
  new_password: string;
}): Promise<{ ok: true; message: string }> {
  return apiFetch('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchProfile(token: string): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile }>('/api/profile', { token });
  return res.profile;
}

export async function patchProfile(
  token: string,
  updates: Partial<{
    name: string;
    address: string;
    city: string;
    diet: DietType;
    allergens: string[];
    budget: number;
    avatar_url: string | null;
    saved_addresses: SavedAddress[];
  }>,
): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile }>('/api/profile', {
    method: 'PATCH',
    token,
    body: JSON.stringify(updates),
  });
  clearApiReadCache();
  return res.profile;
}

export interface ServerFavouritesResponse {
  restaurant_ids: string[];
  dish_ids: string[];
  restaurants: SearchRestaurantsOutput['restaurants'];
  dishes: DiscoverDishItem[];
}

export async function fetchUserFavourites(token: string): Promise<ServerFavouritesResponse> {
  return apiFetch<ServerFavouritesResponse>('/api/profile/favourites', { token });
}

export async function toggleUserFavourite(
  token: string,
  kind: 'restaurant' | 'dish',
  id: string,
): Promise<{ saved: boolean; restaurant_ids: string[]; dish_ids: string[] }> {
  return apiFetch<{ saved: boolean; restaurant_ids: string[]; dish_ids: string[] }>(
    '/api/profile/favourites/toggle',
    {
      method: 'POST',
      token,
      body: JSON.stringify({ kind, id }),
    },
  );
}

export async function syncUserFavourites(
  token: string,
  payload: { restaurant_ids?: string[]; dish_ids?: string[] },
): Promise<{ restaurant_ids: string[]; dish_ids: string[] }> {
  return apiFetch<{ restaurant_ids: string[]; dish_ids: string[] }>('/api/profile/favourites', {
    method: 'PUT',
    token,
    body: JSON.stringify(payload),
  });
}

export async function fetchCuisines(
  token: string | null,
  city?: string,
): Promise<{ city: string; cuisines: CuisineSummaryItem[] }> {
  const qs = buildQuery({ city });
  return cachedApiGet<{ city: string; cuisines: CuisineSummaryItem[] }>(
    `/api/cuisines${qs}`,
    token,
  );
}

export async function fetchRestaurants(
  token: string | null,
  filters: {
    city?: string;
    cuisine?: string;
    query?: string;
    min_rating?: number;
    max_price?: number;
    open_only?: boolean;
    limit?: number;
  } = {},
): Promise<SearchRestaurantsOutput> {
  const qs = buildQuery(filters);
  return cachedApiGet<SearchRestaurantsOutput>(`/api/restaurants${qs}`, token);
}

export async function fetchRestaurantMenu(
  token: string | null,
  restaurantId: string,
  filters: {
    query?: string;
    max_price?: number;
    min_spice_level?: number;
    max_spice_level?: number;
    include_unsafe?: boolean;
  } = {},
): Promise<GetMenuOutput> {
  const qs = buildQuery(filters);
  return cachedApiGet<GetMenuOutput>(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/menu${qs}`,
    token,
  );
}

export async function fetchDishes(
  token: string | null,
  filters: {
    city?: string;
    cuisine?: string;
    query?: string;
    max_price?: number;
    min_rating?: number;
    min_spice_level?: number;
    max_spice_level?: number;
    jain_only?: boolean;
    within_budget?: boolean;
    open_only?: boolean;
    limit?: number;
  } = {},
): Promise<DiscoverDishesResponse> {
  const qs = buildQuery(filters);
  return cachedApiGet<DiscoverDishesResponse>(`/api/dishes${qs}`, token);
}

export async function fetchCart(token: string): Promise<ViewCartOutput> {
  return apiFetch<ViewCartOutput>('/api/cart', { token });
}

export async function addDishToCart(
  token: string,
  payload: {
    dish_id: string;
    quantity?: number;
    mode?: 'increment' | 'set';
    replace_cart?: boolean;
  },
): Promise<AddToCartOutput> {
  return apiFetch<AddToCartOutput>('/api/cart/items', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
}

export async function updateCartQuantity(
  token: string,
  dishId: string,
  quantity: number,
): Promise<AddToCartOutput> {
  return addDishToCart(token, { dish_id: dishId, quantity, mode: 'set' });
}

export async function clearUserCart(token: string): Promise<ViewCartOutput> {
  return apiFetch<ViewCartOutput>('/api/cart', {
    method: 'DELETE',
    token,
  });
}

export async function previewUserOrder(
  token: string,
  deliveryAddress?: string,
): Promise<PreviewOrderOutput> {
  return apiFetch<PreviewOrderOutput>('/api/orders/preview', {
    method: 'POST',
    token,
    body: JSON.stringify(deliveryAddress ? { delivery_address: deliveryAddress } : {}),
  });
}

export async function placeUserOrder(
  token: string,
  confirmationId: string,
  highValueConfirmed: boolean = false,
): Promise<PlaceOrderOutput> {
  return apiFetch<PlaceOrderOutput>('/api/orders', {
    method: 'POST',
    token,
    body: JSON.stringify({
      confirmation_id: confirmationId,
      high_value_confirmed: highValueConfirmed,
    }),
  });
}

export async function fetchOrders(token: string): Promise<OrderView[]> {
  const res = await apiFetch<{ orders: OrderView[] }>('/api/orders', { token });
  return res.orders;
}

export async function trackUserOrder(
  token: string,
  orderId: string,
): Promise<TrackOrderOutput> {
  return apiFetch<TrackOrderOutput>(`/api/orders/${encodeURIComponent(orderId)}`, { token });
}

export async function cancelUserOrder(
  token: string,
  orderId: string,
  reason?: string,
): Promise<CancelOrderOutput> {
  return apiFetch<CancelOrderOutput>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    token,
    body: JSON.stringify({ reason }),
  });
}

export interface SmartReorderOutput {
  added_items: Array<{ dish_id: string; dish_name: string; quantity: number; unit_price: number }>;
  skipped_items: Array<{ dish_id: string; dish_name: string; reason: string }>;
  price_changes: Array<{
    dish_id: string;
    dish_name: string;
    old_price: number;
    current_price: number;
  }>;
  cart: ViewCartOutput['cart'];
  warnings: string[];
  message: string;
}

export async function smartReorderOrder(
  token: string,
  orderId: string,
  replaceCart = false,
): Promise<SmartReorderOutput> {
  return apiFetch<SmartReorderOutput>(`/api/orders/${encodeURIComponent(orderId)}/reorder`, {
    method: 'POST',
    token,
    body: JSON.stringify({ replace_cart: replaceCart }),
  });
}

export function getOrderStreamUrl(orderId: string, token: string): string {
  return `${PUBLIC_API_URL}/api/orders/${encodeURIComponent(orderId)}/stream?token=${encodeURIComponent(token)}`;
}

// ---------------------------------------------------------------------------
// Bonus: Shared-link Group Orders API client
// ---------------------------------------------------------------------------

export async function createGroupOrder(
  token: string,
  payload: { restaurant_id: string; title?: string; import_host_cart?: boolean },
): Promise<{ group: GroupOrderView; host_participant_token: string }> {
  return apiFetch<{ group: GroupOrderView; host_participant_token: string }>('/api/group-orders', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
}

export async function fetchMyGroupOrders(token: string): Promise<GroupOrderView[]> {
  const res = await apiFetch<{ group_orders: GroupOrderView[] }>('/api/group-orders', { token });
  return res.group_orders;
}

export async function fetchGroupOrder(code: string): Promise<GroupOrderView> {
  const res = await apiFetch<{ group: GroupOrderView }>(
    `/api/group-orders/${encodeURIComponent(code)}`,
  );
  return res.group;
}

export async function upsertGroupOrderItem(
  code: string,
  payload: {
    participant_token?: string;
    participant_name?: string;
    diet?: DietType;
    allergens?: string[];
    dish_id: string;
    quantity: number;
    mode?: 'increment' | 'set';
  },
  token?: string | null,
): Promise<{ group: GroupOrderView; participant_token: string; message: string }> {
  return apiFetch<{ group: GroupOrderView; participant_token: string; message: string }>(
    `/api/group-orders/${encodeURIComponent(code)}/items`,
    {
      method: 'POST',
      token: token ?? undefined,
      body: JSON.stringify(payload),
    },
  );
}

export async function setGroupOrderLock(
  token: string,
  code: string,
  locked: boolean,
): Promise<GroupOrderView> {
  const res = await apiFetch<{ group: GroupOrderView }>(
    `/api/group-orders/${encodeURIComponent(code)}/lock`,
    {
      method: 'PATCH',
      token,
      body: JSON.stringify({ locked }),
    },
  );
  return res.group;
}

export async function checkoutGroupOrder(
  token: string,
  code: string,
  payload: { delivery_address?: string; high_value_confirmed?: boolean } = {},
): Promise<{ order: OrderView; group: GroupOrderView; message: string }> {
  return apiFetch<{ order: OrderView; group: GroupOrderView; message: string }>(
    `/api/group-orders/${encodeURIComponent(code)}/checkout`,
    {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    },
  );
}

export function getGroupOrderStreamUrl(code: string): string {
  return `${PUBLIC_API_URL}/api/group-orders/${encodeURIComponent(code)}/stream`;
}

// ---------------------------------------------------------------------------
// Persistent Multi-Session Genie Chat History API client
// ---------------------------------------------------------------------------

export async function fetchChatSessions(token: string): Promise<ChatSessionSummary[]> {
  const res = await apiFetch<{ sessions: ChatSessionSummary[] }>('/api/chat/sessions', { token });
  return res.sessions;
}

export async function createChatSession(
  token: string,
  title?: string,
): Promise<ChatSessionDetail> {
  const res = await apiFetch<{ session: ChatSessionDetail }>('/api/chat/sessions', {
    method: 'POST',
    token,
    body: JSON.stringify(title ? { title } : {}),
  });
  return res.session;
}

export async function fetchChatSession(
  token: string,
  sessionId: string,
): Promise<ChatSessionDetail> {
  const res = await apiFetch<{ session: ChatSessionDetail }>(
    `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
    { token },
  );
  return res.session;
}

export async function syncChatSessionMessages(
  token: string,
  sessionId: string,
  payload: {
    title?: string;
    messages: Array<{
      id?: string;
      role: 'user' | 'assistant';
      content: string;
      tool_invocations?: ChatToolInvocation[];
    }>;
  },
): Promise<ChatSessionDetail> {
  const res = await apiFetch<{ session: ChatSessionDetail }>(
    `/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    },
  );
  return res.session;
}

export async function deleteChatSession(
  token: string,
  sessionId: string,
): Promise<{ deleted: true; id: string }> {
  return apiFetch<{ deleted: true; id: string }>(
    `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'DELETE',
      token,
    },
  );
}
