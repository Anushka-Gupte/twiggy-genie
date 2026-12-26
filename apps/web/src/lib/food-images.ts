/**
 * Centralized, deterministic ID-keyed image mapping service for Twiggy Genie.
 *
 * Architecture:
 * - Uses ONLY the user's uploaded dish images from `data/images/` (synced into
 *   `apps/web/public/food/dishes/` by `apps/web/scripts/generate-image-maps.mjs`).
 * - Keeps mappings decoupled from the raw dataset (`data/twiggy_genie_v1/`).
 * - Guarantees that every variant inside a dish group (e.g., Idli Sambar Regular /
 *   Special / Large / Combo) resolves to the exact same dish image.
 * - Uses stable restaurant IDs (`R001`–`R120`) and dish IDs (`D0001`–`D3000`) as keys.
 */

import imageMaps from './image-maps.generated.json';

export const DEFAULT_FOOD_FALLBACK = '/food/dishes/veg-thali-coastal.jpg';

export const CUISINE_IMAGE_MAP: Readonly<Record<string, string>> = imageMaps.cuisineImages;
export const RESTAURANT_IMAGE_BY_ID: Readonly<Record<string, string>> = imageMaps.restaurants;
export const DISH_IMAGE_BY_ID: Readonly<Record<string, string>> = imageMaps.dishes;
export const BASE_DISH_IMAGE_MAP: Readonly<Record<string, string>> = imageMaps.baseDishImages;

export function normalizeBaseDishName(dishName: string): string {
  return dishName
    .replace(
      /\s*(?:\((Regular|Special|Large|Combo|Mini|Half|Full|Small|Medium|Family Pack|Deluxe|Classic|Jumbo)\)|\b(Regular|Special|Large|Combo|Mini|Half|Full|Family Pack|Deluxe|Jumbo))$/i,
      '',
    )
    .trim();
}

export function getCuisineImage(cuisine: string): string {
  return CUISINE_IMAGE_MAP[cuisine] ?? DEFAULT_FOOD_FALLBACK;
}

export function getRestaurantImage(restaurantId: string, cuisine?: string): string {
  const exact = RESTAURANT_IMAGE_BY_ID[restaurantId];
  if (exact) return exact;
  return cuisine ? getCuisineImage(cuisine) : DEFAULT_FOOD_FALLBACK;
}

export function getDishImage(dishId: string, dishName?: string, cuisine?: string): string {
  // 1. Primary: deterministic stable dish ID lookup
  const exactById = DISH_IMAGE_BY_ID[dishId];
  if (exactById) return exactById;

  // 2. Secondary: exact normalized base dish name lookup (ensures identical image across a dish group)
  if (dishName) {
    const base = normalizeBaseDishName(dishName);
    const exactByName = BASE_DISH_IMAGE_MAP[base];
    if (exactByName) return exactByName;

    const lower = base.toLowerCase();
    for (const [knownBase, img] of Object.entries(BASE_DISH_IMAGE_MAP)) {
      if (lower.includes(knownBase.toLowerCase())) {
        return img;
      }
    }
  }

  // 3. Deliberate category-level fallback (never random)
  return cuisine ? getCuisineImage(cuisine) : DEFAULT_FOOD_FALLBACK;
}
