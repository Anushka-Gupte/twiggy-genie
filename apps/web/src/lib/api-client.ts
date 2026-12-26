import type {
  AddToCartOutput,
  CancelOrderOutput,
  DietType,
  GetMenuOutput,
  OrderView,
  PlaceOrderOutput,
  PreviewOrderOutput,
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
  }>,
): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile }>('/api/profile', {
    method: 'PATCH',
    token,
    body: JSON.stringify(updates),
  });
  return res.profile;
}

export async function fetchCuisines(
  token: string | null,
  city?: string,
): Promise<{ city: string; cuisines: CuisineSummaryItem[] }> {
  const qs = buildQuery({ city });
  return apiFetch<{ city: string; cuisines: CuisineSummaryItem[] }>(`/api/cuisines${qs}`, {
    token: token ?? undefined,
  });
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
  return apiFetch<SearchRestaurantsOutput>(`/api/restaurants${qs}`, {
    token: token ?? undefined,
  });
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
  return apiFetch<GetMenuOutput>(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/menu${qs}`,
    { token: token ?? undefined },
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
  return apiFetch<DiscoverDishesResponse>(`/api/dishes${qs}`, {
    token: token ?? undefined,
  });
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

export function getOrderStreamUrl(orderId: string, token: string): string {
  return `${PUBLIC_API_URL}/api/orders/${encodeURIComponent(orderId)}/stream?token=${encodeURIComponent(token)}`;
}
