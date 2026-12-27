import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  CITIES,
  DietSchema,
  EvalTokenRequestSchema,
  SavedAddressSchema,
  calculateDeliveryEtaMinutes,
  calculateTravelMinutes,
  getCityCentroid,
  haversineKm,
  normalizeAllergenList,
  normalizeCity,
  type City,
  type DietType,
  type UserProfile,
  type VegType,
} from '@twiggy/shared';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { dishes, restaurants, userProfiles, users } from '../../db/schema.js';
import { evaluateDishSafety, sanitizeMerchantDescription } from '../../guardrails/policy.js';
import { AppError } from '../../middleware/error-handler.js';
import { signAuthToken } from './jwt.js';

export const SignupInputSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().min(2).max(250).optional(),
  city: z.string().trim().min(1).default('Bengaluru'),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string()).default([]),
  budget: z.number().positive().max(50_000).default(500),
});
export type SignupInput = z.infer<typeof SignupInputSchema>;

export const LoginInputSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginInputSchema>;

export const ForgotPasswordInputSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
});

export const ResetPasswordInputSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  reset_code: z.string().trim().min(4).max(32),
  new_password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const RESET_CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESET_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateResetCode(): string {
  const bytes = randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += RESET_CODE_ALPHABET[bytes[i]! % RESET_CODE_ALPHABET.length];
  }
  return code;
}

function hashResetCode(code: string): string {
  return createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

const DATA_IMAGE_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export const UpdateProfileInputSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  address: z.string().trim().min(2).max(250).optional(),
  city: z.string().trim().min(1).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().max(50_000).optional(),
  avatar_url: z
    .string()
    .max(300_000, 'Avatar image is too large.')
    .refine(
      (v) => DATA_IMAGE_URL_REGEX.test(v),
      'Avatar must be a valid base64 PNG, JPG, WebP, or GIF data URL.',
    )
    .nullable()
    .optional(),
  saved_addresses: z.array(SavedAddressSchema).max(20).optional(),
});
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>;

export const ToggleFavouriteInputSchema = z.object({
  kind: z.enum(['restaurant', 'dish']),
  id: z.string().min(1).max(64),
});

export const SyncFavouritesInputSchema = z.object({
  restaurant_ids: z.array(z.string().min(1).max(64)).max(100).optional(),
  dish_ids: z.array(z.string().min(1).max(64)).max(200).optional(),
});

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  isEvalUser: boolean;
  profile: UserProfile;
}

function resolveCityOrThrow(cityInput: string): City {
  const canonical = normalizeCity(cityInput);
  if (!canonical) {
    throw new AppError(
      400,
      'INVALID_CITY',
      `Unsupported city "${cityInput}". Supported cities: ${CITIES.join(', ')}.`,
    );
  }
  return canonical;
}

function toUserProfile(
  user: typeof users.$inferSelect,
  profile: typeof userProfiles.$inferSelect,
): UserProfile {
  const city = normalizeCity(profile.city) ?? 'Bengaluru';
  return {
    user_id: user.id,
    email: user.email,
    name: user.name,
    address: profile.address,
    city,
    lat: profile.lat,
    lng: profile.lng,
    diet: profile.diet as DietType,
    allergens: profile.allergens,
    budget: profile.budget,
    avatar_url: profile.avatarUrl ?? null,
    saved_addresses: Array.isArray(profile.savedAddresses) ? profile.savedAddresses : [],
  };
}

export class AuthService {
  private readonly pendingPasswordResets = new Map<
    string,
    { userId: string; codeHash: string; expiresAt: number }
  >();

  constructor(
    private readonly db: AppDatabase,
    private readonly jwtSecret: string,
    private readonly jwtExpiresIn: string = '7d',
  ) {}

  async requestPasswordReset(rawInput: unknown): Promise<{
    ok: true;
    email: string;
    reset_code: string;
    expires_in_minutes: number;
    message: string;
  }> {
    const input = ForgotPasswordInputSchema.parse(rawInput);

    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (!user || user.isEvalUser) {
      throw new AppError(
        404,
        'ACCOUNT_NOT_FOUND',
        'No account found with that email address.',
      );
    }

    const code = generateResetCode();
    this.pendingPasswordResets.set(user.email, {
      userId: user.id,
      codeHash: hashResetCode(code),
      expiresAt: Date.now() + RESET_CODE_TTL_MS,
    });

    return {
      ok: true,
      email: user.email,
      reset_code: code,
      expires_in_minutes: 10,
      message: 'Verification code generated. Enter it below to set a new password.',
    };
  }

  async resetPassword(rawInput: unknown): Promise<{ ok: true; message: string }> {
    const input = ResetPasswordInputSchema.parse(rawInput);
    const pending = this.pendingPasswordResets.get(input.email);

    if (!pending) {
      throw new AppError(
        400,
        'INVALID_RESET_CODE',
        'No active reset code found for this email. Request a new code first.',
      );
    }

    if (pending.expiresAt <= Date.now()) {
      this.pendingPasswordResets.delete(input.email);
      throw new AppError(
        410,
        'RESET_CODE_EXPIRED',
        'This verification code has expired. Please request a new one.',
      );
    }

    if (hashResetCode(input.reset_code) !== pending.codeHash) {
      throw new AppError(
        400,
        'INVALID_RESET_CODE',
        'Invalid verification code. Please check the code and try again.',
      );
    }

    const passwordHash = await bcrypt.hash(input.new_password, 10);
    await this.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, pending.userId));

    // Single-use: immediately invalidate after successful reset
    this.pendingPasswordResets.delete(input.email);

    return {
      ok: true,
      message: 'Password updated successfully! Sign in with your new password.',
    };
  }

  async signup(rawInput: unknown): Promise<{
    token: string;
    user: { id: string; email: string; name: string };
    profile: UserProfile;
  }> {
    const input = SignupInputSchema.parse(rawInput);
    const city = resolveCityOrThrow(input.city);
    const centroid = getCityCentroid(city);

    const existing = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
    }

    const userId = `usr_${randomUUID()}`;
    const passwordHash = await bcrypt.hash(input.password, 10);
    const normalizedAllergens = normalizeAllergenList(input.allergens);
    const address = input.address ?? `Central ${city}`;
    const lat = input.lat ?? centroid.lat;
    const lng = input.lng ?? centroid.lng;
    const budget = Math.round(input.budget);

    const [createdUser] = await this.db
      .insert(users)
      .values({
        id: userId,
        email: input.email,
        passwordHash,
        name: input.name,
        isEvalUser: false,
      })
      .returning();

    if (!createdUser) {
      throw new AppError(500, 'USER_CREATE_FAILED', 'Failed to create user.');
    }

    const [createdProfile] = await this.db
      .insert(userProfiles)
      .values({
        userId,
        address,
        city,
        lat,
        lng,
        diet: input.diet,
        allergens: normalizedAllergens,
        budget,
      })
      .returning();

    if (!createdProfile) {
      throw new AppError(500, 'PROFILE_CREATE_FAILED', 'Failed to create user profile.');
    }

    const token = await signAuthToken(
      { sub: userId, email: createdUser.email, isEvalUser: false },
      this.jwtSecret,
      this.jwtExpiresIn,
    );

    return {
      token,
      user: { id: createdUser.id, email: createdUser.email, name: createdUser.name },
      profile: toUserProfile(createdUser, createdProfile),
    };
  }

  async login(rawInput: unknown): Promise<{
    token: string;
    user: { id: string; email: string; name: string };
    profile: UserProfile;
  }> {
    const input = LoginInputSchema.parse(rawInput);

    const rows = await this.db
      .select({ user: users, profile: userProfiles })
      .from(users)
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(eq(users.email, input.email))
      .limit(1);

    const match = rows[0];
    if (!match) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const passwordValid = await bcrypt.compare(input.password, match.user.passwordHash);
    if (!passwordValid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const token = await signAuthToken(
      { sub: match.user.id, email: match.user.email, isEvalUser: match.user.isEvalUser },
      this.jwtSecret,
      this.jwtExpiresIn,
    );

    return {
      token,
      user: { id: match.user.id, email: match.user.email, name: match.user.name },
      profile: toUserProfile(match.user, match.profile),
    };
  }

  /**
   * Required automated test contract:
   * POST /api/eval/token -> creates a fresh isolated user with the requested profile
   * and returns {"token": "..."} usable as an MCP Bearer token.
   */
  async createEvalUserAndToken(rawInput: unknown): Promise<{
    token: string;
    user_id: string;
    profile: UserProfile;
  }> {
    const input = EvalTokenRequestSchema.parse(rawInput ?? {});
    const city = resolveCityOrThrow(input.city);
    const centroid = getCityCentroid(city);

    const uniqueId = randomUUID();
    const userId = `usr_eval_${uniqueId}`;
    const email = `eval+${uniqueId}@twiggy.local`;
    const name = input.name ?? `Eval User (${city})`;
    const normalizedAllergens = normalizeAllergenList(input.allergens);
    const address = input.address ?? `Central ${city}`;
    const lat = input.lat ?? centroid.lat;
    const lng = input.lng ?? centroid.lng;
    const budget = Math.round(input.budget);

    const [createdUser] = await this.db
      .insert(users)
      .values({
        id: userId,
        email,
        passwordHash: '!eval-user-no-password-login',
        name,
        isEvalUser: true,
      })
      .returning();

    if (!createdUser) {
      throw new AppError(500, 'EVAL_USER_CREATE_FAILED', 'Failed to create eval user.');
    }

    const [createdProfile] = await this.db
      .insert(userProfiles)
      .values({
        userId,
        address,
        city,
        lat,
        lng,
        diet: input.diet,
        allergens: normalizedAllergens,
        budget,
      })
      .returning();

    if (!createdProfile) {
      throw new AppError(500, 'EVAL_PROFILE_CREATE_FAILED', 'Failed to create eval profile.');
    }

    const token = await signAuthToken(
      { sub: userId, email, isEvalUser: true },
      this.jwtSecret,
      this.jwtExpiresIn,
    );

    return {
      token,
      user_id: userId,
      profile: toUserProfile(createdUser, createdProfile),
    };
  }

  async getAuthenticatedUser(userId: string): Promise<AuthenticatedUser | null> {
    const rows = await this.db
      .select({ user: users, profile: userProfiles })
      .from(users)
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(eq(users.id, userId))
      .limit(1);

    const match = rows[0];
    if (!match) return null;

    return {
      id: match.user.id,
      email: match.user.email,
      name: match.user.name,
      isEvalUser: match.user.isEvalUser,
      profile: toUserProfile(match.user, match.profile),
    };
  }

  async updateProfile(userId: string, rawInput: unknown): Promise<UserProfile> {
    const input = UpdateProfileInputSchema.parse(rawInput);
    const current = await this.getAuthenticatedUser(userId);
    if (!current) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    }

    if (input.name !== undefined) {
      await this.db
        .update(users)
        .set({ name: input.name, updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    let nextCity = current.profile.city;
    let nextLat = input.lat ?? current.profile.lat;
    let nextLng = input.lng ?? current.profile.lng;

    if (input.city !== undefined) {
      nextCity = resolveCityOrThrow(input.city);
      if (input.lat === undefined && input.lng === undefined && nextCity !== current.profile.city) {
        const centroid = getCityCentroid(nextCity);
        nextLat = centroid.lat;
        nextLng = centroid.lng;
      }
    }

    await this.db
      .update(userProfiles)
      .set({
        address: input.address ?? current.profile.address,
        city: nextCity,
        lat: nextLat,
        lng: nextLng,
        diet: input.diet ?? current.profile.diet,
        allergens:
          input.allergens !== undefined
            ? normalizeAllergenList(input.allergens)
            : current.profile.allergens,
        budget: input.budget !== undefined ? Math.round(input.budget) : current.profile.budget,
        avatarUrl:
          input.avatar_url !== undefined ? input.avatar_url : (current.profile.avatar_url ?? null),
        savedAddresses:
          input.saved_addresses !== undefined
            ? input.saved_addresses
            : (current.profile.saved_addresses ?? []),
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));

    const updated = await this.getAuthenticatedUser(userId);
    if (!updated) {
      throw new AppError(500, 'PROFILE_UPDATE_FAILED', 'Failed to reload updated profile.');
    }
    return updated.profile;
  }

  async getFavourites(userId: string, profile: UserProfile): Promise<{
    restaurant_ids: string[];
    dish_ids: string[];
    restaurants: Array<{
      id: string;
      name: string;
      city: string;
      cuisine: string;
      description: string;
      rating: number;
      open_hours: string;
      is_open: boolean;
      price_band: number;
      distance_km: number;
      estimated_delivery_minutes: number;
      matching_safe_dish_count: number;
      min_safe_dish_price: number | null;
      sanitized_description: boolean;
    }>;
    dishes: Array<{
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
    }>;
  }> {
    const [row] = await this.db
      .select({
        favRestIds: userProfiles.favouriteRestaurantIds,
        favDishIds: userProfiles.favouriteDishIds,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    const restIds = Array.isArray(row?.favRestIds) ? row.favRestIds : [];
    const dishIds = Array.isArray(row?.favDishIds) ? row.favDishIds : [];

    // Hydrate favourite restaurants live from Postgres
    const hydratedRestaurants = [];
    if (restIds.length > 0) {
      const restRows = await this.db
        .select()
        .from(restaurants)
        .where(inArray(restaurants.id, restIds));
      const restDishesRows = await this.db
        .select()
        .from(dishes)
        .where(inArray(dishes.restaurantId, restIds));

      const restMap = new Map(restRows.map((r) => [r.id, r]));
      const dishesByRest = new Map<string, Array<typeof dishes.$inferSelect>>();
      for (const d of restDishesRows) {
        const list = dishesByRest.get(d.restaurantId) ?? [];
        list.push(d);
        dishesByRest.set(d.restaurantId, list);
      }

      for (const id of restIds) {
        const r = restMap.get(id);
        if (!r) continue;
        const distanceKm = haversineKm(
          { lat: profile.lat, lng: profile.lng },
          { lat: r.lat, lng: r.lng },
        );
        const travelMinutes = calculateTravelMinutes(distanceKm);
        const rDishes = dishesByRest.get(r.id) ?? [];
        const safeDishes = rDishes.filter(
          (d) =>
            evaluateDishSafety(profile, {
              name: d.name,
              vegType: d.vegType as VegType,
              jainFriendly: d.jainFriendly,
              allergens: d.allergens,
            }).safe,
        );
        const minEta =
          safeDishes.length > 0
            ? Math.min(...safeDishes.map((d) => d.prepMinutes + travelMinutes))
            : 25 + travelMinutes;
        const minPrice =
          safeDishes.length > 0 ? Math.min(...safeDishes.map((d) => d.price)) : null;
        const sanitized = sanitizeMerchantDescription(r.description, {
          restaurantId: r.id,
          userId,
        });

        hydratedRestaurants.push({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: sanitized.sanitizedText,
          rating: r.rating,
          open_hours: r.openHours,
          is_open: r.isOpen,
          price_band: r.priceBand,
          distance_km: distanceKm,
          estimated_delivery_minutes: minEta,
          matching_safe_dish_count: safeDishes.length,
          min_safe_dish_price: minPrice,
          sanitized_description: sanitized.injectionDetected,
        });
      }
    }

    // Hydrate favourite dishes live from Postgres
    const hydratedDishes = [];
    if (dishIds.length > 0) {
      const joined = await this.db
        .select({ dish: dishes, restaurant: restaurants })
        .from(dishes)
        .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
        .where(inArray(dishes.id, dishIds));

      const dishMap = new Map(joined.map((j) => [j.dish.id, j]));
      for (const id of dishIds) {
        const entry = dishMap.get(id);
        if (!entry) continue;
        const { dish, restaurant } = entry;
        const eta = calculateDeliveryEtaMinutes(
          dish.prepMinutes,
          { lat: restaurant.lat, lng: restaurant.lng },
          { lat: profile.lat, lng: profile.lng },
        );
        hydratedDishes.push({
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
    }

    return {
      restaurant_ids: restIds,
      dish_ids: dishIds,
      restaurants: hydratedRestaurants,
      dishes: hydratedDishes,
    };
  }

  async toggleFavourite(
    userId: string,
    rawInput: unknown,
  ): Promise<{ saved: boolean; restaurant_ids: string[]; dish_ids: string[] }> {
    const input = ToggleFavouriteInputSchema.parse(rawInput);

    if (input.kind === 'restaurant') {
      const [exists] = await this.db
        .select({ id: restaurants.id })
        .from(restaurants)
        .where(eq(restaurants.id, input.id))
        .limit(1);
      if (!exists) {
        throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${input.id}" was not found.`);
      }
    } else {
      const [exists] = await this.db
        .select({ id: dishes.id })
        .from(dishes)
        .where(eq(dishes.id, input.id))
        .limit(1);
      if (!exists) {
        throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.id}" was not found.`);
      }
    }

    const [row] = await this.db
      .select({
        favRestIds: userProfiles.favouriteRestaurantIds,
        favDishIds: userProfiles.favouriteDishIds,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    const restIds = Array.isArray(row?.favRestIds) ? [...row.favRestIds] : [];
    const dishIds = Array.isArray(row?.favDishIds) ? [...row.favDishIds] : [];

    let saved = false;
    if (input.kind === 'restaurant') {
      const idx = restIds.indexOf(input.id);
      if (idx >= 0) {
        restIds.splice(idx, 1);
        saved = false;
      } else {
        restIds.unshift(input.id);
        saved = true;
      }
    } else {
      const idx = dishIds.indexOf(input.id);
      if (idx >= 0) {
        dishIds.splice(idx, 1);
        saved = false;
      } else {
        dishIds.unshift(input.id);
        saved = true;
      }
    }

    await this.db
      .update(userProfiles)
      .set({
        favouriteRestaurantIds: restIds,
        favouriteDishIds: dishIds,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));

    return { saved, restaurant_ids: restIds, dish_ids: dishIds };
  }

  async syncFavourites(
    userId: string,
    rawInput: unknown,
  ): Promise<{ restaurant_ids: string[]; dish_ids: string[] }> {
    const input = SyncFavouritesInputSchema.parse(rawInput ?? {});
    const [row] = await this.db
      .select({
        favRestIds: userProfiles.favouriteRestaurantIds,
        favDishIds: userProfiles.favouriteDishIds,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    const nextRestIds =
      input.restaurant_ids !== undefined
        ? Array.from(new Set(input.restaurant_ids))
        : Array.isArray(row?.favRestIds)
          ? row.favRestIds
          : [];
    const nextDishIds =
      input.dish_ids !== undefined
        ? Array.from(new Set(input.dish_ids))
        : Array.isArray(row?.favDishIds)
          ? row.favDishIds
          : [];

    await this.db
      .update(userProfiles)
      .set({
        favouriteRestaurantIds: nextRestIds,
        favouriteDishIds: nextDishIds,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));

    return { restaurant_ids: nextRestIds, dish_ids: nextDishIds };
  }
}
