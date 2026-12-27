'use client';

import type { GetMenuOutput } from '@twiggy/shared';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Heart,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DishGroupCard } from '@/components/FoodCards';
import {
  Breadcrumbs,
  ErrorStatePanel,
  SmartBackButton,
} from '@/components/NavigationChrome';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { useApp } from '@/context/AppContext';
import { ApiClientError, createGroupOrder, fetchRestaurantMenu } from '@/lib/api-client';
import { groupDishesByVariant } from '@/lib/dish-grouping';
import { getRestaurantImage } from '@/lib/food-images';

export default function RestaurantDetailsPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const restaurantId = decodeURIComponent(params.id || '');
  const {
    token,
    cartQtyByDish,
    favouriteRestaurantIds,
    favouriteDishIds,
    cartBusy,
    addDish,
    updateCartQty,
    toggleFavouriteRestaurant,
    toggleFavouriteDish,
    showToast,
    handleApiError,
  } = useApp();

  const [menu, setMenu] = useState<GetMenuOutput | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startingGroup, setStartingGroup] = useState(false);

  async function handleStartGroupOrder() {
    if (!token) {
      showToast('Sign in to start a shareable group order');
      router.push(`/login?redirect=${encodeURIComponent(`/restaurants/${encodeURIComponent(restaurantId)}`)}`);
      return;
    }
    setStartingGroup(true);
    try {
      const res = await createGroupOrder(token, {
        restaurant_id: restaurantId,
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

  const loadDetails = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotFound(false);

    fetchRestaurantMenu(token, restaurantId, { include_unsafe: false })
      .then((res) => {
        if (!cancelled) setMenu(res);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(handleApiError(err, 'Failed to load restaurant details.'));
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
    return loadDetails();
  }, [loadDetails]);

  const groupedDishes = useMemo(() => {
    if (!menu) return [];
    const r = menu.restaurant;
    return groupDishesByVariant(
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
      })),
    );
  }, [menu]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-72 rounded-3xl bg-white border border-[#E9E2DA] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <ErrorStatePanel
        title="Restaurant not found"
        message={`We couldn't find a restaurant with ID "${restaurantId}". Explore open kitchens across all 6 cities instead.`}
        primaryHref="/explore"
        primaryLabel="Explore Restaurants"
      />
    );
  }

  if (error || !menu) {
    return (
      <ErrorStatePanel
        title="Unable to load restaurant"
        message={error || 'Something went wrong while fetching this restaurant.'}
        primaryHref="/explore"
        primaryLabel="Back to Explore"
        onRetry={loadDetails}
      />
    );
  }

  const r = menu.restaurant;
  const heroImg = getRestaurantImage(r.id, r.cuisine);
  const isFavourite = favouriteRestaurantIds.has(r.id);
  const prices = menu.dishes.map((d) => d.price);
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : null;
  const fastestEta =
    menu.dishes.length > 0
      ? Math.min(...menu.dishes.map((d) => d.estimated_delivery_minutes))
      : 30;
  const featuredGroups = groupedDishes.slice(0, 6);
  const totalVisibleOptions = groupedDishes.reduce((sum, g) => sum + g.optionCount, 0);
  const excludedAllergensLabel =
    menu.excluded_allergens.length > 0
      ? menu.excluded_allergens.map((a) => a.replace(/_/g, ' ')).join(', ')
      : null;
  const menuHref = `/restaurants/${encodeURIComponent(r.id)}/menu`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-16 space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton label="Back to previous page" fallbackHref="/explore" preferHistory />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Explore', href: `/explore?city=${encodeURIComponent(r.city)}` },
            { label: r.name },
          ]}
        />
      </div>

      {/* Restaurant Editorial Hero Banner */}
      <div className="relative rounded-3xl overflow-hidden border border-[#E9E2DA] bg-[#1F1A17] text-white">
        <SafeFoodImage
          src={heroImg}
          alt={r.name}
          cuisine={r.cuisine}
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/35" />

        <div className="relative z-10 p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  r.is_open ? 'bg-[#26845B] text-white' : 'bg-stone-700 text-white'
                }`}
              >
                {r.is_open ? 'Open now' : 'Currently closed'}
              </span>
              <span className="rounded-full bg-white/15 backdrop-blur-sm px-3 py-1 text-xs font-medium">
                {r.cuisine}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white text-[#252525] px-2.5 py-1 text-xs font-bold">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {r.rating.toFixed(1)}
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
              {r.name}
            </h1>
            <p className="text-sm text-white/85 leading-relaxed">{r.description}</p>

            <div className="flex flex-wrap items-center gap-4 text-xs text-white/85 pt-1">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#F36B43]" />
                {r.city} · {r.distance_km.toFixed(1)} km away
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#F36B43]" />
                Hours: {r.open_hours} · ~{fastestEta} min delivery
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={menuHref}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-5 py-2.5 text-xs font-bold shadow-md shadow-[#F36B43]/30 transition-colors"
            >
              <UtensilsCrossed className="w-3.5 h-3.5" />
              View Full Menu ({groupedDishes.length} dishes)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href={`/genie?q=${encodeURIComponent(`Suggest the best safe dishes from ${r.name} within my budget`)}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white px-4 py-2.5 text-xs font-semibold transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F5B942]" /> Ask Genie
            </Link>
            {r.is_open && (
              <button
                type="button"
                disabled={startingGroup}
                onClick={() => void handleStartGroupOrder()}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-60"
              >
                <Users className="w-3.5 h-3.5 text-[#F36B43]" />
                {startingGroup ? 'Starting...' : 'Group Order'}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                toggleFavouriteRestaurant({
                  id: r.id,
                  name: r.name,
                  city: r.city,
                  cuisine: r.cuisine,
                  description: r.description,
                  rating: r.rating,
                  open_hours: r.open_hours,
                  is_open: r.is_open,
                  price_band: minPrice && minPrice < 200 ? 1 : minPrice && minPrice < 350 ? 2 : 3,
                  distance_km: r.distance_km,
                  estimated_delivery_minutes: fastestEta,
                  matching_safe_dish_count: menu.dishes.length,
                  min_safe_dish_price: minPrice,
                  sanitized_description: r.sanitized_description,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
            >
              <Heart
                className={`w-3.5 h-3.5 ${isFavourite ? 'fill-[#F36B43] text-[#F36B43]' : ''}`}
              />
              {isFavourite ? 'Saved' : 'Save'}
            </button>
          </div>
        </div>
      </div>

      {!r.is_open && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>{r.name}</strong> is currently closed ({r.open_hours}). You can inspect its
            menu, but ordering is disabled until it reopens.
          </span>
        </div>
      )}

      {/* Key Kitchen Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-1">
          <p className="text-xs font-medium text-[#858585]">Safe Menu Options</p>
          <p className="font-display text-2xl font-bold text-[#252525]">
            {groupedDishes.length} {groupedDishes.length === 1 ? 'dish' : 'dishes'}
          </p>
          <p className="text-xs text-[#26845B] inline-flex items-start gap-1 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              {totalVisibleOptions} safe {totalVisibleOptions === 1 ? 'option' : 'options'} for{' '}
              {menu.applied_diet.toUpperCase()}
              {excludedAllergensLabel ? ` · no ${excludedAllergensLabel}` : ''}
              {menu.hidden_unsafe_count > 0
                ? ` · ${menu.hidden_unsafe_count} restricted hidden`
                : ''}
            </span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-1">
          <p className="text-xs font-medium text-[#858585]">Price Range</p>
          <p className="font-display text-2xl font-bold text-[#252525]">
            {minPrice !== null && maxPrice !== null ? `₹${minPrice} – ₹${maxPrice}` : 'N/A'}
          </p>
          <p className="text-xs text-[#6B6560]">Free delivery on orders ₹199+</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-1">
          <p className="text-xs font-medium text-[#858585]">Delivery Estimate</p>
          <p className="font-display text-2xl font-bold text-[#252525]">~{fastestEta} mins</p>
          <p className="text-xs text-[#6B6560]">
            {r.city} · {r.distance_km.toFixed(1)} km · {r.open_hours}
          </p>
        </div>
      </div>

      {/* Popular Dishes Preview -> CTA to dedicated Menu page */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#252525]">
              Popular Dishes at {r.name}
            </h2>
            <p className="text-sm text-[#6B6560]">
              Top-rated safe dishes from this kitchen — open the full menu to search and filter all{' '}
              {groupedDishes.length} {groupedDishes.length === 1 ? 'dish' : 'dishes'} (
              {totalVisibleOptions} {totalVisibleOptions === 1 ? 'option' : 'options'}).
            </p>
          </div>
          <Link
            href={menuHref}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#252525] hover:bg-[#F36B43] text-white px-4 py-2 text-xs font-semibold transition-colors"
          >
            Browse Full Menu <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {featuredGroups.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E9E2DA] p-10 text-center space-y-2">
            <p className="font-semibold text-sm text-[#252525]">
              No safe dishes available for your dietary/allergen profile at {r.name}.
            </p>
            <p className="text-xs text-[#858585]">
              Explore other kitchens in {r.city} or update your preferences.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredGroups.map((group) => (
              <DishGroupCard
                key={group.groupKey}
                group={group}
                cartQtyByDish={cartQtyByDish}
                isFavourite={group.variants.some((v) => favouriteDishIds.has(v.id))}
                busy={cartBusy}
                showRestaurantLink={false}
                onAddSingle={(item) => void addDish(item)}
                onSetSingleQty={(id, q) => void updateCartQty(id, q)}
                onToggleFavourite={toggleFavouriteDish}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
