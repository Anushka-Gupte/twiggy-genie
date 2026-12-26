'use client';

import type { GetMenuOutput } from '@twiggy/shared';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Heart,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchRestaurantMenu } from '@/lib/api-client';
import { getRestaurantImage } from '@/lib/food-images';
import { DishCard, type DishCardData, type RestaurantCardData } from '../FoodCards';

interface RestaurantDetailViewProps {
  token: string | null;
  restaurantId: string;
  cartQtyByDish: Record<string, number>;
  isFavouriteRestaurant: boolean;
  favouriteDishIds: Set<string>;
  cartBusy: boolean;
  onBack: () => void;
  onAskGenieAboutRestaurant: (restaurantName: string) => void;
  onAddDish: (dish: DishCardData) => void;
  onSetDishQty: (dishId: string, qty: number) => void;
  onToggleFavouriteRestaurant: (restaurant: RestaurantCardData) => void;
  onToggleFavouriteDish: (dish: DishCardData) => void;
}

export function RestaurantDetailView({
  token,
  restaurantId,
  cartQtyByDish,
  isFavouriteRestaurant,
  favouriteDishIds,
  cartBusy,
  onBack,
  onAskGenieAboutRestaurant,
  onAddDish,
  onSetDishQty,
  onToggleFavouriteRestaurant,
  onToggleFavouriteDish,
}: RestaurantDetailViewProps) {
  const [menu, setMenu] = useState<GetMenuOutput | null>(null);
  const [query, setQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = setTimeout(() => {
      fetchRestaurantMenu(token, restaurantId, {
        query: query.trim() || undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        include_unsafe: false,
      })
        .then((res) => {
          if (!cancelled) setMenu(res);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Failed to load restaurant menu.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token, restaurantId, query, maxPrice]);

  if (loading && !menu) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-64 rounded-3xl bg-white border border-[#E9E2DA] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !menu) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-4">
        <p className="text-sm text-red-600">{error || 'Restaurant not found.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#252525] text-white px-4 py-2 text-xs font-semibold"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Explore
        </button>
      </div>
    );
  }

  const r = menu.restaurant;
  const heroImg = getRestaurantImage(r.id, r.cuisine);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-16 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B6560] hover:text-[#252525] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Restaurants
      </button>

      {/* Restaurant Editorial Hero Banner */}
      <div className="relative rounded-3xl overflow-hidden border border-[#E9E2DA] bg-[#1F1A17] text-white">
        <img
          src={heroImg}
          alt={r.name}
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/35" />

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

            <div className="flex flex-wrap items-center gap-4 text-xs text-white/80 pt-1">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#F36B43]" />
                {r.city} · {r.distance_km.toFixed(1)} km away
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#F36B43]" />
                Hours: {r.open_hours}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onAskGenieAboutRestaurant(r.name)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2.5 text-xs font-semibold transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" /> Ask Genie to pick from here
            </button>
            <button
              type="button"
              onClick={() =>
                onToggleFavouriteRestaurant({
                  id: r.id,
                  name: r.name,
                  city: r.city,
                  cuisine: r.cuisine,
                  description: r.description,
                  rating: r.rating,
                  open_hours: r.open_hours,
                  is_open: r.is_open,
                  price_band: 2,
                  distance_km: r.distance_km,
                  estimated_delivery_minutes: menu.dishes[0]?.estimated_delivery_minutes ?? 30,
                  matching_safe_dish_count: menu.dishes.length,
                  min_safe_dish_price: menu.dishes[0]?.price ?? null,
                  sanitized_description: r.sanitized_description,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
            >
              <Heart
                className={`w-3.5 h-3.5 ${isFavouriteRestaurant ? 'fill-[#F36B43] text-[#F36B43]' : ''}`}
              />
              {isFavouriteRestaurant ? 'Saved' : 'Save'}
            </button>
          </div>
        </div>
      </div>

      {!r.is_open && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>{r.name}</strong> is currently closed ({r.open_hours}). You can browse the menu,
            but ordering is disabled until it reopens.
          </span>
        </div>
      )}

      {/* Safety Filter Notice + Menu Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-[#E9E2DA] p-4">
        <div className="inline-flex items-center gap-2 text-xs text-[#26845B] font-medium">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Showing <strong>{menu.dishes.length}</strong> safe dishes for{' '}
            <strong>{menu.applied_diet.toUpperCase()}</strong>
            {menu.hidden_unsafe_count > 0
              ? ` (${menu.hidden_unsafe_count} dishes hidden due to diet/allergen rules)`
              : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#858585] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search this menu..."
              className="w-full rounded-xl border border-[#E9E2DA] pl-8 pr-3 py-1.5 text-xs text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
          </div>
          <select
            aria-label="Max dish price"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="rounded-xl border border-[#E9E2DA] bg-white px-2.5 py-1.5 text-xs font-medium text-[#252525] focus:outline-none focus:border-[#F36B43]"
          >
            <option value="">Any price</option>
            <option value="200">Under ₹200</option>
            <option value="300">Under ₹300</option>
            <option value="450">Under ₹450</option>
          </select>
        </div>
      </div>

      {/* Menu Dish Grid */}
      {menu.dishes.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E9E2DA] p-10 text-center text-sm text-[#6B6560]">
          No safe dishes match your current search or dietary restrictions at this restaurant.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {menu.dishes.map((d) => {
            const cardDish: DishCardData = {
              id: d.id,
              restaurant_id: r.id,
              restaurant_name: r.name,
              restaurant_cuisine: r.cuisine,
              restaurant_is_open: r.is_open,
              name: d.name,
              veg_type: d.veg_type,
              jain_friendly: d.jain_friendly,
              spice_level: d.spice_level,
              price: d.price,
              estimated_delivery_minutes: d.estimated_delivery_minutes,
              rating: d.rating,
            };
            return (
              <DishCard
                key={d.id}
                dish={cardDish}
                quantityInCart={cartQtyByDish[d.id] ?? 0}
                isFavourite={favouriteDishIds.has(d.id)}
                busy={cartBusy}
                onAdd={onAddDish}
                onSetQty={onSetDishQty}
                onToggleFavourite={onToggleFavouriteDish}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
