'use client';

import {
  ACTIVE_ORDER_LIFECYCLE,
  CANCELLABLE_ORDER_STATUSES,
  type OrderStatus,
  type OrderView,
} from '@twiggy/shared';
import { CheckCircle2, Clock, Loader2, MapPin, Package, Truck, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cancelUserOrder, getOrderStreamUrl } from '@/lib/api-client';

interface LiveOrderTrackerProps {
  orderId: string;
  token: string;
  initialOrder?: OrderView;
  syncing?: boolean;
  onOrderChanged?: (updated?: OrderView) => void;
}

const STEP_LABELS: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
};

export function LiveOrderTracker({
  orderId,
  token,
  initialOrder,
  syncing = false,
  onOrderChanged,
}: LiveOrderTrackerProps) {
  const [order, setOrder] = useState<OrderView | null>(initialOrder ?? null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onOrderChangedRef = useRef(onOrderChanged);
  onOrderChangedRef.current = onOrderChanged;

  useEffect(() => {
    const url = getOrderStreamUrl(orderId, token);
    const es = new EventSource(url);

    es.addEventListener('snapshot', (evt) => {
      try {
        const snapshot = JSON.parse((evt as MessageEvent).data) as OrderView;
        setOrder(snapshot);
        onOrderChangedRef.current?.(snapshot);
      } catch {
        // Ignore malformed snapshot
      }
    });

    es.addEventListener('status', (evt) => {
      try {
        const update = JSON.parse((evt as MessageEvent).data) as {
          status: OrderStatus;
          note: string;
          timestamp: string;
        };
        setOrder((prev) => {
          if (!prev) return prev;
          const next: OrderView = {
            ...prev,
            status: update.status,
            updated_at: update.timestamp,
            events: [
              ...prev.events,
              { status: update.status, note: update.note, created_at: update.timestamp },
            ],
          };
          queueMicrotask(() => onOrderChangedRef.current?.(next));
          return next;
        });
      } catch {
        // Ignore malformed event
      }
    });

    es.onerror = () => {
      es.close();
    };

    return () => {
      es.close();
    };
  }, [orderId, token]);

  async function handleCancel() {
    setCancelling(true);
    setError(null);
    try {
      await cancelUserOrder(token, orderId, 'Cancelled from Genie tracker');
      setOrder((prev) => {
        if (!prev) return prev;
        const next: OrderView = { ...prev, status: 'CANCELLED' };
        queueMicrotask(() => onOrderChangedRef.current?.(next));
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setCancelling(false);
    }
  }

  if (!order) {
    return (
      <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-4 flex items-center gap-2.5 text-xs text-stone-600">
        <Loader2 className="w-4 h-4 animate-spin text-[#F36B43] shrink-0" />
        <span>
          Connecting to live order stream for <span className="font-mono">{orderId}</span>...
        </span>
      </div>
    );
  }

  const isCancelled = order.status === 'CANCELLED';
  const currentStepIdx = ACTIVE_ORDER_LIFECYCLE.indexOf(
    order.status as (typeof ACTIVE_ORDER_LIFECYCLE)[number],
  );
  const canCancel = CANCELLABLE_ORDER_STATUSES.includes(order.status);

  return (
    <div className="rounded-xl border border-orange-200 bg-white shadow-sm p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-orange-100 text-orange-800">
              {order.status === 'OUT_FOR_DELIVERY' ? (
                <Truck className="w-3 h-3" />
              ) : order.status === 'DELIVERED' ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : order.status === 'CANCELLED' ? (
                <XCircle className="w-3 h-3" />
              ) : (
                <Package className="w-3 h-3" />
              )}
              {order.status.replaceAll('_', ' ')}
            </span>
            <span className="text-[11px] text-stone-400 font-mono">{order.order_id.slice(0, 14)}</span>
            {syncing && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F36B43]">
                <Loader2 className="w-3 h-3 animate-spin" />
                Updating...
              </span>
            )}
          </div>
          <h4 className="text-sm font-bold text-stone-900 mt-1">{order.restaurant_name}</h4>
          <div className="flex items-center gap-3 text-xs text-stone-500 mt-0.5">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" /> ~{order.estimated_delivery_minutes} mins
            </span>
            <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
              <MapPin className="w-3 h-3 shrink-0" /> {order.delivery_address}
            </span>
          </div>
        </div>

        <div className="text-right">
          <div className="text-sm font-bold text-stone-900">₹{order.total}</div>
          {canCancel && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={cancelling}
              className="mt-1 text-[11px] font-medium text-red-600 hover:text-red-700 underline disabled:opacity-50"
            >
              {cancelling ? 'Cancelling...' : 'Cancel order'}
            </button>
          )}
        </div>
      </div>

      {!isCancelled ? (
        <div className="grid grid-cols-5 gap-1 pt-1">
          {ACTIVE_ORDER_LIFECYCLE.map((step, idx) => {
            const reached = idx <= currentStepIdx;
            const active = idx === currentStepIdx;
            return (
              <div key={step} className="space-y-1">
                <div
                  className={`h-1.5 rounded-full transition-all ${
                    reached
                      ? active
                        ? 'bg-orange-500 animate-pulse'
                        : 'bg-emerald-500'
                      : 'bg-stone-200'
                  }`}
                />
                <div
                  className={`text-[10px] text-center truncate ${
                    reached ? 'font-semibold text-stone-800' : 'text-stone-400'
                  }`}
                >
                  {STEP_LABELS[step]}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          This order was cancelled.
        </div>
      )}

      {order.events.length > 0 && (
        <div className="text-[11px] text-stone-500 border-t border-stone-100 pt-2">
          Latest: <span className="text-stone-700">{order.events[order.events.length - 1]?.note}</span>
        </div>
      )}

      {error && <div className="text-xs text-red-600">{error}</div>}
    </div>
  );
}
