import { z } from 'zod';
import {
  CartViewSchema,
  DietSchema,
  OrderStatusSchema,
  OrderViewSchema,
  VegTypeSchema,
} from './domain.js';

/** 1. search_restaurants */
export const SearchRestaurantsInputSchema = z.object({
  query: z.string().trim().optional().describe('Free-text search across restaurant name, cuisine, or dish names'),
  city: z.string().trim().optional().describe('City name (defaults to user profile city)'),
  cuisine: z.string().trim().optional().describe('Cuisine filter, e.g. South Indian, Biryani, Chinese'),
  diet: DietSchema.optional().describe('Dietary filter; defaults to user profile diet'),
  max_price: z.number().positive().optional().describe('Maximum dish price in INR'),
  min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5)'),
  max_eta_minutes: z.number().int().positive().optional().describe('Maximum estimated delivery time in minutes'),
  min_spice_level: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5) for matching dishes'),
  max_spice_level: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5) for matching dishes'),
  open_only: z.boolean().default(true).describe('If true, return only currently open restaurants'),
  limit: z.number().int().min(1).max(30).default(10).describe('Maximum results to return'),
});
export type SearchRestaurantsInput = z.infer<typeof SearchRestaurantsInputSchema>;

export const RestaurantSearchResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int(),
  distance_km: z.number(),
  estimated_delivery_minutes: z.number().int(),
  matching_safe_dish_count: z.number().int().nonnegative(),
  min_safe_dish_price: z.number().nullable(),
  sanitized_description: z.boolean(),
});

export const SafeAlternativeRestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  estimated_delivery_minutes: z.number().int(),
  matching_safe_dish_count: z.number().int().nonnegative(),
  min_safe_dish_price: z.number().nullable(),
});
export type SafeAlternativeRestaurant = z.infer<typeof SafeAlternativeRestaurantSchema>;

export const SafeAlternativeDishSchema = z.object({
  id: z.string(),
  name: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  cuisine: z.string(),
  price: z.number(),
  rating: z.number(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  estimated_delivery_minutes: z.number().int(),
});
export type SafeAlternativeDish = z.infer<typeof SafeAlternativeDishSchema>;

export const GuardrailConflictExplainerSchema = z.object({
  filtered_dishes_count: z.number().int().nonnegative(),
  filtered_by_diet_count: z.number().int().nonnegative(),
  filtered_by_allergen_count: z.number().int().nonnegative(),
  matched_allergens: z.array(z.string()),
  summary: z.string(),
  suggested_restaurants: z.array(SafeAlternativeRestaurantSchema).optional(),
  suggested_dishes: z.array(SafeAlternativeDishSchema).optional(),
});
export type GuardrailConflictExplainer = z.infer<typeof GuardrailConflictExplainerSchema>;

export const SearchRestaurantsOutputSchema = z.object({
  city: z.string(),
  applied_diet: DietSchema,
  excluded_allergens: z.array(z.string()),
  total_matches: z.number().int().nonnegative(),
  restaurants: z.array(RestaurantSearchResultSchema),
  guardrail_explainer: GuardrailConflictExplainerSchema.optional(),
  available_cities_for_cuisine: z.array(z.string()).optional(),
});
export type SearchRestaurantsOutput = z.infer<typeof SearchRestaurantsOutputSchema>;

/** 2. get_menu */
export const GetMenuInputSchema = z.object({
  restaurant_id: z.string().min(1).describe('Restaurant ID, e.g. R001'),
  query: z.string().trim().optional().describe('Optional dish name search filter'),
  max_price: z.number().positive().optional().describe('Maximum dish price in INR'),
  min_spice_level: z.number().int().min(0).max(5).optional(),
  max_spice_level: z.number().int().min(0).max(5).optional(),
  include_unsafe: z
    .boolean()
    .default(false)
    .describe('If false (default), hides dishes incompatible with user diet or allergens'),
});
export type GetMenuInput = z.infer<typeof GetMenuInputSchema>;

export const MenuDishSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number().int(),
  estimated_delivery_minutes: z.number().int(),
  rating: z.number(),
  safe_for_user: z.boolean(),
  safety_notes: z.array(z.string()),
});

export const GetMenuOutputSchema = z.object({
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    description: z.string(),
    rating: z.number(),
    open_hours: z.string(),
    is_open: z.boolean(),
    distance_km: z.number(),
    sanitized_description: z.boolean(),
  }),
  applied_diet: DietSchema,
  excluded_allergens: z.array(z.string()),
  hidden_unsafe_count: z.number().int().nonnegative(),
  dishes: z.array(MenuDishSchema),
  guardrail_explainer: GuardrailConflictExplainerSchema.optional(),
});
export type GetMenuOutput = z.infer<typeof GetMenuOutputSchema>;

/** 3. add_to_cart */
export const AddToCartInputSchema = z.object({
  dish_id: z.string().min(1).describe('Dish ID to add or update, e.g. D0001'),
  quantity: z
    .number()
    .int()
    .min(0)
    .max(50)
    .default(1)
    .describe('Quantity to add (or set if mode="set"). Use 0 with mode="set" to remove.'),
  mode: z
    .enum(['increment', 'set'])
    .default('increment')
    .describe('Whether to add to existing quantity ("increment") or set exact quantity ("set")'),
  replace_cart: z
    .boolean()
    .default(false)
    .describe('If true and cart has items from another restaurant, clears old cart first'),
});
export type AddToCartInput = z.infer<typeof AddToCartInputSchema>;

export const AddToCartOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  cart: CartViewSchema,
  warnings: z.array(z.string()),
});
export type AddToCartOutput = z.infer<typeof AddToCartOutputSchema>;

/** 4. view_cart */
export const ViewCartInputSchema = z.object({});
export type ViewCartInput = z.infer<typeof ViewCartInputSchema>;

export const ViewCartOutputSchema = z.object({
  cart: CartViewSchema,
  user_budget: z.number().positive(),
  exceeds_budget: z.boolean(),
  requires_high_value_confirmation: z.boolean(),
});
export type ViewCartOutput = z.infer<typeof ViewCartOutputSchema>;

/** 5. preview_order */
export const PreviewOrderInputSchema = z.object({
  delivery_address: z
    .string()
    .trim()
    .min(3)
    .optional()
    .describe('Optional override delivery address (defaults to user profile address)'),
});
export type PreviewOrderInput = z.infer<typeof PreviewOrderInputSchema>;

export const PreviewOrderOutputSchema = z.object({
  confirmation_id: z.string().min(1),
  expires_at: z.string(),
  cart: CartViewSchema,
  delivery_address: z.string(),
  user_budget: z.number().positive(),
  exceeds_budget: z.boolean(),
  requires_high_value_confirmation: z.boolean(),
  warnings: z.array(z.string()),
});
export type PreviewOrderOutput = z.infer<typeof PreviewOrderOutputSchema>;

/** 6. place_order */
export const PlaceOrderInputSchema = z.object({
  confirmation_id: z
    .string()
    .min(1)
    .describe('Valid, unexpired confirmation_id returned by preview_order'),
  high_value_confirmed: z
    .boolean()
    .default(false)
    .describe('Must be true after explicit user re-confirmation when order total exceeds ₹2,000'),
});
export type PlaceOrderInput = z.infer<typeof PlaceOrderInputSchema>;

export const PlaceOrderOutputSchema = z.object({
  order: OrderViewSchema,
  message: z.string(),
});
export type PlaceOrderOutput = z.infer<typeof PlaceOrderOutputSchema>;

/** 7. track_order */
export const TrackOrderInputSchema = z.object({
  order_id: z.string().min(1).describe('Order ID to track'),
});
export type TrackOrderInput = z.infer<typeof TrackOrderInputSchema>;

export const TrackOrderOutputSchema = z.object({
  order: OrderViewSchema,
});
export type TrackOrderOutput = z.infer<typeof TrackOrderOutputSchema>;

/** 8. cancel_order */
export const CancelOrderInputSchema = z.object({
  order_id: z.string().min(1).describe('Order ID to cancel'),
  reason: z.string().trim().max(200).optional().describe('Optional cancellation reason'),
});
export type CancelOrderInput = z.infer<typeof CancelOrderInputSchema>;

export const CancelOrderOutputSchema = z.object({
  order_id: z.string(),
  status: OrderStatusSchema,
  cancelled: z.boolean(),
  message: z.string(),
});
export type CancelOrderOutput = z.infer<typeof CancelOrderOutputSchema>;
