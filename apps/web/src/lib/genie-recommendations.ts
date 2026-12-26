import type { VegType } from '@twiggy/shared';
import type { ToolInvocation } from 'ai';
import { parseDishVariant } from './dish-grouping';

export interface RecommendedDishItem {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine: string;
  restaurant_is_open: boolean;
  name: string;
  baseName: string;
  variantLabel: string;
  isExplicitVariant: boolean;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  estimated_delivery_minutes: number;
  rating: number;
  safe_for_user: boolean;
}

export interface RecommendedRestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  estimated_delivery_minutes: number;
  matching_safe_dish_count: number;
  min_safe_dish_price: number | null;
}

/**
 * Extracts real dish records returned by MCP `get_menu` tool calls on a message.
 * Preserves exact dataset dish IDs, prices, ratings, ETA, spice, and allergens.
 * Prioritizes dishes actually mentioned in Genie's reply text and hides duplicate entries.
 */
export function extractRecommendedDishes(
  invocations: ToolInvocation[] | undefined,
  assistantText: string,
  maxCards = 4,
): RecommendedDishItem[] {
  if (!invocations || invocations.length === 0) return [];

  const rawDishes: RecommendedDishItem[] = [];
  const seenDishKey = new Set<string>();

  for (const inv of invocations) {
    if (inv.toolName !== 'get_menu' || inv.state !== 'result') continue;
    const res = inv.result as {
      restaurant?: {
        id?: string;
        name?: string;
        cuisine?: string;
        is_open?: boolean;
      };
      dishes?: Array<{
        id?: string;
        restaurant_id?: string;
        name?: string;
        veg_type?: VegType;
        jain_friendly?: boolean;
        spice_level?: number;
        allergens?: string[];
        price?: number;
        prep_minutes?: number;
        estimated_delivery_minutes?: number;
        rating?: number;
        safe_for_user?: boolean;
      }>;
    } | null;

    if (!res?.restaurant?.id || !Array.isArray(res.dishes)) continue;
    const restId = res.restaurant.id;
    const restName = res.restaurant.name ?? 'Twiggy Kitchen';
    const restCuisine = res.restaurant.cuisine ?? 'Indian';
    const restOpen = res.restaurant.is_open !== false;

    for (const d of res.dishes) {
      if (!d.id || !d.name || typeof d.price !== 'number') continue;
      if (d.safe_for_user === false) continue;

      const parsed = parseDishVariant(d.name);
      const dedupeKey = `${restId}::${d.name.trim().toLowerCase()}`;
      if (seenDishKey.has(dedupeKey)) continue;
      seenDishKey.add(dedupeKey);

      rawDishes.push({
        id: d.id,
        restaurant_id: d.restaurant_id ?? restId,
        restaurant_name: restName,
        restaurant_cuisine: restCuisine,
        restaurant_is_open: restOpen,
        name: d.name,
        baseName: parsed.baseName,
        variantLabel: parsed.variantLabel,
        isExplicitVariant: parsed.isExplicitVariant,
        veg_type: d.veg_type ?? 'veg',
        jain_friendly: Boolean(d.jain_friendly),
        spice_level: typeof d.spice_level === 'number' ? d.spice_level : 2,
        allergens: Array.isArray(d.allergens) ? d.allergens : [],
        price: d.price,
        prep_minutes: typeof d.prep_minutes === 'number' ? d.prep_minutes : 15,
        estimated_delivery_minutes:
          typeof d.estimated_delivery_minutes === 'number' ? d.estimated_delivery_minutes : 30,
        rating: typeof d.rating === 'number' ? d.rating : 4.2,
        safe_for_user: true,
      });
    }
  }

  if (rawDishes.length === 0) return [];

  const lowerText = assistantText.toLowerCase();
  const mentioned: Array<{ dish: RecommendedDishItem; pos: number }> = [];
  const rest: RecommendedDishItem[] = [];

  for (const dish of rawDishes) {
    const exactPos = lowerText.indexOf(dish.name.toLowerCase());
    const basePos = lowerText.indexOf(dish.baseName.toLowerCase());
    const pos = exactPos >= 0 ? exactPos : basePos;
    if (pos >= 0) {
      mentioned.push({ dish, pos });
    } else {
      rest.push(dish);
    }
  }

  mentioned.sort((a, b) => a.pos - b.pos);

  const chosen: RecommendedDishItem[] = [];
  const seenBaseInPreview = new Set<string>();
  const ordered =
    mentioned.length > 0 ? [...mentioned.map((m) => m.dish), ...rest] : rawDishes;

  for (const dish of ordered) {
    if (chosen.length >= maxCards) break;
    const exactMention = lowerText.includes(dish.name.toLowerCase());
    const baseKey = `${dish.restaurant_id}::${dish.baseName.toLowerCase()}`;
    if (!exactMention && seenBaseInPreview.has(baseKey)) continue;
    seenBaseInPreview.add(baseKey);
    chosen.push(dish);
  }

  return chosen;
}

/**
 * Extracts real restaurants returned by `search_restaurants` when Genie hasn't called `get_menu` yet.
 */
export function extractRecommendedRestaurants(
  invocations: ToolInvocation[] | undefined,
  assistantText: string,
  maxCards = 3,
): RecommendedRestaurantItem[] {
  if (!invocations || invocations.length === 0) return [];
  const hasMenuResults = invocations.some((i) => i.toolName === 'get_menu' && i.state === 'result');
  if (hasMenuResults) return [];

  const items: RecommendedRestaurantItem[] = [];
  const seen = new Set<string>();

  for (const inv of invocations) {
    if (inv.toolName !== 'search_restaurants' || inv.state !== 'result') continue;
    const res = inv.result as { restaurants?: RecommendedRestaurantItem[] } | null;
    if (!Array.isArray(res?.restaurants)) continue;
    for (const r of res.restaurants) {
      if (!r?.id || !r?.name || seen.has(r.id)) continue;
      seen.add(r.id);
      items.push(r);
    }
  }

  if (items.length === 0) return [];
  const lowerText = assistantText.toLowerCase();
  const mentioned = items.filter((r) => lowerText.includes(r.name.toLowerCase()));
  const pool = mentioned.length > 0 ? mentioned : items;
  return pool.slice(0, maxCards);
}
