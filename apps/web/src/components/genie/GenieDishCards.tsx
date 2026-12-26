'use client';

import {
  ArrowRight,
  Clock,
  Info,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import { DietBadge, SpiceLabel, type DishCardData } from '@/components/FoodCards';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { getDishDetailsHref } from '@/lib/dish-grouping';
import { getDishImage, getRestaurantImage } from '@/lib/food-images';
import type {
  RecommendedDishItem,
  RecommendedRestaurantItem,
} from '@/lib/genie-recommendations';

export {
  extractRecommendedDishes,
  extractRecommendedRestaurants,
  type RecommendedDishItem,
  type RecommendedRestaurantItem,
} from '@/lib/genie-recommendations';

export function GenieRecommendationSkeleton() {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 pt-1" aria-label="Loading recommendations">
      {[0, 1].map((i) => (
        <div
          key={i}
          className="rounded-2xl border border-[#EDE3D8] bg-white overflow-hidden flex animate-pulse"
        >
          <div className="w-28 sm:w-32 shrink-0 bg-[#F4ECE3]" />
          <div className="flex-1 p-3.5 space-y-2.5">
            <div className="h-2.5 w-24 rounded bg-[#F2E9DF]" />
            <div className="h-4 w-36 rounded bg-[#EAE0D5]" />
            <div className="h-3 w-44 rounded bg-[#F2E9DF]" />
            <div className="flex items-center justify-between pt-2">
              <div className="h-5 w-14 rounded bg-[#EAE0D5]" />
              <div className="h-7 w-24 rounded-full bg-[#FFEFE6]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

interface GenieDishCardsProps {
  dishes: RecommendedDishItem[];
  restaurants: RecommendedRestaurantItem[];
  userDiet: string;
  cartQtyByDish: Record<string, number>;
  cartBusy: boolean;
  onAddDish: (dish: DishCardData) => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onExploreRestaurantInChat: (restaurantName: string) => void;
}

export function GenieDishCards({
  dishes,
  restaurants,
  userDiet,
  cartQtyByDish,
  cartBusy,
  onAddDish,
  onUpdateQty,
  onExploreRestaurantInChat,
}: GenieDishCardsProps) {
  if (dishes.length === 0 && restaurants.length === 0) return null;

  if (dishes.length > 0) {
    return (
      <div
        className={`grid gap-3 pt-1 ${
          dishes.length === 1 ? 'grid-cols-1 max-w-xl' : 'grid-cols-1 xl:grid-cols-2'
        }`}
      >
        {dishes.map((dish) => {
          const qtyInCart = cartQtyByDish[dish.id] ?? 0;
          const imgSrc = getDishImage(dish.id, dish.name, dish.restaurant_cuisine);
          const detailsHref = getDishDetailsHref(dish.restaurant_id, dish.name);
          const cardPayload: DishCardData = {
            id: dish.id,
            restaurant_id: dish.restaurant_id,
            restaurant_name: dish.restaurant_name,
            restaurant_cuisine: dish.restaurant_cuisine,
            restaurant_is_open: dish.restaurant_is_open,
            name: dish.name,
            veg_type: dish.veg_type,
            jain_friendly: dish.jain_friendly,
            spice_level: dish.spice_level,
            allergens: dish.allergens,
            price: dish.price,
            estimated_delivery_minutes: dish.estimated_delivery_minutes,
            rating: dish.rating,
          };

          const dietMatchText = dish.jain_friendly
            ? 'Veg · Jain-friendly'
            : `Matches ${userDiet.toUpperCase()} preference`;

          return (
            <article
              key={dish.id}
              className="group rounded-2xl border border-[#E9DFD4] bg-white overflow-hidden shadow-[0_2px_10px_rgba(37,37,37,0.04)] hover:shadow-[0_8px_22px_rgba(37,37,37,0.08)] transition-all flex flex-col sm:flex-row"
            >
              {/* Dish Image */}
              <Link
                href={detailsHref}
                className="relative sm:w-36 md:w-40 aspect-[16/10] sm:aspect-auto shrink-0 bg-[#F7F1E9] overflow-hidden block"
              >
                <div className="w-full h-full sm:absolute sm:inset-0">
                  <SafeFoodImage
                    src={imgSrc}
                    alt={dish.baseName}
                    cuisine={dish.restaurant_cuisine}
                    className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                  />
                </div>
                <div className="absolute top-2.5 left-2.5 pointer-events-none">
                  <span className="rounded-md bg-white/95 backdrop-blur-xs px-1.5 py-0.5 shadow-xs inline-flex items-center">
                    <DietBadge vegType={dish.veg_type} jainFriendly={dish.jain_friendly} />
                  </span>
                </div>
              </Link>

              {/* Dish Content */}
              <div className="flex-1 min-w-0 p-3.5 flex flex-col justify-between gap-2.5">
                <div className="space-y-1.5">
                  <div>
                    <Link
                      href={`/restaurants/${encodeURIComponent(dish.restaurant_id)}`}
                      className="text-[11px] font-semibold text-[#F36B43] hover:underline truncate block"
                    >
                      {dish.restaurant_name} · {dish.restaurant_cuisine}
                    </Link>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <Link
                        href={detailsHref}
                        className="font-display font-bold text-[15px] text-[#111111] hover:text-[#F36B43] transition-colors truncate"
                      >
                        {dish.baseName}
                      </Link>
                      {dish.isExplicitVariant && (
                        <span className="rounded-full bg-[#FFF2EB] text-[#C84A24] px-2 py-0.5 text-[10px] font-semibold shrink-0">
                          {dish.variantLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Compact horizontal metrics row */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#57534E]">
                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#111111]">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {dish.rating.toFixed(1)}
                    </span>
                    <span className="text-[#D6CEC5]">·</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="w-3 h-3 text-[#858585]" />
                      {dish.estimated_delivery_minutes} min
                    </span>
                    <span className="text-[#D6CEC5]">·</span>
                    <SpiceLabel level={dish.spice_level} />
                  </div>

                  {/* Subtle dietary match + separate neutral allergens row */}
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1 text-[11px] font-medium text-[#26845B]">
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      <span className="truncate">{dietMatchText}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-[#6B6560]">
                      <Info className="w-3 h-3 text-[#858585] shrink-0" />
                      <span className="truncate">
                        <span className="font-medium text-[#4A4642]">Allergens:</span>{' '}
                        {dish.allergens.length > 0
                          ? dish.allergens.map((a) => a.replace(/_/g, ' ')).join(', ')
                          : 'None listed'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom Action Row: Price + Add to Cart (primary) + View Details (secondary) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F4ECE3]">
                  <span className="font-display font-extrabold text-base text-[#111111]">
                    ₹{dish.price}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={detailsHref}
                      className="rounded-full border border-[#E5D9CC] hover:border-[#252525] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4A4642] hover:text-[#111111] transition-colors"
                    >
                      View Details
                    </Link>

                    {!dish.restaurant_is_open ? (
                      <span className="text-[11px] font-medium text-[#858585] px-2">Closed</span>
                    ) : qtyInCart > 0 ? (
                      <div className="inline-flex items-center gap-1 rounded-full bg-[#FFEFE6] border border-[#F36B43]/35 px-1 py-0.5">
                        <button
                          type="button"
                          disabled={cartBusy}
                          onClick={() => onUpdateQty(dish.id, qtyInCart - 1)}
                          aria-label={`Decrease quantity of ${dish.name}`}
                          className="w-6 h-6 rounded-full bg-white text-[#F36B43] hover:bg-[#F36B43] hover:text-white flex items-center justify-center transition-colors disabled:opacity-50"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="min-w-[16px] text-center text-xs font-bold text-[#111111]">
                          {qtyInCart}
                        </span>
                        <button
                          type="button"
                          disabled={cartBusy}
                          onClick={() => onUpdateQty(dish.id, qtyInCart + 1)}
                          aria-label={`Increase quantity of ${dish.name}`}
                          className="w-6 h-6 rounded-full bg-[#F36B43] text-white hover:bg-[#E25B34] flex items-center justify-center transition-colors disabled:opacity-50"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={cartBusy}
                        onClick={() => onAddDish(cardPayload)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#F36B43] hover:bg-[#E25B34] active:scale-[0.98] text-white px-3 py-1.5 text-[11px] font-semibold shadow-2xs transition-all disabled:opacity-50"
                      >
                        <ShoppingBag className="w-3 h-3" />
                        Add to Cart
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  // Fallback: compact restaurant cards when Genie only searched restaurants
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 pt-1">
      {restaurants.map((rest) => {
        const imgSrc = getRestaurantImage(rest.id, rest.cuisine);
        return (
          <div
            key={rest.id}
            className="rounded-2xl border border-[#E9DFD4] bg-white overflow-hidden shadow-2xs flex flex-col"
          >
            <div className="relative aspect-[16/9] bg-[#F7F1E9] overflow-hidden">
              <SafeFoodImage
                src={imgSrc}
                alt={rest.name}
                cuisine={rest.cuisine}
                className="w-full h-full object-cover"
              />
              <span className="absolute top-2 right-2 inline-flex items-center gap-0.5 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-[#111111] shadow-xs">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                {rest.rating.toFixed(1)}
              </span>
            </div>
            <div className="p-3 flex-1 flex flex-col justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold text-[#F36B43]">{rest.cuisine}</p>
                <p className="font-display font-bold text-sm text-[#111111] truncate">{rest.name}</p>
                <p className="text-[11px] text-[#6B6560] mt-0.5">
                  {rest.estimated_delivery_minutes} min
                  {rest.min_safe_dish_price !== null ? ` · From ₹${rest.min_safe_dish_price}` : ''}
                </p>
              </div>
              <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#F4ECE3]">
                <button
                  type="button"
                  onClick={() => onExploreRestaurantInChat(rest.name)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FFEFE6] hover:bg-[#F36B43] text-[#E0562F] hover:text-white px-2.5 py-1 text-[11px] font-semibold transition-colors"
                >
                  See dishes
                </button>
                <Link
                  href={`/restaurants/${encodeURIComponent(rest.id)}/menu`}
                  className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#57534E] hover:text-[#111111]"
                >
                  Menu <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
