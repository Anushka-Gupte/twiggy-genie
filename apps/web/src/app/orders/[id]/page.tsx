'use client';

import { CANCELLABLE_ORDER_STATUSES, type OrderView } from '@twiggy/shared';
import {
  ArrowRight,
  Clock,
  Loader2,
  MapPin,
  Sparkles,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Breadcrumbs,
  ErrorStatePanel,
  ProtectedRoute,
  SmartBackButton,
} from '@/components/NavigationChrome';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { useApp } from '@/context/AppContext';
import { ApiClientError, cancelUserOrder, trackUserOrder } from '@/lib/api-client';
import { parseDishVariant } from '@/lib/dish-grouping';
import { getDishImage } from '@/lib/food-images';

function OrderDetailsContent() {
  const params = useParams<{ id: string }>();
  const orderId = decodeURIComponent(params.id || '');
  const { token, refreshCartAndOrders, showToast, handleApiError } = useApp();

  const [order, setOrder] = useState<OrderView | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadOrder = useCallback(
    (background = false) => {
      if (!token) return;
      let cancelled = false;
      if (!background) {
        setLoading(true);
        setError(null);
        setNotFound(false);
      }

      trackUserOrder(token, orderId)
        .then((res) => {
          if (!cancelled) setOrder(res.order);
        })
        .catch((err) => {
          if (cancelled || background) return;
          if (err instanceof ApiClientError && (err.status === 404 || err.status === 403)) {
            setNotFound(true);
          } else {
            setError(handleApiError(err, 'Unable to load order details.'));
          }
        })
        .finally(() => {
          if (!cancelled && !background) setLoading(false);
        });

      return () => {
        cancelled = true;
      };
    },
    [token, orderId, handleApiError],
  );

  useEffect(() => {
    return loadOrder(false);
  }, [loadOrder]);

  async function handleCancel() {
    if (!token || !order) return;
    setCancelling(true);
    try {
      const res = await cancelUserOrder(token, order.order_id, 'Cancelled from Order Details');
      setOrder((prev) => (prev ? { ...prev, status: res.status } : prev));
      await refreshCartAndOrders();
      loadOrder(true);
      showToast('Order cancelled');
    } catch (err) {
      showToast(handleApiError(err, 'Could not cancel order'), 'error');
    } finally {
      setCancelling(false);
    }
  }

  if (loading && !order) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16">
        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-7 h-7 text-[#F36B43] animate-spin" />
          <p className="text-sm font-semibold text-[#252525]">Loading order details...</p>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <ErrorStatePanel
        title="Order not found"
        message={`We couldn't find order "${orderId}" in your account.`}
        primaryHref="/orders"
        primaryLabel="Back to My Orders"
      />
    );
  }

  if (error || !order) {
    return (
      <ErrorStatePanel
        title="Unable to load order details"
        message={error || 'Something went wrong while fetching this order.'}
        primaryHref="/orders"
        primaryLabel="Back to My Orders"
        onRetry={() => loadOrder(false)}
      />
    );
  }

  const isActive = order.status !== 'DELIVERED' && order.status !== 'CANCELLED';
  const canCancel = CANCELLABLE_ORDER_STATUSES.includes(order.status);
  const shortId = order.order_id.slice(0, 12);
  const summary = order.items.map((i) => `${i.quantity}x ${i.dish_name}`).join(', ');

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton label="Back to My Orders" fallbackHref="/orders" preferHistory={false} />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'My Orders', href: '/orders' },
            { label: `Order #${shortId}` },
          ]}
        />
      </div>

      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  order.status === 'DELIVERED'
                    ? 'bg-[#EBF7F1] text-[#26845B]'
                    : order.status === 'CANCELLED'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-[#FFF0EB] text-[#F36B43]'
                }`}
              >
                {order.status.replaceAll('_', ' ')}
              </span>
              <span className="text-xs font-mono text-[#858585]">#{order.order_id}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#252525]">
              {order.restaurant_name}
            </h1>
            <p className="text-xs text-[#6B6560]">
              Placed on {new Date(order.created_at).toLocaleString()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isActive && (
              <Link
                href={`/orders/${encodeURIComponent(order.order_id)}/track`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2 text-xs font-semibold transition-colors"
              >
                <Truck className="w-3.5 h-3.5" /> Track Live <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            <Link
              href={`/restaurants/${encodeURIComponent(order.restaurant_id)}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E2DA] hover:border-[#252525] px-4 py-2 text-xs font-semibold text-[#252525] transition-colors"
            >
              <Store className="w-3.5 h-3.5" /> View Restaurant
            </Link>
            <Link
              href={`/genie?q=${encodeURIComponent(`Order my usual from ${order.restaurant_name}: ${summary}`)}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] hover:bg-[#F36B43] text-[#F36B43] hover:text-white px-4 py-2 text-xs font-semibold transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" /> Reorder
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-3 border-t border-[#F3ECE4] text-xs text-[#6B6560]">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#F36B43]" />
            {order.delivery_address}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#F36B43]" />
            ETA ~{order.estimated_delivery_minutes} mins
          </span>
          {canCancel && (
            <button
              type="button"
              disabled={cancelling}
              onClick={() => void handleCancel()}
              className="ml-auto inline-flex items-center gap-1 text-red-600 hover:underline font-semibold disabled:opacity-50"
            >
              <XCircle className="w-3.5 h-3.5" />
              {cancelling ? 'Cancelling...' : 'Cancel order'}
            </button>
          )}
        </div>
      </div>

      {/* Itemized Receipt & Bill Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E9E2DA] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#F3ECE4]">
            <h2 className="font-display font-bold text-sm text-[#252525]">
              Items Ordered ({order.items.reduce((sum, i) => sum + i.quantity, 0)})
            </h2>
          </div>
          <div className="divide-y divide-[#F3ECE4]">
            {order.items.map((item) => {
              const parsed = parseDishVariant(item.dish_name);
              return (
                <div key={item.dish_id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <SafeFoodImage
                      src={getDishImage(item.dish_id, item.dish_name)}
                      alt={item.dish_name}
                      className="w-12 h-12 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-semibold text-sm text-[#252525] truncate">
                          {item.quantity}x {parsed.baseName}
                        </p>
                        <span className="rounded-full bg-[#FFF0EB] text-[#C84A24] px-2 py-0.5 text-[10px] font-semibold">
                          {parsed.variantLabel}
                        </span>
                      </div>
                      <p className="text-xs text-[#858585]">₹{item.unit_price} each</p>
                    </div>
                  </div>
                  <span className="font-display font-bold text-sm text-[#252525] shrink-0">
                    ₹{item.line_total}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-3">
            <h2 className="font-display font-bold text-sm text-[#252525]">Bill Details</h2>
            <div className="space-y-2 text-xs border-y border-[#F3ECE4] py-3">
              <div className="flex justify-between text-[#6B6560]">
                <span>Subtotal</span>
                <span>₹{order.subtotal}</span>
              </div>
              <div className="flex justify-between text-[#6B6560]">
                <span>Delivery fee</span>
                <span>{order.delivery_fee === 0 ? 'FREE' : `₹${order.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between text-[#6B6560]">
                <span>GST (5%)</span>
                <span>₹{order.taxes}</span>
              </div>
              <div className="flex justify-between font-display font-bold text-base text-[#252525] pt-2 border-t border-[#F3ECE4]">
                <span>Total Paid</span>
                <span>₹{order.total}</span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-3">
            <h2 className="font-display font-bold text-sm text-[#252525]">Status History</h2>
            <ol className="space-y-2.5 border-l-2 border-[#FFF0EB] pl-3.5 text-xs">
              {order.events.map((ev, idx) => (
                <li key={`${ev.status}-${idx}`} className="relative">
                  <span className="w-2 h-2 rounded-full bg-[#F36B43] absolute -left-[19px] top-1" />
                  <p className="font-semibold text-[#252525]">{ev.status.replaceAll('_', ' ')}</p>
                  <p className="text-[#6B6560]">{ev.note}</p>
                  <p className="text-[11px] text-[#858585]">
                    {new Date(ev.created_at).toLocaleTimeString()}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OrderDetailsPage() {
  return (
    <ProtectedRoute>
      <OrderDetailsContent />
    </ProtectedRoute>
  );
}
