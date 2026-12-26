'use client';

import type { OrderView } from '@twiggy/shared';
import { ArrowRight, CheckCircle2, Clock, MapPin, Receipt } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ErrorStatePanel, ProtectedRoute } from '@/components/NavigationChrome';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { useApp } from '@/context/AppContext';
import { ApiClientError, trackUserOrder } from '@/lib/api-client';
import { getDishImage } from '@/lib/food-images';

function OrderConfirmationContent() {
  const params = useParams<{ id: string }>();
  const orderId = decodeURIComponent(params.id || '');
  const { token, handleApiError } = useApp();

  const [order, setOrder] = useState<OrderView | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrder = useCallback(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotFound(false);

    trackUserOrder(token, orderId)
      .then((res) => {
        if (!cancelled) setOrder(res.order);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && (err.status === 404 || err.status === 403)) {
          setNotFound(true);
        } else {
          setError(handleApiError(err, 'Unable to load order confirmation.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, orderId, handleApiError]);

  useEffect(() => {
    return loadOrder();
  }, [loadOrder]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14 space-y-4">
        <div className="h-44 rounded-3xl bg-white border border-[#E9E2DA] animate-pulse" />
        <div className="h-56 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
      </div>
    );
  }

  if (notFound) {
    return (
      <ErrorStatePanel
        title="Order not found"
        message={`We couldn't find an order with ID "${orderId}" in your account.`}
        primaryHref="/orders"
        primaryLabel="View My Orders"
      />
    );
  }

  if (error || !order) {
    return (
      <ErrorStatePanel
        title="Could not load confirmation"
        message={error || 'Unable to load this order right now.'}
        primaryHref="/orders"
        primaryLabel="Go to My Orders"
        onRetry={loadOrder}
      />
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 pb-24 md:pb-16 space-y-6">
      <div className="bg-white rounded-3xl border border-[#E9E2DA] p-7 sm:p-9 text-center space-y-4 shadow-[0_10px_30px_rgba(37,37,37,0.05)]">
        <div className="w-16 h-16 rounded-2xl bg-[#EBF7F1] text-[#26845B] flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#26845B]">
            Order Confirmed · {order.status.replaceAll('_', ' ')}
          </p>
          <h1 className="font-display text-3xl font-bold text-[#252525]">
            Your order is with {order.restaurant_name}!
          </h1>
          <p className="text-xs text-[#858585] font-mono">Order ID: {order.order_id}</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[#6B6560] pt-1">
          <span className="inline-flex items-center gap-1 font-semibold text-[#252525]">
            <Clock className="w-3.5 h-3.5 text-[#F36B43]" />
            ETA ~{order.estimated_delivery_minutes} mins
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[#F36B43]" />
            {order.delivery_address}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href={`/orders/${encodeURIComponent(order.order_id)}/track`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white font-bold px-6 py-3 text-sm shadow-md shadow-[#F36B43]/30 transition-colors"
          >
            Track Live Order <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href={`/orders/${encodeURIComponent(order.order_id)}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E2DA] hover:border-[#252525] bg-white text-[#252525] font-semibold px-5 py-3 text-sm transition-colors"
          >
            <Receipt className="w-4 h-4" /> View Order Details
          </Link>
        </div>
      </div>

      {/* Confirmed Items Summary */}
      <div className="bg-white rounded-2xl border border-[#E9E2DA] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#F3ECE4] flex items-center justify-between">
          <h2 className="font-display font-bold text-sm text-[#252525]">Order Summary</h2>
          <span className="font-display font-bold text-base text-[#252525]">₹{order.total}</span>
        </div>
        <div className="divide-y divide-[#F3ECE4]">
          {order.items.map((item) => (
            <div key={item.dish_id} className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <SafeFoodImage
                  src={getDishImage(item.dish_id, item.dish_name)}
                  alt={item.dish_name}
                  className="w-11 h-11 rounded-lg object-cover shrink-0"
                />
                <span className="text-sm font-medium text-[#252525] truncate">
                  {item.quantity}x {item.dish_name}
                </span>
              </div>
              <span className="text-sm font-semibold text-[#252525] shrink-0">
                ₹{item.line_total}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="text-center">
        <Link href="/" className="text-xs font-semibold text-[#6B6560] hover:text-[#F36B43]">
          Continue discovering food on Home →
        </Link>
      </div>
    </div>
  );
}

export default function OrderConfirmationPage() {
  return (
    <ProtectedRoute>
      <OrderConfirmationContent />
    </ProtectedRoute>
  );
}
