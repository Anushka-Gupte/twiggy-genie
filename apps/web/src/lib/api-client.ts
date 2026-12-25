import type {
  AddToCartOutput,
  CancelOrderOutput,
  DietType,
  OrderView,
  UserProfile,
  ViewCartOutput,
} from '@twiggy/shared';

export const PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export interface AuthResponse {
  token: string;
  user: { id: string; email: string; name: string };
  profile: UserProfile;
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
    throw new Error(data.error?.message || `Request failed (${res.status})`);
  }

  return data as T;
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

export async function createDemoSession(payload: {
  diet: DietType;
  allergens: string[];
  city: string;
  budget: number;
  name?: string;
}): Promise<{ token: string; user_id: string; profile: UserProfile }> {
  return apiFetch<{ token: string; user_id: string; profile: UserProfile }>(
    '/api/eval/token',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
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

export async function fetchCart(token: string): Promise<ViewCartOutput> {
  return apiFetch<ViewCartOutput>('/api/cart', { token });
}

export async function updateCartQuantity(
  token: string,
  dishId: string,
  quantity: number,
): Promise<AddToCartOutput> {
  return apiFetch<AddToCartOutput>('/api/cart/items', {
    method: 'POST',
    token,
    body: JSON.stringify({ dish_id: dishId, quantity, mode: 'set' }),
  });
}

export async function clearUserCart(token: string): Promise<ViewCartOutput> {
  return apiFetch<ViewCartOutput>('/api/cart', {
    method: 'DELETE',
    token,
  });
}

export async function fetchOrders(token: string): Promise<OrderView[]> {
  const res = await apiFetch<{ orders: OrderView[] }>('/api/orders', { token });
  return res.orders;
}

export async function cancelUserOrder(
  token: string,
  orderId: string,
  reason?: string,
): Promise<CancelOrderOutput> {
  return apiFetch<CancelOrderOutput>(`/api/orders/${orderId}/cancel`, {
    method: 'POST',
    token,
    body: JSON.stringify({ reason }),
  });
}

export function getOrderStreamUrl(orderId: string, token: string): string {
  return `${PUBLIC_API_URL}/api/orders/${encodeURIComponent(orderId)}/stream?token=${encodeURIComponent(token)}`;
}
