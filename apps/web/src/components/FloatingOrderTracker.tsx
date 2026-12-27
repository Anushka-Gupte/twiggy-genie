'use client';

import {
  ACTIVE_ORDER_LIFECYCLE,
  type OrderStatus,
  type OrderView,
} from '@twiggy/shared';
import {
  ArrowRight,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Package,
  Radio,
  Truck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { getOrderStreamUrl } from '@/lib/api-client';

const STATUS_META: Record<
  string,
  { label: string; shortLabel: string; accent: string; badgeClass: string }
> = {
  PLACED: {
    label: 'Order Placed',
    shortLabel: 'Placed',
    accent: 'bg-[#F36B43]',
    badgeClass: 'bg-[#FFEFE6] text-[#D94E26] border-[#F3D2BE]',
  },
  ACCEPTED: {
    label: 'Kitchen Accepted',
    shortLabel: 'Accepted',
    accent: 'bg-[#F36B43]',
    badgeClass: 'bg-[#FFEFE6] text-[#D94E26] border-[#F3D2BE]',
  },
  PREPARING: {
    label: 'Preparing Your Food',
    shortLabel: 'Preparing',
    accent: 'bg-[#F36B43]',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  OUT_FOR_DELIVERY: {
    label: 'Out for Delivery',
    shortLabel: 'On the way',
    accent: 'bg-[#F36B43]',
    badgeClass: 'bg-[#FFEFE6] text-[#D94E26] border-[#F3D2BE]',
  },
  DELIVERED: {
    label: 'Order Delivered!',
    shortLabel: 'Delivered',
    accent: 'bg-[#26845B]',
    badgeClass: 'bg-[#EBF7F1] text-[#1E6C4A] border-[#26845B]/25',
  },
};

function StatusIcon({ status, className }: { status: OrderStatus; className?: string }) {
  if (status === 'PREPARING') return <ChefHat className={className} aria-hidden="true" />;
  if (status === 'OUT_FOR_DELIVERY') return <Truck className={className} aria-hidden="true" />;
  if (status === 'DELIVERED') return <CheckCircle2 className={className} aria-hidden="true" />;
  return <Package className={className} aria-hidden="true" />;
}

/**
 * Floating real-time order notification banner + expandable 5-step delivery timeline.
 * Stays synced over SSE across Home, Explore, Menus, Cart, and Profile so users
 * immediately see every order transition without leaving the page they are browsing.
 */
export function FloatingOrderTracker() {
  const pathname = usePathname() || '/';
  const { token, isAuthenticated, orders, refreshCartAndOrders, showToast } = useApp();

  const [liveOrder, setLiveOrder] = useState<OrderView | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [dismissedForStatus, setDismissedForStatus] = useState<string | null>(null);
  const [justTransitioned, setJustTransitioned] = useState(false);
  const [deliveredRecently, setDeliveredRecently] = useState(false);

  const refreshRef = useRef(refreshCartAndOrders);
  refreshRef.current = refreshCartAndOrders;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  // Most recent active order from global context
  const activeContextOrder = useMemo(
    () => orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED') ?? null,
    [orders],
  );

  const activeOrderId = activeContextOrder?.order_id ?? null;

  // Seed liveOrder from context when a new active order appears
  useEffect(() => {
    if (!isAuthenticated || !token) {
      setLiveOrder(null);
      setDeliveredRecently(false);
      setExpanded(false);
      return;
    }

    if (activeContextOrder) {
      setLiveOrder((prev) => {
        if (!prev || prev.order_id !== activeContextOrder.order_id) {
          setDismissedForStatus(null);
          setDeliveredRecently(false);
          return activeContextOrder;
        }
        return prev;
      });
    } else if (!deliveredRecently) {
      setLiveOrder(null);
    }
  }, [isAuthenticated, token, activeContextOrder, deliveredRecently]);

  // Subscribe to SSE updates for the active order
  useEffect(() => {
    if (!isAuthenticated || !token || !activeOrderId) return;

    const es = new EventSource(getOrderStreamUrl(activeOrderId, token));
    let pulseTimer: ReturnType<typeof setTimeout> | null = null;
    let deliveredClearTimer: ReturnType<typeof setTimeout> | null = null;

    es.addEventListener('snapshot', (evt) => {
      try {
        const snapshot = JSON.parse((evt as MessageEvent).data) as OrderView;
        setLiveOrder(snapshot);
      } catch {
        // ignore malformed snapshot
      }
    });

    es.addEventListener('status', (evt) => {
      try {
        const update = JSON.parse((evt as MessageEvent).data) as {
          status: OrderStatus;
          note: string;
          timestamp: string;
        };

        setLiveOrder((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            status: update.status,
            updated_at: update.timestamp,
            events: [
              ...prev.events,
              { status: update.status, note: update.note, created_at: update.timestamp },
            ],
          };
        });

        // Re-surface banner if user had minimized/dismissed an earlier stage
        setDismissedForStatus(null);
        setJustTransitioned(true);
        if (pulseTimer) clearTimeout(pulseTimer);
        pulseTimer = setTimeout(() => setJustTransitioned(false), 3200);

        const meta = STATUS_META[update.status];
        if (meta && update.status !== 'CANCELLED') {
          showToastRef.current(`${meta.label}: ${update.note}`);
        }

        if (update.status === 'DELIVERED') {
          setDeliveredRecently(true);
          if (deliveredClearTimer) clearTimeout(deliveredClearTimer);
          deliveredClearTimer = setTimeout(() => {
            setDeliveredRecently(false);
            setLiveOrder(null);
            setExpanded(false);
          }, 12_000);
        } else if (update.status === 'CANCELLED') {
          setDeliveredRecently(false);
          setLiveOrder(null);
          setExpanded(false);
        }

        void refreshRef.current();
      } catch {
        // ignore malformed SSE event
      }
    });

    es.onerror = () => {
      es.close();
    };

    return () => {
      es.close();
      if (pulseTimer) clearTimeout(pulseTimer);
      if (deliveredClearTimer) clearTimeout(deliveredClearTimer);
    };
  }, [isAuthenticated, token, activeOrderId]);

  // Hide on auth pages, Genie Chat (has fixed composer & inline tracker), or the dedicated tracking page
  const hiddenRoute =
    pathname === '/login' ||
    pathname === '/signup' ||
    pathname.startsWith('/genie') ||
    /^\/orders\/[^/]+\/track/.test(pathname);

  if (!isAuthenticated || hiddenRoute || !liveOrder || liveOrder.status === 'CANCELLED') {
    return null;
  }

  const dismissKey = `${liveOrder.order_id}:${liveOrder.status}`;
  if (dismissedForStatus === dismissKey) {
    return null;
  }

  const isDelivered = liveOrder.status === 'DELIVERED';
  const currentStepIdx = Math.max(
    0,
    ACTIVE_ORDER_LIFECYCLE.indexOf(liveOrder.status as (typeof ACTIVE_ORDER_LIFECYCLE)[number]),
  );
  const meta = STATUS_META[liveOrder.status] ?? STATUS_META.PLACED!;
  const latestEvent = liveOrder.events[liveOrder.events.length - 1];
  const otherActiveCount = orders.filter(
    (o) =>
      o.order_id !== liveOrder.order_id &&
      o.status !== 'DELIVERED' &&
      o.status !== 'CANCELLED',
  ).length;

  return (
    <div
      role="region"
      aria-label="Live order status notification"
      className="fixed bottom-16 lg:bottom-5 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 pointer-events-none flex justify-center"
    >
      <div
        className={`pointer-events-auto w-full sm:w-[540px] max-w-[96vw] rounded-2xl bg-white/95 backdrop-blur-md border shadow-[0_14px_40px_rgba(37,37,37,0.16)] transition-all duration-300 overflow-hidden ${
          justTransitioned
            ? isDelivered
              ? 'border-[#26845B] ring-4 ring-[#26845B]/20'
              : 'border-[#F36B43] ring-4 ring-[#F36B43]/20'
            : 'border-[#E7DACD]'
        }`}
      >
        {/* Expandable 5-Step Live Delivery Timeline */}
        {expanded && (
          <div className="px-4 pt-4 pb-3 border-b border-[#F3ECE4] bg-[#FFF8F1]/80 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-display font-bold text-[#111111] inline-flex items-center gap-1.5">
                <Radio
                  className={`w-3.5 h-3.5 ${
                    isDelivered ? 'text-[#26845B]' : 'text-[#F36B43] animate-pulse'
                  }`}
                />
                Live Delivery Timeline
              </span>
              <span className="text-[11px] text-[#6B6560] inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#F36B43]" />
                {isDelivered
                  ? 'Delivered'
                  : `Est. ~${liveOrder.estimated_delivery_minutes} mins`}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {ACTIVE_ORDER_LIFECYCLE.map((step, idx) => {
                const reached = idx <= currentStepIdx;
                const active = idx === currentStepIdx;
                const stepMeta = STATUS_META[step];
                return (
                  <div key={step} className="space-y-1">
                    <div
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        reached
                          ? active && !isDelivered
                            ? 'bg-[#F36B43] animate-pulse'
                            : 'bg-[#26845B]'
                          : 'bg-[#E9E2DA]'
                      }`}
                    />
                    <p
                      className={`text-[10px] text-center truncate ${
                        reached ? 'font-bold text-[#111111]' : 'text-[#9A9188]'
                      }`}
                    >
                      {stepMeta?.shortLabel ?? step}
                    </p>
                  </div>
                );
              })}
            </div>

            {latestEvent && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#57534E] bg-white rounded-xl border border-[#EFE2D5] px-3 py-2">
                <span className="truncate">{latestEvent.note}</span>
                <span className="text-[10px] text-[#858585] shrink-0">
                  {new Date(latestEvent.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Compact Floating Mini-Tracker Pill */}
        <div className="px-3.5 py-2.5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="flex items-center gap-3 flex-1 min-w-0 text-left group"
          >
            <div
              className={`w-9 h-9 rounded-xl ${meta.accent} text-white flex items-center justify-center shrink-0 shadow-xs`}
            >
              <StatusIcon status={liveOrder.status} className="w-4 h-4" />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
                <span className="text-xs font-bold text-[#111111] truncate">
                  {liveOrder.restaurant_name}
                </span>
                {otherActiveCount > 0 && (
                  <span className="text-[10px] font-semibold text-[#858585]">
                    +{otherActiveCount} more
                  </span>
                )}
              </div>

              {/* Micro 5-segment progress bar */}
              <div className="flex items-center gap-1">
                {ACTIVE_ORDER_LIFECYCLE.map((step, idx) => (
                  <span
                    key={step}
                    className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
                      idx <= currentStepIdx
                        ? idx === currentStepIdx && !isDelivered
                          ? 'bg-[#F36B43]'
                          : 'bg-[#26845B]'
                        : 'bg-[#EFE3D7]'
                    }`}
                  />
                ))}
              </div>
            </div>

            <span className="text-[#858585] group-hover:text-[#111111] transition-colors shrink-0">
              {expanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </span>
          </button>

          <Link
            href={`/orders/${encodeURIComponent(liveOrder.order_id)}/track`}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white shrink-0 transition-colors ${
              isDelivered
                ? 'bg-[#26845B] hover:bg-[#1E6C4A]'
                : 'bg-[#252525] hover:bg-[#F36B43]'
            }`}
          >
            {isDelivered ? 'Receipt' : 'Track'}
            <ArrowRight className="w-3 h-3" />
          </Link>

          <button
            type="button"
            onClick={() => {
              setDismissedForStatus(dismissKey);
              setExpanded(false);
            }}
            aria-label="Dismiss order tracker pill"
            title="Dismiss until next update"
            className="p-1 rounded-full text-[#858585] hover:text-[#111111] hover:bg-[#F4E9DC]/70 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
