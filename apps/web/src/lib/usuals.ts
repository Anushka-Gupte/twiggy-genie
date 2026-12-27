import type { OrderView } from '@twiggy/shared';

export interface UsualOrderSummary {
  signature: string;
  latestOrderId: string;
  restaurantId: string;
  restaurantName: string;
  orderCount: number;
  lastOrderedAt: string;
  representativeDishId: string;
  representativeDishName: string;
  itemsSummary: string;
  itemCount: number;
  lastTotal: number;
}

/**
 * Computes the user's top recurring "Usual" meals from non-cancelled past orders,
 * ranked by repeat order count first and recency second.
 */
export function computeUsualOrders(
  orders: readonly OrderView[],
  limit = 3,
): UsualOrderSummary[] {
  const valid = orders.filter((o) => o.status !== 'CANCELLED' && o.items.length > 0);
  if (valid.length === 0) return [];

  const grouped = new Map<string, UsualOrderSummary>();

  for (const order of valid) {
    const sortedItems = [...order.items].sort((a, b) => a.dish_id.localeCompare(b.dish_id));
    const signature = `${order.restaurant_id}::${sortedItems
      .map((i) => `${i.dish_id}x${i.quantity}`)
      .join(',')}`;

    const existing = grouped.get(signature);
    if (existing) {
      existing.orderCount += 1;
      if (new Date(order.created_at).getTime() > new Date(existing.lastOrderedAt).getTime()) {
        existing.latestOrderId = order.order_id;
        existing.lastOrderedAt = order.created_at;
        existing.lastTotal = order.total;
      }
      continue;
    }

    const firstItem = order.items[0]!;
    const itemsSummary = order.items.map((i) => `${i.quantity}x ${i.dish_name}`).join(', ');
    const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);

    grouped.set(signature, {
      signature,
      latestOrderId: order.order_id,
      restaurantId: order.restaurant_id,
      restaurantName: order.restaurant_name,
      orderCount: 1,
      lastOrderedAt: order.created_at,
      representativeDishId: firstItem.dish_id,
      representativeDishName: firstItem.dish_name,
      itemsSummary,
      itemCount,
      lastTotal: order.total,
    });
  }

  return [...grouped.values()]
    .sort((a, b) => {
      if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
      return new Date(b.lastOrderedAt).getTime() - new Date(a.lastOrderedAt).getTime();
    })
    .slice(0, limit);
}
