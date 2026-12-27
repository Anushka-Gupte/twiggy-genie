'use client';

import type { OrderView } from '@twiggy/shared';
import { ArrowRight, Loader2, Receipt } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { LiveOrderTracker } from '@/components/LiveOrderTracker';
import {
  Breadcrumbs,
  ErrorStatePanel,
  ProtectedRoute,
  SmartBackButton,
} from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { ApiClientError, trackUserOrder } from '@/lib/api-client';

function OrderTrackContent() {
  const params = useParams<{ id: string }>();
  const orderId = decodeURIComponent(params.id || '');
  const { token, refreshCartAndOrders, handleApiError } = useApp();

  const [order, setOrder] = useState<OrderView | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrder = useCallback(
    (background = false) => {
      if (!token) return;
      let cancelled = false;
      if (background) {
        setSyncing(true);
      } else {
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
            setError(handleApiError(err, 'Unable to load order tracking.'));
          }
        })
        .finally(() => {
          if (!cancelled) {
            if (background) {
              setSyncing(false);
            } else {
              setLoading(false);
            }
          }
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

  const handleOrderChanged = useCallback(
    (updated?: OrderView) => {
      if (updated) {
        setOrder(updated);
      }
      setSyncing(true);
      void refreshCartAndOrders().finally(() => {
        setSyncing(false);
      });
    },
    [refreshCartAndOrders],
  );

  if (loading && !order) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-7 h-7 text-[#F36B43] animate-spin" />
          <p className="text-sm font-semibold text-[#252525]">Loading live order tracking...</p>
          <p className="text-xs text-[#858585]">Connecting to real-time kitchen updates</p>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <ErrorStatePanel
        title="Invalid order ID"
        message={`We couldn't find order "${orderId}" in your account.`}
        primaryHref="/orders"
        primaryLabel="Back to My Orders"
      />
    );
  }

  if (error || !order) {
    return (
      <ErrorStatePanel
        title="Unable to track order"
        message={error || 'Tracking data could not be loaded.'}
        primaryHref="/orders"
        primaryLabel="Back to My Orders"
        onRetry={() => loadOrder(false)}
      />
    );
  }

  const shortId = order.order_id.slice(0, 12);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton label="Back to My Orders" fallbackHref="/orders" preferHistory={false} />
        <Breadcrumbs
          items={[
            { label: 'My Orders', href: '/orders' },
            { label: `Order #${shortId}`, href: `/orders/${encodeURIComponent(order.order_id)}` },
            { label: 'Live Tracking' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
            Live Order Tracking
          </h1>
          <p className="text-sm text-[#6B6560]">
            Real-time status stream from <strong className="text-[#252525]">{order.restaurant_name}</strong>
          </p>
        </div>

        <Link
          href={`/orders/${encodeURIComponent(order.order_id)}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#252525] hover:bg-[#F36B43] text-white px-4 py-2 text-xs font-semibold transition-colors"
        >
          <Receipt className="w-3.5 h-3.5" />
          Order Details
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <LiveOrderTracker
        orderId={order.order_id}
        token={token!}
        initialOrder={order}
        syncing={syncing}
        onOrderChanged={handleOrderChanged}
      />

      {/* Live Milestone Event Log */}
      <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-sm text-[#252525]">Delivery Timeline</h2>
          {syncing && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#F36B43]">
              <Loader2 className="w-3 h-3 animate-spin" />
              Syncing live update...
            </span>
          )}
        </div>
        {order.events.length === 0 ? (
          <p className="text-xs text-[#858585]">Awaiting kitchen updates...</p>
        ) : (
          <ol className="space-y-3 border-l-2 border-[#FFF0EB] pl-4">
            {order.events.map((ev, idx) => (
              <li key={`${ev.status}-${idx}`} className="relative">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F36B43] absolute -left-[21px] top-1" />
                <p className="text-xs font-bold text-[#252525]">
                  {ev.status.replaceAll('_', ' ')}
                </p>
                <p className="text-xs text-[#6B6560]">{ev.note}</p>
                <p className="text-[11px] text-[#858585]">
                  {new Date(ev.created_at).toLocaleTimeString()}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

export default function OrderTrackPage() {
  return (
    <ProtectedRoute>
      <OrderTrackContent />
    </ProtectedRoute>
  );
}
