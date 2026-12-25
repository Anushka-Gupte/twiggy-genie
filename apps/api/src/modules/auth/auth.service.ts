import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  CITIES,
  DietSchema,
  EvalTokenRequestSchema,
  getCityCentroid,
  normalizeAllergenList,
  normalizeCity,
  type City,
  type DietType,
  type UserProfile,
} from '@twiggy/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { userProfiles, users } from '../../db/schema.js';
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

export const UpdateProfileInputSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  address: z.string().trim().min(2).max(250).optional(),
  city: z.string().trim().min(1).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().max(50_000).optional(),
});
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>;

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
  };
}

export class AuthService {
  constructor(
    private readonly db: AppDatabase,
    private readonly jwtSecret: string,
    private readonly jwtExpiresIn: string = '7d',
  ) {}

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
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));

    const updated = await this.getAuthenticatedUser(userId);
    if (!updated) {
      throw new AppError(500, 'PROFILE_UPDATE_FAILED', 'Failed to reload updated profile.');
    }
    return updated.profile;
  }
}
