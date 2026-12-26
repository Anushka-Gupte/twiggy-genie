'use client';

import type { OrderView } from '@twiggy/shared';
import { Package, Sparkles } from 'lucide-react';
import { LiveOrderTracker } from '../LiveOrderTracker';

interface OrdersViewProps {
  token: string;
  orders: OrderView[];
  onRefreshOrders: () => void;
  onReorderWithGenie: (prompt: string) => void;
  onBrowseFood: () => void;
}

export function OrdersView({
  token,
  orders,
  onRefreshOrders,
  onReorderWithGenie,
  onBrowseFood,
}: OrdersViewProps) {
  const activeOrders = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED',
  );
  const pastOrders = orders.filter(
    (o) => o.status === 'DELIVERED' || o.status === 'CANCELLED',
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-16 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
          My Orders &amp; Live Tracking
        </h1>
        <p className="text-sm text-[#6B6560]">
          Real-time order updates pushed live from Twiggy kitchens.
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-12 text-center space-y-3">
          <Package className="w-10 h-10 mx-auto text-[#858585]" />
          <h2 className="font-display font-bold text-lg text-[#252525]">No orders yet</h2>
          <p className="text-sm text-[#6B6560]">
            Once you place an order, live kitchen and delivery milestones will stream here.
          </p>
          <button
            type="button"
            onClick={onBrowseFood}
            className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white font-semibold px-5 py-2.5 text-sm transition-colors"
          >
            Explore Food
          </button>
        </div>
      ) : (
        <>
          {activeOrders.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display font-bold text-lg text-[#252525]">
                Active Orders ({activeOrders.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
            </section>
          )}

          {pastOrders.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display font-bold text-lg text-[#252525]">
                Past Orders ({pastOrders.length})
              </h2>
              <div className="space-y-3">
                {pastOrders.map((order) => {
                  const summary = order.items
                    .map((i) => `${i.quantity}x ${i.dish_name}`)
                    .join(', ');
                  return (
                    <div
                      key={order.order_id}
                      className="bg-white rounded-2xl border border-[#E9E2DA] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-bold text-base text-[#252525]">
                            {order.restaurant_name}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              order.status === 'DELIVERED'
                                ? 'bg-[#EBF7F1] text-[#26845B]'
                                : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {order.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#6B6560]">{summary}</p>
                        <p className="text-[11px] text-[#858585]">
                          {new Date(order.created_at).toLocaleString()} · {order.delivery_address}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-display font-bold text-base text-[#252525]">
                          ₹{order.total}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onReorderWithGenie(
                              `Order my usual from ${order.restaurant_name}: ${summary}`,
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] hover:bg-[#F36B43] text-[#F36B43] hover:text-white px-3.5 py-1.5 text-xs font-semibold transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5" /> Reorder
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
