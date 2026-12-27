'use client';

import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Breadcrumbs, ProtectedRoute, SmartBackButton } from '@/components/NavigationChrome';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { useApp } from '@/context/AppContext';
import { createGroupOrder } from '@/lib/api-client';
import { getDishDetailsHref, parseDishVariant } from '@/lib/dish-grouping';
import { getDishImage } from '@/lib/food-images';

function CartPageContent() {
  const router = useRouter();
  const { token, profile, cartData, cartBusy, updateCartQty, clearCart, showToast, handleApiError } =
    useApp();
  const [startingGroup, setStartingGroup] = useState(false);
  const cart = cartData?.cart;

  async function handleStartGroupOrder() {
    if (!token || !cart?.restaurant_id) return;
    setStartingGroup(true);
    try {
      const res = await createGroupOrder(token, {
        restaurant_id: cart.restaurant_id,
        import_host_cart: true,
      });
      showToast(`Group order ${res.group.share_code} created!`);
      router.push(`/group/${encodeURIComponent(res.group.share_code)}`);
    } catch (err) {
      showToast(handleApiError(err, 'Could not start group order.'), 'error');
    } finally {
      setStartingGroup(false);
    }
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <SmartBackButton label="Continue browsing" fallbackHref="/" preferHistory />
        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#FFF0EB] text-[#F36B43] flex items-center justify-center mx-auto">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#252525]">Your cart is empty</h1>
          <p className="text-sm text-[#6B6560]">
            Explore dishes in {profile?.city ?? 'your city'} or ask Genie to build a meal for you.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/explore"
              className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white font-semibold px-6 py-2.5 text-sm transition-colors"
            >
              Explore Restaurants
            </Link>
            <Link
              href="/genie"
              className="rounded-full border border-[#E9E2DA] hover:border-[#252525] text-[#252525] font-semibold px-5 py-2.5 text-sm transition-colors"
            >
              Ask Genie
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton
          label="Continue shopping"
          fallbackHref={
            cart.restaurant_id ? `/restaurants/${encodeURIComponent(cart.restaurant_id)}/menu` : '/'
          }
          preferHistory
        />
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Cart' }]} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
            Your Cart
          </h1>
          <p className="text-sm text-[#6B6560]">
            Ordering from{' '}
            {cart.restaurant_id ? (
              <Link
                href={`/restaurants/${encodeURIComponent(cart.restaurant_id)}/menu`}
                className="font-semibold text-[#252525] hover:text-[#F36B43] underline-offset-2 hover:underline"
              >
                {cart.restaurant_name}
              </Link>
            ) : (
              <strong className="text-[#252525]">{cart.restaurant_name}</strong>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {cart.restaurant_id && cart.restaurant_is_open !== false && (
            <button
              type="button"
              disabled={startingGroup || cartBusy}
              onClick={() => void handleStartGroupOrder()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEFE6] hover:bg-[#F36B43] border border-[#F3D2BE] hover:border-[#F36B43] px-4 py-2 text-xs font-semibold text-[#D94E26] hover:text-white transition-colors disabled:opacity-50"
            >
              <Users className="w-3.5 h-3.5" />
              {startingGroup ? 'Creating link...' : 'Invite Friends (Group Order)'}
            </button>
          )}
          {cart.restaurant_id && (
            <Link
              href={`/restaurants/${encodeURIComponent(cart.restaurant_id)}/menu`}
              className="rounded-full border border-[#E9E2DA] hover:border-[#F36B43] bg-white px-4 py-2 text-xs font-semibold text-[#252525] transition-colors"
            >
              + Add more dishes
            </Link>
          )}
          <button
            type="button"
            disabled={cartBusy}
            onClick={() => void clearCart()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#858585] hover:text-red-600 transition-colors"
          >
            <Trash2 className="w-4 h-4" /> Clear cart
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Cart Items */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E9E2DA] divide-y divide-[#F3ECE4] overflow-hidden">
          {cart.items.map((item) => {
            const parsed = parseDishVariant(item.dish_name);
            const dishHref = cart.restaurant_id
              ? getDishDetailsHref(cart.restaurant_id, item.dish_name)
              : null;
            return (
              <div key={item.dish_id} className="p-4 flex items-center gap-4">
                <SafeFoodImage
                  src={getDishImage(item.dish_id, item.dish_name)}
                  alt={item.dish_name}
                  className="w-16 h-16 rounded-xl object-cover bg-[#FFF8F1] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {dishHref ? (
                      <Link
                        href={dishHref}
                        className="font-display font-bold text-sm text-[#252525] hover:text-[#F36B43] transition-colors truncate"
                      >
                        {parsed.baseName}
                      </Link>
                    ) : (
                      <h2 className="font-display font-bold text-sm text-[#252525] truncate">
                        {parsed.baseName}
                      </h2>
                    )}
                    <span className="rounded-full bg-[#FFF0EB] text-[#C84A24] px-2 py-0.5 text-[10px] font-semibold">
                      {parsed.variantLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#858585]">
                    ₹{item.unit_price} each · Spice {item.spice_level}/5
                    {item.jain_friendly ? ' · Jain' : ''}
                  </p>
                  <div className="mt-1 flex items-center gap-3">
                    {dishHref && (
                      <Link
                        href={dishHref}
                        className="text-[11px] font-semibold text-[#F36B43] hover:underline"
                      >
                        Change option
                      </Link>
                    )}
                    <button
                      type="button"
                      disabled={cartBusy}
                      onClick={() => void updateCartQty(item.dish_id, 0)}
                      className="text-[11px] font-medium text-[#858585] hover:text-red-600 transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF8F1] border border-[#E9E2DA] px-1.5 py-1">
                    <button
                      type="button"
                      disabled={cartBusy}
                      onClick={() => void updateCartQty(item.dish_id, item.quantity - 1)}
                      aria-label={`Decrease quantity of ${item.dish_name}`}
                      className="w-6 h-6 rounded-full bg-white hover:bg-[#F36B43] hover:text-white text-[#252525] flex items-center justify-center transition-colors"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
                    <button
                      type="button"
                      disabled={cartBusy}
                      onClick={() => void updateCartQty(item.dish_id, item.quantity + 1)}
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
            );
          })}
        </div>

        {/* Right: Pricing Summary -> Checkout */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-5 shadow-[0_6px_24px_rgba(37,37,37,0.05)]">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg text-[#252525]">Bill Summary</h2>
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
              Dietary ({profile?.diet.toUpperCase()}) &amp; allergen checks verified before
              checkout.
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

          <Link
            href="/checkout"
            className="w-full rounded-xl bg-[#F36B43] hover:bg-[#E25B34] text-white font-bold py-3 text-sm shadow-sm shadow-[#F36B43]/30 transition-all flex items-center justify-center gap-2"
          >
            Proceed to Checkout · ₹{cart.total}
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function CartPage() {
  return (
    <ProtectedRoute>
      <CartPageContent />
    </ProtectedRoute>
  );
}
