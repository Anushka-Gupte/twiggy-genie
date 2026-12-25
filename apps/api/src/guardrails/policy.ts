import {
  checkAllergenSafety,
  checkDietCompatibility,
  sanitizeUntrustedText,
  type DietType,
  type SanitizationResult,
  type UserProfile,
  type VegType,
} from '@twiggy/shared';
import { AppError } from '../middleware/error-handler.js';

const DIET_STRICTNESS: Record<DietType, number> = {
  jain: 4,
  veg: 3,
  eggetarian: 2,
  nonveg: 1,
};

/**
 * Never allows a search filter to weaken the user's profile diet restriction.
 * Returns the stricter of profileDiet and requestedDiet.
 */
export function resolveEffectiveDiet(profileDiet: DietType, requestedDiet?: DietType): DietType {
  if (!requestedDiet) return profileDiet;
  return DIET_STRICTNESS[requestedDiet] > DIET_STRICTNESS[profileDiet]
    ? requestedDiet
    : profileDiet;
}

export function evaluateDishSafety(
  profile: Pick<UserProfile, 'diet' | 'allergens'>,
  dish: { name: string; vegType: VegType; jainFriendly: boolean; allergens: readonly string[] },
  effectiveDiet: DietType = profile.diet,
): { safe: boolean; dietAllowed: boolean; allergenSafe: boolean; notes: string[] } {
  const dietResult = checkDietCompatibility(effectiveDiet, {
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    name: dish.name,
  });
  const allergenResult = checkAllergenSafety(profile.allergens, {
    allergens: dish.allergens,
    name: dish.name,
    veg_type: dish.vegType,
  });

  const notes: string[] = [];
  if (!dietResult.allowed && dietResult.reason) notes.push(dietResult.reason);
  if (!allergenResult.safe && allergenResult.reason) notes.push(allergenResult.reason);

  return {
    safe: dietResult.allowed && allergenResult.safe,
    dietAllowed: dietResult.allowed,
    allergenSafe: allergenResult.safe,
    notes,
  };
}

export function assertDishAllowedForUser(
  profile: Pick<UserProfile, 'diet' | 'allergens'>,
  dish: { id: string; name: string; vegType: VegType; jainFriendly: boolean; allergens: readonly string[] },
): void {
  const allergenResult = checkAllergenSafety(profile.allergens, {
    allergens: dish.allergens,
    name: dish.name,
    veg_type: dish.vegType,
  });
  if (!allergenResult.safe) {
    throw new AppError(
      422,
      'ALLERGEN_VIOLATION',
      allergenResult.reason ?? `Dish "${dish.name}" contains a restricted allergen.`,
      {
        dish_id: dish.id,
        matched_allergens: allergenResult.matchedAllergens,
      },
    );
  }

  const dietResult = checkDietCompatibility(profile.diet, {
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    name: dish.name,
  });
  if (!dietResult.allowed) {
    throw new AppError(
      422,
      'DIET_VIOLATION',
      dietResult.reason ?? `Dish "${dish.name}" violates user diet (${profile.diet}).`,
      {
        dish_id: dish.id,
        user_diet: profile.diet,
        dish_veg_type: dish.vegType,
        dish_jain_friendly: dish.jainFriendly,
      },
    );
  }
}

export function assertRestaurantOpen(restaurant: {
  id: string;
  name: string;
  isOpen: boolean;
  openHours: string;
}): void {
  if (!restaurant.isOpen) {
    throw new AppError(
      422,
      'RESTAURANT_CLOSED',
      `Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed (hours: ${restaurant.openHours}) and cannot accept orders.`,
      {
        restaurant_id: restaurant.id,
        open_hours: restaurant.openHours,
      },
    );
  }
}

export function sanitizeMerchantDescription(description: string): SanitizationResult {
  return sanitizeUntrustedText(description);
}
