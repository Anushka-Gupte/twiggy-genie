'use client';

import type { GetMenuOutput } from '@twiggy/shared';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  Heart,
  Info,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DietBadge, SpiceLabel, type DishCardData } from '@/components/FoodCards';
import {
  Breadcrumbs,
  ErrorStatePanel,
  SmartBackButton,
} from '@/components/NavigationChrome';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { useApp } from '@/context/AppContext';
import { ApiClientError, fetchRestaurantMenu } from '@/lib/api-client';
import {
  groupDishesByVariant,
  type DishGroup,
  type DishVariantItem,
} from '@/lib/dish-grouping';
import { getDishImage } from '@/lib/food-images';

export default function DishDetailsPage() {
  const params = useParams<{ id: string; slug: string }>();
  const restaurantId = decodeURIComponent(params.id || '');
  const dishSlug = decodeURIComponent(params.slug || '');

  const {
    token,
    isAuthenticated,
    effectiveProfile,
    cartData,
    cartQtyByDish,
    favouriteDishIds,
    cartBusy,
    addDish,
    switchVariantInCart,
    toggleFavouriteDish,
    handleApiError,
  } = useApp();

  const [menu, setMenu] = useState<GetMenuOutput | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<number>(1);

  const loadDishGroup = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotFound(false);

    // Fetch with include_unsafe=true so we can display all real variants AND clearly show
    // per-variant dietary/allergen blocks in code (never silently hiding why a variant is unavailable).
    fetchRestaurantMenu(token, restaurantId, { include_unsafe: true })
      .then((res) => {
        if (!cancelled) setMenu(res);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(handleApiError(err, 'Failed to load dish details.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, restaurantId, handleApiError]);

  useEffect(() => {
    return loadDishGroup();
  }, [loadDishGroup]);

  const dishGroup: DishGroup | null = useMemo(() => {
    if (!menu) return null;
    const r = menu.restaurant;
    const groups = groupDishesByVariant(
      menu.dishes.map((d) => ({
        id: d.id,
        restaurant_id: r.id,
        restaurant_name: r.name,
        restaurant_cuisine: r.cuisine,
        restaurant_is_open: r.is_open,
        name: d.name,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prep_minutes,
        estimated_delivery_minutes: d.estimated_delivery_minutes,
        rating: d.rating,
        safe_for_user: d.safe_for_user,
        safety_notes: d.safety_notes,
      })),
    );
    return groups.find((g) => g.slug === dishSlug) ?? null;
  }, [menu, dishSlug]);

  // Auto-select the first safe variant when the group loads or profile changes
  useEffect(() => {
    if (!dishGroup) return;
    const currentValid = dishGroup.variants.find(
      (v) => v.id === selectedVariantId && v.safe_for_user !== false,
    );
    if (currentValid) return;
    const firstSafe = dishGroup.variants.find((v) => v.safe_for_user !== false);
    setSelectedVariantId(firstSafe?.id ?? dishGroup.variants[0]?.id ?? null);
  }, [dishGroup, selectedVariantId]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-72 rounded-3xl bg-white border border-[#E9E2DA] animate-pulse" />
        <div className="h-56 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
      </div>
    );
  }

  if (notFound || (!error && menu && !dishGroup)) {
    return (
      <ErrorStatePanel
        title="Dish not found"
        message={`We couldn't find "${dishSlug}" at this restaurant. Browse the restaurant menu to explore available dishes.`}
        primaryHref={
          menu ? `/restaurants/${encodeURIComponent(restaurantId)}/menu` : '/explore'
        }
        primaryLabel={menu ? 'Back to Restaurant Menu' : 'Explore Restaurants'}
      />
    );
  }

  if (error || !menu || !dishGroup) {
    return (
      <ErrorStatePanel
        title="Unable to load dish"
        message={error || 'Something went wrong while fetching dish details.'}
        primaryHref={`/restaurants/${encodeURIComponent(restaurantId)}/menu`}
        primaryLabel="Back to Menu"
        onRetry={loadDishGroup}
      />
    );
  }

  const r = menu.restaurant;
  const selectedVariant: DishVariantItem =
    dishGroup.variants.find((v) => v.id === selectedVariantId) ?? dishGroup.variants[0]!;
  const isSelectedSafe = selectedVariant.safe_for_user !== false;
  const heroImg = getDishImage(dishGroup.representativeDishId, dishGroup.baseName, r.cuisine);
  const detailHref = `/restaurants/${encodeURIComponent(r.id)}`;
  const menuHref = `/restaurants/${encodeURIComponent(r.id)}/menu`;
  const isFavourite = dishGroup.variants.some((v) => favouriteDishIds.has(v.id));

  // Check if a *different* variant of this same dish is currently in the cart so user can switch smoothly
  const otherVariantInCart = dishGroup.variants.find(
    (v) => v.id !== selectedVariant.id && (cartQtyByDish[v.id] ?? 0) > 0,
  );
  const selectedQtyInCart = cartQtyByDish[selectedVariant.id] ?? 0;

  const selectedCardData: DishCardData = {
    id: selectedVariant.id,
    restaurant_id: r.id,
    restaurant_name: r.name,
    restaurant_cuisine: r.cuisine,
    restaurant_is_open: r.is_open,
    name: selectedVariant.name,
    veg_type: selectedVariant.veg_type,
    jain_friendly: selectedVariant.jain_friendly,
    spice_level: selectedVariant.spice_level,
    allergens: selectedVariant.allergens,
    price: selectedVariant.price,
    estimated_delivery_minutes: selectedVariant.estimated_delivery_minutes,
    rating: selectedVariant.rating,
  };

  const activeCartCount = cartData?.cart.item_count ?? 0;
  const activeCartTotal = cartData?.cart.total ?? 0;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton label={`Back to ${r.name} Menu`} fallbackHref={menuHref} preferHistory />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Explore', href: `/explore?city=${encodeURIComponent(r.city)}` },
            { label: r.name, href: detailHref },
            { label: 'Menu', href: menuHref },
            { label: dishGroup.baseName },
          ]}
        />
      </div>

      {/* Dish Hero Card */}
      <div className="bg-white rounded-3xl border border-[#E9E2DA] overflow-hidden shadow-[0_8px_28px_rgba(37,37,37,0.05)] grid grid-cols-1 md:grid-cols-12">
        <div className="md:col-span-5 relative aspect-[4/3] md:aspect-auto md:min-h-[248px] bg-[#F7F1E9] overflow-hidden">
          <div className="w-full h-full md:absolute md:inset-0">
            <SafeFoodImage
              src={heroImg}
              alt={dishGroup.baseName}
              cuisine={r.cuisine}
              loading="eager"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute top-3.5 left-3.5">
            <span className="rounded-md bg-white/95 backdrop-blur-xs px-2 py-1 shadow-xs inline-flex items-center">
              <DietBadge
                vegType={selectedVariant.veg_type}
                jainFriendly={selectedVariant.jain_friendly}
              />
            </span>
          </div>
        </div>

        <div className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            {/* Eyebrow + Dish Name + Favourite */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  href={detailHref}
                  className="text-xs font-semibold text-[#F36B43] hover:underline truncate block"
                >
                  {r.name} · {r.cuisine}
                </Link>
                <h1 className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#111111] mt-0.5 leading-tight">
                  {dishGroup.baseName}
                </h1>
              </div>

              <button
                type="button"
                onClick={() => toggleFavouriteDish(selectedCardData)}
                aria-label={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
                className="w-9 h-9 rounded-full border border-[#E9E2DA] bg-[#FFF8F1] flex items-center justify-center shrink-0 hover:border-[#F36B43] transition-colors"
              >
                <Heart
                  className={`w-4 h-4 ${isFavourite ? 'fill-[#F36B43] text-[#F36B43]' : 'text-[#6B6560]'}`}
                />
              </button>
            </div>

            {/* One muted line for description and available sizes */}
            <p className="text-sm text-[#6B6560] truncate" title={dishGroup.shortDescription}>
              {dishGroup.shortDescription}
            </p>

            {/* One compact horizontal metrics row (no individual large badges) */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#57534E]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#111111]">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {selectedVariant.rating.toFixed(1)}
              </span>
              <span className="text-[#D6CEC5]" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#858585]" />
                {selectedVariant.prep_minutes ?? 15}m prep (~
                {selectedVariant.estimated_delivery_minutes}m ETA)
              </span>
              <span className="text-[#D6CEC5]" aria-hidden="true">
                ·
              </span>
              <SpiceLabel level={selectedVariant.spice_level} />
            </div>

            {/* Subtle dietary compatibility indicator (separate from allergens) */}
            <div className="space-y-1.5 pt-1">
              {isSelectedSafe ? (
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#26845B]">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isAuthenticated
                      ? `Compatible with your ${effectiveProfile.diet.toUpperCase()} dietary preference`
                      : 'Dietary compatibility checked'}
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-1.5 text-xs font-medium text-red-700">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Restricted:{' '}
                    {selectedVariant.safety_notes?.join('; ') ||
                      'Conflicts with your dietary or allergen preferences.'}
                  </span>
                </div>
              )}

              {/* Separate neutral allergen information row */}
              <div className="flex items-center gap-1.5 text-xs text-[#6B6560]">
                <Info className="w-3.5 h-3.5 text-[#858585] shrink-0" />
                <span>
                  <span className="font-medium text-[#4A4642]">Allergens:</span>{' '}
                  {selectedVariant.allergens && selectedVariant.allergens.length > 0
                    ? selectedVariant.allergens.map((a) => a.replace(/_/g, ' ')).join(', ')
                    : 'None listed'}
                </span>
              </div>
            </div>
          </div>

          {/* Bottom row: prominent price + option/ID on left, soft peach Ask Genie pill on right */}
          <div className="flex items-end justify-between gap-3 pt-3.5 border-t border-[#F3ECE4]">
            <div>
              <p className="font-display text-3xl font-extrabold tracking-tight text-[#111111] leading-none">
                ₹{selectedVariant.price}
              </p>
              <p className="text-[11px] text-[#858585] mt-1">
                {selectedVariant.variantLabel} option
              </p>
            </div>
            <Link
              href={`/genie?q=${encodeURIComponent(`Tell me which option of ${dishGroup.baseName} from ${r.name} fits my preferences best`)}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEFE6] hover:bg-[#F36B43] text-[#E0562F] hover:text-white px-4 py-2 text-xs font-semibold transition-colors shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" /> Ask Genie
            </Link>
          </div>
        </div>
      </div>

      {!r.is_open && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>{r.name}</strong> is currently closed ({r.open_hours}). Ordering is disabled
            until it reopens.
          </span>
        </div>
      )}

      {/* Variant Selector + Quantity & Add to Cart Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: All Available Variants */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-[#E9E2DA] p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display font-bold text-lg text-[#252525]">
              Choose your option ({dishGroup.variants.length})
            </h2>
            <p className="text-xs text-[#6B6560]">
              Compare price, spice level, allergens, and prep time for each option.
            </p>
          </div>

          <div role="radiogroup" aria-label={`Options for ${dishGroup.baseName}`} className="space-y-2.5">
            {dishGroup.variants.map((variant) => {
              const isSelected = variant.id === selectedVariant.id;
              const variantSafe = variant.safe_for_user !== false;
              const inCartCount = cartQtyByDish[variant.id] ?? 0;

              return (
                <button
                  key={variant.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => {
                    setSelectedVariantId(variant.id);
                    setQuantity(1);
                  }}
                  className={`w-full text-left rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? variantSafe
                        ? 'border-[#F36B43] bg-[#FFF8F1] ring-2 ring-[#F36B43]/15'
                        : 'border-red-400 bg-red-50/40 ring-2 ring-red-200'
                      : variantSafe
                        ? 'border-[#E9E2DA] bg-white hover:border-[#F36B43]/60'
                        : 'border-[#E9E2DA] bg-stone-50/70 opacity-80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected
                            ? variantSafe
                              ? 'border-[#F36B43]'
                              : 'border-red-500'
                            : 'border-[#C5BCB3]'
                        }`}
                      >
                        {isSelected && (
                          <span
                            className={`w-2 h-2 rounded-full ${
                              variantSafe ? 'bg-[#F36B43]' : 'bg-red-500'
                            }`}
                          />
                        )}
                      </span>

                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-sm text-[#252525]">
                            {variant.variantLabel}
                          </span>
                          <DietBadge
                            vegType={variant.veg_type}
                            jainFriendly={variant.jain_friendly}
                          />
                          {inCartCount > 0 && (
                            <span className="rounded-full bg-[#EBF7F1] text-[#26845B] px-2 py-0.5 text-[10px] font-bold">
                              {inCartCount} in cart
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-[#6B6560]">{variant.name}</p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6B6560] pt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <Flame className="w-3 h-3 text-[#F36B43]" />
                            Spice {variant.spice_level}/5
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#858585]" />
                            {variant.prep_minutes ?? 15}m prep (~{variant.estimated_delivery_minutes}m
                            ETA)
                          </span>
                          <span>
                            Allergens:{' '}
                            {variant.allergens && variant.allergens.length > 0
                              ? variant.allergens.map((a) => a.replace('_', ' ')).join(', ')
                              : 'None'}
                          </span>
                        </div>

                        {!variantSafe && (
                          <p className="text-[11px] font-semibold text-red-700 pt-0.5">
                            Restricted: {variant.safety_notes?.join('; ') || 'Diet/allergen conflict'}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="font-display font-bold text-base text-[#252525] block">
                        ₹{variant.price}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[11px] text-[#6B6560]">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {variant.rating.toFixed(1)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Quantity & Add-to-Cart Action Card */}
        <aside className="lg:col-span-5 bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-5 shadow-[0_6px_24px_rgba(37,37,37,0.05)]">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-lg text-[#252525]">Order Selection</h2>
            <p className="text-xs text-[#6B6560]">{selectedVariant.name}</p>
          </div>

          <div className="rounded-xl bg-[#FFF8F1] border border-[#E9E2DA] p-4 space-y-2 text-xs">
            <div className="flex justify-between text-[#6B6560]">
              <span>Variant</span>
              <span className="font-semibold text-[#252525]">{selectedVariant.variantLabel}</span>
            </div>
            <div className="flex justify-between text-[#6B6560]">
              <span>Unit price</span>
              <span className="font-semibold text-[#252525]">₹{selectedVariant.price}</span>
            </div>
            <div className="flex justify-between text-[#6B6560]">
              <span>Prep &amp; Delivery</span>
              <span className="font-semibold text-[#252525]">
                {selectedVariant.prep_minutes ?? 15}m prep · ~
                {selectedVariant.estimated_delivery_minutes}m total
              </span>
            </div>
            <div className="flex justify-between font-display font-bold text-base text-[#252525] pt-2 border-t border-[#E9E2DA]">
              <span>Subtotal</span>
              <span>₹{selectedVariant.price * quantity}</span>
            </div>
          </div>

          {/* Quantity Picker */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#252525]">Quantity</span>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#FFF8F1] border border-[#E9E2DA] px-2 py-1">
              <button
                type="button"
                disabled={quantity <= 1 || cartBusy}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-7 h-7 rounded-full bg-white hover:bg-[#F36B43] hover:text-white text-[#252525] flex items-center justify-center transition-colors disabled:opacity-40"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-7 text-center text-sm font-bold text-[#252525]">{quantity}</span>
              <button
                type="button"
                disabled={quantity >= 20 || cartBusy}
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                aria-label="Increase quantity"
                className="w-7 h-7 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white flex items-center justify-center transition-colors disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {selectedQtyInCart > 0 && (
            <div className="flex items-center gap-2 rounded-xl bg-[#F1FAF6] border border-[#26845B]/20 px-3.5 py-2 text-xs text-[#26845B] font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                You already have <strong>{selectedQtyInCart}</strong> of this exact option in your
                cart.
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={cartBusy || !r.is_open || !isSelectedSafe}
            onClick={() => void addDish(selectedCardData, false, quantity)}
            className="w-full rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 px-4 text-sm shadow-sm shadow-[#F36B43]/30 transition-all flex items-center justify-center gap-2"
          >
            <ShoppingBag className="w-4 h-4" />
            {!r.is_open
              ? 'Restaurant Closed'
              : !isSelectedSafe
                ? 'Blocked by Diet / Allergen Rules'
                : `Add ${quantity} to Cart · ₹${selectedVariant.price * quantity}`}
          </button>

          {otherVariantInCart && isSelectedSafe && r.is_open && (
            <button
              type="button"
              disabled={cartBusy}
              onClick={() =>
                void switchVariantInCart(
                  otherVariantInCart.id,
                  selectedCardData,
                  cartQtyByDish[otherVariantInCart.id] ?? quantity,
                )
              }
              className="w-full rounded-xl border border-[#E9E2DA] hover:border-[#252525] bg-[#FFF8F1] text-[#252525] font-semibold py-2.5 px-4 text-xs transition-colors flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#F36B43]" />
              Switch cart from {otherVariantInCart.variantLabel} to {selectedVariant.variantLabel}
            </button>
          )}

          {activeCartCount > 0 && (
            <Link
              href="/cart"
              className="w-full rounded-xl bg-[#252525] hover:bg-[#3A3532] text-white font-semibold py-2.5 px-4 text-xs transition-colors flex items-center justify-center gap-1.5"
            >
              View Cart ({activeCartCount} {activeCartCount === 1 ? 'item' : 'items'} · ₹
              {activeCartTotal})
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
