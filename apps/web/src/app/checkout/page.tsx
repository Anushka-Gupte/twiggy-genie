'use client';

import type { PreviewOrderOutput } from '@twiggy/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Breadcrumbs, ProtectedRoute, SmartBackButton } from '@/components/NavigationChrome';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { useApp } from '@/context/AppContext';
import { placeUserOrder, previewUserOrder } from '@/lib/api-client';
import { parseDishVariant } from '@/lib/dish-grouping';
import { getDishImage } from '@/lib/food-images';

function CheckoutPageContent() {
  const router = useRouter();
  const {
    token,
    profile,
    cartData,
    savedAddresses,
    refreshCartAndOrders,
    showToast,
    handleApiError,
  } = useApp();

  const [deliveryAddress, setDeliveryAddress] = useState(profile?.address ?? '');
  const [preview, setPreview] = useState<PreviewOrderOutput | null>(null);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.address && !deliveryAddress) {
      setDeliveryAddress(profile.address);
    }
  }, [profile?.address, deliveryAddress]);

  // Invalidate preview if cart total/items change
  useEffect(() => {
    setPreview(null);
    setHighValueChecked(false);
  }, [cartData?.cart.total, cartData?.cart.item_count]);

  const cart = cartData?.cart;

  if (!cart || cart.items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-[#FFF0EB] text-[#F36B43] flex items-center justify-center mx-auto">
          <ShoppingBag className="w-7 h-7" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#252525]">Nothing to check out</h1>
        <p className="text-sm text-[#6B6560]">
          Your cart is currently empty. Add dishes from a restaurant menu first.
        </p>
        <Link
          href="/explore"
          className="inline-flex rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white font-semibold px-6 py-2.5 text-sm transition-colors"
        >
          Explore Restaurants
        </Link>
      </div>
    );
  }

  async function handlePreviewOrder() {
    if (!token) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await previewUserOrder(token, deliveryAddress.trim() || undefined);
      setPreview(res);
      setHighValueChecked(false);
    } catch (err) {
      setError(handleApiError(err, 'Unable to preview order.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePlaceOrder() {
    if (!token || !preview) return;
    setError(null);
    setSubmitting(true);
    try {
      const placed = await placeUserOrder(token, preview.confirmation_id, highValueChecked);
      await refreshCartAndOrders(token);
      showToast('Order placed! Redirecting to confirmation...');
      router.replace(`/orders/${encodeURIComponent(placed.order.order_id)}/confirmation`);
    } catch (err) {
      setError(handleApiError(err, 'Unable to place order.'));
    } finally {
      setSubmitting(false);
    }
  }

  const canPlace =
    preview !== null && (!preview.requires_high_value_confirmation || highValueChecked);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton label="Back to Cart" fallbackHref="/cart" preferHistory={false} />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Cart', href: '/cart' },
            { label: 'Checkout' },
          ]}
        />
      </div>

      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">Checkout</h1>
        <p className="text-sm text-[#6B6560]">
          Review your delivery address and confirm your order from{' '}
          <strong className="text-[#252525]">{cart.restaurant_name}</strong>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Delivery Address + Order Items Review */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="checkout-address"
                className="flex items-center gap-1.5 text-sm font-bold text-[#252525]"
              >
                <MapPin className="w-4 h-4 text-[#F36B43]" /> Delivery Address ({profile?.city})
              </label>
              <Link
                href="/profile/addresses"
                className="text-xs font-semibold text-[#F36B43] hover:underline"
              >
                Manage addresses
              </Link>
            </div>

            {savedAddresses.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {profile?.address && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeliveryAddress(profile.address);
                      setPreview(null);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                      deliveryAddress === profile.address
                        ? 'bg-[#FFF0EB] border-[#F36B43] text-[#C84A24]'
                        : 'bg-[#FFF8F1] border-[#E9E2DA] text-[#55514D]'
                    }`}
                  >
                    Primary: {profile.address.slice(0, 28)}
                  </button>
                )}
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => {
                      setDeliveryAddress(addr.address);
                      setPreview(null);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                      deliveryAddress === addr.address
                        ? 'bg-[#FFF0EB] border-[#F36B43] text-[#C84A24]'
                        : 'bg-[#FFF8F1] border-[#E9E2DA] text-[#55514D]'
                    }`}
                  >
                    {addr.label}: {addr.address.slice(0, 24)}
                  </button>
                ))}
              </div>
            )}

            <input
              id="checkout-address"
              type="text"
              value={deliveryAddress}
              onChange={(e) => {
                setDeliveryAddress(e.target.value);
                setPreview(null);
              }}
              placeholder="Enter delivery address"
              className="w-full rounded-xl border border-[#E9E2DA] px-3.5 py-2.5 text-sm text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
          </div>

          <div className="bg-white rounded-2xl border border-[#E9E2DA] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#F3ECE4] flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-[#252525]">
                Items ({cart.item_count})
              </h2>
              <Link href="/cart" className="text-xs font-semibold text-[#F36B43] hover:underline">
                Edit cart
              </Link>
            </div>
            <div className="divide-y divide-[#F3ECE4]">
              {cart.items.map((item) => {
                const parsed = parseDishVariant(item.dish_name);
                return (
                  <div key={item.dish_id} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeFoodImage
                        src={getDishImage(item.dish_id, item.dish_name)}
                        alt={item.dish_name}
                        className="w-12 h-12 rounded-lg object-cover shrink-0"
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
        </div>

        {/* Right: Confirmation-Gated Order Placement */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-5 shadow-[0_6px_24px_rgba(37,37,37,0.05)]">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg text-[#252525]">Order Total</h2>
            {cart.estimated_delivery_minutes !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF8F1] border border-[#E9E2DA] px-2.5 py-1 text-xs font-semibold text-[#252525]">
                <Clock className="w-3.5 h-3.5 text-[#F36B43]" />~{cart.estimated_delivery_minutes}{' '}
                min
              </span>
            )}
          </div>

          <div className="space-y-2 text-sm border-y border-[#F3ECE4] py-4">
            <div className="flex justify-between text-[#6B6560]">
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-[#6B6560]">
              <span>Delivery fee</span>
              <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
            </div>
            <div className="flex justify-between text-[#6B6560]">
              <span>GST (5%)</span>
              <span>₹{cart.taxes}</span>
            </div>
            <div className="flex justify-between font-display font-bold text-lg text-[#252525] pt-2 border-t border-[#F3ECE4]">
              <span>Total</span>
              <span>₹{cart.total}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#26845B] bg-[#F1FAF6] border border-[#26845B]/20 rounded-xl px-3.5 py-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Two-step confirmation enforced: backend issues an unexpired{' '}
              <code className="font-mono">confirmation_id</code> before charging/placing.
            </span>
          </div>

          {cartData?.exceeds_budget && (
            <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Total ₹{cart.total} exceeds your default budget of ₹{cartData.user_budget}.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          {!preview ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handlePreviewOrder()}
              className="w-full rounded-xl bg-[#252525] hover:bg-[#3A3532] disabled:opacity-60 text-white font-semibold py-3 text-sm transition-colors flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Preview Order &amp; Lock Price
            </button>
          ) : (
            <div className="space-y-3 rounded-xl bg-[#FFF8F1] border border-[#E9E2DA] p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-[#26845B]">
                <CheckCircle2 className="w-4 h-4" />
                Order preview ready · Confirmation ID issued
              </div>
              <p className="text-xs text-[#6B6560]">
                Delivering to <strong className="text-[#252525]">{preview.delivery_address}</strong>
              </p>

              {preview.requires_high_value_confirmation && (
                <label className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={highValueChecked}
                    onChange={(e) => setHighValueChecked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#F36B43]"
                  />
                  <span>
                    <strong>High-value confirmation:</strong> This order exceeds ₹2,000 (₹
                    {preview.cart.total}). I explicitly confirm placing it.
                  </span>
                </label>
              )}

              <button
                type="button"
                disabled={submitting || !canPlace}
                onClick={() => void handlePlaceOrder()}
                className="w-full rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-50 text-white font-bold py-3 text-sm shadow-sm shadow-[#F36B43]/30 transition-all flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirm &amp; Place Order · ₹{preview.cart.total}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <ProtectedRoute>
      <CheckoutPageContent />
    </ProtectedRoute>
  );
}
