import { createHash } from 'node:crypto';

export interface PricingBreakdown {
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
}

/**
 * Transparent pricing breakdown:
 * - 5% restaurant GST
 * - ₹15 delivery fee for orders under ₹199, free delivery at ₹199+
 */
export function calculateOrderPricing(subtotal: number): PricingBreakdown {
  if (subtotal <= 0) {
    return { subtotal: 0, deliveryFee: 0, taxes: 0, total: 0 };
  }
  const deliveryFee = subtotal >= 199 ? 0 : 15;
  const taxes = Math.round(subtotal * 0.05);
  return {
    subtotal,
    deliveryFee,
    taxes,
    total: subtotal + deliveryFee + taxes,
  };
}

export function computeCartHash(
  restaurantId: string,
  items: ReadonlyArray<{ dishId: string; quantity: number; unitPrice: number }>,
): string {
  const canonical = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => `${item.dishId}:${item.quantity}:${item.unitPrice}`)
    .join('|');
  return createHash('sha256').update(`${restaurantId}#${canonical}`).digest('hex');
}
