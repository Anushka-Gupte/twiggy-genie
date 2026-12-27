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

export interface CuisineSummary {
  cuisine: string;
  restaurant_count: number;
  open_restaurant_count: number;
  safe_dish_count: number;
}

export interface DiscoverDishItem {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  restaurant_cuisine: string;
  restaurant_is_open: boolean;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  estimated_delivery_minutes: number;
  rating: number;
}

export interface DiscoverDishesInput {
  city?: string;
  cuisine?: string;
  query?: string;
  max_price?: number;
  min_rating?: number;
  min_spice_level?: number;
  max_spice_level?: number;
  jain_only?: boolean;
  within_budget?: boolean;
  open_only?: boolean;
  limit?: number;
}

type RestaurantRow = typeof restaurants.$inferSelect;
type DishRow = typeof dishes.$inferSelect;

interface CatalogSnapshot {
  allRestaurants: RestaurantRow[];
  restaurantsById: Map<string, RestaurantRow>;
  restaurantsByCity: Map<string, RestaurantRow[]>;
  allDishes: DishRow[];
  dishesByRestaurantId: Map<string, DishRow[]>;
  expiresAt: number;
}

const DEFAULT_CATALOG_CACHE_TTL_MS =
  process.env.VITEST === 'true' || process.env.NODE_ENV === 'test' ? 0 : 30_000;

export class CatalogService {
  private readonly cacheTtlMs: number;
  private snapshot: CatalogSnapshot | null = null;
  private inflightSnapshot: Promise<CatalogSnapshot> | null = null;

  constructor(
    private readonly db: AppDatabase,
    private readonly guardrailAudit?: GuardrailAuditLog,
    cacheTtlMs: number = DEFAULT_CATALOG_CACHE_TTL_MS,
  ) {
    this.cacheTtlMs = cacheTtlMs;
  }

  /**
   * Clears the in-memory catalog cache (useful after re-seeding or restaurant open-status updates).
   */
  invalidateCatalogCache(): void {
    this.snapshot = null;
    this.inflightSnapshot = null;
  }

  /**
   * Loads all 120 restaurants and 3,000 dishes once per short TTL window and indexes them
   * in memory so search, menu, cuisine, and dish discovery take <1ms without remote DB scans.
   * Concurrent requests during a cold fill share a single in-flight promise.
   */
  private async getCatalogSnapshot(): Promise<CatalogSnapshot> {
    const now = Date.now();
    if (this.cacheTtlMs > 0 && this.snapshot && this.snapshot.expiresAt > now) {
      return this.snapshot;
    }

    if (this.inflightSnapshot) {
      return this.inflightSnapshot;
    }

    const loadPromise = (async () => {
      const [allRestaurants, allDishes] = await Promise.all([
        this.db.select().from(restaurants),
        this.db.select().from(dishes),
      ]);

      const restaurantsById = new Map<string, RestaurantRow>();
      const restaurantsByCity = new Map<string, RestaurantRow[]>();
      for (const r of allRestaurants) {
        restaurantsById.set(r.id, r);
        const cityList = restaurantsByCity.get(r.city) ?? [];
        cityList.push(r);
        restaurantsByCity.set(r.city, cityList);
      }

      const dishesByRestaurantId = new Map<string, DishRow[]>();
      for (const d of allDishes) {
        const restDishes = dishesByRestaurantId.get(d.restaurantId) ?? [];
        restDishes.push(d);
        dishesByRestaurantId.set(d.restaurantId, restDishes);
      }

      const built: CatalogSnapshot = {
        allRestaurants,
        restaurantsById,
        restaurantsByCity,
        allDishes,
        dishesByRestaurantId,
        expiresAt: Date.now() + this.cacheTtlMs,
      };

      if (this.cacheTtlMs > 0) {
        this.snapshot = built;
      }
      return built;
    })();

    this.inflightSnapshot = loadPromise;
    try {
      return await loadPromise;
    } finally {
      if (this.inflightSnapshot === loadPromise) {
        this.inflightSnapshot = null;
      }
    }
  }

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

    const catalog = await this.getCatalogSnapshot();
    const cityRestaurants = catalog.restaurantsByCity.get(cityName) ?? [];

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

    const dishesByRestaurant = catalog.dishesByRestaurantId;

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

      // Never return restaurants that have zero safe/compatible dishes for the user's diet,
      // allergens, or active filters (e.g., hiding non-Jain kitchens for Jain profiles).
      if (safeMatchingDishes.length === 0) {
        continue;
      }

      const estimatedDeliveryMinutes = Math.min(
        ...safeMatchingDishes.map((d) => d.prepMinutes + travelMinutes),
      );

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
    const catalog = await this.getCatalogSnapshot();
    const restaurant = catalog.restaurantsById.get(input.restaurant_id);

    if (!restaurant) {
      throw new AppError(
        404,
        'RESTAURANT_NOT_FOUND',
        `Restaurant "${input.restaurant_id}" was not found.`,
      );
    }

    const restaurantDishes = catalog.dishesByRestaurantId.get(restaurant.id) ?? [];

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

  /**
   * Computes cuisine categories dynamically from the seeded restaurants & dishes tables
   * (never hardcoded counts), filtered optionally by city and respecting user diet/allergens.
   */
  async getCuisineSummaries(
    profile: UserProfile,
    cityInput?: string,
  ): Promise<{ city: string | 'All'; cuisines: CuisineSummary[] }> {
    const resolvedCity =
      cityInput && cityInput.toLowerCase() !== 'all' ? normalizeCity(cityInput) : null;

    if (cityInput && cityInput.toLowerCase() !== 'all' && !resolvedCity) {
      throw new AppError(
        400,
        'INVALID_CITY',
        `Unsupported city "${cityInput}". Supported cities: ${CITIES.join(', ')}.`,
      );
    }

    const catalog = await this.getCatalogSnapshot();
    const restRows = resolvedCity
      ? (catalog.restaurantsByCity.get(resolvedCity) ?? [])
      : catalog.allRestaurants;

    const safeCountByRestaurant = new Map<string, number>();
    for (const r of restRows) {
      const restDishes = catalog.dishesByRestaurantId.get(r.id) ?? [];
      let safeCount = 0;
      for (const d of restDishes) {
        const safety = evaluateDishSafety(profile, {
          name: d.name,
          vegType: d.vegType as VegType,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens,
        });
        if (safety.safe) safeCount += 1;
      }
      if (safeCount > 0) {
        safeCountByRestaurant.set(r.id, safeCount);
      }
    }

    const map = new Map<string, CuisineSummary>();

    for (const r of restRows) {
      const safeDishCount = safeCountByRestaurant.get(r.id) ?? 0;
      if (safeDishCount === 0) continue;

      const entry = map.get(r.cuisine) ?? {
        cuisine: r.cuisine,
        restaurant_count: 0,
        open_restaurant_count: 0,
        safe_dish_count: 0,
      };
      entry.restaurant_count += 1;
      if (r.isOpen) entry.open_restaurant_count += 1;
      entry.safe_dish_count += safeDishCount;
      map.set(r.cuisine, entry);
    }

    const cuisines = [...map.values()].sort(
      (a, b) => b.restaurant_count - a.restaurant_count || a.cuisine.localeCompare(b.cuisine),
    );

    return {
      city: resolvedCity ?? 'All',
      cuisines,
    };
  }

  /**
   * Returns safe dishes from the real dataset joined with restaurants.
   * Strictly enforces the authenticated user's diet and allergen guardrails in code —
   * never returns a dish violating diet or allergen restrictions.
   */
  async discoverDishes(
    profile: UserProfile,
    input: DiscoverDishesInput = {},
  ): Promise<{
    city: string;
    applied_diet: UserProfile['diet'];
    excluded_allergens: string[];
    total_matches: number;
    dishes: DiscoverDishItem[];
  }> {
    const cityName = input.city ? normalizeCity(input.city) : profile.city;
    if (!cityName) {
      throw new AppError(
        400,
        'INVALID_CITY',
        `Unsupported city "${input.city}". Supported cities: ${CITIES.join(', ')}.`,
      );
    }

    const openOnly = input.open_only ?? true;
    const limit = Math.min(Math.max(input.limit ?? 18, 1), 60);
    const cuisineFilter = input.cuisine?.toLowerCase();
    const queryTokens = input.query ? tokenizeQuery(input.query) : [];
    const maxPrice = input.within_budget
      ? Math.min(input.max_price ?? profile.budget, profile.budget)
      : input.max_price;

    const catalog = await this.getCatalogSnapshot();
    const cityRestaurants = catalog.restaurantsByCity.get(cityName) ?? [];

    const eligibleRestaurants = cityRestaurants.filter((r) => {
      if (openOnly && !r.isOpen) return false;
      if (cuisineFilter && !r.cuisine.toLowerCase().includes(cuisineFilter)) return false;
      return true;
    });

    if (eligibleRestaurants.length === 0) {
      return {
        city: cityName,
        applied_diet: profile.diet,
        excluded_allergens: profile.allergens,
        total_matches: 0,
        dishes: [],
      };
    }

    const restById = new Map(eligibleRestaurants.map((r) => [r.id, r]));
    const allDishes: DishRow[] = [];
    for (const r of eligibleRestaurants) {
      const restDishes = catalog.dishesByRestaurantId.get(r.id);
      if (restDishes) allDishes.push(...restDishes);
    }

    const results: DiscoverDishItem[] = [];

    for (const dish of allDishes) {
      const restaurant = restById.get(dish.restaurantId);
      if (!restaurant) continue;

      const safety = evaluateDishSafety(profile, {
        name: dish.name,
        vegType: dish.vegType as VegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
      });
      if (!safety.safe) continue;

      if (input.jain_only && !dish.jainFriendly) continue;
      if (maxPrice !== undefined && dish.price > maxPrice) continue;
      if (input.min_rating !== undefined && dish.rating < input.min_rating) continue;
      if (input.min_spice_level !== undefined && dish.spiceLevel < input.min_spice_level) continue;
      if (input.max_spice_level !== undefined && dish.spiceLevel > input.max_spice_level) continue;
      if (
        queryTokens.length > 0 &&
        !matchesAllTokens(`${dish.name} ${restaurant.name} ${restaurant.cuisine}`, queryTokens)
      ) {
        continue;
      }

      const eta = calculateDeliveryEtaMinutes(
        dish.prepMinutes,
        { lat: restaurant.lat, lng: restaurant.lng },
        { lat: profile.lat, lng: profile.lng },
      );

      results.push({
        id: dish.id,
        restaurant_id: restaurant.id,
        restaurant_name: restaurant.name,
        restaurant_city: restaurant.city,
        restaurant_cuisine: restaurant.cuisine,
        restaurant_is_open: restaurant.isOpen,
        name: dish.name,
        veg_type: dish.vegType as VegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        price: dish.price,
        prep_minutes: dish.prepMinutes,
        estimated_delivery_minutes: eta.totalEtaMinutes,
        rating: dish.rating,
      });
    }

    // Spread dishes across different restaurants so discovery feels diverse and vibrant
    results.sort(
      (a, b) =>
        b.rating - a.rating ||
        a.estimated_delivery_minutes - b.estimated_delivery_minutes ||
        a.price - b.price,
    );

    const diversified: DiscoverDishItem[] = [];
    const seenPerRestaurant = new Map<string, number>();
    const overflow: DiscoverDishItem[] = [];

    for (const item of results) {
      const count = seenPerRestaurant.get(item.restaurant_id) ?? 0;
      if (count < 2) {
        diversified.push(item);
        seenPerRestaurant.set(item.restaurant_id, count + 1);
      } else {
        overflow.push(item);
      }
    }

    const ordered = [...diversified, ...overflow];

    return {
      city: cityName,
      applied_diet: profile.diet,
      excluded_allergens: profile.allergens,
      total_matches: ordered.length,
      dishes: ordered.slice(0, limit),
    };
  }
}
