import { randomBytes, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  CheckoutGroupOrderInputSchema,
  CreateGroupOrderInputSchema,
  HIGH_VALUE_THRESHOLD_INR,
  UpsertGroupOrderItemInputSchema,
  calculateDeliveryEtaMinutes,
  normalizeAllergenList,
  normalizeCity,
  type DietType,
  type GroupOrderItemView,
  type GroupOrderStatus,
  type GroupOrderView,
  type GroupParticipantSplitView,
  type OrderStatus,
  type OrderView,
  type UserProfile,
  type VegType,
} from '@twiggy/shared';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import {
  dishes,
  groupOrderItems,
  groupOrderParticipants,
  groupOrders,
  orderEvents,
  orderItems,
  orders,
  restaurants,
  userProfiles,
} from '../../db/schema.js';
import type { GuardrailAuditLog } from '../../guardrails/audit.js';
import {
  assertDishAllowedForUser,
  assertRestaurantOpen,
  assertSafeDeliveryAddress,
} from '../../guardrails/policy.js';
import { AppError } from '../../middleware/error-handler.js';
import type { OrderSimulator } from '../../simulator/order-simulator.js';
import type { CartService } from '../cart/cart.service.js';
import { calculateOrderPricing } from '../cart/pricing.js';

const SHARE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateShareCode(): string {
  const bytes = randomBytes(5);
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += SHARE_CODE_ALPHABET[bytes[i]! % SHARE_CODE_ALPHABET.length];
  }
  return `TWG-${code}`;
}

/**
 * Distributes integer fees (delivery + GST) proportionally across participants
 * using largest-remainder rounding so `sum(total_share) === total` always holds.
 */
export function allocateGroupFeeShares(
  subtotals: readonly number[],
  totalFees: number,
): number[] {
  const grandSubtotal = subtotals.reduce((sum, v) => sum + v, 0);
  if (grandSubtotal <= 0 || totalFees <= 0) {
    return subtotals.map(() => 0);
  }

  const rawShares = subtotals.map((sub, idx) => {
    const exact = sub > 0 ? (sub / grandSubtotal) * totalFees : 0;
    const floorVal = Math.floor(exact);
    return { idx, floorVal, frac: exact - floorVal, sub };
  });

  const allocated = rawShares.map((r) => r.floorVal);
  let remainder = totalFees - allocated.reduce((sum, v) => sum + v, 0);

  const byFraction = [...rawShares]
    .filter((r) => r.sub > 0)
    .sort((a, b) => {
      if (b.frac !== a.frac) return b.frac - a.frac;
      if (b.sub !== a.sub) return b.sub - a.sub;
      return a.idx - b.idx;
    });

  for (let i = 0; i < byFraction.length && remainder > 0; i++) {
    allocated[byFraction[i]!.idx] = (allocated[byFraction[i]!.idx] ?? 0) + 1;
    remainder -= 1;
  }

  return allocated;
}

export class GroupOrderService {
  private readonly emitter = new EventEmitter();

  constructor(
    private readonly db: AppDatabase,
    private readonly cartService: CartService,
    private readonly simulator: OrderSimulator,
    private readonly guardrailAudit?: GuardrailAuditLog,
  ) {
    this.emitter.setMaxListeners(200);
  }

  subscribe(shareCode: string, listener: (snapshot: GroupOrderView) => void): () => void {
    const eventName = `group:${shareCode.toUpperCase()}`;
    this.emitter.on(eventName, listener);
    return () => {
      this.emitter.off(eventName, listener);
    };
  }

  private broadcast(view: GroupOrderView): void {
    this.emitter.emit(`group:${view.share_code.toUpperCase()}`, view);
  }

  async createGroupOrder(
    hostProfile: UserProfile,
    rawInput: unknown,
  ): Promise<{ group: GroupOrderView; host_participant_token: string }> {
    const input = CreateGroupOrderInputSchema.parse(rawInput);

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

    assertRestaurantOpen(restaurant, hostProfile.user_id, this.guardrailAudit);

    const groupId = `grp_${randomUUID()}`;
    const shareCode = generateShareCode();
    const title = input.title ?? `${hostProfile.name}'s ${restaurant.name} Group`;
    const hostParticipantId = `gp_${randomUUID()}`;
    const hostParticipantToken = `gpt_${randomUUID()}`;

    await this.db.insert(groupOrders).values({
      id: groupId,
      shareCode,
      title,
      hostUserId: hostProfile.user_id,
      hostName: hostProfile.name,
      restaurantId: restaurant.id,
      status: 'OPEN',
      deliveryAddress: hostProfile.address,
    });

    await this.db.insert(groupOrderParticipants).values({
      id: hostParticipantId,
      groupOrderId: groupId,
      participantToken: hostParticipantToken,
      name: hostProfile.name,
      diet: hostProfile.diet,
      allergens: normalizeAllergenList(hostProfile.allergens),
      isHost: true,
      userId: hostProfile.user_id,
    });

    // Optionally seed the group bag with the host's current personal cart items from this restaurant
    if (input.import_host_cart) {
      const hostCart = await this.cartService.getCartSnapshot(hostProfile);
      if (hostCart.restaurant?.id === restaurant.id && hostCart.rawDishes.length > 0) {
        const importable: Array<{ dishId: string; quantity: number }> = [];
        for (const entry of hostCart.rawDishes) {
          try {
            assertDishAllowedForUser(
              hostProfile,
              {
                id: entry.dish.id,
                name: entry.dish.name,
                vegType: entry.dish.vegType as VegType,
                jainFriendly: entry.dish.jainFriendly,
                allergens: entry.dish.allergens,
              },
              this.guardrailAudit,
            );
            importable.push({ dishId: entry.dish.id, quantity: entry.quantity });
          } catch {
            // Skip any item no longer safe for host's current profile
          }
        }
        if (importable.length > 0) {
          await this.db.insert(groupOrderItems).values(
            importable.map((item) => ({
              id: `gi_${randomUUID()}`,
              groupOrderId: groupId,
              participantId: hostParticipantId,
              dishId: item.dishId,
              quantity: item.quantity,
            })),
          );
        }
      }
    }

    const view = await this.getGroupOrderByCode(shareCode);
    return { group: view, host_participant_token: hostParticipantToken };
  }

  async listHostGroupOrders(hostUserId: string): Promise<GroupOrderView[]> {
    const rows = await this.db
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.hostUserId, hostUserId))
      .orderBy(desc(groupOrders.createdAt))
      .limit(15);

    const views: GroupOrderView[] = [];
    for (const row of rows) {
      views.push(await this.hydrateGroupOrder(row));
    }
    return views;
  }

  async getGroupOrderByCode(shareCode: string): Promise<GroupOrderView> {
    const normalized = shareCode.trim().toUpperCase();
    const [row] = await this.db
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.shareCode, normalized))
      .limit(1);

    if (!row) {
      throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', `Group order "${shareCode}" was not found.`);
    }

    return this.hydrateGroupOrder(row);
  }

  async upsertGroupItem(
    shareCode: string,
    rawInput: unknown,
    authProfile?: UserProfile,
  ): Promise<{ group: GroupOrderView; participant_token: string; message: string }> {
    const input = UpsertGroupOrderItemInputSchema.parse(rawInput);
    const normalizedCode = shareCode.trim().toUpperCase();

    const [groupRow] = await this.db
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.shareCode, normalizedCode))
      .limit(1);

    if (!groupRow) {
      throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', `Group order "${shareCode}" was not found.`);
    }

    if (groupRow.status !== 'OPEN') {
      throw new AppError(
        409,
        'GROUP_ORDER_NOT_OPEN',
        groupRow.status === 'LOCKED'
          ? 'The host has locked this group order while reviewing checkout.'
          : `This group order is already ${groupRow.status.toLowerCase()}.`,
      );
    }

    const [dishJoin] = await this.db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, input.dish_id))
      .limit(1);

    if (!dishJoin) {
      throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.dish_id}" was not found.`);
    }

    const { dish, restaurant } = dishJoin;
    if (restaurant.id !== groupRow.restaurantId) {
      throw new AppError(
        400,
        'DISH_RESTAURANT_MISMATCH',
        `"${dish.name}" belongs to ${restaurant.name}, not this group order's restaurant.`,
      );
    }

    // Resolve participant: authenticated host/user OR friend by participant_token
    let participant: typeof groupOrderParticipants.$inferSelect | undefined;

    if (authProfile && authProfile.user_id === groupRow.hostUserId && !input.participant_token) {
      const [hostPart] = await this.db
        .select()
        .from(groupOrderParticipants)
        .where(
          and(
            eq(groupOrderParticipants.groupOrderId, groupRow.id),
            eq(groupOrderParticipants.isHost, true),
          ),
        )
        .limit(1);
      participant = hostPart;
    } else if (input.participant_token) {
      const [byToken] = await this.db
        .select()
        .from(groupOrderParticipants)
        .where(
          and(
            eq(groupOrderParticipants.groupOrderId, groupRow.id),
            eq(groupOrderParticipants.participantToken, input.participant_token),
          ),
        )
        .limit(1);
      participant = byToken;
    } else if (authProfile) {
      const [byUser] = await this.db
        .select()
        .from(groupOrderParticipants)
        .where(
          and(
            eq(groupOrderParticipants.groupOrderId, groupRow.id),
            eq(groupOrderParticipants.userId, authProfile.user_id),
          ),
        )
        .limit(1);
      participant = byUser;
    }

    const isHostCall =
      Boolean(participant?.isHost) ||
      Boolean(authProfile && authProfile.user_id === groupRow.hostUserId && !input.participant_token);

    // Authoritative safety profile for this participant
    const effectiveName = isHostCall && authProfile
      ? authProfile.name
      : (input.participant_name?.trim() || participant?.name || authProfile?.name || '');

    if (!effectiveName) {
      throw new AppError(
        400,
        'PARTICIPANT_NAME_REQUIRED',
        'Please enter your name before adding dishes to this group order.',
      );
    }

    const effectiveDiet: DietType = isHostCall && authProfile
      ? authProfile.diet
      : (input.diet ?? (participant?.diet as DietType | undefined) ?? authProfile?.diet ?? 'veg');

    const effectiveAllergens: string[] = isHostCall && authProfile
      ? normalizeAllergenList(authProfile.allergens)
      : normalizeAllergenList(
          input.allergens ?? participant?.allergens ?? authProfile?.allergens ?? [],
        );

    const isRemovalOnly = input.mode === 'set' && input.quantity === 0;

    if (!isRemovalOnly) {
      assertRestaurantOpen(restaurant, authProfile?.user_id ?? `guest:${effectiveName}`, this.guardrailAudit);

      // Code-level per-person diet & allergen guardrails for EVERY friend in the group!
      const participantGuardProfile: UserProfile = {
        user_id: authProfile?.user_id ?? `group_guest_${participant?.id ?? effectiveName}`,
        email: authProfile?.email ?? 'guest@group.twiggy.app',
        name: effectiveName,
        address: groupRow.deliveryAddress,
        city: normalizeCity(restaurant.city) ?? 'Bengaluru',
        lat: restaurant.lat,
        lng: restaurant.lng,
        diet: effectiveDiet,
        allergens: effectiveAllergens,
        budget: authProfile?.budget ?? 1000,
      };

      assertDishAllowedForUser(
        participantGuardProfile,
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

    if (!participant) {
      const [created] = await this.db
        .insert(groupOrderParticipants)
        .values({
          id: `gp_${randomUUID()}`,
          groupOrderId: groupRow.id,
          participantToken: `gpt_${randomUUID()}`,
          name: effectiveName,
          diet: effectiveDiet,
          allergens: effectiveAllergens,
          isHost: false,
          userId: authProfile?.user_id ?? null,
        })
        .returning();
      if (!created) {
        throw new AppError(500, 'PARTICIPANT_CREATE_FAILED', 'Could not join group order.');
      }
      participant = created;
    } else if (!isHostCall) {
      // Allow friend to update their name/diet/allergens on the fly
      const [updated] = await this.db
        .update(groupOrderParticipants)
        .set({
          name: effectiveName,
          diet: effectiveDiet,
          allergens: effectiveAllergens,
        })
        .where(eq(groupOrderParticipants.id, participant.id))
        .returning();
      if (updated) participant = updated;
    }

    const [existingItem] = await this.db
      .select()
      .from(groupOrderItems)
      .where(
        and(
          eq(groupOrderItems.groupOrderId, groupRow.id),
          eq(groupOrderItems.participantId, participant.id),
          eq(groupOrderItems.dishId, dish.id),
        ),
      )
      .limit(1);

    const nextQuantity =
      input.mode === 'set' ? input.quantity : (existingItem?.quantity ?? 0) + input.quantity;

    let message: string;
    const now = new Date();

    if (nextQuantity <= 0) {
      if (existingItem) {
        await this.db.delete(groupOrderItems).where(eq(groupOrderItems.id, existingItem.id));
      }
      message = `Removed "${dish.name}" for ${participant.name}.`;
    } else if (existingItem) {
      await this.db
        .update(groupOrderItems)
        .set({ quantity: nextQuantity, updatedAt: now })
        .where(eq(groupOrderItems.id, existingItem.id));
      message = `Updated "${dish.name}" quantity to ${nextQuantity} for ${participant.name}.`;
    } else {
      await this.db.insert(groupOrderItems).values({
        id: `gi_${randomUUID()}`,
        groupOrderId: groupRow.id,
        participantId: participant.id,
        dishId: dish.id,
        quantity: nextQuantity,
        createdAt: now,
        updatedAt: now,
      });
      message = `${participant.name} added ${nextQuantity}x "${dish.name}".`;
    }

    await this.db
      .update(groupOrders)
      .set({ updatedAt: now })
      .where(eq(groupOrders.id, groupRow.id));

    const view = await this.getGroupOrderByCode(normalizedCode);
    this.broadcast(view);
    return { group: view, participant_token: participant.participantToken, message };
  }

  async setGroupLock(
    hostProfile: UserProfile,
    shareCode: string,
    locked: boolean,
  ): Promise<GroupOrderView> {
    const normalizedCode = shareCode.trim().toUpperCase();
    const [groupRow] = await this.db
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.shareCode, normalizedCode))
      .limit(1);

    if (!groupRow) {
      throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', `Group order "${shareCode}" was not found.`);
    }

    if (groupRow.hostUserId !== hostProfile.user_id) {
      throw new AppError(403, 'FORBIDDEN', 'Only the group host can lock or unlock this group order.');
    }

    if (groupRow.status === 'PLACED' || groupRow.status === 'CANCELLED') {
      throw new AppError(
        409,
        'GROUP_ORDER_CLOSED',
        `Cannot change lock state because group order is already ${groupRow.status}.`,
      );
    }

    await this.db
      .update(groupOrders)
      .set({ status: locked ? 'LOCKED' : 'OPEN', updatedAt: new Date() })
      .where(eq(groupOrders.id, groupRow.id));

    const view = await this.getGroupOrderByCode(normalizedCode);
    this.broadcast(view);
    return view;
  }

  async checkoutGroupOrder(
    hostProfile: UserProfile,
    shareCode: string,
    rawInput: unknown,
    now: Date = new Date(),
  ): Promise<{ order: OrderView; group: GroupOrderView; message: string }> {
    const input = CheckoutGroupOrderInputSchema.parse(rawInput ?? {});
    const normalizedCode = shareCode.trim().toUpperCase();

    const [groupRow] = await this.db
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.shareCode, normalizedCode))
      .limit(1);

    if (!groupRow) {
      throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', `Group order "${shareCode}" was not found.`);
    }

    if (groupRow.hostUserId !== hostProfile.user_id) {
      throw new AppError(403, 'FORBIDDEN', 'Only the group host can place the final order.');
    }

    if (groupRow.status === 'PLACED' || groupRow.status === 'CANCELLED') {
      throw new AppError(
        409,
        'GROUP_ORDER_ALREADY_FINALIZED',
        `This group order is already ${groupRow.status.toLowerCase()}.`,
      );
    }

    const view = await this.hydrateGroupOrder(groupRow);
    if (view.items.length === 0) {
      throw new AppError(400, 'EMPTY_GROUP_CART', 'Add at least one dish before placing the group order.');
    }

    const [restaurant] = await this.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, groupRow.restaurantId))
      .limit(1);

    if (!restaurant) {
      throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'Restaurant no longer exists.');
    }

    assertRestaurantOpen(restaurant, hostProfile.user_id, this.guardrailAudit);

    const deliveryAddress = input.delivery_address ?? groupRow.deliveryAddress ?? hostProfile.address;
    assertSafeDeliveryAddress(
      deliveryAddress,
      hostProfile.address,
      hostProfile.user_id,
      this.guardrailAudit,
    );

    // Re-validate every item against its own participant's diet & allergen profile
    const participantsById = new Map(view.participants.map((p) => [p.participant_id, p]));
    for (const item of view.items) {
      const part = participantsById.get(item.participant_id);
      if (!part) continue;
      const partProfile: UserProfile = {
        user_id: part.is_host ? hostProfile.user_id : `group_guest_${part.participant_id}`,
        email: hostProfile.email,
        name: part.participant_name,
        address: deliveryAddress,
        city: normalizeCity(restaurant.city) ?? 'Bengaluru',
        lat: restaurant.lat,
        lng: restaurant.lng,
        diet: part.diet,
        allergens: part.allergens,
        budget: hostProfile.budget,
      };
      assertDishAllowedForUser(
        partProfile,
        {
          id: item.dish_id,
          name: item.dish_name,
          vegType: item.veg_type,
          jainFriendly: item.jain_friendly,
          allergens: item.allergens,
        },
        this.guardrailAudit,
      );
    }

    if (view.requires_high_value_confirmation && !input.high_value_confirmed) {
      const details = { total: view.total, threshold: HIGH_VALUE_THRESHOLD_INR };
      this.guardrailAudit?.record('HIGH_VALUE_CONFIRMATION_REQUIRED', details, hostProfile.user_id);
      throw new AppError(
        428,
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        `Group order total ₹${view.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Confirm this high-value group order explicitly before placing.`,
        details,
      );
    }

    // Aggregate identical dishes across participants for the kitchen order line items
    const mergedByDish = new Map<
      string,
      {
        dishId: string;
        dishName: string;
        vegType: VegType;
        jainFriendly: boolean;
        spiceLevel: number;
        allergens: string[];
        unitPrice: number;
        quantity: number;
        prepMinutes: number;
      }
    >();

    for (const item of view.items) {
      const prev = mergedByDish.get(item.dish_id);
      if (prev) {
        prev.quantity += item.quantity;
      } else {
        mergedByDish.set(item.dish_id, {
          dishId: item.dish_id,
          dishName: item.dish_name,
          vegType: item.veg_type,
          jainFriendly: item.jain_friendly,
          spiceLevel: item.spice_level,
          allergens: item.allergens,
          unitPrice: item.unit_price,
          quantity: item.quantity,
          prepMinutes: item.prep_minutes,
        });
      }
    }

    const activeNames = view.participants
      .filter((p) => p.item_count > 0)
      .map((p) => p.participant_name);

    const orderId = `ord_${randomUUID()}`;
    const nextTransitionAt = this.simulator.getNextTransitionAt(now);
    const placedNote = `Group order (${view.share_code}) placed at ${restaurant.name} for ${activeNames.join(', ')} (${activeNames.length} ${activeNames.length === 1 ? 'person' : 'people'}).`;

    await this.db.transaction(async (tx) => {
      await tx.insert(orders).values({
        id: orderId,
        userId: hostProfile.user_id,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        status: 'PLACED',
        subtotal: view.subtotal,
        deliveryFee: view.delivery_fee,
        taxes: view.taxes,
        total: view.total,
        deliveryAddress,
        estimatedDeliveryMinutes: view.estimated_delivery_minutes ?? 30,
        nextTransitionAt,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(orderItems).values(
        Array.from(mergedByDish.values()).map((item) => ({
          id: `oi_${randomUUID()}`,
          orderId,
          dishId: item.dishId,
          dishName: item.dishName,
          vegType: item.vegType,
          jainFriendly: item.jainFriendly,
          spiceLevel: item.spiceLevel,
          allergens: item.allergens,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          lineTotal: item.unitPrice * item.quantity,
          prepMinutes: item.prepMinutes,
        })),
      );

      await tx.insert(orderEvents).values({
        id: `evt_${randomUUID()}`,
        orderId,
        status: 'PLACED',
        note: placedNote,
        createdAt: now,
      });

      await tx
        .update(groupOrders)
        .set({
          status: 'PLACED',
          deliveryAddress,
          placedOrderId: orderId,
          updatedAt: now,
        })
        .where(eq(groupOrders.id, groupRow.id));
    });

    this.simulator.emitUpdate({
      order_id: orderId,
      user_id: hostProfile.user_id,
      status: 'PLACED',
      note: placedNote,
      timestamp: now.toISOString(),
    });

    const updatedGroup = await this.getGroupOrderByCode(normalizedCode);
    this.broadcast(updatedGroup);

    const orderView: OrderView = {
      order_id: orderId,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      status: 'PLACED' as OrderStatus,
      items: Array.from(mergedByDish.values()).map((item) => ({
        dish_id: item.dishId,
        dish_name: item.dishName,
        restaurant_id: restaurant.id,
        veg_type: item.vegType,
        jain_friendly: item.jainFriendly,
        spice_level: item.spiceLevel,
        allergens: item.allergens,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        line_total: item.unitPrice * item.quantity,
        prep_minutes: item.prepMinutes,
      })),
      subtotal: view.subtotal,
      delivery_fee: view.delivery_fee,
      taxes: view.taxes,
      total: view.total,
      delivery_address: deliveryAddress,
      estimated_delivery_minutes: view.estimated_delivery_minutes ?? 30,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      events: [
        {
          status: 'PLACED',
          note: placedNote,
          created_at: now.toISOString(),
        },
      ],
    };

    return {
      order: orderView,
      group: updatedGroup,
      message: `Group order placed at ${restaurant.name}! Order ID: ${orderId}.`,
    };
  }

  private async hydrateGroupOrder(
    groupRow: typeof groupOrders.$inferSelect,
  ): Promise<GroupOrderView> {
    const [restaurant] = await this.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, groupRow.restaurantId))
      .limit(1);

    if (!restaurant) {
      throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'Group order restaurant not found.');
    }

    const [hostProfileRow] = await this.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, groupRow.hostUserId))
      .limit(1);

    const participantRows = await this.db
      .select()
      .from(groupOrderParticipants)
      .where(eq(groupOrderParticipants.groupOrderId, groupRow.id))
      .orderBy(desc(groupOrderParticipants.isHost), asc(groupOrderParticipants.createdAt));

    const rawItems = await this.db
      .select()
      .from(groupOrderItems)
      .where(eq(groupOrderItems.groupOrderId, groupRow.id))
      .orderBy(asc(groupOrderItems.createdAt));

    const dishIds = Array.from(new Set(rawItems.map((i) => i.dishId)));
    const dishRows =
      dishIds.length > 0
        ? await this.db.select().from(dishes).where(inArray(dishes.id, dishIds))
        : [];
    const dishMap = new Map(dishRows.map((d) => [d.id, d]));
    const participantMap = new Map(participantRows.map((p) => [p.id, p]));

    const items: GroupOrderItemView[] = [];
    for (const row of rawItems) {
      const dish = dishMap.get(row.dishId);
      const part = participantMap.get(row.participantId);
      if (!dish || !part) continue;
      items.push({
        item_id: row.id,
        participant_id: part.id,
        participant_name: part.name,
        participant_diet: part.diet as DietType,
        dish_id: dish.id,
        dish_name: dish.name,
        veg_type: dish.vegType as VegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        unit_price: dish.price,
        quantity: row.quantity,
        line_total: dish.price * row.quantity,
        prep_minutes: dish.prepMinutes,
      });
    }

    const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
    const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
    const pricing = calculateOrderPricing(subtotal);
    const totalFees = pricing.deliveryFee + pricing.taxes;

    const participantSubtotals = participantRows.map((p) =>
      items.filter((i) => i.participant_id === p.id).reduce((sum, i) => sum + i.line_total, 0),
    );
    const feeShares = allocateGroupFeeShares(participantSubtotals, totalFees);

    const participants: GroupParticipantSplitView[] = participantRows.map((p, idx) => {
      const pItems = items.filter((i) => i.participant_id === p.id);
      const pSub = participantSubtotals[idx] ?? 0;
      const pFees = feeShares[idx] ?? 0;
      return {
        participant_id: p.id,
        participant_name: p.name,
        diet: p.diet as DietType,
        allergens: p.allergens,
        is_host: p.isHost,
        item_count: pItems.reduce((sum, i) => sum + i.quantity, 0),
        subtotal: pSub,
        share_of_fees: pFees,
        total_share: pSub + pFees,
      };
    });

    let estimatedDeliveryMinutes: number | null = null;
    if (items.length > 0) {
      const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
      const eta = calculateDeliveryEtaMinutes(
        maxPrep,
        { lat: restaurant.lat, lng: restaurant.lng },
        {
          lat: hostProfileRow?.lat ?? restaurant.lat,
          lng: hostProfileRow?.lng ?? restaurant.lng,
        },
      );
      estimatedDeliveryMinutes = eta.totalEtaMinutes;
    }

    return {
      group_id: groupRow.id,
      share_code: groupRow.shareCode,
      title: groupRow.title,
      status: groupRow.status as GroupOrderStatus,
      host_user_id: groupRow.hostUserId,
      host_name: groupRow.hostName,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      restaurant_cuisine: restaurant.cuisine,
      restaurant_city: restaurant.city,
      restaurant_is_open: restaurant.isOpen,
      delivery_address: groupRow.deliveryAddress,
      items,
      participants,
      item_count: itemCount,
      subtotal: pricing.subtotal,
      delivery_fee: pricing.deliveryFee,
      taxes: pricing.taxes,
      total: pricing.total,
      estimated_delivery_minutes: estimatedDeliveryMinutes,
      requires_high_value_confirmation: pricing.total > HIGH_VALUE_THRESHOLD_INR,
      placed_order_id: groupRow.placedOrderId ?? null,
      created_at: groupRow.createdAt.toISOString(),
      updated_at: groupRow.updatedAt.toISOString(),
    };
  }
}
