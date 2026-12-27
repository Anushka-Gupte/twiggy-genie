export type MealPeriod = 'breakfast' | 'lunch' | 'evening' | 'dinner' | 'late_night';

export interface TimeOfDaySuggestion {
  label: string;
  prompt: string;
  cuisine?: string;
}

export interface TimeOfDayMealContext {
  period: MealPeriod;
  badge: string;
  greeting: string;
  headline: string;
  subtext: string;
  featuredCuisines: string[];
  quickChips: TimeOfDaySuggestion[];
}

export interface GroupLikeForSelection {
  baseName: string;
  restaurant_cuisine?: string;
  topRating: number;
}

/**
 * Diversifies dish groups so homepage discovery rows showcase distinct dishes
 * first instead of repeating the same dish name from multiple restaurants side-by-side.
 */
export function diversifyDishGroups<T extends Pick<GroupLikeForSelection, 'baseName'>>(
  groups: readonly T[],
  limit: number,
): T[] {
  const unique: T[] = [];
  const overflow: T[] = [];
  const seenBase = new Set<string>();

  for (const g of groups) {
    const key = g.baseName.trim().toLowerCase();
    if (!seenBase.has(key)) {
      seenBase.add(key);
      unique.push(g);
    } else {
      overflow.push(g);
    }
  }

  return [...unique, ...overflow].slice(0, limit);
}

/**
 * Selects real dish groups matching the active time-of-day featured cuisines,
 * prioritizing diverse cuisines and unique dish names, with safe fallback if
 * a strict profile (e.g. Jain) has fewer dishes in the featured cuisines.
 */
export function selectTimeOfDayDishGroups<T extends GroupLikeForSelection>(
  groups: readonly T[],
  featuredCuisines: readonly string[],
  limit = 3,
): T[] {
  const cuisineRank = new Map<string, number>();
  featuredCuisines.forEach((c, idx) => cuisineRank.set(c.toLowerCase(), idx));

  const matching: T[] = [];
  const fallback: T[] = [];

  for (const g of groups) {
    const cKey = (g.restaurant_cuisine ?? '').toLowerCase();
    if (cuisineRank.has(cKey)) {
      matching.push(g);
    } else {
      fallback.push(g);
    }
  }

  // Spread across featured cuisines (1st pick per cuisine before repeating)
  matching.sort((a, b) => {
    const rankA = cuisineRank.get((a.restaurant_cuisine ?? '').toLowerCase()) ?? 99;
    const rankB = cuisineRank.get((b.restaurant_cuisine ?? '').toLowerCase()) ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return b.topRating - a.topRating;
  });

  const chosen: T[] = [];
  const usedBase = new Set<string>();
  const usedCuisine = new Set<string>();

  // Pass 1: 1 top unique dish per featured cuisine
  for (const g of matching) {
    if (chosen.length >= limit) break;
    const baseKey = g.baseName.trim().toLowerCase();
    const cKey = (g.restaurant_cuisine ?? '').toLowerCase();
    if (usedBase.has(baseKey) || usedCuisine.has(cKey)) continue;
    usedBase.add(baseKey);
    usedCuisine.add(cKey);
    chosen.push(g);
  }

  // Pass 2: remaining unique dishes from featured cuisines, then fallback pool
  for (const g of [...matching, ...fallback]) {
    if (chosen.length >= limit) break;
    const baseKey = g.baseName.trim().toLowerCase();
    if (usedBase.has(baseKey)) continue;
    usedBase.add(baseKey);
    chosen.push(g);
  }

  return chosen;
}

/**
 * Computes contextual Indian meal recommendations from local time of day
 * (breakfast, lunch, evening chai-time, dinner, late-night) using real dataset cuisines.
 */
export function getTimeOfDayMealContext(date: Date = new Date()): TimeOfDayMealContext {
  const hour = date.getHours();
  const minutes = date.getMinutes();
  const timeFloat = hour + minutes / 60;

  if (timeFloat >= 5 && timeFloat < 11.5) {
    return {
      period: 'breakfast',
      badge: 'Morning Picks',
      greeting: 'Good morning',
      headline: 'Fresh breakfast to start your day',
      subtext: 'Crisp dosas, soft idlis, parathas, and light morning bowls.',
      featuredCuisines: ['South Indian', 'Healthy', 'North Indian'],
      quickChips: [
        {
          label: 'South Indian breakfast',
          prompt: 'Suggest a fresh South Indian breakfast like dosa, idli, or upma.',
          cuisine: 'South Indian',
        },
        {
          label: 'Light & healthy morning',
          prompt: 'Find a light, healthy breakfast option within my budget.',
          cuisine: 'Healthy',
        },
        {
          label: 'Quick breakfast under ₹200',
          prompt: 'Order a quick breakfast dish under ₹200 with fast delivery.',
        },
      ],
    };
  }

  if (timeFloat >= 11.5 && timeFloat < 15.5) {
    return {
      period: 'lunch',
      badge: 'Lunchtime Cravings',
      greeting: 'Good afternoon',
      headline: 'Satisfying lunch picks right now',
      subtext: 'Fragrant biryanis, wholesome thalis, and fast-delivering bowls.',
      featuredCuisines: ['Biryani', 'North Indian', 'Healthy', 'South Indian'],
      quickChips: [
        {
          label: 'Lunch under ₹300',
          prompt: 'Suggest a filling lunch under ₹300 that arrives quickly.',
        },
        {
          label: 'Biryani for lunch',
          prompt: 'Find the best biryani for lunch matching my diet preferences.',
          cuisine: 'Biryani',
        },
        {
          label: 'Light healthy bowl',
          prompt: 'Recommend a light, healthy lunch option for today.',
          cuisine: 'Healthy',
        },
      ],
    };
  }

  if (timeFloat >= 15.5 && timeFloat < 19) {
    return {
      period: 'evening',
      badge: 'Chai-Time Snacks',
      greeting: 'Good evening',
      headline: 'Evening street food & chai-time bites',
      subtext: 'Tangy chaat, hot vada pav, pav bhaji, and sweet treats.',
      featuredCuisines: ['Street Food', 'Desserts', 'South Indian'],
      quickChips: [
        {
          label: 'Chatpata street food',
          prompt: 'Suggest tangy evening street food like pav bhaji, chaat, or vada pav.',
          cuisine: 'Street Food',
        },
        {
          label: 'Evening snack under ₹200',
          prompt: 'Find a quick evening snack under ₹200.',
        },
        {
          label: 'Something sweet',
          prompt: 'Recommend a delicious Indian dessert for evening cravings.',
          cuisine: 'Desserts',
        },
      ],
    };
  }

  if (timeFloat >= 19 && timeFloat < 22.5) {
    return {
      period: 'dinner',
      badge: 'Dinner Specials',
      greeting: 'Good evening',
      headline: 'Delicious dinner picks for tonight',
      subtext: 'Rich curries, dum biryanis, wok-tossed Chinese, and coastal favourites.',
      featuredCuisines: ['North Indian', 'Biryani', 'Chinese', 'Seafood'],
      quickChips: [
        {
          label: 'Comforting dinner',
          prompt: 'Recommend a comforting dinner within my budget.',
          cuisine: 'North Indian',
        },
        {
          label: 'Spicy Chinese dinner',
          prompt: 'Suggest spicy Chinese dinner options safe for my profile.',
          cuisine: 'Chinese',
        },
        {
          label: 'Dinner under ₹350',
          prompt: 'Find a hearty dinner dish under ₹350.',
        },
      ],
    };
  }

  return {
    period: 'late_night',
    badge: 'Late-Night Cravings',
    greeting: 'Still hungry?',
    headline: 'Late-night comfort bites',
    subtext: 'Fast-arriving rolls, noodles, biryani, and midnight desserts.',
    featuredCuisines: ['Biryani', 'Chinese', 'Street Food', 'Desserts'],
    quickChips: [
      {
        label: 'Fast late-night bite',
        prompt: 'Find the fastest-delivering comfort food open right now.',
      },
      {
        label: 'Midnight dessert',
        prompt: 'Suggest a dessert open right now that matches my preferences.',
        cuisine: 'Desserts',
      },
      {
        label: 'Spicy noodles or rice',
        prompt: 'Suggest spicy Chinese noodles or fried rice open right now.',
        cuisine: 'Chinese',
      },
    ],
  };
}
