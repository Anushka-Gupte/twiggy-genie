'use client';

import type { OrderView, ViewCartOutput } from '@twiggy/shared';
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { LiveOrderTracker } from './LiveOrderTracker';

interface CartSidebarProps {
  token: string;
  cartData: ViewCartOutput | null;
  orders: OrderView[];
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onRefreshOrders: () => void;
}

export function CartSidebar({
  token,
  cartData,
  orders,
  busy,
  onUpdateQty,
  onClearCart,
  onRefreshOrders,
}: CartSidebarProps) {
  const cart = cartData?.cart;
  const activeOrders = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED',
  );
  const pastOrders = orders
    .filter((o) => o.status === 'DELIVERED' || o.status === 'CANCELLED')
    .slice(0, 3);

  return (
    <aside className="w-full lg:w-96 border-t lg:border-t-0 lg:border-l border-stone-200 bg-white flex flex-col overflow-y-auto">
      <div className="p-4 border-b border-stone-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-orange-600" />
          <h2 className="font-bold text-sm text-stone-900">Live Cart</h2>
          {cart && cart.item_count > 0 && (
            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-700">
              {cart.item_count}
            </span>
          )}
        </div>
        {cart && cart.item_count > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={onClearCart}
            className="text-xs text-stone-500 hover:text-red-600 inline-flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      <div className="p-4 space-y-4 flex-1">
        {!cart || cart.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-stone-500">
            <ShoppingBag className="w-8 h-8 mx-auto text-stone-300 mb-2" />
            <p className="text-sm font-medium text-stone-700">Your cart is empty</p>
            <p className="text-xs mt-1">
              Ask Genie for spicy veg meals, Jain lunches, or biryani under your budget.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-stone-900">{cart.restaurant_name}</span>
              {cart.estimated_delivery_minutes !== null && (
                <span className="inline-flex items-center gap-1 text-stone-500">
                  <Clock className="w-3 h-3" /> {cart.estimated_delivery_minutes} mins
                </span>
              )}
            </div>

            <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl overflow-hidden">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-stone-900 truncate">
                      {item.dish_name}
                    </div>
                    <div className="text-[11px] text-stone-500">
                      ₹{item.unit_price} · Spice {item.spice_level}/5
                      {item.jain_friendly ? ' · Jain' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                      aria-label={`Decrease quantity of ${item.dish_name}`}
                      className="w-6 h-6 rounded-md border border-stone-300 flex items-center justify-center hover:bg-stone-100"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center text-xs font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                      aria-label={`Increase quantity of ${item.dish_name}`}
                      className="w-6 h-6 rounded-md border border-stone-300 flex items-center justify-center hover:bg-stone-100"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <span className="w-12 text-right text-xs font-semibold text-stone-900">
                      ₹{item.line_total}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Delivery fee</span>
                <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>GST (5%)</span>
                <span>₹{cart.taxes}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-stone-900 pt-1.5 border-t border-stone-200">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            {cartData?.exceeds_budget && (
              <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Exceeds your default budget of ₹{cartData.user_budget}.
                </span>
              </div>
            )}

            {cartData?.requires_high_value_confirmation && (
              <div className="rounded-lg bg-red-50 border border-red-300 px-3 py-2 text-xs text-red-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  High-value guardrail: orders above ₹2,000 require an explicit second confirmation.
                </span>
              </div>
            )}
          </div>
        )}

        {activeOrders.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-stone-200">
            <h3 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Live Order Tracking
            </h3>
            {activeOrders.map((order) => (
              <LiveOrderTracker
                key={order.order_id}
                orderId={order.order_id}
                token={token}
                initialOrder={order}
                onOrderChanged={onRefreshOrders}
              />
            ))}
          </div>
        )}

        {pastOrders.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-stone-200">
            <h3 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Recent Orders (Genie Memory)
            </h3>
            {pastOrders.map((order) => (
              <div
                key={order.order_id}
                className="rounded-lg border border-stone-200 p-2.5 text-xs space-y-0.5"
              >
                <div className="flex justify-between font-semibold text-stone-800">
                  <span>{order.restaurant_name}</span>
                  <span>₹{order.total}</span>
                </div>
                <div className="text-[11px] text-stone-500 truncate">
                  {order.items.map((i) => `${i.quantity}x ${i.dish_name}`).join(', ')}
                </div>
                <div className="text-[10px] font-medium text-stone-400">{order.status}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
