'use client';

import { CITIES, CUISINES, type UserProfile } from '@twiggy/shared';
import { Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchRestaurants } from '@/lib/api-client';
import { RestaurantCard, type RestaurantCardData } from '../FoodCards';

interface ExploreViewProps {
  token: string | null;
  profile: UserProfile;
  initialCuisine?: string;
  favouriteRestaurantIds: Set<string>;
  onOpenRestaurant: (restaurantId: string) => void;
  onToggleFavouriteRestaurant: (restaurant: RestaurantCardData) => void;
}

export function ExploreView({
  token,
  profile,
  initialCuisine,
  favouriteRestaurantIds,
  onOpenRestaurant,
  onToggleFavouriteRestaurant,
}: ExploreViewProps) {
  const [city, setCity] = useState<string>(profile.city);
  const [cuisine, setCuisine] = useState<string>(initialCuisine ?? '');
  const [minRating, setMinRating] = useState<string>('');
  const [openOnly, setOpenOnly] = useState<boolean>(true);
  const [query, setQuery] = useState<string>('');
  const [restaurants, setRestaurants] = useState<RestaurantCardData[]>([]);
  const [totalMatches, setTotalMatches] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    setCity(profile.city);
  }, [profile.city]);

  useEffect(() => {
    setCuisine(initialCuisine ?? '');
  }, [initialCuisine]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      fetchRestaurants(token, {
        city,
        cuisine: cuisine || undefined,
        min_rating: minRating ? Number(minRating) : undefined,
        open_only: openOnly,
        query: query.trim() || undefined,
        limit: 30,
      })
        .then((res) => {
          if (cancelled) return;
          setRestaurants(res.restaurants);
          setTotalMatches(res.total_matches);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token, city, cuisine, minRating, openOnly, query, profile.diet, profile.allergens]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-16 space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
          Explore Restaurants
        </h1>
        <p className="text-sm text-[#6B6560]">
          Browse verified kitchens across 6 cities with live ETA and safety filtering.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E9E2DA] p-4 shadow-[0_2px_10px_rgba(37,37,37,0.03)] space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search
              className="w-4 h-4 text-[#858585] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant or dish (e.g. Biryani, Dosa)"
              className="w-full rounded-xl border border-[#E9E2DA] bg-[#FFF8F1]/50 pl-10 pr-3.5 py-2.5 text-sm text-[#252525] placeholder:text-[#858585] focus:outline-none focus:border-[#F36B43] focus:bg-white"
            />
          </div>

          <select
            aria-label="Filter by city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-[#E9E2DA] bg-white px-3 py-2.5 text-sm font-medium text-[#252525] focus:outline-none focus:border-[#F36B43]"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by minimum rating"
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            className="rounded-xl border border-[#E9E2DA] bg-white px-3 py-2.5 text-sm font-medium text-[#252525] focus:outline-none focus:border-[#F36B43]"
          >
            <option value="">Any rating</option>
            <option value="4.0">Rated 4.0+</option>
            <option value="4.3">Rated 4.3+</option>
            <option value="4.5">Rated 4.5+</option>
          </select>

          <label className="inline-flex items-center justify-between gap-2 rounded-xl border border-[#E9E2DA] bg-[#FFF8F1]/60 px-3.5 py-2.5 text-sm font-medium text-[#252525] cursor-pointer">
            <span>Open only</span>
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="w-4 h-4 accent-[#F36B43]"
            />
          </label>
        </div>

        {/* Cuisine Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#858585] mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5" /> Cuisine:
          </span>
          <button
            type="button"
            onClick={() => setCuisine('')}
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
              cuisine === ''
                ? 'bg-[#F36B43] border-[#F36B43] text-white'
                : 'bg-[#FFF8F1] border-[#E9E2DA] text-[#55514D] hover:border-[#F36B43]'
            }`}
          >
            All
          </button>
          {CUISINES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCuisine(c)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                cuisine === c
                  ? 'bg-[#F36B43] border-[#F36B43] text-white'
                  : 'bg-[#FFF8F1] border-[#E9E2DA] text-[#55514D] hover:border-[#F36B43]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-[#6B6560]">
        <span>
          Showing <strong className="text-[#252525]">{restaurants.length}</strong> of{' '}
          <strong className="text-[#252525]">{totalMatches}</strong> restaurants in {city}
        </span>
        {(cuisine || minRating || query || !openOnly) && (
          <button
            type="button"
            onClick={() => {
              setCuisine('');
              setMinRating('');
              setQuery('');
              setOpenOnly(true);
            }}
            className="font-semibold text-[#F36B43] hover:underline"
          >
            Reset filters
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E9E2DA] p-10 text-center space-y-2">
          <p className="font-display font-bold text-base text-[#252525]">No restaurants found</p>
          <p className="text-xs text-[#858585]">
            Try clearing a filter or unchecking &ldquo;Open only&rdquo; to view closed kitchens too.
          </p>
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
  );
}
