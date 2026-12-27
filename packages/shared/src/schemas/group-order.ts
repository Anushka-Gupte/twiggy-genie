import { z } from 'zod';
import { DietSchema, VegTypeSchema } from './domain.js';

export const GroupOrderStatusSchema = z.enum(['OPEN', 'LOCKED', 'PLACED', 'CANCELLED']);
export type GroupOrderStatus = z.infer<typeof GroupOrderStatusSchema>;

export const CreateGroupOrderInputSchema = z.object({
  restaurant_id: z.string().min(1),
  title: z.string().trim().min(1).max(80).optional(),
  import_host_cart: z.boolean().default(true),
});
export type CreateGroupOrderInput = z.infer<typeof CreateGroupOrderInputSchema>;

export const UpsertGroupOrderItemInputSchema = z.object({
  participant_token: z.string().trim().min(4).max(120).optional(),
  participant_name: z.string().trim().min(1).max(40).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  dish_id: z.string().min(1),
  quantity: z.number().int().min(0).max(20),
  mode: z.enum(['increment', 'set']).default('increment'),
});
export type UpsertGroupOrderItemInput = z.infer<typeof UpsertGroupOrderItemInputSchema>;

export const CheckoutGroupOrderInputSchema = z.object({
  delivery_address: z.string().trim().min(3).max(240).optional(),
  high_value_confirmed: z.boolean().default(false),
});
export type CheckoutGroupOrderInput = z.infer<typeof CheckoutGroupOrderInputSchema>;

export const GroupOrderItemViewSchema = z.object({
  item_id: z.string(),
  participant_id: z.string(),
  participant_name: z.string(),
  participant_diet: DietSchema,
  dish_id: z.string(),
  dish_name: z.string(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(1).max(5),
  allergens: z.array(z.string()),
  unit_price: z.number().int().nonnegative(),
  quantity: z.number().int().positive(),
  line_total: z.number().int().nonnegative(),
  prep_minutes: z.number().int().positive(),
});
export type GroupOrderItemView = z.infer<typeof GroupOrderItemViewSchema>;

export const GroupParticipantSplitViewSchema = z.object({
  participant_id: z.string(),
  participant_name: z.string(),
  diet: DietSchema,
  allergens: z.array(z.string()),
  is_host: z.boolean(),
  item_count: z.number().int().nonnegative(),
  subtotal: z.number().int().nonnegative(),
  share_of_fees: z.number().int().nonnegative(),
  total_share: z.number().int().nonnegative(),
});
export type GroupParticipantSplitView = z.infer<typeof GroupParticipantSplitViewSchema>;

export const GroupOrderViewSchema = z.object({
  group_id: z.string(),
  share_code: z.string(),
  title: z.string(),
  status: GroupOrderStatusSchema,
  host_user_id: z.string(),
  host_name: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  restaurant_cuisine: z.string(),
  restaurant_city: z.string(),
  restaurant_is_open: z.boolean(),
  delivery_address: z.string(),
  items: z.array(GroupOrderItemViewSchema),
  participants: z.array(GroupParticipantSplitViewSchema),
  item_count: z.number().int().nonnegative(),
  subtotal: z.number().int().nonnegative(),
  delivery_fee: z.number().int().nonnegative(),
  taxes: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  estimated_delivery_minutes: z.number().int().positive().nullable(),
  requires_high_value_confirmation: z.boolean(),
  placed_order_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type GroupOrderView = z.infer<typeof GroupOrderViewSchema>;
