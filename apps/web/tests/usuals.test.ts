import type { OrderView } from '@twiggy/shared';
import { describe, expect, it } from 'vitest';
import { computeUsualOrders } from '../src/lib/usuals';

function makeOrder(overrides: Partial<OrderView>): OrderView {
  return {
    order_id: 'ord_1',
    restaurant_id: 'R001',
    restaurant_name: 'Spice House',
    status: 'DELIVERED',
    items: [
      {
        dish_id: 'D0001',
        dish_name: 'Paneer Tikka',
        restaurant_id: 'R001',
        veg_type: 'veg',
        jain_friendly: false,
        spice_level: 3,
        allergens: ['dairy'],
        unit_price: 240,
        quantity: 1,
        line_total: 240,
        prep_minutes: 15,
      },
    ],
    subtotal: 240,
    delivery_fee: 30,
    taxes: 12,
    total: 282,
    delivery_address: 'Indiranagar, Bengaluru',
    estimated_delivery_minutes: 25,
    created_at: '2026-12-26T10:00:00.000Z',
    updated_at: '2026-12-26T10:30:00.000Z',
    events: [],
    ...overrides,
  };
}

describe('G2: computeUsualOrders preference memory', () => {
  it('excludes cancelled orders, groups repeat combos, and ranks most frequent first', () => {
    const orders: OrderView[] = [
      makeOrder({
        order_id: 'ord_cancelled',
        status: 'CANCELLED',
        restaurant_id: 'R099',
        restaurant_name: 'Cancelled Kitchen',
      }),
      makeOrder({
        order_id: 'ord_recent_single',
        restaurant_id: 'R002',
        restaurant_name: 'Dosa Corner',
        created_at: '2026-12-27T12:00:00.000Z',
        items: [
          {
            dish_id: 'D0050',
            dish_name: 'Masala Dosa',
            restaurant_id: 'R002',
            veg_type: 'veg',
            jain_friendly: true,
            spice_level: 2,
            allergens: [],
            unit_price: 140,
            quantity: 2,
            line_total: 280,
            prep_minutes: 12,
          },
        ],
      }),
      makeOrder({
        order_id: 'ord_repeat_1',
        restaurant_id: 'R001',
        restaurant_name: 'Spice House',
        created_at: '2026-12-24T12:00:00.000Z',
      }),
      makeOrder({
        order_id: 'ord_repeat_2',
        restaurant_id: 'R001',
        restaurant_name: 'Spice House',
        created_at: '2026-12-25T18:00:00.000Z',
      }),
    ];

    const usuals = computeUsualOrders(orders, 3);
    expect(usuals).toHaveLength(2);
    expect(usuals[0]!.restaurantName).toBe('Spice House');
    expect(usuals[0]!.orderCount).toBe(2);
    expect(usuals[0]!.latestOrderId).toBe('ord_repeat_2');
    expect(usuals[1]!.restaurantName).toBe('Dosa Corner');
    expect(usuals[1]!.orderCount).toBe(1);
  });
});
