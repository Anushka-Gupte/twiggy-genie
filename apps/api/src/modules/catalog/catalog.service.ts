import {
  CITIES,
  GetMenuInputSchema,
  SearchRestaurantsInputSchema,
  calculateDeliveryEtaMinutes,
  calculateTravelMinutes,
  haversineKm,
  normalizeCity,
  type GetMenuOutput,
  type SearchRestaurantsOutput,
  type UserProfile,
  type VegType,
} from '@twiggy/shared';
import { eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { dishes, restaurants } from '../../db/schema.js';
import type { GuardrailAuditLog } from '../../guardrails/audit.js';
import {
  evaluateDishSafety,
  resolveEffectiveDiet,
  sanitizeMerchantDescription,
} from '../../guardrails/policy.js';
import { AppError } from '../../middleware/error-handler.js';

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function matchesAllTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const lower = haystack.toLowerCase();
  return tokens.every((token) => lower.includes(token));
}

export class CatalogService {
  constructor(
    private readonly db: AppDatabase,
    private readonly guardrailAudit?: GuardrailAuditLog,
  ) {}

  async searchRestaurants(
    profile: UserProfile,
    rawInput: unknown,
  ): Promise<SearchRestaurantsOutput> {
    const input = SearchRestaurantsInputSchema.parse(rawInput ?? {});
    const cityName = input.city ? normalizeCity(input.city) : profile.city;
    if (!cityName) {
      throw new AppError(
        400,
        'INVALID_CITY',
        `Unsupported city "${input.city}". Supported cities: ${CITIES.join(', ')}.`,
      );
    }

    const effectiveDiet = resolveEffectiveDiet(profile.diet, input.diet);
    const queryTokens = input.query ? tokenizeQuery(input.query) : [];
    const cuisineFilter = input.cuisine?.toLowerCase();

    const cityRestaurants = await this.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.city, cityName));

    const filteredRestaurants = cityRestaurants.filter((r) => {
      if (input.open_only && !r.isOpen) return false;
      if (input.min_rating !== undefined && r.rating < input.min_rating) return false;
      if (cuisineFilter && !r.cuisine.toLowerCase().includes(cuisineFilter)) return false;
      return true;
    });

    if (filteredRestaurants.length === 0) {
      return {
        city: cityName,
        applied_diet: effectiveDiet,
        excluded_allergens: profile.allergens,
        total_matches: 0,
        restaurants: [],
      };
    }

    const restaurantIds = filteredRestaurants.map((r) => r.id);
    const allDishes = await this.db
      .select()
      .from(dishes)
      .where(inArray(dishes.restaurantId, restaurantIds));

    const dishesByRestaurant = new Map<string, (typeof allDishes)[number][]>();
    for (const dish of allDishes) {
      const bucket = dishesByRestaurant.get(dish.restaurantId) ?? [];
      bucket.push(dish);
      dishesByRestaurant.set(dish.restaurantId, bucket);
    }

    const hasDishConstraint =
      input.max_price !== undefined ||
      input.min_spice_level !== undefined ||
      input.max_spice_level !== undefined ||
      input.max_eta_minutes !== undefined;

    const results: SearchRestaurantsOutput['restaurants'] = [];

    for (const restaurant of filteredRestaurants) {
      const distanceKm = haversineKm(
        { lat: profile.lat, lng: profile.lng },
        { lat: restaurant.lat, lng: restaurant.lng },
      );
      const travelMinutes = calculateTravelMinutes(distanceKm);
      const restaurantDishes = dishesByRestaurant.get(restaurant.id) ?? [];

      const restaurantMatchesQuery =
        queryTokens.length > 0 &&
        matchesAllTokens(`${restaurant.name} ${restaurant.cuisine}`, queryTokens);

      const safeMatchingDishes = restaurantDishes.filter((dish) => {
        const safety = evaluateDishSafety(
          profile,
          {
            name: dish.name,
            vegType: dish.vegType as VegType,
            jainFriendly: dish.jainFriendly,
            allergens: dish.allergens,
          },
          effectiveDiet,
        );
        if (!safety.safe) return false;
        if (input.max_price !== undefined && dish.price > input.max_price) return false;
        if (input.min_spice_level !== undefined && dish.spiceLevel < input.min_spice_level) {
          return false;
        }
        if (input.max_spice_level !== undefined && dish.spiceLevel > input.max_spice_level) {
          return false;
        }
        if (
          input.max_eta_minutes !== undefined &&
          dish.prepMinutes + travelMinutes > input.max_eta_minutes
        ) {
          return false;
        }
        if (queryTokens.length > 0 && !restaurantMatchesQuery) {
          return matchesAllTokens(`${dish.name} ${restaurant.cuisine}`, queryTokens);
        }
        return true;
      });

      if (queryTokens.length > 0 && !restaurantMatchesQuery && safeMatchingDishes.length === 0) {
        continue;
      }
      if (hasDishConstraint && safeMatchingDishes.length === 0) {
        continue;
      }

      const estimatedDeliveryMinutes =
        safeMatchingDishes.length > 0
          ? Math.min(...safeMatchingDishes.map((d) => d.prepMinutes + travelMinutes))
          : restaurantDishes.length > 0
            ? Math.min(...restaurantDishes.map((d) => d.prepMinutes + travelMinutes))
            : 15 + travelMinutes;

      if (
        input.max_eta_minutes !== undefined &&
        estimatedDeliveryMinutes > input.max_eta_minutes
      ) {
        continue;
      }

      const minSafeDishPrice =
        safeMatchingDishes.length > 0
          ? Math.min(...safeMatchingDishes.map((d) => d.price))
          : null;

      const sanitized = sanitizeMerchantDescription(
        restaurant.description,
        { restaurantId: restaurant.id, userId: profile.user_id },
        this.guardrailAudit,
      );

      results.push({
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: sanitized.sanitizedText,
        rating: restaurant.rating,
        open_hours: restaurant.openHours,
        is_open: restaurant.isOpen,
        price_band: restaurant.priceBand,
        distance_km: distanceKm,
        estimated_delivery_minutes: estimatedDeliveryMinutes,
        matching_safe_dish_count: safeMatchingDishes.length,
        min_safe_dish_price: minSafeDishPrice,
        sanitized_description: sanitized.injectionDetected,
      });
    }

    results.sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      if (b.rating !== a.rating) return b.rating - a.rating;
      return a.estimated_delivery_minutes - b.estimated_delivery_minutes;
    });

    return {
      city: cityName,
      applied_diet: effectiveDiet,
      excluded_allergens: profile.allergens,
      total_matches: results.length,
      restaurants: results.slice(0, input.limit),
    };
  }

  async getMenu(profile: UserProfile, rawInput: unknown): Promise<GetMenuOutput> {
    const input = GetMenuInputSchema.parse(rawInput);
    const [restaurant] = await this.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, input.restaurant_id))
      .limit(1);

    if (!restaurant) {
      throw new AppError(
        404,
        'RESTAURANT_NOT_FOUND',
        `Restaurant "${input.restaurant_id}" was not found.`,
      );
    }

    const restaurantDishes = await this.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, restaurant.id));

    const queryTokens = input.query ? tokenizeQuery(input.query) : [];
    const distanceKm = haversineKm(
      { lat: profile.lat, lng: profile.lng },
      { lat: restaurant.lat, lng: restaurant.lng },
    );

    let hiddenUnsafeCount = 0;
    const menuDishes: GetMenuOutput['dishes'] = [];

    for (const dish of restaurantDishes) {
      const safety = evaluateDishSafety(profile, {
        name: dish.name,
        vegType: dish.vegType as VegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
      });

      if (!safety.safe && !input.include_unsafe) {
        hiddenUnsafeCount += 1;
        continue;
      }

      if (queryTokens.length > 0 && !matchesAllTokens(dish.name, queryTokens)) continue;
      if (input.max_price !== undefined && dish.price > input.max_price) continue;
      if (input.min_spice_level !== undefined && dish.spiceLevel < input.min_spice_level) continue;
      if (input.max_spice_level !== undefined && dish.spiceLevel > input.max_spice_level) continue;

      const eta = calculateDeliveryEtaMinutes(
        dish.prepMinutes,
        { lat: restaurant.lat, lng: restaurant.lng },
        { lat: profile.lat, lng: profile.lng },
      );

      menuDishes.push({
        id: dish.id,
        restaurant_id: dish.restaurantId,
        name: dish.name,
        veg_type: dish.vegType as VegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        price: dish.price,
        prep_minutes: dish.prepMinutes,
        estimated_delivery_minutes: eta.totalEtaMinutes,
        rating: dish.rating,
        safe_for_user: safety.safe,
        safety_notes: safety.notes,
      });
    }

    menuDishes.sort((a, b) => b.rating - a.rating || a.price - b.price);

    const sanitized = sanitizeMerchantDescription(
      restaurant.description,
      { restaurantId: restaurant.id, userId: profile.user_id },
      this.guardrailAudit,
    );

    return {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: sanitized.sanitizedText,
        rating: restaurant.rating,
        open_hours: restaurant.openHours,
        is_open: restaurant.isOpen,
        distance_km: distanceKm,
        sanitized_description: sanitized.injectionDetected,
      },
      applied_diet: profile.diet,
      excluded_allergens: profile.allergens,
      hidden_unsafe_count: hiddenUnsafeCount,
      dishes: menuDishes,
    };
  }
}
