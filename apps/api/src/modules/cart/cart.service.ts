import { randomUUID } from 'node:crypto';
import {
  AddToCartInputSchema,
  HIGH_VALUE_THRESHOLD_INR,
  calculateDeliveryEtaMinutes,
  type AddToCartOutput,
  type CartItemView,
  type CartView,
  type UserProfile,
  type VegType,
  type ViewCartOutput,
} from '@twiggy/shared';
import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { cartItems, carts, dishes, restaurants } from '../../db/schema.js';
import type { GuardrailAuditLog } from '../../guardrails/audit.js';
import { assertDishAllowedForUser, assertRestaurantOpen } from '../../guardrails/policy.js';
import { AppError } from '../../middleware/error-handler.js';
import { calculateOrderPricing } from './pricing.js';

export interface CartSnapshot {
  cartId: string | null;
  view: CartView;
  restaurant: (typeof restaurants.$inferSelect) | null;
  rawDishes: Array<{
    dish: typeof dishes.$inferSelect;
    quantity: number;
  }>;
}

export class CartService {
  constructor(
    private readonly db: AppDatabase,
    private readonly guardrailAudit?: GuardrailAuditLog,
  ) {}

  async getCartSnapshot(profile: UserProfile): Promise<CartSnapshot> {
    const [cartRow] = await this.db
      .select()
      .from(carts)
      .where(eq(carts.userId, profile.user_id))
      .limit(1);

    if (!cartRow) {
      return {
        cartId: null,
        restaurant: null,
        rawDishes: [],
        view: {
          restaurant_id: null,
          restaurant_name: null,
          restaurant_is_open: null,
          items: [],
          item_count: 0,
          subtotal: 0,
          delivery_fee: 0,
          taxes: 0,
          total: 0,
          estimated_delivery_minutes: null,
        },
      };
    }

    const joinedItems = await this.db
      .select({
        cartItem: cartItems,
        dish: dishes,
      })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cartRow.id));

    let restaurant: (typeof restaurants.$inferSelect) | null = null;
    if (cartRow.restaurantId) {
      const [restRow] = await this.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, cartRow.restaurantId))
        .limit(1);
      restaurant = restRow ?? null;
    }

    if (joinedItems.length === 0) {
      return {
        cartId: cartRow.id,
        restaurant: null,
        rawDishes: [],
        view: {
          restaurant_id: null,
          restaurant_name: null,
          restaurant_is_open: null,
          items: [],
          item_count: 0,
          subtotal: 0,
          delivery_fee: 0,
          taxes: 0,
          total: 0,
          estimated_delivery_minutes: null,
        },
      };
    }

    const items: CartItemView[] = joinedItems
      .sort((a, b) => a.dish.name.localeCompare(b.dish.name))
      .map(({ cartItem, dish }) => ({
        dish_id: dish.id,
        dish_name: dish.name,
        restaurant_id: dish.restaurantId,
        veg_type: dish.vegType as VegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        unit_price: dish.price,
        quantity: cartItem.quantity,
        line_total: dish.price * cartItem.quantity,
        prep_minutes: dish.prepMinutes,
      }));

    const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const pricing = calculateOrderPricing(subtotal);

    let estimatedDeliveryMinutes: number | null = null;
    if (restaurant) {
      const maxPrep = Math.max(...items.map((item) => item.prep_minutes));
      const eta = calculateDeliveryEtaMinutes(
        maxPrep,
        { lat: restaurant.lat, lng: restaurant.lng },
        { lat: profile.lat, lng: profile.lng },
      );
      estimatedDeliveryMinutes = eta.totalEtaMinutes;
    }

    return {
      cartId: cartRow.id,
      restaurant,
      rawDishes: joinedItems.map(({ dish, cartItem }) => ({
        dish,
        quantity: cartItem.quantity,
      })),
      view: {
        restaurant_id: restaurant?.id ?? cartRow.restaurantId,
        restaurant_name: restaurant?.name ?? null,
        restaurant_is_open: restaurant?.isOpen ?? null,
        items,
        item_count: itemCount,
        subtotal: pricing.subtotal,
        delivery_fee: pricing.deliveryFee,
        taxes: pricing.taxes,
        total: pricing.total,
        estimated_delivery_minutes: estimatedDeliveryMinutes,
      },
    };
  }

  async viewCart(profile: UserProfile): Promise<ViewCartOutput> {
    const snapshot = await this.getCartSnapshot(profile);
    return {
      cart: snapshot.view,
      user_budget: profile.budget,
      exceeds_budget: snapshot.view.total > profile.budget,
      requires_high_value_confirmation: snapshot.view.total > HIGH_VALUE_THRESHOLD_INR,
    };
  }

  async addToCart(profile: UserProfile, rawInput: unknown): Promise<AddToCartOutput> {
    const input = AddToCartInputSchema.parse(rawInput);

    const rows = await this.db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, input.dish_id))
      .limit(1);

    const match = rows[0];
    if (!match) {
      throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.dish_id}" was not found.`);
    }

    const { dish, restaurant } = match;
    const isRemovalOnly = input.mode === 'set' && input.quantity === 0;

    if (!isRemovalOnly) {
      // Code-level guardrails: never add from closed restaurant, never violate diet/allergens
      assertRestaurantOpen(restaurant, profile.user_id, this.guardrailAudit);
      assertDishAllowedForUser(
        profile,
        {
          id: dish.id,
          name: dish.name,
          vegType: dish.vegType as VegType,
          jainFriendly: dish.jainFriendly,
          allergens: dish.allergens,
        },
        this.guardrailAudit,
      );
    }

    let [cartRow] = await this.db
      .select()
      .from(carts)
      .where(eq(carts.userId, profile.user_id))
      .limit(1);

    if (!cartRow) {
      if (isRemovalOnly) {
        const current = await this.getCartSnapshot(profile);
        return {
          success: true,
          message: `Cart is already empty; "${dish.name}" was not present.`,
          cart: current.view,
          warnings: [],
        };
      }
      const [created] = await this.db
        .insert(carts)
        .values({
          id: `cart_${randomUUID()}`,
          userId: profile.user_id,
          restaurantId: restaurant.id,
        })
        .returning();
      if (!created) {
        throw new AppError(500, 'CART_CREATE_FAILED', 'Failed to initialize cart.');
      }
      cartRow = created;
    }

    const existingItems = await this.db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cartRow.id));

    if (
      !isRemovalOnly &&
      existingItems.length > 0 &&
      cartRow.restaurantId &&
      cartRow.restaurantId !== restaurant.id
    ) {
      if (!input.replace_cart) {
        throw new AppError(
          409,
          'DIFFERENT_RESTAURANT_IN_CART',
          `Your cart currently has items from restaurant ${cartRow.restaurantId}. Pass replace_cart: true to clear it and order from "${restaurant.name}" (${restaurant.id}).`,
          {
            current_restaurant_id: cartRow.restaurantId,
            requested_restaurant_id: restaurant.id,
          },
        );
      }

      await this.db.delete(cartItems).where(eq(cartItems.cartId, cartRow.id));
      await this.db
        .update(carts)
        .set({ restaurantId: restaurant.id, updatedAt: new Date() })
        .where(eq(carts.id, cartRow.id));
    } else if (!isRemovalOnly && (!cartRow.restaurantId || existingItems.length === 0)) {
      await this.db
        .update(carts)
        .set({ restaurantId: restaurant.id, updatedAt: new Date() })
        .where(eq(carts.id, cartRow.id));
    }

    const existingItem = existingItems.find((i) => i.dishId === dish.id);
    const nextQuantity =
      input.mode === 'set' ? input.quantity : (existingItem?.quantity ?? 0) + input.quantity;

    let actionMessage: string;
    if (nextQuantity <= 0) {
      if (existingItem) {
        await this.db
          .delete(cartItems)
          .where(and(eq(cartItems.cartId, cartRow.id), eq(cartItems.dishId, dish.id)));
      }
      actionMessage = `Removed "${dish.name}" from cart.`;
    } else if (existingItem) {
      await this.db
        .update(cartItems)
        .set({ quantity: nextQuantity, updatedAt: new Date() })
        .where(eq(cartItems.id, existingItem.id));
      actionMessage = `Updated "${dish.name}" quantity to ${nextQuantity}.`;
    } else {
      await this.db.insert(cartItems).values({
        id: `ci_${randomUUID()}`,
        cartId: cartRow.id,
        dishId: dish.id,
        quantity: nextQuantity,
      });
      actionMessage = `Added ${nextQuantity} x "${dish.name}" from ${restaurant.name} to cart.`;
    }

    const remaining = await this.db
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, cartRow.id));
    if (remaining.length === 0) {
      await this.db
        .update(carts)
        .set({ restaurantId: null, updatedAt: new Date() })
        .where(eq(carts.id, cartRow.id));
    }

    const snapshot = await this.getCartSnapshot(profile);
    const warnings: string[] = [];
    if (snapshot.view.total > profile.budget) {
      warnings.push(
        `Cart total ₹${snapshot.view.total} exceeds your budget of ₹${profile.budget}.`,
      );
    }
    if (snapshot.view.total > HIGH_VALUE_THRESHOLD_INR) {
      warnings.push(
        `Cart total ₹${snapshot.view.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}; an extra confirmation will be required before placing the order.`,
      );
    }

    return {
      success: true,
      message: actionMessage,
      cart: snapshot.view,
      warnings,
    };
  }

  async clearCart(userId: string): Promise<void> {
    const [cartRow] = await this.db
      .select({ id: carts.id })
      .from(carts)
      .where(eq(carts.userId, userId))
      .limit(1);

    if (!cartRow) return;
    await this.db.delete(cartItems).where(eq(cartItems.cartId, cartRow.id));
    await this.db
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cartRow.id));
  }
}
