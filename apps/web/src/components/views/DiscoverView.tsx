'use client';

import type { UserProfile } from '@twiggy/shared';
import {
  ArrowRight,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  fetchCuisines,
  fetchDishes,
  fetchRestaurants,
  type CuisineSummaryItem,
  type DiscoverDishItem,
} from '@/lib/api-client';
import { getCuisineImage } from '@/lib/food-images';
import {
  DishCard,
  RestaurantCard,
  type DishCardData,
  type RestaurantCardData,
} from '../FoodCards';
import type { AppView } from '../TopNav';
import { LandingHero } from './LandingHero';

interface DiscoverViewProps {
  token: string | null;
  isAuthenticated: boolean;
  profile: UserProfile;
  cartItemCount: number;
  cartQtyByDish: Record<string, number>;
  favouriteRestaurantIds: Set<string>;
  favouriteDishIds: Set<string>;
  cartBusy: boolean;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
  onAskGenie: (prompt?: string) => void;
  onExploreCuisine: (cuisine?: string) => void;
  onOpenRestaurant: (restaurantId: string) => void;
  onAddDish: (dish: DishCardData) => void;
  onSetDishQty: (dishId: string, qty: number) => void;
  onToggleFavouriteRestaurant: (restaurant: RestaurantCardData) => void;
  onToggleFavouriteDish: (dish: DishCardData) => void;
}

const QUICK_SUGGESTIONS: ReadonlyArray<{ label: string; prompt: string }> = [
  { label: 'Spicy food', prompt: 'Find spicy food within my budget that arrives fast' },
  { label: 'Jain-friendly meals', prompt: 'I want Jain-friendly dinner options' },
  { label: 'Under ₹200', prompt: 'Show me tasty dishes under ₹200' },
  { label: 'Healthy options', prompt: 'Suggest healthy meal options in my city' },
];

const GENIE_EXAMPLES = [
  'Find spicy vegetarian food under ₹300.',
  'I want Jain-friendly dinner.',
  'Suggest something less spicy.',
  'Find something without peanuts.',
];

type DishFilterTab = 'all' | 'spicy' | 'under200' | 'jain' | 'top';

export function DiscoverView({
  token,
  isAuthenticated,
  profile,
  cartItemCount,
  cartQtyByDish,
  favouriteRestaurantIds,
  favouriteDishIds,
  cartBusy,
  onNavigate,
  onOpenAuth,
  onAskGenie,
  onExploreCuisine,
  onOpenRestaurant,
  onAddDish,
  onSetDishQty,
  onToggleFavouriteRestaurant,
  onToggleFavouriteDish,
}: DiscoverViewProps) {
  const [aiQuery, setAiQuery] = useState('');
  const [cuisines, setCuisines] = useState<CuisineSummaryItem[]>([]);
  const [pickedDishes, setPickedDishes] = useState<DiscoverDishItem[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantCardData[]>([]);
  const [discoveryDishes, setDiscoveryDishes] = useState<DiscoverDishItem[]>([]);
  const [dishFilter, setDishFilter] = useState<DishFilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [dishesLoading, setDishesLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([
      fetchCuisines(token, 'all'),
      fetchDishes(token, { city: profile.city, within_budget: true, open_only: true, limit: 6 }),
      fetchRestaurants(token, { city: profile.city, open_only: true, limit: 6 }),
    ])
      .then(([cuisineRes, pickedRes, restRes]) => {
        if (cancelled) return;
        setCuisines(cuisineRes.cuisines);
        setPickedDishes(pickedRes.dishes);
        setRestaurants(restRes.restaurants);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, profile.city, profile.diet, profile.budget, profile.allergens]);

  useEffect(() => {
    let cancelled = false;
    setDishesLoading(true);

    const params =
      dishFilter === 'spicy'
        ? { min_spice_level: 4 }
        : dishFilter === 'under200'
          ? { max_price: 200 }
          : dishFilter === 'jain'
            ? { jain_only: true }
            : dishFilter === 'top'
              ? { min_rating: 4.5 }
              : {};

    fetchDishes(token, { city: profile.city, open_only: true, limit: 9, ...params })
      .then((res) => {
        if (!cancelled) setDiscoveryDishes(res.dishes);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setDishesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, profile.city, profile.diet, profile.allergens, dishFilter]);

  function handleHeroSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    onAskGenie(aiQuery.trim() || undefined);
  }

  return (
    <div className="pb-24 md:pb-16">
      {/* 1. Public Landing Hero (unauthenticated) OR Personalized Dashboard Hero (authenticated) */}
      {!isAuthenticated ? (
        <LandingHero
          cartItemCount={cartItemCount}
          onNavigate={onNavigate}
          onOpenAuth={onOpenAuth}
          onAskGenie={onAskGenie}
          onScrollToDiscover={() => {
            document.getElementById('discover-cuisines')?.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      ) : (
        <section className="bg-[#1F1A17] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Copy & Prominent AI Search */}
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3.5 py-1.5 text-xs font-medium text-[#FFD9C8]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#5EEAD4]" aria-hidden="true" />
                {isAuthenticated ? (
                  <span>
                    Tailored for {profile.diet.toUpperCase()} in {profile.city} · Budget ₹
                    {profile.budget}
                    {profile.allergens.length > 0 ? ` · No ${profile.allergens.join(', ')}` : ''}
                  </span>
                ) : (
                  <span>
                    Exploring {profile.city} ·{' '}
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="underline text-white hover:text-[#F36B43] font-semibold"
                    >
                      Sign in
                    </button>{' '}
                    to personalize by diet, allergens &amp; budget
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight leading-[1.08] text-white">
                  Discover food you&apos;ll love.
                </h1>
                <p className="text-sm sm:text-base text-white/80 max-w-xl leading-relaxed">
                  Explore delicious meals, find new favourites and let Genie personalize every
                  order.
                </p>
              </div>

              {/* Prominent AI Natural-Language Search Field */}
              <form onSubmit={handleHeroSearchSubmit} className="max-w-xl">
                <div className="flex flex-col sm:flex-row gap-2 p-2 rounded-2xl bg-white shadow-xl shadow-black/25">
                  <div className="flex items-center gap-2.5 flex-1 px-2.5 py-1.5">
                    <Search className="w-4 h-4 text-[#F36B43] shrink-0" aria-hidden="true" />
                    <input
                      type="text"
                      value={aiQuery}
                      onChange={(e) => setAiQuery(e.target.value)}
                      onFocus={() => {}}
                      placeholder="What are you craving today?"
                      aria-label="What are you craving today?"
                      className="w-full text-sm text-[#252525] placeholder:text-[#858585] focus:outline-none bg-transparent"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] active:scale-[0.99] text-white font-semibold px-5 py-2.5 text-sm inline-flex items-center justify-center gap-1.5 transition-all shrink-0"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    Ask Genie
                  </button>
                </div>
              </form>

              {/* Quick Suggestions */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-white/60 mr-1">Try:</span>
                {QUICK_SUGGESTIONS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onAskGenie(item.prompt)}
                    className="rounded-full bg-white/10 hover:bg-[#F36B43] border border-white/15 hover:border-[#F36B43] px-3.5 py-1.5 text-xs font-medium text-white/95 transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Right Editorial Food Photography Composition */}
            <div className="lg:col-span-5">
              <div className="relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl aspect-[4/3] lg:aspect-[5/4] bg-[#2B2420]">
                <img
                  src="/food/indian-thali.jpg"
                  alt="Overhead Indian thali featuring curries, naan, rice, raita, and accompaniments"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                <div className="absolute bottom-4 inset-x-4 flex items-center justify-between gap-2">
                  <div className="rounded-xl bg-black/55 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs">
                    <span className="font-display font-bold text-white block">
                      120+ Restaurants · 3,000+ Dishes
                    </span>
                    <span className="text-[11px] text-white/75">
                      6 cities · Real-time ETA &amp; tracking
                    </span>
                  </div>
                  <div className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#252525] shadow-md inline-flex items-center gap-1 shrink-0">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    4.7 avg
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        </section>
      )}

      {/* 2. Cuisine Categories Band (Inspired by Dribbble pastel category showcase, in warm cream) */}
      <section id="discover-cuisines" className="bg-[#FDF1E6] border-b border-[#EFE2D5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#252525]">
                Explore Cuisine by Category
              </h2>
              <p className="text-sm text-[#6B6560]">
                Live restaurant counts across Twiggy&apos;s 6 cities — pick a cuisine to explore
                menus.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onExploreCuisine(undefined)}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-full bg-[#252525] hover:bg-[#F36B43] text-white px-4 py-2 text-xs font-semibold transition-colors"
            >
              View All Restaurants <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-36 rounded-2xl bg-white/70 border border-[#E9E2DA] animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              {cuisines.map((item) => (
                <button
                  key={item.cuisine}
                  type="button"
                  onClick={() => onExploreCuisine(item.cuisine)}
                  className="group bg-white rounded-2xl border border-[#E9E2DA] p-3 text-center shadow-[0_2px_8px_rgba(37,37,37,0.03)] hover:shadow-[0_10px_24px_rgba(37,37,37,0.08)] hover:border-[#F36B43]/50 hover:-translate-y-0.5 transition-all flex flex-col items-center gap-2.5"
                >
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#FFF8F1] shrink-0">
                    <img
                      src={getCuisineImage(item.cuisine)}
                      alt={item.cuisine}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <span className="font-display font-bold text-xs text-[#252525] group-hover:text-[#F36B43] transition-colors block leading-tight">
                      {item.cuisine}
                    </span>
                    <span className="text-[11px] text-[#858585] block">
                      {item.restaurant_count}{' '}
                      {item.restaurant_count === 1 ? 'place' : 'places'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. Personalized Recommendations: "Picked for your preferences" */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#26845B]">
              <ShieldCheck className="w-4 h-4" />
              {isAuthenticated ? (
                <>
                  Filtered strictly for {profile.diet.toUpperCase()} · Under ₹{profile.budget}
                  {profile.allergens.length > 0
                    ? ` · Excludes ${profile.allergens.join(', ')}`
                    : ''}
                </>
              ) : (
                <>
                  Top-rated picks under ₹{profile.budget} in {profile.city} ·{' '}
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="underline text-[#F36B43] hover:text-[#E25B34]"
                  >
                    Sign in to personalize
                  </button>
                </>
              )}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#252525]">
              Picked for your preferences
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onAskGenie(`Recommend top ${profile.diet} meals under ₹${profile.budget}`)}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#F36B43] hover:text-[#E25B34]"
          >
            Ask Genie for more picks <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-80 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
            ))}
          </div>
        ) : pickedDishes.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E9E2DA] p-8 text-center space-y-2">
            <UtensilsCrossed className="w-8 h-8 mx-auto text-[#858585]" />
            <p className="font-semibold text-sm text-[#252525]">
              No open dishes matched your strict budget (₹{profile.budget}) in {profile.city}.
            </p>
            <p className="text-xs text-[#858585]">
              Try increasing your budget in Profile or ask Genie for alternatives.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {pickedDishes.map((dish) => (
              <DishCard
                key={dish.id}
                dish={dish}
                quantityInCart={cartQtyByDish[dish.id] ?? 0}
                isFavourite={favouriteDishIds.has(dish.id)}
                busy={cartBusy}
                onAdd={onAddDish}
                onSetQty={onSetDishQty}
                onOpenRestaurant={onOpenRestaurant}
                onToggleFavourite={onToggleFavouriteDish}
              />
            ))}
          </div>
        )}
      </section>

      {/* 4. Restaurant Discovery Section */}
      <section className="bg-white border-y border-[#E9E2DA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#252525]">
                Top Restaurants in {profile.city}
              </h2>
              <p className="text-sm text-[#6B6560]">
                Handpicked open kitchens near you with live delivery estimates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onExploreCuisine(undefined)}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#F36B43] hover:text-[#E25B34]"
            >
              Explore all restaurants <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-72 rounded-2xl bg-[#FFF8F1] border border-[#E9E2DA] animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {restaurants.map((rest) => (
                <RestaurantCard
                  key={rest.id}
                  restaurant={rest}
                  isFavourite={favouriteRestaurantIds.has(rest.id)}
                  onSelect={onOpenRestaurant}
                  onToggleFavourite={onToggleFavouriteRestaurant}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 5. Food Discovery Section (Real dishes.json with interactive quick filters) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#252525]">
              Explore Dishes in {profile.city}
            </h2>
            <p className="text-sm text-[#6B6560]">
              Every dish shown is checked against your {profile.diet.toUpperCase()} diet and
              allergen profile.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', 'All Safe'],
                ['spicy', 'Spicy (4–5)'],
                ['under200', 'Under ₹200'],
                ['jain', 'Jain-Friendly'],
                ['top', 'Rated 4.5+'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDishFilter(key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  dishFilter === key
                    ? 'bg-[#F36B43] border-[#F36B43] text-white'
                    : 'bg-white border-[#E9E2DA] text-[#55514D] hover:border-[#F36B43]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {dishesLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-80 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
            ))}
          </div>
        ) : discoveryDishes.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E9E2DA] p-8 text-center text-sm text-[#6B6560]">
            No safe dishes matched this filter in {profile.city}. Try another filter or ask Genie!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {discoveryDishes.map((dish) => (
              <DishCard
                key={dish.id}
                dish={dish}
                quantityInCart={cartQtyByDish[dish.id] ?? 0}
                isFavourite={favouriteDishIds.has(dish.id)}
                busy={cartBusy}
                onAdd={onAddDish}
                onSetQty={onSetDishQty}
                onOpenRestaurant={onOpenRestaurant}
                onToggleFavourite={onToggleFavouriteDish}
              />
            ))}
          </div>
        )}
      </section>

      {/* 6. Genie Natural-Language Ordering Spotlight */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
        <div className="rounded-3xl bg-[#252525] text-white p-7 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F36B43]">
              <Sparkles className="w-4 h-4" />
              Powered by Twiggy MCP
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Not sure what to eat? Ask Genie directly.
            </h2>
            <p className="text-sm text-white/75 leading-relaxed">
              Order conversationally, swap dishes mid-chat, and preview every rupee before
              confirming.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:max-w-lg w-full">
            {GENIE_EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => onAskGenie(example)}
                className="text-left rounded-xl bg-white/10 hover:bg-[#F36B43] border border-white/15 hover:border-[#F36B43] px-4 py-3 text-xs font-medium text-white transition-colors"
              >
                “{example}”
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
