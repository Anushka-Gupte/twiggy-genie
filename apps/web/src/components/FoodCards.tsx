'use client';

import type { SearchRestaurantsOutput, VegType } from '@twiggy/shared';
import {
  ArrowRight,
  Clock,
  Flame,
  Heart,
  Info,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import { getDishDetailsHref, type DishGroup } from '@/lib/dish-grouping';
import { getDishImage, getRestaurantImage } from '@/lib/food-images';
import { SafeFoodImage } from './SafeFoodImage';

export type RestaurantCardData = SearchRestaurantsOutput['restaurants'][number];

export interface DishCardData {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine?: string;
  restaurant_is_open?: boolean;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens?: string[];
  price: number;
  estimated_delivery_minutes: number;
  rating: number;
}

export function DietBadge({
  vegType,
  jainFriendly,
}: {
  vegType: VegType;
  jainFriendly?: boolean;
}) {
  const config =
    vegType === 'veg'
      ? { border: 'border-[#26845B]', dot: 'bg-[#26845B]', label: 'Veg' }
      : vegType === 'egg'
        ? { border: 'border-amber-500', dot: 'bg-amber-500', label: 'Egg' }
        : { border: 'border-red-600', dot: 'bg-red-600', label: 'Non-Veg' };

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        title={config.label}
        className={`w-4 h-4 rounded-[4px] border-[1.5px] ${config.border} bg-white flex items-center justify-center shrink-0`}
      >
        <span className={`w-2 h-2 rounded-full ${config.dot}`} />
      </span>
      {jainFriendly && (
        <span className="px-1.5 py-0.5 rounded bg-[#EBF7F1] border border-[#26845B]/25 text-[10px] font-semibold text-[#26845B] leading-none">
          Jain
        </span>
      )}
    </span>
  );
}

export function SpiceLabel({ level }: { level: number }) {
  const text =
    level <= 0
      ? 'No spice'
      : level === 1
        ? 'Mild'
        : level === 2
          ? 'Light'
          : level === 3
            ? 'Medium'
            : level === 4
              ? 'Spicy'
              : 'Extra spicy';
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-[#6B6560]">
      <Flame
        className={`w-3 h-3 ${level >= 4 ? 'text-[#F36B43]' : level >= 2 ? 'text-amber-500' : 'text-stone-400'}`}
        aria-hidden="true"
      />
      {text} ({level}/5)
    </span>
  );
}

export function DishCard({
  dish,
  quantityInCart,
  isFavourite,
  busy,
  showRestaurantLink = true,
  onAdd,
  onSetQty,
  onToggleFavourite,
}: {
  dish: DishCardData;
  quantityInCart: number;
  isFavourite: boolean;
  busy?: boolean;
  showRestaurantLink?: boolean;
  onAdd: (dish: DishCardData) => void;
  onSetQty: (dishId: string, qty: number) => void;
  onToggleFavourite: (dish: DishCardData) => void;
}) {
  const imageSrc = getDishImage(dish.id, dish.name, dish.restaurant_cuisine);
  const closed = dish.restaurant_is_open === false;

  return (
    <article className="group bg-white rounded-2xl border border-[#E9E2DA] overflow-hidden shadow-[0_2px_10px_rgba(37,37,37,0.04)] hover:shadow-[0_12px_28px_rgba(37,37,37,0.09)] hover:-translate-y-0.5 transition-all duration-200 flex flex-col">
      <div className="relative aspect-[4/3] overflow-hidden bg-[#F7F1E9]">
        <SafeFoodImage
          src={imageSrc}
          alt={dish.name}
          cuisine={dish.restaurant_cuisine}
          className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
        />
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="rounded-md bg-white/95 backdrop-blur-xs px-1.5 py-1 shadow-xs flex items-center">
            <DietBadge vegType={dish.veg_type} jainFriendly={dish.jain_friendly} />
          </span>
        </div>

        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur-xs px-2 py-0.5 text-xs font-semibold text-[#252525] shadow-xs">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
            {dish.rating.toFixed(1)}
          </span>
          <button
            type="button"
            onClick={() => onToggleFavourite(dish)}
            aria-label={isFavourite ? `Remove ${dish.name} from favourites` : `Save ${dish.name} to favourites`}
            className="w-7 h-7 rounded-full bg-white/95 backdrop-blur-xs shadow-xs flex items-center justify-center hover:scale-105 transition"
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                isFavourite ? 'fill-[#F36B43] text-[#F36B43]' : 'text-[#6B6560]'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1">
          <Link
            href={getDishDetailsHref(dish.restaurant_id, dish.name)}
            className="font-display font-bold text-[15px] text-[#252525] hover:text-[#F36B43] transition-colors leading-snug line-clamp-1 block"
          >
            {dish.name}
          </Link>
          {showRestaurantLink ? (
            <Link
              href={`/restaurants/${encodeURIComponent(dish.restaurant_id)}`}
              className="text-xs font-medium text-[#858585] hover:text-[#F36B43] transition-colors truncate block max-w-full"
            >
              {dish.restaurant_name}
            </Link>
          ) : (
            <p className="text-xs font-medium text-[#858585] truncate">{dish.restaurant_name}</p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
            <span className="inline-flex items-center gap-1 text-[11px] text-[#6B6560]">
              <Clock className="w-3 h-3 text-[#858585]" aria-hidden="true" />
              {dish.estimated_delivery_minutes} min
            </span>
            <SpiceLabel level={dish.spice_level} />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[#F3ECE4]">
          <span className="font-display text-base font-bold text-[#252525]">₹{dish.price}</span>

          {closed ? (
            <span className="text-[11px] font-medium text-[#858585]">Closed</span>
          ) : quantityInCart > 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] border border-[#F36B43]/35 px-1.5 py-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => onSetQty(dish.id, quantityInCart - 1)}
                aria-label={`Decrease quantity of ${dish.name}`}
                className="w-6 h-6 rounded-full bg-white text-[#F36B43] hover:bg-[#F36B43] hover:text-white flex items-center justify-center transition-colors disabled:opacity-50"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="min-w-[18px] text-center text-xs font-bold text-[#252525]">
                {quantityInCart}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSetQty(dish.id, quantityInCart + 1)}
                aria-label={`Increase quantity of ${dish.name}`}
                className="w-6 h-6 rounded-full bg-[#F36B43] text-white hover:bg-[#E25B34] flex items-center justify-center transition-colors disabled:opacity-50"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAdd(dish)}
              aria-label={`Add ${dish.name} to cart`}
              className="w-9 h-9 rounded-full bg-[#F36B43] hover:bg-[#E25B34] active:scale-95 text-white flex items-center justify-center shadow-sm shadow-[#F36B43]/25 transition-all disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function DishGroupCard({
  group,
  cartQtyByDish,
  isFavourite,
  busy,
  showRestaurantLink = true,
  onAddSingle,
  onSetSingleQty,
  onToggleFavourite,
}: {
  group: DishGroup;
  cartQtyByDish: Record<string, number>;
  isFavourite: boolean;
  busy?: boolean;
  showRestaurantLink?: boolean;
  onAddSingle?: (dish: DishCardData) => void;
  onSetSingleQty?: (dishId: string, qty: number) => void;
  onToggleFavourite: (dish: DishCardData) => void;
}) {
  const imageSrc = getDishImage(
    group.representativeDishId,
    group.baseName,
    group.restaurant_cuisine,
  );
  const detailsHref = `/restaurants/${encodeURIComponent(group.restaurant_id)}/dishes/${encodeURIComponent(group.slug)}`;
  const closed = group.restaurant_is_open === false;
  const primaryVariant = group.variants[0]!;
  const isMultiOption = group.optionCount > 1;
  const totalInCart = group.variants.reduce((sum, v) => sum + (cartQtyByDish[v.id] ?? 0), 0);

  const representativeDishCard: DishCardData = {
    id: primaryVariant.id,
    restaurant_id: group.restaurant_id,
    restaurant_name: group.restaurant_name,
    restaurant_cuisine: group.restaurant_cuisine,
    restaurant_is_open: group.restaurant_is_open,
    name: primaryVariant.name,
    veg_type: primaryVariant.veg_type,
    jain_friendly: primaryVariant.jain_friendly,
    spice_level: primaryVariant.spice_level,
    allergens: primaryVariant.allergens,
    price: primaryVariant.price,
    estimated_delivery_minutes: primaryVariant.estimated_delivery_minutes,
    rating: primaryVariant.rating,
  };

  const allergensList = Array.from(
    new Set(group.variants.flatMap((v) => v.allergens ?? [])),
  );
  const dietLabel = group.anyJainFriendly
    ? 'Veg · Jain-friendly'
    : primaryVariant.veg_type === 'veg'
      ? 'Vegetarian compatible'
      : primaryVariant.veg_type === 'egg'
        ? 'Eggetarian compatible'
        : 'Non-veg compatible';
  const eyebrowText = group.restaurant_cuisine
    ? `${group.restaurant_name} · ${group.restaurant_cuisine}`
    : group.restaurant_name;

  return (
    <article className="group bg-white rounded-2xl border border-[#E9E2DA] overflow-hidden shadow-[0_2px_10px_rgba(37,37,37,0.04)] hover:shadow-[0_12px_28px_rgba(37,37,37,0.09)] hover:-translate-y-0.5 transition-all duration-200 flex flex-col">
      <div className="relative aspect-[16/10] overflow-hidden bg-[#F7F1E9]">
        <Link href={detailsHref} className="block w-full h-full">
          <SafeFoodImage
            src={imageSrc}
            alt={group.baseName}
            cuisine={group.restaurant_cuisine}
            className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
          />
        </Link>

        <div className="absolute top-3 left-3 flex items-center gap-1.5 pointer-events-none">
          <span className="rounded-md bg-white/95 backdrop-blur-xs px-1.5 py-1 shadow-xs flex items-center">
            <DietBadge vegType={primaryVariant.veg_type} jainFriendly={group.anyJainFriendly} />
          </span>
        </div>

        <div className="absolute top-3 right-3">
          <button
            type="button"
            onClick={() => onToggleFavourite(representativeDishCard)}
            aria-label={
              isFavourite
                ? `Remove ${group.baseName} from favourites`
                : `Save ${group.baseName} to favourites`
            }
            className="w-8 h-8 rounded-full bg-white/95 backdrop-blur-xs shadow-xs flex items-center justify-center hover:scale-105 transition"
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                isFavourite ? 'fill-[#F36B43] text-[#F36B43]' : 'text-[#6B6560]'
              }`}
            />
          </button>
        </div>

        {totalInCart > 0 && (
          <div className="absolute bottom-2.5 right-3 pointer-events-none">
            <span className="inline-flex items-center rounded-full bg-[#F36B43] text-white px-2.5 py-1 text-[10px] font-bold shadow-xs">
              {totalInCart} in cart
            </span>
          </div>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          {/* Restaurant and category: small orange eyebrow */}
          <div>
            {showRestaurantLink ? (
              <Link
                href={`/restaurants/${encodeURIComponent(group.restaurant_id)}`}
                className="text-[11px] font-semibold text-[#F36B43] hover:underline truncate block"
              >
                {eyebrowText}
              </Link>
            ) : (
              <p className="text-[11px] font-semibold text-[#F36B43] truncate">{eyebrowText}</p>
            )}

            {/* Dish name: large, bold, black typography */}
            <Link
              href={detailsHref}
              className="font-display font-extrabold text-[18px] text-[#111111] group-hover:text-[#F36B43] transition-colors leading-snug line-clamp-1 block mt-0.5"
            >
              {group.baseName}
            </Link>
          </div>

          {/* Subtitle: one muted line for description and available sizes */}
          <p className="text-xs text-[#6B6560] truncate" title={group.shortDescription}>
            {group.shortDescription}
          </p>

          {/* Metrics: one compact horizontal row without individual large badges */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#57534E]">
            <span className="inline-flex items-center gap-1 font-semibold text-[#111111]">
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
              {group.topRating.toFixed(1)}
            </span>
            <span className="text-[#D6CEC5]" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#858585]" aria-hidden="true" />
              {group.minEta} min
            </span>
            <span className="text-[#D6CEC5]" aria-hidden="true">
              ·
            </span>
            <SpiceLabel level={group.maxSpice} />
          </div>

          {/* Dietary compatibility (subtle green shield) + separate neutral allergens row */}
          <div className="space-y-1 pt-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#26845B]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{dietLabel}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#6B6560]">
              <Info className="w-3 h-3 text-[#858585] shrink-0" aria-hidden="true" />
              <span className="truncate">
                <span className="font-medium text-[#4A4642]">Allergens:</span>{' '}
                {allergensList.length > 0
                  ? allergensList.map((a) => a.replace(/_/g, ' ')).join(', ')
                  : 'None listed'}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom bar: prominent price + option/ID left, soft peach Ask Genie + quick action right */}
        <div className="flex items-end justify-between gap-2 pt-3 border-t border-[#F3ECE4]">
          <div className="min-w-0">
            <span className="font-display text-xl font-extrabold tracking-tight text-[#111111] leading-none block">
              {isMultiOption ? `From ₹${group.startingPrice}` : `₹${group.startingPrice}`}
            </span>
            <span className="text-[10px] text-[#858585] mt-1 block truncate">
              {isMultiOption ? `${group.optionCount} options` : primaryVariant.variantLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href={`/genie?q=${encodeURIComponent(`Tell me about ${group.baseName} from ${group.restaurant_name}`)}`}
              className="inline-flex items-center gap-1 rounded-full bg-[#FFEFE6] hover:bg-[#F36B43] text-[#E0562F] hover:text-white px-2.5 py-1.5 text-[11px] font-semibold transition-colors"
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              Ask Genie
            </Link>

            {closed ? (
              <span className="text-[11px] font-medium text-[#858585] pl-1">Closed</span>
            ) : isMultiOption ? (
              <Link
                href={detailsHref}
                aria-label={`Choose option for ${group.baseName}`}
                className="w-8 h-8 rounded-full bg-[#252525] hover:bg-[#F36B43] text-white flex items-center justify-center transition-colors"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : totalInCart > 0 && onSetSingleQty ? (
              <div className="inline-flex items-center gap-1 rounded-full bg-[#FFF0EB] border border-[#F36B43]/35 px-1 py-0.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSetSingleQty(primaryVariant.id, totalInCart - 1)}
                  aria-label={`Decrease quantity of ${group.baseName}`}
                  className="w-6 h-6 rounded-full bg-white text-[#F36B43] hover:bg-[#F36B43] hover:text-white flex items-center justify-center transition-colors disabled:opacity-50"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="min-w-[16px] text-center text-xs font-bold text-[#252525]">
                  {totalInCart}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSetSingleQty(primaryVariant.id, totalInCart + 1)}
                  aria-label={`Increase quantity of ${group.baseName}`}
                  className="w-6 h-6 rounded-full bg-[#F36B43] text-white hover:bg-[#E25B34] flex items-center justify-center transition-colors disabled:opacity-50"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            ) : onAddSingle ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAddSingle(representativeDishCard)}
                aria-label={`Add ${group.baseName} to cart`}
                className="w-8 h-8 rounded-full bg-[#F36B43] hover:bg-[#E25B34] active:scale-95 text-white flex items-center justify-center shadow-sm shadow-[#F36B43]/25 transition-all disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
              </button>
            ) : (
              <Link
                href={detailsHref}
                aria-label={`View ${group.baseName}`}
                className="w-8 h-8 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white flex items-center justify-center transition-colors"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function RestaurantCard({
  restaurant,
  isFavourite,
  onToggleFavourite,
}: {
  restaurant: RestaurantCardData;
  isFavourite: boolean;
  onToggleFavourite: (restaurant: RestaurantCardData) => void;
}) {
  const imageSrc = getRestaurantImage(restaurant.id, restaurant.cuisine);
  const detailHref = `/restaurants/${encodeURIComponent(restaurant.id)}`;

  return (
    <article className="group bg-white rounded-2xl border border-[#E9E2DA] overflow-hidden shadow-[0_2px_10px_rgba(37,37,37,0.04)] hover:shadow-[0_12px_28px_rgba(37,37,37,0.09)] hover:-translate-y-0.5 transition-all duration-200 flex flex-col">
      <div className="relative aspect-[16/10] overflow-hidden bg-[#F7F1E9]">
        <Link href={detailHref} className="block w-full h-full">
          <SafeFoodImage
            src={imageSrc}
            alt={restaurant.name}
            cuisine={restaurant.cuisine}
            className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
          />
        </Link>

        <div className="absolute top-3 left-3 pointer-events-none">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs shadow-xs ${
              restaurant.is_open
                ? 'bg-white/95 text-[#26845B]'
                : 'bg-[#252525]/85 text-white'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                restaurant.is_open ? 'bg-[#26845B]' : 'bg-stone-400'
              }`}
            />
            {restaurant.is_open ? 'Open now' : 'Closed'}
          </span>
        </div>

        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur-xs px-2 py-0.5 text-xs font-semibold text-[#252525] shadow-xs">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
            {restaurant.rating.toFixed(1)}
          </span>
          <button
            type="button"
            onClick={() => onToggleFavourite(restaurant)}
            aria-label={
              isFavourite
                ? `Remove ${restaurant.name} from favourites`
                : `Save ${restaurant.name} to favourites`
            }
            className="w-7 h-7 rounded-full bg-white/95 backdrop-blur-xs shadow-xs flex items-center justify-center hover:scale-105 transition"
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                isFavourite ? 'fill-[#F36B43] text-[#F36B43]' : 'text-[#6B6560]'
              }`}
            />
          </button>
        </div>
      </div>

      <Link
        href={detailHref}
        className="p-4 flex-1 flex flex-col justify-between text-left gap-3"
      >
        <div className="space-y-1">
          <h3 className="font-display font-bold text-base text-[#252525] group-hover:text-[#F36B43] transition-colors line-clamp-1">
            {restaurant.name}
          </h3>
          <p className="text-xs font-medium text-[#6B6560]">{restaurant.cuisine}</p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#F3ECE4] text-xs text-[#6B6560]">
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="w-3.5 h-3.5 text-[#858585] shrink-0" aria-hidden="true" />
            {restaurant.city} · {restaurant.distance_km.toFixed(1)} km
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#252525] shrink-0">
            <Clock className="w-3.5 h-3.5 text-[#F36B43]" aria-hidden="true" />
            {restaurant.estimated_delivery_minutes} min
          </span>
        </div>
      </Link>
    </article>
  );
}
