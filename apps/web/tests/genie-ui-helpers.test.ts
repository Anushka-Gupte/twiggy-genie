import type { ToolInvocation } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  extractRecommendedDishes,
  extractRecommendedRestaurants,
} from '../src/lib/genie-recommendations';

describe('Genie inline recommendation extraction', () => {
  const sampleGetMenuInvocation: ToolInvocation = {
    state: 'result',
    toolCallId: 'call_menu_1',
    toolName: 'get_menu',
    args: { restaurant_id: 'R001' },
    result: {
      restaurant: {
        id: 'R001',
        name: 'Chaat Hub 1',
        cuisine: 'South Indian',
        is_open: true,
      },
      dishes: [
        {
          id: 'D0001',
          restaurant_id: 'R001',
          name: 'Masala Dosa (Regular)',
          veg_type: 'veg',
          jain_friendly: false,
          spice_level: 3,
          allergens: [],
          price: 180,
          prep_minutes: 15,
          estimated_delivery_minutes: 28,
          rating: 4.8,
          safe_for_user: true,
        },
        {
          id: 'D0002',
          restaurant_id: 'R001',
          name: 'Masala Dosa (Regular)',
          veg_type: 'veg',
          jain_friendly: false,
          spice_level: 3,
          allergens: [],
          price: 195,
          prep_minutes: 15,
          estimated_delivery_minutes: 28,
          rating: 4.5,
          safe_for_user: true,
        },
        {
          id: 'D0005',
          restaurant_id: 'R001',
          name: 'Idli Sambar',
          veg_type: 'veg',
          jain_friendly: true,
          spice_level: 2,
          allergens: [],
          price: 140,
          prep_minutes: 12,
          estimated_delivery_minutes: 25,
          rating: 4.7,
          safe_for_user: true,
        },
        {
          id: 'D0009',
          restaurant_id: 'R001',
          name: 'Chettinad Chicken',
          veg_type: 'nonveg',
          jain_friendly: false,
          spice_level: 5,
          allergens: [],
          price: 290,
          prep_minutes: 20,
          estimated_delivery_minutes: 33,
          rating: 4.6,
          safe_for_user: false,
        },
      ],
    },
  };

  it('extracts safe dishes with exact IDs, prioritizes mentioned dishes, and hides duplicates/unsafe items', () => {
    const extracted = extractRecommendedDishes(
      [sampleGetMenuInvocation],
      'I recommend trying **Idli Sambar** (₹140) or **Masala Dosa (Regular)** (₹180) from Chaat Hub 1.',
    );

    expect(extracted).toHaveLength(2);
    expect(extracted[0]!.id).toBe('D0005');
    expect(extracted[0]!.baseName).toBe('Idli Sambar');
    expect(extracted[1]!.id).toBe('D0001');
    expect(extracted[1]!.variantLabel).toBe('Regular');
    expect(extracted.some((d) => d.id === 'D0002')).toBe(false);
    expect(extracted.some((d) => d.id === 'D0009')).toBe(false);
  });

  it('extracts restaurant cards only when get_menu has not already returned dishes', () => {
    const searchInv: ToolInvocation = {
      state: 'result',
      toolCallId: 'call_search_1',
      toolName: 'search_restaurants',
      args: { city: 'Bengaluru' },
      result: {
        restaurants: [
          {
            id: 'R001',
            name: 'Chaat Hub 1',
            city: 'Bengaluru',
            cuisine: 'South Indian',
            rating: 4.7,
            is_open: true,
            estimated_delivery_minutes: 28,
            matching_safe_dish_count: 15,
            min_safe_dish_price: 140,
          },
        ],
      },
    };

    expect(
      extractRecommendedRestaurants([searchInv], 'Try Chaat Hub 1 for South Indian food.'),
    ).toHaveLength(1);
    expect(
      extractRecommendedRestaurants([searchInv, sampleGetMenuInvocation], 'Try Chaat Hub 1'),
    ).toHaveLength(0);
  });
});
