'use client';

import { ArrowRight, Package, Receipt, Sparkles, Truck } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { LiveOrderTracker } from '@/components/LiveOrderTracker';
import { Breadcrumbs, ProtectedRoute } from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';

function OrdersPageContent() {
  const { token, orders, refreshCartAndOrders } = useApp();

  useEffect(() => {
    void refreshCartAndOrders();
  }, [refreshCartAndOrders]);

  const activeOrders = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED',
  );
  const pastOrders = orders.filter(
    (o) => o.status === 'DELIVERED' || o.status === 'CANCELLED',
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-16 space-y-8">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'My Orders' }]} />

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
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/explore"
              className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white font-semibold px-5 py-2.5 text-sm transition-colors"
            >
              Explore Food
            </Link>
            <Link
              href="/genie"
              className="rounded-full border border-[#E9E2DA] hover:border-[#252525] text-[#252525] font-semibold px-5 py-2.5 text-sm transition-colors"
            >
              Order with Genie
            </Link>
          </div>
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
                  <div key={order.order_id} className="space-y-2">
                    <LiveOrderTracker
                      orderId={order.order_id}
                      token={token!}
                      initialOrder={order}
                      onOrderChanged={() => void refreshCartAndOrders()}
                    />
                    <div className="flex items-center justify-between gap-2 px-1">
                      <Link
                        href={`/orders/${encodeURIComponent(order.order_id)}/track`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#F36B43] hover:underline"
                      >
                        <Truck className="w-3.5 h-3.5" /> Open Live Tracker
                      </Link>
                      <Link
                        href={`/orders/${encodeURIComponent(order.order_id)}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#252525] hover:text-[#F36B43]"
                      >
                        <Receipt className="w-3.5 h-3.5" /> View Details{' '}
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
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
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/orders/${encodeURIComponent(order.order_id)}`}
                            className="font-display font-bold text-base text-[#252525] hover:text-[#F36B43] transition-colors"
                          >
                            {order.restaurant_name}
                          </Link>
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

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <span className="font-display font-bold text-base text-[#252525] mr-1">
                          ₹{order.total}
                        </span>
                        <Link
                          href={`/orders/${encodeURIComponent(order.order_id)}`}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E9E2DA] hover:border-[#252525] px-3.5 py-1.5 text-xs font-semibold text-[#252525] transition-colors"
                        >
                          <Receipt className="w-3.5 h-3.5" /> Details
                        </Link>
                        <Link
                          href={`/genie?q=${encodeURIComponent(`Order my usual from ${order.restaurant_name}: ${summary}`)}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] hover:bg-[#F36B43] text-[#F36B43] hover:text-white px-3.5 py-1.5 text-xs font-semibold transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5" /> Reorder
                        </Link>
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

export default function OrdersPage() {
  return (
    <ProtectedRoute>
      <OrdersPageContent />
    </ProtectedRoute>
  );
}
