'use client';

import {
  AlertCircle,
  ArrowRight,
  Clock,
  CloudRain,
  CloudSun,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DishGroupCard, RestaurantCard, type RestaurantCardData } from '@/components/FoodCards';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { YourUsualsStrip } from '@/components/YourUsualsStrip';
import { LandingHero } from '@/components/views/LandingHero';
import { useApp } from '@/context/AppContext';
import {
  fetchCuisines,
  fetchDishes,
  fetchRestaurants,
  type CuisineSummaryItem,
  type DiscoverDishItem,
} from '@/lib/api-client';
import { groupDishesByVariant } from '@/lib/dish-grouping';
import { getCuisineImage } from '@/lib/food-images';
import {
  diversifyDishGroups,
  getTimeOfDayMealContext,
  selectTimeOfDayDishGroups,
} from '@/lib/time-of-day';
import { useCityWeather } from '@/lib/use-city-weather';
import { getWeatherMealContext, type WeatherMood } from '@/lib/weather';

function WeatherIcon({ mood, className }: { mood: WeatherMood; className?: string }) {
  if (mood === 'rainy') return <CloudRain className={className} aria-hidden="true" />;
  if (mood === 'hot') return <Sun className={className} aria-hidden="true" />;
  if (mood === 'cool') return <Snowflake className={className} aria-hidden="true" />;
  return <CloudSun className={className} aria-hidden="true" />;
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

export default function HomePage() {
  const router = useRouter();
  const {
    token,
    isAuthenticated,
    bootstrapping,
    effectiveProfile,
    cartData,
    cartQtyByDish,
    favouriteRestaurantIds,
    favouriteDishIds,
    cartBusy,
    addDish,
    updateCartQty,
    toggleFavouriteRestaurant,
    toggleFavouriteDish,
    handleApiError,
  } = useApp();

  const [aiQuery, setAiQuery] = useState('');
  const [cuisines, setCuisines] = useState<CuisineSummaryItem[]>([]);
  const [pickedDishes, setPickedDishes] = useState<DiscoverDishItem[]>([]);
  const [timeOfDayPool, setTimeOfDayPool] = useState<DiscoverDishItem[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantCardData[]>([]);
  const [discoveryDishes, setDiscoveryDishes] = useState<DiscoverDishItem[]>([]);
  const [dishFilter, setDishFilter] = useState<DishFilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [dishesLoading, setDishesLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadDiscoverData = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setApiError(null);

    Promise.all([
      fetchCuisines(token, 'all'),
      fetchDishes(token, {
        city: effectiveProfile.city,
        within_budget: true,
        open_only: true,
        limit: 42,
      }),
      fetchDishes(token, {
        city: effectiveProfile.city,
        open_only: true,
        limit: 60,
      }),
      fetchRestaurants(token, { city: effectiveProfile.city, open_only: true, limit: 6 }),
    ])
      .then(([cuisineRes, pickedRes, allSafeRes, restRes]) => {
        if (cancelled) return;
        setCuisines(cuisineRes.cuisines);
        setPickedDishes(pickedRes.dishes);
        setTimeOfDayPool(allSafeRes.dishes);
        setRestaurants(restRes.restaurants);
      })
      .catch((err) => {
        if (!cancelled) {
          setApiError(handleApiError(err, 'Could not load restaurants and dishes.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    token,
    effectiveProfile.city,
    effectiveProfile.diet,
    effectiveProfile.budget,
    effectiveProfile.allergens,
    handleApiError,
  ]);

  useEffect(() => {
    if (bootstrapping) return;
    return loadDiscoverData();
  }, [bootstrapping, loadDiscoverData]);

  useEffect(() => {
    if (bootstrapping) return;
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

    fetchDishes(token, { city: effectiveProfile.city, open_only: true, limit: 48, ...params })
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
  }, [
    bootstrapping,
    token,
    effectiveProfile.city,
    effectiveProfile.diet,
    effectiveProfile.allergens,
    dishFilter,
  ]);

  const timeOfDay = useMemo(() => getTimeOfDayMealContext(), []);
  const cityWeather = useCityWeather(effectiveProfile.city);
  const weatherContext = useMemo(
    () => (cityWeather ? getWeatherMealContext(cityWeather) : null),
    [cityWeather],
  );
  const weatherDriven = Boolean(weatherContext && weatherContext.mood !== 'pleasant');

  const contextualCuisines = useMemo(() => {
    if (!weatherDriven || !weatherContext) return timeOfDay.featuredCuisines;
    return Array.from(new Set([...weatherContext.featuredCuisines, ...timeOfDay.featuredCuisines]));
  }, [weatherDriven, weatherContext, timeOfDay.featuredCuisines]);

  const contextualChips = useMemo(() => {
    if (!weatherContext) return timeOfDay.quickChips;
    if (weatherDriven) {
      return [...weatherContext.quickChips.slice(0, 2), timeOfDay.quickChips[0]!].filter(Boolean);
    }
    return [weatherContext.quickChips[0]!, ...timeOfDay.quickChips.slice(0, 2)].filter(Boolean);
  }, [weatherContext, weatherDriven, timeOfDay.quickChips]);

  const timeOfDayGroups = useMemo(
    () =>
      selectTimeOfDayDishGroups(
        groupDishesByVariant(timeOfDayPool),
        contextualCuisines,
        3,
      ),
    [timeOfDayPool, contextualCuisines],
  );
  const pickedGroups = useMemo(
    () => diversifyDishGroups(groupDishesByVariant(pickedDishes), 6),
    [pickedDishes],
  );
  const discoveryGroups = useMemo(
    () => diversifyDishGroups(groupDishesByVariant(discoveryDishes), 9),
    [discoveryDishes],
  );

  function handleHeroSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = aiQuery.trim();
    router.push(q ? `/genie?q=${encodeURIComponent(q)}` : '/genie');
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFF8F1] text-sm text-[#858585]">
        Loading Twiggy Genie...
      </div>
    );
  }

  return (
    <div className="pb-24 md:pb-16">
      {/* 1. Public Landing Hero (guests) OR Personalized Dashboard Hero (authenticated) */}
      {!isAuthenticated ? (
        <LandingHero
          cartItemCount={cartData?.cart.item_count ?? 0}
          onScrollToDiscover={() => {
            document.getElementById('discover-cuisines')?.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      ) : (
        <section className="bg-gradient-to-b from-[#FFF8F1] via-[#FFF4EA] to-[#FDEBD9] border-b border-[#EFE2D5] overflow-hidden">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-7 space-y-6">
                <Link
                  href="/profile/preferences"
                  className="inline-flex items-center gap-2 rounded-full bg-white/90 hover:bg-white border border-[#E9D8C8] px-3.5 py-1.5 text-xs font-medium text-[#252525] shadow-xs transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#26845B] shrink-0" aria-hidden="true" />
                  <span>
                    Tailored for <strong>{effectiveProfile.diet.toUpperCase()}</strong> in{' '}
                    {effectiveProfile.city} · Budget ₹{effectiveProfile.budget}
                    {effectiveProfile.allergens.length > 0
                      ? ` · No ${effectiveProfile.allergens.map((a) => a.replace(/_/g, ' ')).join(', ')}`
                      : ''}
                  </span>
                </Link>

                <div className="space-y-3">
                  <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight leading-[1.08] text-[#111111]">
                    Discover food you&apos;ll love.
                  </h1>
                  <p className="text-sm sm:text-base text-[#57534E] max-w-xl leading-relaxed">
                    Explore delicious meals, find new favourites and let Genie personalize every
                    order.
                  </p>
                </div>

                <form onSubmit={handleHeroSearchSubmit} className="max-w-xl">
                  <div className="flex flex-col sm:flex-row gap-2 p-2 rounded-2xl bg-white border border-[#E9D8C8] shadow-[0_12px_32px_rgba(243,107,67,0.10)]">
                    <div className="flex items-center gap-2.5 flex-1 px-2.5 py-1.5">
                      <Search className="w-4 h-4 text-[#F36B43] shrink-0" aria-hidden="true" />
                      <input
                        type="text"
                        value={aiQuery}
                        onChange={(e) => setAiQuery(e.target.value)}
                        placeholder="What are you craving today?"
                        aria-label="What are you craving today?"
                        className="w-full text-sm text-[#252525] placeholder:text-[#858585] focus:outline-none bg-transparent"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] active:scale-[0.99] text-white font-semibold px-5 py-2.5 text-sm inline-flex items-center justify-center gap-1.5 shadow-sm shadow-[#F36B43]/25 transition-all shrink-0"
                    >
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      Ask Genie
                    </button>
                  </div>
                </form>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#78716C] mr-1">Try:</span>
                  {QUICK_SUGGESTIONS.map((item) => (
                    <Link
                      key={item.label}
                      href={`/genie?q=${encodeURIComponent(item.prompt)}`}
                      className="rounded-full bg-white hover:bg-[#F36B43] border border-[#E9D8C8] hover:border-[#F36B43] px-3.5 py-1.5 text-xs font-medium text-[#252525] hover:text-white shadow-2xs transition-colors"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="relative rounded-3xl overflow-hidden border-4 border-white shadow-[0_20px_48px_rgba(37,37,37,0.12)] aspect-[4/3] lg:aspect-[5/4] bg-[#F7F1E9]">
                  <SafeFoodImage
                    src="/food/dishes/veg-thali-coastal.jpg"
                    alt="Indian vegetarian thali featuring curries, rice, accompaniments, and bread"
                    className="w-full h-full object-cover"
                    loading="eager"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
                  <div className="absolute bottom-3.5 inset-x-3.5 flex items-center justify-between gap-2">
                    <div className="rounded-xl bg-white/95 backdrop-blur-md border border-[#E9E2DA] px-3.5 py-2 text-xs shadow-md">
                      <span className="font-display font-bold text-[#111111] block">
                        120+ Restaurants · 3,000+ Dishes
                      </span>
                      <span className="text-[11px] text-[#6B6560]">
                        6 cities · Real-time ETA &amp; tracking
                      </span>
                    </div>
                    <div className="rounded-xl bg-white/95 backdrop-blur-md border border-[#E9E2DA] px-3 py-2 text-xs font-bold text-[#111111] shadow-md inline-flex items-center gap-1 shrink-0">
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

      {apiError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-800">
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              {apiError}
            </span>
            <button
              type="button"
              onClick={() => loadDiscoverData()}
              className="inline-flex items-center gap-1 rounded-full bg-red-600 hover:bg-red-700 text-white px-3 py-1 font-semibold"
            >
              <RefreshCw className="w-3 h-3" /> Retry
            </button>
          </div>
        </div>
      )}

      {/* 1.25 Your Usuals — One-Tap Smart Reorder from Past Orders (G2) */}
      <YourUsualsStrip variant="home" />

      {/* 1.5 Time-of-Day & Live Weather Smart Meal Suggestions + Curated Dish Cards */}
      <section className="bg-[#FFF8F1] border-b border-[#EFE2D5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEFE6] border border-[#F3D2BE] px-3 py-1 text-[11px] font-semibold text-[#D94E26]">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  {timeOfDay.badge}
                </span>
                {cityWeather && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#E7DACD] px-3 py-1 text-[11px] font-semibold text-[#252525]">
                    <WeatherIcon mood={cityWeather.mood} className="w-3.5 h-3.5 text-[#F36B43]" />
                    <span>
                      {Math.round(cityWeather.temperatureC)}°C · {cityWeather.conditionLabel} in{' '}
                      {cityWeather.city}
                    </span>
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
                {weatherDriven && weatherContext
                  ? weatherContext.headline
                  : `${timeOfDay.greeting} — ${timeOfDay.headline}`}
              </h2>
              <p className="text-sm text-[#6B6560]">
                {weatherDriven && weatherContext ? weatherContext.subtext : timeOfDay.subtext}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {contextualChips.map((chip) => (
                <Link
                  key={chip.label}
                  href={`/genie?q=${encodeURIComponent(chip.prompt)}`}
                  className="group inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#F36B43] border border-[#E7DACD] hover:border-[#F36B43] px-3.5 py-1.5 text-xs font-semibold text-[#252525] hover:text-white shadow-2xs transition-colors"
                >
                  <Sparkles className="w-3 h-3 text-[#F36B43] group-hover:text-white" />
                  {chip.label}
                </Link>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-80 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse"
                />
              ))}
            </div>
          ) : timeOfDayGroups.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {timeOfDayGroups.map((group) => (
                <DishGroupCard
                  key={`tod-${group.groupKey}`}
                  group={group}
                  cartQtyByDish={cartQtyByDish}
                  isFavourite={group.variants.some((v) => favouriteDishIds.has(v.id))}
                  busy={cartBusy}
                  onAddSingle={(d) => void addDish(d)}
                  onSetSingleQty={(id, q) => void updateCartQty(id, q)}
                  onToggleFavourite={toggleFavouriteDish}
                />
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {/* 2. Cuisine Categories Band */}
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
            <Link
              href="/explore"
              className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-full bg-[#252525] hover:bg-[#F36B43] text-white px-4 py-2 text-xs font-semibold transition-colors"
            >
              View All Restaurants <ArrowRight className="w-3.5 h-3.5" />
            </Link>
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
                <Link
                  key={item.cuisine}
                  href={`/explore?cuisine=${encodeURIComponent(item.cuisine)}`}
                  className="group bg-white rounded-2xl border border-[#E9E2DA] p-3 text-center shadow-[0_2px_8px_rgba(37,37,37,0.03)] hover:shadow-[0_10px_24px_rgba(37,37,37,0.08)] hover:border-[#F36B43]/50 hover:-translate-y-0.5 transition-all flex flex-col items-center gap-2.5"
                >
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#FFF8F1] shrink-0">
                    <SafeFoodImage
                      src={getCuisineImage(item.cuisine)}
                      alt={item.cuisine}
                      cuisine={item.cuisine}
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
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. Personalized Recommendations */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#26845B]">
              <ShieldCheck className="w-4 h-4" />
              {isAuthenticated ? (
                <>
                  Filtered strictly for {effectiveProfile.diet.toUpperCase()} · Under ₹
                  {effectiveProfile.budget}
                  {effectiveProfile.allergens.length > 0
                    ? ` · Excludes ${effectiveProfile.allergens.join(', ')}`
                    : ''}
                </>
              ) : (
                <>
                  Top-rated picks under ₹{effectiveProfile.budget} in {effectiveProfile.city} ·{' '}
                  <Link href="/login" className="underline text-[#F36B43] hover:text-[#E25B34]">
                    Sign in to personalize
                  </Link>
                </>
              )}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#252525]">
              Picked for your preferences
            </h2>
          </div>

          <Link
            href={`/genie?q=${encodeURIComponent(`Recommend top ${effectiveProfile.diet} meals under ₹${effectiveProfile.budget}`)}`}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#F36B43] hover:text-[#E25B34]"
          >
            Ask Genie for more picks <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-80 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
            ))}
          </div>
        ) : pickedGroups.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E9E2DA] p-8 text-center space-y-2">
            <UtensilsCrossed className="w-8 h-8 mx-auto text-[#858585]" />
            <p className="font-semibold text-sm text-[#252525]">
              No open dishes matched your strict budget (₹{effectiveProfile.budget}) in{' '}
              {effectiveProfile.city}.
            </p>
            <p className="text-xs text-[#858585]">
              Try increasing your budget in{' '}
              <Link href="/profile/preferences" className="text-[#F36B43] underline font-semibold">
                Dietary Preferences
              </Link>{' '}
              or ask Genie for alternatives.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {pickedGroups.map((group) => (
              <DishGroupCard
                key={group.groupKey}
                group={group}
                cartQtyByDish={cartQtyByDish}
                isFavourite={group.variants.some((v) => favouriteDishIds.has(v.id))}
                busy={cartBusy}
                onAddSingle={(d) => void addDish(d)}
                onSetSingleQty={(id, q) => void updateCartQty(id, q)}
                onToggleFavourite={toggleFavouriteDish}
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
                Top Restaurants in {effectiveProfile.city}
              </h2>
              <p className="text-sm text-[#6B6560]">
                Handpicked open kitchens near you with live delivery estimates.
              </p>
            </div>
            <Link
              href={`/explore?city=${encodeURIComponent(effectiveProfile.city)}`}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#F36B43] hover:text-[#E25B34]"
            >
              Explore all restaurants <ArrowRight className="w-3.5 h-3.5" />
            </Link>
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
                  onToggleFavourite={toggleFavouriteRestaurant}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 5. Food Discovery Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#252525]">
              Explore Dishes in {effectiveProfile.city}
            </h2>
            <p className="text-sm text-[#6B6560]">
              Every dish shown is checked against your {effectiveProfile.diet.toUpperCase()} diet
              and allergen profile.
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
        ) : discoveryGroups.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E9E2DA] p-8 text-center text-sm text-[#6B6560]">
            No safe dishes matched this filter in {effectiveProfile.city}. Try another filter or{' '}
            <Link href="/genie" className="text-[#F36B43] font-semibold underline">
              ask Genie
            </Link>
            !
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {discoveryGroups.map((group) => (
              <DishGroupCard
                key={group.groupKey}
                group={group}
                cartQtyByDish={cartQtyByDish}
                isFavourite={group.variants.some((v) => favouriteDishIds.has(v.id))}
                busy={cartBusy}
                onAddSingle={(d) => void addDish(d)}
                onSetSingleQty={(id, q) => void updateCartQty(id, q)}
                onToggleFavourite={toggleFavouriteDish}
              />
            ))}
          </div>
        )}
      </section>

      {/* 6. Genie Natural-Language Ordering Spotlight */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
        <div className="rounded-3xl bg-gradient-to-br from-[#FFF1E6] to-[#FFE6D5] border border-[#F3D7C3] text-[#111111] p-7 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F36B43]">
              <Sparkles className="w-4 h-4" />
              Powered by Twiggy MCP
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
              Not sure what to eat? Ask Genie directly.
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              Order conversationally, swap dishes mid-chat, and preview every rupee before
              confirming.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:max-w-lg w-full">
            {GENIE_EXAMPLES.map((example) => (
              <Link
                key={example}
                href={`/genie?q=${encodeURIComponent(example)}`}
                className="text-left rounded-xl bg-white/95 hover:bg-[#F36B43] border border-[#EBD5C5] hover:border-[#F36B43] px-4 py-3 text-xs font-medium text-[#252525] hover:text-white shadow-2xs transition-colors"
              >
                “{example}”
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
