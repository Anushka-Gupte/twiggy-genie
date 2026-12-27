import { describe, expect, it } from 'vitest';
import {
  diversifyDishGroups,
  getTimeOfDayMealContext,
  selectTimeOfDayDishGroups,
} from '../src/lib/time-of-day';

describe('Phase 7: Time-of-day meal context', () => {
  it('selects breakfast, lunch, evening, dinner, and late_night slots accurately', () => {
    expect(getTimeOfDayMealContext(new Date(2026, 0, 1, 8, 30)).period).toBe('breakfast');
    expect(getTimeOfDayMealContext(new Date(2026, 0, 1, 13, 0)).period).toBe('lunch');
    expect(getTimeOfDayMealContext(new Date(2026, 0, 1, 17, 15)).period).toBe('evening');
    expect(getTimeOfDayMealContext(new Date(2026, 0, 1, 20, 30)).period).toBe('dinner');
    expect(getTimeOfDayMealContext(new Date(2026, 0, 1, 23, 30)).period).toBe('late_night');
    expect(getTimeOfDayMealContext(new Date(2026, 0, 1, 2, 0)).period).toBe('late_night');
  });

  it('provides actionable quick chips for every meal period', () => {
    for (const hour of [8, 13, 17, 20, 23]) {
      const ctx = getTimeOfDayMealContext(new Date(2026, 0, 1, hour, 0));
      expect(ctx.quickChips.length).toBeGreaterThanOrEqual(3);
      expect(ctx.featuredCuisines.length).toBeGreaterThan(0);
    }
  });

  it('selects diverse dish cards prioritizing featured cuisines and unique dish names', () => {
    const sample = [
      { baseName: 'Crab Masala', restaurant_cuisine: 'Seafood', topRating: 4.9 },
      { baseName: 'Crab Masala', restaurant_cuisine: 'Seafood', topRating: 4.8 },
      { baseName: 'Veg Dum Biryani', restaurant_cuisine: 'Biryani', topRating: 4.7 },
      { baseName: 'Dal Makhani', restaurant_cuisine: 'North Indian', topRating: 4.6 },
      { baseName: 'Quinoa Salad', restaurant_cuisine: 'Healthy', topRating: 4.5 },
    ];

    const lunchPicks = selectTimeOfDayDishGroups(sample, ['Biryani', 'North Indian', 'Healthy'], 3);
    expect(lunchPicks.map((d) => d.baseName)).toEqual([
      'Veg Dum Biryani',
      'Dal Makhani',
      'Quinoa Salad',
    ]);

    const diversified = diversifyDishGroups(sample, 4);
    expect(diversified.filter((d) => d.baseName === 'Crab Masala')).toHaveLength(1);
  });
});
