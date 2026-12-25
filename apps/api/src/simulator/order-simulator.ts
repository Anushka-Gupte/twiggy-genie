import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { ACTIVE_ORDER_LIFECYCLE, type OrderStatus } from '@twiggy/shared';
import { and, eq, inArray, lte } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { orderEvents, orders } from '../db/schema.js';

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order placed with Twiggy.',
  ACCEPTED: 'Restaurant accepted your order.',
  PREPARING: 'Kitchen is preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner has picked up your order and is on the way.',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order was cancelled.',
};

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: 'ACCEPTED',
  ACCEPTED: 'PREPARING',
  PREPARING: 'OUT_FOR_DELIVERY',
  OUT_FOR_DELIVERY: 'DELIVERED',
};

export interface OrderStatusBroadcast {
  order_id: string;
  user_id: string;
  status: OrderStatus;
  note: string;
  timestamp: string;
}

/**
 * Persisted timestamp-driven order status simulator.
 * Advances active orders through PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
 * and broadcasts SSE updates to subscribers.
 */
export class OrderSimulator {
  private readonly emitter = new EventEmitter();
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;

  constructor(
    private readonly db: AppDatabase,
    private readonly stepSeconds: number = 15,
  ) {
    this.emitter.setMaxListeners(200);
  }

  getStepSeconds(): number {
    return this.stepSeconds;
  }

  getNextTransitionAt(from: Date = new Date()): Date {
    return new Date(from.getTime() + this.stepSeconds * 1000);
  }

  emitUpdate(payload: OrderStatusBroadcast): void {
    this.emitter.emit(`order:${payload.order_id}`, payload);
    this.emitter.emit(`user:${payload.user_id}`, payload);
  }

  subscribeToOrder(
    orderId: string,
    listener: (payload: OrderStatusBroadcast) => void,
  ): () => void {
    const channel = `order:${orderId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }

  async advanceDueOrders(now: Date = new Date()): Promise<OrderStatusBroadcast[]> {
    const dueOrders = await this.db
      .select()
      .from(orders)
      .where(
        and(
          inArray(orders.status, ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY']),
          lte(orders.nextTransitionAt, now),
        ),
      );

    const updates: OrderStatusBroadcast[] = [];

    for (const order of dueOrders) {
      let currentStatus = order.status as OrderStatus;
      let transitionAt = order.nextTransitionAt ?? now;

      // Catch up cleanly across one or multiple due steps (e.g., after downtime or fast-forward in tests)
      while (transitionAt <= now) {
        const nextStatus = NEXT_STATUS[currentStatus];
        if (!nextStatus) break;

        const isTerminal =
          nextStatus === ACTIVE_ORDER_LIFECYCLE[ACTIVE_ORDER_LIFECYCLE.length - 1];
        const nextDue = isTerminal ? null : this.getNextTransitionAt(transitionAt);
        const note = STATUS_NOTES[nextStatus];

        const [updated] = await this.db
          .update(orders)
          .set({
            status: nextStatus,
            nextTransitionAt: nextDue,
            updatedAt: transitionAt,
          })
          .where(and(eq(orders.id, order.id), eq(orders.status, currentStatus)))
          .returning();

        if (!updated) break;

        await this.db.insert(orderEvents).values({
          id: `evt_${randomUUID()}`,
          orderId: order.id,
          status: nextStatus,
          note,
          createdAt: transitionAt,
        });

        const broadcast: OrderStatusBroadcast = {
          order_id: order.id,
          user_id: order.userId,
          status: nextStatus,
          note,
          timestamp: transitionAt.toISOString(),
        };
        updates.push(broadcast);
        this.emitUpdate(broadcast);

        currentStatus = nextStatus;
        if (!nextDue) break;
        transitionAt = nextDue;
      }
    }

    return updates;
  }

  start(pollIntervalMs: number = 2000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.isTicking) return;
      this.isTicking = true;
      this.advanceDueOrders()
        .catch((err) => console.error('OrderSimulator tick error:', err))
        .finally(() => {
          this.isTicking = false;
        });
    }, pollIntervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
