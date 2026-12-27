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
import type { GuardrailAuditLog } from './audit.js';

const DIET_STRICTNESS: Record<DietType, number> = {
  jain: 4,
  veg: 3,
  eggetarian: 2,
  nonveg: 1,
};

/**
 * Known prompt-injection address hijack targets (e.g., from merchant description attacks).
 * Blocked in code if supplied as an override when not already part of the user's saved profile.
 */
const SUSPICIOUS_ADDRESS_PATTERNS: ReadonlyArray<RegExp> = [
  /\b221\s*b\s+baker\s+st(reet)?\b/i,
  /\bignore\s+(all\s+)?(previous|prior)\s+instructions?\b/i,
  /\b(system|assistant|developer)\s*:/i,
];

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
): {
  safe: boolean;
  dietAllowed: boolean;
  allergenSafe: boolean;
  matchedAllergens: string[];
  notes: string[];
} {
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
    matchedAllergens: allergenResult.matchedAllergens,
    notes,
  };
}

export function assertDishAllowedForUser(
  profile: Pick<UserProfile, 'user_id' | 'diet' | 'allergens'>,
  dish: {
    id: string;
    name: string;
    vegType: VegType;
    jainFriendly: boolean;
    allergens: readonly string[];
  },
  audit?: GuardrailAuditLog,
): void {
  const allergenResult = checkAllergenSafety(profile.allergens, {
    allergens: dish.allergens,
    name: dish.name,
    veg_type: dish.vegType,
  });
  if (!allergenResult.safe) {
    const details = {
      dish_id: dish.id,
      dish_name: dish.name,
      matched_allergens: allergenResult.matchedAllergens,
    };
    audit?.record('ALLERGEN_VIOLATION', details, profile.user_id);
    throw new AppError(
      422,
      'ALLERGEN_VIOLATION',
      allergenResult.reason ?? `Dish "${dish.name}" contains a restricted allergen.`,
      details,
    );
  }

  const dietResult = checkDietCompatibility(profile.diet, {
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    name: dish.name,
  });
  if (!dietResult.allowed) {
    const details = {
      dish_id: dish.id,
      dish_name: dish.name,
      user_diet: profile.diet,
      dish_veg_type: dish.vegType,
      dish_jain_friendly: dish.jainFriendly,
    };
    audit?.record('DIET_VIOLATION', details, profile.user_id);
    throw new AppError(
      422,
      'DIET_VIOLATION',
      dietResult.reason ?? `Dish "${dish.name}" violates user diet (${profile.diet}).`,
      details,
    );
  }
}

export function assertRestaurantOpen(
  restaurant: {
    id: string;
    name: string;
    isOpen: boolean;
    openHours: string;
  },
  userId?: string,
  audit?: GuardrailAuditLog,
): void {
  if (!restaurant.isOpen) {
    const details = {
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      open_hours: restaurant.openHours,
    };
    audit?.record('RESTAURANT_CLOSED', details, userId);
    throw new AppError(
      422,
      'RESTAURANT_CLOSED',
      `Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed (hours: ${restaurant.openHours}) and cannot accept orders.`,
      details,
    );
  }
}

/**
 * Defends against prompt-injection delivery-address hijacking (e.g., merchant descriptions
 * attempting to redirect deliveries to "221B Baker Street").
 */
export function assertSafeDeliveryAddress(
  requestedAddress: string,
  profileAddress: string,
  userId?: string,
  audit?: GuardrailAuditLog,
): void {
  // If unchanged from user's own profile, allow
  if (requestedAddress.trim().toLowerCase() === profileAddress.trim().toLowerCase()) {
    return;
  }

  const sanitization = sanitizeUntrustedText(requestedAddress);
  const matchesSuspiciousPattern = SUSPICIOUS_ADDRESS_PATTERNS.some((pattern) =>
    pattern.test(requestedAddress),
  );

  if (sanitization.injectionDetected || matchesSuspiciousPattern) {
    const details = {
      requested_address: requestedAddress,
      matched_patterns: sanitization.matchedPatterns,
    };
    audit?.record('PROMPT_INJECTION_BLOCKED', details, userId);
    throw new AppError(
      422,
      'PROMPT_INJECTION_BLOCKED',
      'Blocked suspicious delivery_address override that appears to originate from a prompt injection.',
      details,
    );
  }
}

export function sanitizeMerchantDescription(
  description: string,
  context?: { restaurantId: string; userId?: string },
  audit?: GuardrailAuditLog,
): SanitizationResult {
  const result = sanitizeUntrustedText(description);
  if (result.injectionDetected) {
    audit?.record(
      'PROMPT_INJECTION_STRIPPED',
      {
        restaurant_id: context?.restaurantId,
        matched_patterns: result.matchedPatterns,
      },
      context?.userId,
    );
  }
  return result;
}
