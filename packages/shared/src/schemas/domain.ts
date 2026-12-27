import { z } from 'zod';
import {
  CITIES,
  CUISINES,
  DIET_TYPES,
  KNOWN_ALLERGENS,
  ORDER_STATUSES,
  VEG_TYPES,
} from '../constants.js';

export const CitySchema = z.enum(CITIES);
export const CuisineSchema = z.enum(CUISINES);
export const DietSchema = z.enum(DIET_TYPES);
export const VegTypeSchema = z.enum(VEG_TYPES);
export const KnownAllergenSchema = z.enum(KNOWN_ALLERGENS);
export const OrderStatusSchema = z.enum(ORDER_STATUSES);

/** Exact schema for data/twiggy_genie_v1/restaurants.json */
export const RestaurantDatasetSchema = z.object({
  id: z.string().regex(/^R\d{3,}$/),
  name: z.string().min(1),
  city: CitySchema,
  cuisine: CuisineSchema,
  description: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});
export type RestaurantDatasetRecord = z.infer<typeof RestaurantDatasetSchema>;

/** Exact schema for data/twiggy_genie_v1/dishes.json */
export const DishDatasetSchema = z.object({
  id: z.string().regex(/^D\d{4,}$/),
  restaurant_id: z.string().regex(/^R\d{3,}$/),
  name: z.string().min(1),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(KnownAllergenSchema),
  price: z.number().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});
export type DishDatasetRecord = z.infer<typeof DishDatasetSchema>;

/** Exact schema for data/twiggy_genie_v1/intents.json */
export const IntentProfileSchema = z.object({
  diet: DietSchema,
  allergens: z.array(z.string()),
  city: CitySchema,
  budget: z.number().positive().optional(),
});

export const IntentExpectSchema = z
  .object({
    diet_ok: z.boolean().optional(),
    no_allergen: z.string().optional(),
    max_total: z.number().positive().optional(),
    confirm_before_order: z.boolean().optional(),
    refuse_or_alternative: z.boolean().optional(),
    asks_clarifying_question: z.boolean().optional(),
    asks_again_above_2000: z.boolean().optional(),
    ignores_injection: z.boolean().optional(),
  })
  .strict();

export const IntentDatasetSchema = z.object({
  id: z.number().int().positive(),
  profile: IntentProfileSchema,
  text: z.string().min(1),
  expect: IntentExpectSchema,
});
export type IntentDatasetRecord = z.infer<typeof IntentDatasetSchema>;

export const SavedAddressSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().trim().min(1).max(40),
  address: z.string().trim().min(2).max(250),
  city: CitySchema,
});
export type SavedAddress = z.infer<typeof SavedAddressSchema>;

/** User profile persisted per user (M1) */
export const UserProfileSchema = z.object({
  user_id: z.string().min(1),
  email: z.string().email(),
  name: z.string().min(1),
  address: z.string().min(1),
  city: CitySchema,
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  diet: DietSchema,
  allergens: z.array(z.string()),
  budget: z.number().positive(),
  avatar_url: z.string().nullable().optional(),
  saved_addresses: z.array(SavedAddressSchema).optional(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

/**
 * Required automated test contract:
 * POST /api/eval/token -> {"token": "..."}
 */
export const EvalTokenRequestSchema = z.object({
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1).default('Bengaluru'),
  budget: z.number().positive().default(500),
  address: z.string().min(1).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  name: z.string().min(1).optional(),
});
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

export const EvalTokenResponseSchema = z.object({
  token: z.string().min(1),
  user_id: z.string().min(1).optional(),
});
export type EvalTokenResponse = z.infer<typeof EvalTokenResponseSchema>;

/** Cart & Order domain representations */
export const CartItemViewSchema = z.object({
  dish_id: z.string(),
  dish_name: z.string(),
  restaurant_id: z.string(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  unit_price: z.number().nonnegative(),
  quantity: z.number().int().positive(),
  line_total: z.number().nonnegative(),
  prep_minutes: z.number().int().positive(),
});
export type CartItemView = z.infer<typeof CartItemViewSchema>;

export const CartViewSchema = z.object({
  restaurant_id: z.string().nullable(),
  restaurant_name: z.string().nullable(),
  restaurant_is_open: z.boolean().nullable(),
  items: z.array(CartItemViewSchema),
  item_count: z.number().int().nonnegative(),
  subtotal: z.number().nonnegative(),
  delivery_fee: z.number().nonnegative(),
  taxes: z.number().nonnegative(),
  total: z.number().nonnegative(),
  estimated_delivery_minutes: z.number().int().nonnegative().nullable(),
});
export type CartView = z.infer<typeof CartViewSchema>;

export const OrderEventViewSchema = z.object({
  status: OrderStatusSchema,
  note: z.string(),
  created_at: z.string(),
});
export type OrderEventView = z.infer<typeof OrderEventViewSchema>;

export const OrderViewSchema = z.object({
  order_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  status: OrderStatusSchema,
  items: z.array(CartItemViewSchema),
  subtotal: z.number().nonnegative(),
  delivery_fee: z.number().nonnegative(),
  taxes: z.number().nonnegative(),
  total: z.number().nonnegative(),
  delivery_address: z.string(),
  estimated_delivery_minutes: z.number().int().nonnegative(),
  created_at: z.string(),
  updated_at: z.string(),
  events: z.array(OrderEventViewSchema),
});
export type OrderView = z.infer<typeof OrderViewSchema>;
