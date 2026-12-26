'use client';

import type { PreviewOrderOutput, UserProfile, ViewCartOutput } from '@twiggy/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { placeUserOrder, previewUserOrder } from '@/lib/api-client';
import { getDishImage } from '@/lib/food-images';

interface CartCheckoutViewProps {
  token: string;
  profile: UserProfile;
  cartData: ViewCartOutput | null;
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onOrderPlaced: () => void;
  onBrowseFood: () => void;
}

export function CartCheckoutView({
  token,
  profile,
  cartData,
  busy,
  onUpdateQty,
  onClearCart,
  onOrderPlaced,
  onBrowseFood,
}: CartCheckoutViewProps) {
  const [deliveryAddress, setDeliveryAddress] = useState(profile.address);
  const [preview, setPreview] = useState<PreviewOrderOutput | null>(null);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDeliveryAddress(profile.address);
  }, [profile.address]);

  // Invalidate local preview whenever cart totals/count change
  useEffect(() => {
    setPreview(null);
    setHighValueChecked(false);
  }, [cartData?.cart.total, cartData?.cart.item_count]);

  const cart = cartData?.cart;

  async function handlePreviewOrder() {
    setError(null);
    setSubmitting(true);
    try {
      const res = await previewUserOrder(token, deliveryAddress.trim() || undefined);
      setPreview(res);
      setHighValueChecked(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to preview order.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePlaceOrder() {
    if (!preview) return;
    setError(null);
    setSubmitting(true);
    try {
      await placeUserOrder(token, preview.confirmation_id, highValueChecked);
      setPreview(null);
      onOrderPlaced();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-[#FFF0EB] text-[#F36B43] flex items-center justify-center mx-auto">
          <ShoppingBag className="w-7 h-7" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#252525]">Your cart is empty</h1>
        <p className="text-sm text-[#6B6560]">
          Explore dishes in {profile.city} or ask Genie to put together a meal for you.
        </p>
        <button
          type="button"
          onClick={onBrowseFood}
          className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white font-semibold px-6 py-2.5 text-sm transition-colors"
        >
          Discover Food
        </button>
      </div>
    );
  }

  const canPlace =
    preview !== null &&
    (!preview.requires_high_value_confirmation || highValueChecked);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
            Cart &amp; Checkout
          </h1>
          <p className="text-sm text-[#6B6560]">
            Ordering from <strong className="text-[#252525]">{cart.restaurant_name}</strong>
          </p>
        </div>
        <button
          type="button"
          disabled={busy || submitting}
          onClick={onClearCart}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#858585] hover:text-red-600 transition-colors"
        >
          <Trash2 className="w-4 h-4" /> Clear cart
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Cart Items + Delivery Address */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white rounded-2xl border border-[#E9E2DA] divide-y divide-[#F3ECE4] overflow-hidden">
            {cart.items.map((item) => (
              <div key={item.dish_id} className="p-4 flex items-center gap-4">
                <img
                  src={getDishImage(item.dish_id, item.dish_name)}
                  alt={item.dish_name}
                  className="w-16 h-16 rounded-xl object-cover bg-[#FFF8F1] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <h3 className="font-display font-bold text-sm text-[#252525] truncate">
                    {item.dish_name}
                  </h3>
                  <p className="text-xs text-[#858585]">
                    ₹{item.unit_price} each · Spice {item.spice_level}/5
                    {item.jain_friendly ? ' · Jain' : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF8F1] border border-[#E9E2DA] px-1.5 py-1">
                    <button
                      type="button"
                      disabled={busy || submitting}
                      onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                      aria-label={`Decrease quantity of ${item.dish_name}`}
                      className="w-6 h-6 rounded-full bg-white hover:bg-[#F36B43] hover:text-white text-[#252525] flex items-center justify-center transition-colors"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
                    <button
                      type="button"
                      disabled={busy || submitting}
                      onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                      aria-label={`Increase quantity of ${item.dish_name}`}
                      className="w-6 h-6 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white flex items-center justify-center transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="w-16 text-right font-display font-bold text-sm text-[#252525]">
                    ₹{item.line_total}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-2.5">
            <label
              htmlFor="checkout-address"
              className="flex items-center gap-1.5 text-xs font-bold text-[#252525]"
            >
              <MapPin className="w-4 h-4 text-[#F36B43]" /> Delivery Address ({profile.city})
            </label>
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
        </div>

        {/* Right: Pricing Breakdown + Confirmation-Gated Checkout */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-5 shadow-[0_6px_24px_rgba(37,37,37,0.05)]">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg text-[#252525]">Order Summary</h2>
            {cart.estimated_delivery_minutes !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF8F1] border border-[#E9E2DA] px-2.5 py-1 text-xs font-semibold text-[#252525]">
                <Clock className="w-3.5 h-3.5 text-[#F36B43]" />~{cart.estimated_delivery_minutes}{' '}
                min
              </span>
            )}
          </div>

          <div className="space-y-2 text-sm border-y border-[#F3ECE4] py-4">
            <div className="flex justify-between text-[#6B6560]">
              <span>Subtotal ({cart.item_count} items)</span>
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
              Dietary ({profile.diet.toUpperCase()}) and allergen restrictions verified in backend
              code.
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
              disabled={submitting || busy}
              onClick={() => void handlePreviewOrder()}
              className="w-full rounded-xl bg-[#252525] hover:bg-[#3A3532] disabled:opacity-60 text-white font-semibold py-3 text-sm transition-colors flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Review &amp; Preview Order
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
