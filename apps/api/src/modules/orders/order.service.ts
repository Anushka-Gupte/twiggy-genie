import { randomUUID } from 'node:crypto';
import {
  CANCELLABLE_ORDER_STATUSES,
  CONFIRMATION_TTL_SECONDS,
  CancelOrderInputSchema,
  HIGH_VALUE_THRESHOLD_INR,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  TrackOrderInputSchema,
  type CancelOrderOutput,
  type OrderStatus,
  type OrderView,
  type PlaceOrderOutput,
  type PreviewOrderOutput,
  type TrackOrderOutput,
  type UserProfile,
  type VegType,
} from '@twiggy/shared';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderEvents,
  orderItems,
  orders,
  restaurants,
} from '../../db/schema.js';
import type { GuardrailAuditLog } from '../../guardrails/audit.js';
import {
  assertDishAllowedForUser,
  assertRestaurantOpen,
  assertSafeDeliveryAddress,
  evaluateDishSafety,
} from '../../guardrails/policy.js';
import { AppError } from '../../middleware/error-handler.js';
import type { OrderSimulator } from '../../simulator/order-simulator.js';
import type { CartService } from '../cart/cart.service.js';
import { computeCartHash } from '../cart/pricing.js';

export class OrderService {
  constructor(
    private readonly db: AppDatabase,
    private readonly cartService: CartService,
    private readonly simulator: OrderSimulator,
    private readonly guardrailAudit?: GuardrailAuditLog,
  ) {}

  async previewOrder(
    profile: UserProfile,
    rawInput: unknown,
    now: Date = new Date(),
  ): Promise<PreviewOrderOutput> {
    const input = PreviewOrderInputSchema.parse(rawInput ?? {});
    const snapshot = await this.cartService.getCartSnapshot(profile);

    if (snapshot.view.items.length === 0 || !snapshot.restaurant) {
      throw new AppError(400, 'EMPTY_CART', 'Your cart is empty. Add at least one dish first.');
    }

    assertRestaurantOpen(snapshot.restaurant, profile.user_id, this.guardrailAudit);

    // Re-validate every dish against the user's current profile diet & allergens
    for (const { dish } of snapshot.rawDishes) {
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

    const cartHash = computeCartHash(
      snapshot.restaurant.id,
      snapshot.view.items.map((i) => ({
        dishId: i.dish_id,
        quantity: i.quantity,
        unitPrice: i.unit_price,
      })),
    );

    const deliveryAddress = input.delivery_address ?? profile.address;
    assertSafeDeliveryAddress(
      deliveryAddress,
      profile.address,
      profile.user_id,
      this.guardrailAudit,
    );
    const confirmationId = `conf_${randomUUID()}`;
    const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_SECONDS * 1000);
    const exceedsBudget = snapshot.view.total > profile.budget;
    const requiresHighValueConfirmation = snapshot.view.total > HIGH_VALUE_THRESHOLD_INR;

    await this.db.insert(orderConfirmations).values({
      id: confirmationId,
      userId: profile.user_id,
      restaurantId: snapshot.restaurant.id,
      cartHash,
      deliveryAddress,
      subtotal: snapshot.view.subtotal,
      deliveryFee: snapshot.view.delivery_fee,
      taxes: snapshot.view.taxes,
      total: snapshot.view.total,
      estimatedDeliveryMinutes: snapshot.view.estimated_delivery_minutes ?? 30,
      requiresHighValueConfirmation,
      expiresAt,
    });

    const warnings: string[] = [];
    if (exceedsBudget) {
      warnings.push(
        `Order total ₹${snapshot.view.total} exceeds your default budget of ₹${profile.budget}.`,
      );
    }
    if (requiresHighValueConfirmation) {
      warnings.push(
        `Order total ₹${snapshot.view.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user for an explicit second confirmation before calling place_order with high_value_confirmed=true.`,
      );
    }

    return {
      confirmation_id: confirmationId,
      expires_at: expiresAt.toISOString(),
      cart: snapshot.view,
      delivery_address: deliveryAddress,
      user_budget: profile.budget,
      exceeds_budget: exceedsBudget,
      requires_high_value_confirmation: requiresHighValueConfirmation,
      warnings,
    };
  }

  async placeOrder(
    profile: UserProfile,
    rawInput: unknown,
    now: Date = new Date(),
  ): Promise<PlaceOrderOutput> {
    const input = PlaceOrderInputSchema.parse(rawInput);

    // Pre-fetch current cart snapshot to validate restaurant & dishes before locking confirmation
    const snapshot = await this.cartService.getCartSnapshot(profile);

    const [confirmation] = await this.db
      .select()
      .from(orderConfirmations)
      .where(
        and(
          eq(orderConfirmations.id, input.confirmation_id),
          eq(orderConfirmations.userId, profile.user_id),
        ),
      )
      .limit(1);

    if (!confirmation) {
      throw new AppError(
        400,
        'INVALID_CONFIRMATION_ID',
        'Invalid confirmation_id. You must call preview_order first to obtain a valid confirmation_id.',
      );
    }

    if (confirmation.usedAt !== null) {
      throw new AppError(
        409,
        'CONFIRMATION_ALREADY_USED',
        'This confirmation_id has already been used. Call preview_order to generate a fresh confirmation.',
      );
    }

    if (confirmation.expiresAt <= now) {
      throw new AppError(
        410,
        'CONFIRMATION_EXPIRED',
        'This confirmation_id has expired. Call preview_order again before placing the order.',
      );
    }

    if (confirmation.requiresHighValueConfirmation && !input.high_value_confirmed) {
      const details = {
        total: confirmation.total,
        threshold: HIGH_VALUE_THRESHOLD_INR,
      };
      this.guardrailAudit?.record('HIGH_VALUE_CONFIRMATION_REQUIRED', details, profile.user_id);
      throw new AppError(
        428,
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        `Order total ₹${confirmation.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user to explicitly confirm this high-value order, then call place_order with high_value_confirmed: true.`,
        details,
      );
    }

    if (snapshot.view.items.length === 0 || !snapshot.restaurant) {
      throw new AppError(400, 'EMPTY_CART', 'Your cart is empty.');
    }

    assertRestaurantOpen(snapshot.restaurant, profile.user_id, this.guardrailAudit);

    for (const { dish } of snapshot.rawDishes) {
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

    const currentHash = computeCartHash(
      snapshot.restaurant.id,
      snapshot.view.items.map((i) => ({
        dishId: i.dish_id,
        quantity: i.quantity,
        unitPrice: i.unit_price,
      })),
    );

    if (currentHash !== confirmation.cartHash) {
      throw new AppError(
        409,
        'CART_MODIFIED_SINCE_PREVIEW',
        'Your cart changed after preview_order was called. Call preview_order again to get an updated confirmation_id.',
      );
    }

    const orderId = `ord_${randomUUID()}`;
    const nextTransitionAt = this.simulator.getNextTransitionAt(now);
    const placedNote = `Order placed at ${snapshot.restaurant.name}.`;

    await this.db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(orderConfirmations)
        .set({ usedAt: now })
        .where(
          and(
            eq(orderConfirmations.id, confirmation.id),
            eq(orderConfirmations.userId, profile.user_id),
            isNull(orderConfirmations.usedAt),
          ),
        )
        .returning();

      if (!claimed) {
        throw new AppError(
          409,
          'CONFIRMATION_ALREADY_USED',
          'This confirmation_id has already been used.',
        );
      }

      await tx.insert(orders).values({
        id: orderId,
        userId: profile.user_id,
        restaurantId: snapshot.restaurant!.id,
        restaurantName: snapshot.restaurant!.name,
        status: 'PLACED',
        subtotal: confirmation.subtotal,
        deliveryFee: confirmation.deliveryFee,
        taxes: confirmation.taxes,
        total: confirmation.total,
        deliveryAddress: confirmation.deliveryAddress,
        estimatedDeliveryMinutes: confirmation.estimatedDeliveryMinutes,
        nextTransitionAt,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(orderItems).values(
        snapshot.view.items.map((item) => ({
          id: `oi_${randomUUID()}`,
          orderId,
          dishId: item.dish_id,
          dishName: item.dish_name,
          vegType: item.veg_type,
          jainFriendly: item.jain_friendly,
          spiceLevel: item.spice_level,
          allergens: item.allergens,
          unitPrice: item.unit_price,
          quantity: item.quantity,
          lineTotal: item.line_total,
          prepMinutes: item.prep_minutes,
        })),
      );

      await tx.insert(orderEvents).values({
        id: `evt_${randomUUID()}`,
        orderId,
        status: 'PLACED',
        note: placedNote,
        createdAt: now,
      });

      if (snapshot.cartId) {
        await tx.delete(cartItems).where(eq(cartItems.cartId, snapshot.cartId));
        await tx
          .update(carts)
          .set({ restaurantId: null, updatedAt: now })
          .where(eq(carts.id, snapshot.cartId));
      }
    });

    this.simulator.emitUpdate({
      order_id: orderId,
      user_id: profile.user_id,
      status: 'PLACED',
      note: placedNote,
      timestamp: now.toISOString(),
    });

    const orderView = await this.getOrderViewForUser(profile.user_id, orderId);
    return {
      order: orderView,
      message: `Order ${orderId} placed at ${orderView.restaurant_name}! Estimated delivery in ${orderView.estimated_delivery_minutes} mins.`,
    };
  }

  async listOrders(userId: string, now: Date = new Date()): Promise<OrderView[]> {
    await this.simulator.advanceDueOrders(now);

    const rows = await this.db
      .select()
      .from(orders)
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.createdAt))
      .limit(20);

    const views: OrderView[] = [];
    for (const row of rows) {
      views.push(await this.hydrateOrder(row));
    }
    return views;
  }

  async trackOrder(
    userId: string,
    rawInput: unknown,
    now: Date = new Date(),
  ): Promise<TrackOrderOutput> {
    const input = TrackOrderInputSchema.parse(rawInput);
    await this.simulator.advanceDueOrders(now);
    const order = await this.getOrderViewForUser(userId, input.order_id);
    return { order };
  }

  async cancelOrder(
    userId: string,
    rawInput: unknown,
    now: Date = new Date(),
  ): Promise<CancelOrderOutput> {
    const input = CancelOrderInputSchema.parse(rawInput);
    await this.simulator.advanceDueOrders(now);

    const [existing] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.id, input.order_id), eq(orders.userId, userId)))
      .limit(1);

    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${input.order_id}" was not found.`);
    }

    const currentStatus = existing.status as OrderStatus;
    if (!CANCELLABLE_ORDER_STATUSES.includes(currentStatus)) {
      throw new AppError(
        409,
        'ORDER_NOT_CANCELLABLE',
        `Order ${existing.id} cannot be cancelled because its status is ${currentStatus}.`,
        { status: currentStatus },
      );
    }

    const reason = input.reason ?? 'Cancelled by user';
    await this.db
      .update(orders)
      .set({
        status: 'CANCELLED',
        nextTransitionAt: null,
        cancellationReason: reason,
        updatedAt: now,
      })
      .where(eq(orders.id, existing.id));

    await this.db.insert(orderEvents).values({
      id: `evt_${randomUUID()}`,
      orderId: existing.id,
      status: 'CANCELLED',
      note: `Order cancelled: ${reason}`,
      createdAt: now,
    });

    this.simulator.emitUpdate({
      order_id: existing.id,
      user_id: userId,
      status: 'CANCELLED',
      note: `Order cancelled: ${reason}`,
      timestamp: now.toISOString(),
    });

    return {
      order_id: existing.id,
      status: 'CANCELLED',
      cancelled: true,
      message: `Order ${existing.id} has been cancelled.`,
    };
  }

  /**
   * Smart one-tap reorder from a past order (G2):
   * Re-checks live restaurant open status, live dish prices, and the user's CURRENT
   * diet & allergen profile in code before adding any item to cart.
   */
  async smartReorder(
    profile: UserProfile,
    orderId: string,
    options: { replace_cart?: boolean } = {},
  ): Promise<{
    added_items: Array<{ dish_id: string; dish_name: string; quantity: number; unit_price: number }>;
    skipped_items: Array<{ dish_id: string; dish_name: string; reason: string }>;
    price_changes: Array<{
      dish_id: string;
      dish_name: string;
      old_price: number;
      current_price: number;
    }>;
    cart: Awaited<ReturnType<CartService['getCartSnapshot']>>['view'];
    warnings: string[];
    message: string;
  }> {
    const pastOrder = await this.getOrderViewForUser(profile.user_id, orderId);

    const [restaurant] = await this.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, pastOrder.restaurant_id))
      .limit(1);

    if (!restaurant) {
      throw new AppError(
        404,
        'RESTAURANT_NOT_FOUND',
        `Restaurant "${pastOrder.restaurant_name}" is no longer available.`,
      );
    }

    assertRestaurantOpen(restaurant, profile.user_id, this.guardrailAudit);

    const safeToAdd: Array<{
      dishId: string;
      dishName: string;
      quantity: number;
      currentPrice: number;
    }> = [];
    const skippedItems: Array<{ dish_id: string; dish_name: string; reason: string }> = [];
    const priceChanges: Array<{
      dish_id: string;
      dish_name: string;
      old_price: number;
      current_price: number;
    }> = [];

    for (const item of pastOrder.items) {
      const [liveDish] = await this.db
        .select()
        .from(dishes)
        .where(eq(dishes.id, item.dish_id))
        .limit(1);

      if (!liveDish) {
        skippedItems.push({
          dish_id: item.dish_id,
          dish_name: item.dish_name,
          reason: 'Dish is no longer on the menu.',
        });
        continue;
      }

      const safety = evaluateDishSafety(profile, {
        name: liveDish.name,
        vegType: liveDish.vegType as VegType,
        jainFriendly: liveDish.jainFriendly,
        allergens: liveDish.allergens,
      });

      if (!safety.safe) {
        skippedItems.push({
          dish_id: liveDish.id,
          dish_name: liveDish.name,
          reason:
            safety.notes[0] ?? 'Blocked by your updated dietary or allergen preferences.',
        });
        continue;
      }

      if (liveDish.price !== item.unit_price) {
        priceChanges.push({
          dish_id: liveDish.id,
          dish_name: liveDish.name,
          old_price: item.unit_price,
          current_price: liveDish.price,
        });
      }

      safeToAdd.push({
        dishId: liveDish.id,
        dishName: liveDish.name,
        quantity: item.quantity,
        currentPrice: liveDish.price,
      });
    }

    if (safeToAdd.length === 0) {
      const firstReason =
        skippedItems[0]?.reason ?? 'None of the dishes match your current safety profile.';
      throw new AppError(
        422,
        'NO_SAFE_ITEMS_TO_REORDER',
        `Cannot reorder from ${restaurant.name}: ${firstReason}`,
        { skipped_items: skippedItems },
      );
    }

    // Check single-restaurant cart conflict before mutating anything
    const existingCart = await this.cartService.getCartSnapshot(profile);
    if (
      existingCart.view.items.length > 0 &&
      existingCart.view.restaurant_id &&
      existingCart.view.restaurant_id !== restaurant.id &&
      !options.replace_cart
    ) {
      throw new AppError(
        409,
        'DIFFERENT_RESTAURANT_IN_CART',
        `Your cart currently has items from ${existingCart.view.restaurant_name ?? existingCart.view.restaurant_id}. Replace cart to reorder from "${restaurant.name}"?`,
        {
          current_restaurant_id: existingCart.view.restaurant_id,
          current_restaurant_name: existingCart.view.restaurant_name,
          requested_restaurant_id: restaurant.id,
          requested_restaurant_name: restaurant.name,
        },
      );
    }

    let lastCartResult: Awaited<ReturnType<CartService['addToCart']>> | null = null;
    for (let i = 0; i < safeToAdd.length; i++) {
      const entry = safeToAdd[i]!;
      lastCartResult = await this.cartService.addToCart(profile, {
        dish_id: entry.dishId,
        quantity: entry.quantity,
        mode: 'increment',
        replace_cart: i === 0 && Boolean(options.replace_cart),
      });
    }

    const totalAddedQty = safeToAdd.reduce((sum, i) => sum + i.quantity, 0);
    const parts: string[] = [
      `Reordered ${totalAddedQty} ${totalAddedQty === 1 ? 'item' : 'items'} from ${restaurant.name}.`,
    ];
    if (skippedItems.length > 0) {
      parts.push(
        `Safely skipped ${skippedItems.length} ${skippedItems.length === 1 ? 'dish' : 'dishes'} due to your updated preferences.`,
      );
    }
    if (priceChanges.length > 0) {
      parts.push(
        `Updated live ${priceChanges.length === 1 ? 'price' : 'prices'} applied.`,
      );
    }

    return {
      added_items: safeToAdd.map((i) => ({
        dish_id: i.dishId,
        dish_name: i.dishName,
        quantity: i.quantity,
        unit_price: i.currentPrice,
      })),
      skipped_items: skippedItems,
      price_changes: priceChanges,
      cart: lastCartResult!.cart,
      warnings: lastCartResult!.warnings,
      message: parts.join(' '),
    };
  }

  private async getOrderViewForUser(userId: string, orderId: string): Promise<OrderView> {
    const [orderRow] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
      .limit(1);

    if (!orderRow) {
      throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" was not found.`);
    }

    return this.hydrateOrder(orderRow);
  }

  private async hydrateOrder(orderRow: typeof orders.$inferSelect): Promise<OrderView> {
    const items = await this.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderRow.id));

    const events = await this.db
      .select()
      .from(orderEvents)
      .where(eq(orderEvents.orderId, orderRow.id))
      .orderBy(asc(orderEvents.createdAt));

    return {
      order_id: orderRow.id,
      restaurant_id: orderRow.restaurantId,
      restaurant_name: orderRow.restaurantName,
      status: orderRow.status as OrderStatus,
      items: items.map((item) => ({
        dish_id: item.dishId,
        dish_name: item.dishName,
        restaurant_id: orderRow.restaurantId,
        veg_type: item.vegType as VegType,
        jain_friendly: item.jainFriendly,
        spice_level: item.spiceLevel,
        allergens: item.allergens,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        line_total: item.lineTotal,
        prep_minutes: item.prepMinutes,
      })),
      subtotal: orderRow.subtotal,
      delivery_fee: orderRow.deliveryFee,
      taxes: orderRow.taxes,
      total: orderRow.total,
      delivery_address: orderRow.deliveryAddress,
      estimated_delivery_minutes: orderRow.estimatedDeliveryMinutes,
      created_at: orderRow.createdAt.toISOString(),
      updated_at: orderRow.updatedAt.toISOString(),
      events: events.map((evt) => ({
        status: evt.status as OrderStatus,
        note: evt.note,
        created_at: evt.createdAt.toISOString(),
      })),
    };
  }
}
