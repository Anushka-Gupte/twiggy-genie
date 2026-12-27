'use client';

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { useApp } from '@/context/AppContext';
import {
  ApiClientError,
  smartReorderOrder,
  type SmartReorderOutput,
} from '@/lib/api-client';
import { getDishImage } from '@/lib/food-images';
import { computeUsualOrders, type UsualOrderSummary } from '@/lib/usuals';

interface YourUsualsStripProps {
  variant: 'home' | 'genie';
  onAskGenieUsual?: (prompt: string) => void;
}

export function YourUsualsStrip({ variant, onAskGenieUsual }: YourUsualsStripProps) {
  const {
    token,
    isAuthenticated,
    orders,
    cartData,
    refreshCartAndOrders,
    showToast,
    handleApiError,
  } = useApp();

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [replacePrompt, setReplacePrompt] = useState<UsualOrderSummary | null>(null);
  const [lastOutcome, setLastOutcome] = useState<{
    orderId: string;
    result: SmartReorderOutput;
  } | null>(null);

  const usuals = useMemo(() => computeUsualOrders(orders, variant === 'home' ? 3 : 2), [
    orders,
    variant,
  ]);

  if (!isAuthenticated || !token || usuals.length === 0) {
    return null;
  }

  async function executeSmartReorder(usual: UsualOrderSummary, replaceCart = false) {
    if (!token) return;
    setBusyOrderId(usual.latestOrderId);
    try {
      const res = await smartReorderOrder(token, usual.latestOrderId, replaceCart);
      setReplacePrompt(null);
      setLastOutcome({ orderId: usual.latestOrderId, result: res });
      await refreshCartAndOrders(token);
      showToast(res.message);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'DIFFERENT_RESTAURANT_IN_CART') {
        setReplacePrompt(usual);
      } else {
        showToast(handleApiError(err, 'Could not reorder right now.'), 'error');
      }
    } finally {
      setBusyOrderId(null);
    }
  }

  if (variant === 'genie') {
    return (
      <div className="w-full max-w-xl space-y-2.5 text-left">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#858585]">
            <RotateCcw className="w-3 h-3 text-[#F36B43]" />
            Your Usuals (Smart Reorder)
          </span>
          <span className="text-[11px] text-[#26845B] inline-flex items-center gap-1 font-medium">
            <ShieldCheck className="w-3 h-3" /> Re-checks diet, allergens &amp; hours
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {usuals.map((usual) => {
            const isBusy = busyOrderId === usual.latestOrderId;
            return (
              <div
                key={usual.signature}
                className="rounded-2xl bg-white border border-[#E7DACD] p-3 flex items-center gap-3 shadow-[0_2px_10px_rgba(37,37,37,0.03)]"
              >
                <SafeFoodImage
                  src={getDishImage(usual.representativeDishId, usual.representativeDishName)}
                  alt={usual.representativeDishName}
                  className="w-12 h-12 rounded-xl object-cover shrink-0 bg-[#F7F1E9]"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-bold text-[#111111] truncate">
                      {usual.restaurantName}
                    </p>
                    {usual.orderCount > 1 && (
                      <span className="text-[10px] font-bold rounded-full bg-[#FFEFE6] text-[#D94E26] px-1.5 py-0.5 shrink-0">
                        {usual.orderCount}x
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#6B6560] truncate">{usual.itemsSummary}</p>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void executeSmartReorder(usual)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3 h-3" />
                      )}
                      Reorder
                    </button>
                    {onAskGenieUsual && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskGenieUsual(
                            `Order my usual from ${usual.restaurantName}: ${usual.itemsSummary}`,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-[#FFF0EB] hover:bg-[#FFE3D9] text-[#D94E26] px-2.5 py-1 text-[11px] font-semibold transition-colors"
                      >
                        <Sparkles className="w-3 h-3" /> Ask Genie
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {replacePrompt && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              Replace items from <strong>{cartData?.cart.restaurant_name}</strong> with{' '}
              <strong>{replacePrompt.restaurantName}</strong>?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReplacePrompt(null)}
                className="rounded-full border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyOrderId !== null}
                onClick={() => void executeSmartReorder(replacePrompt, true)}
                className="rounded-full bg-[#F36B43] text-white px-3 py-1 text-[11px] font-semibold"
              >
                Replace &amp; Reorder
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="bg-[#FFF8F1] border-b border-[#EFE2D5]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEFE6] border border-[#F3D2BE] px-3 py-1 text-[11px] font-semibold text-[#D94E26]">
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Order Your Usual
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
              Your Usuals — one tap away
            </h2>
            <p className="text-sm text-[#6B6560]">
              Re-checks live kitchen hours, current prices, and your latest diet &amp; allergen
              guardrails before adding to cart.
            </p>
          </div>
          <Link
            href="/orders"
            className="self-start sm:self-auto inline-flex items-center gap-1 text-xs font-semibold text-[#F36B43] hover:underline"
          >
            View all past orders <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {usuals.map((usual) => {
            const isBusy = busyOrderId === usual.latestOrderId;
            const outcome =
              lastOutcome?.orderId === usual.latestOrderId ? lastOutcome.result : null;

            return (
              <div
                key={usual.signature}
                className="bg-white rounded-2xl border border-[#E9E2DA] p-4 flex flex-col justify-between gap-4 shadow-[0_4px_16px_rgba(37,37,37,0.03)] hover:border-[#F3D2BE] transition-colors"
              >
                <div className="flex items-start gap-3.5">
                  <SafeFoodImage
                    src={getDishImage(usual.representativeDishId, usual.representativeDishName)}
                    alt={usual.representativeDishName}
                    className="w-16 h-16 rounded-xl object-cover shrink-0 bg-[#F7F1E9]"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/restaurants/${encodeURIComponent(usual.restaurantId)}`}
                        className="font-display font-bold text-base text-[#111111] hover:text-[#F36B43] truncate transition-colors"
                      >
                        {usual.restaurantName}
                      </Link>
                      <span className="shrink-0 rounded-full bg-[#FFF0EB] text-[#D94E26] px-2 py-0.5 text-[10px] font-bold">
                        {usual.orderCount > 1 ? `${usual.orderCount} orders` : 'Recent'}
                      </span>
                    </div>
                    <p className="text-xs text-[#57534E] line-clamp-2 leading-relaxed">
                      {usual.itemsSummary}
                    </p>
                    <p className="text-[11px] text-[#858585]">
                      Last total ₹{usual.lastTotal} · {usual.itemCount}{' '}
                      {usual.itemCount === 1 ? 'item' : 'items'}
                    </p>
                  </div>
                </div>

                {outcome && (
                  <div className="rounded-xl bg-[#EBF7F1] border border-[#26845B]/20 px-3 py-2 text-[11px] text-[#1E6C4A] space-y-1">
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#26845B]" />
                        Added to cart
                      </span>
                      <Link href="/cart" className="underline hover:text-[#111111]">
                        Open Cart →
                      </Link>
                    </div>
                    {outcome.skipped_items.length > 0 && (
                      <p className="text-amber-800">
                        Skipped {outcome.skipped_items.map((s) => s.dish_name).join(', ')} due to
                        your updated safety profile.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1 border-t border-[#F3ECE4]">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void executeSmartReorder(usual)}
                    className="flex-1 rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-50 text-white font-semibold py-2 px-3 text-xs inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    {isBusy ? 'Checking safety...' : 'One-Tap Reorder'}
                  </button>
                  <Link
                    href={`/genie?q=${encodeURIComponent(
                      `Order my usual from ${usual.restaurantName}: ${usual.itemsSummary}`,
                    )}`}
                    className="rounded-xl bg-[#FFF0EB] hover:bg-[#FFE3D9] text-[#D94E26] font-semibold py-2 px-3 text-xs inline-flex items-center gap-1 transition-colors shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Ask Genie
                  </Link>
                </div>
              </div>
            );
          })}
        </div>

        {/* Single-restaurant conflict confirmation for Smart Reorder */}
        {replacePrompt && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              Your cart currently has items from{' '}
              <strong>{cartData?.cart.restaurant_name}</strong>. Replace it with your usual from{' '}
              <strong>{replacePrompt.restaurantName}</strong>?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReplacePrompt(null)}
                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900"
              >
                <X className="w-3 h-3" /> Keep cart
              </button>
              <button
                type="button"
                disabled={busyOrderId !== null}
                onClick={() => void executeSmartReorder(replacePrompt, true)}
                className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-1.5 font-semibold"
              >
                Replace &amp; Reorder
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
