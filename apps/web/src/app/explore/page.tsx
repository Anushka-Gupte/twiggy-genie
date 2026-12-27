'use client';

import { CITIES, CUISINES, type GuardrailConflictExplainer } from '@twiggy/shared';
import { AlertCircle, RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { RestaurantCard, type RestaurantCardData } from '@/components/FoodCards';
import { GuardrailConflictExplainerCard } from '@/components/GuardrailConflictExplainer';
import { Breadcrumbs } from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { fetchRestaurants } from '@/lib/api-client';

function ExplorePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    token,
    effectiveProfile,
    favouriteRestaurantIds,
    toggleFavouriteRestaurant,
    handleApiError,
  } = useApp();

  const urlCity = searchParams.get('city') || effectiveProfile.city;
  const urlCuisine = searchParams.get('cuisine') || '';
  const urlRating = searchParams.get('rating') || '';
  const urlOpen = searchParams.get('open') !== 'false';
  const urlQuery = searchParams.get('q') || '';

  const [queryInput, setQueryInput] = useState(urlQuery);
  const [restaurants, setRestaurants] = useState<RestaurantCardData[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [conflictExplainer, setConflictExplainer] = useState<GuardrailConflictExplainer | null>(null);
  const [availableCitiesForCuisine, setAvailableCitiesForCuisine] = useState<string[]>([]);
  const [appliedDiet, setAppliedDiet] = useState(effectiveProfile.diet);
  const [excludedAllergens, setExcludedAllergens] = useState<string[]>(effectiveProfile.allergens);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQueryInput(urlQuery);
  }, [urlQuery]);

  const updateUrlParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === '') next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `/explore?${qs}` : '/explore', { scroll: false });
    },
    [router, searchParams],
  );

  // Debounce text search sync to URL
  useEffect(() => {
    if (queryInput === urlQuery) return;
    const timer = setTimeout(() => {
      updateUrlParams({ q: queryInput.trim() || null });
    }, 250);
    return () => clearTimeout(timer);
  }, [queryInput, urlQuery, updateUrlParams]);

  const loadRestaurants = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchRestaurants(token, {
      city: urlCity,
      cuisine: urlCuisine || undefined,
      min_rating: urlRating ? Number(urlRating) : undefined,
      open_only: urlOpen,
      query: urlQuery.trim() || undefined,
      limit: 30,
    })
      .then((res) => {
        if (cancelled) return;
        setRestaurants(res.restaurants);
        setTotalMatches(res.total_matches);
        setConflictExplainer(res.guardrail_explainer ?? null);
        setAvailableCitiesForCuisine(res.available_cities_for_cuisine ?? []);
        setAppliedDiet(res.applied_diet);
        setExcludedAllergens(res.excluded_allergens);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(handleApiError(err, 'Failed to load restaurants.'));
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
    urlCity,
    urlCuisine,
    urlRating,
    urlOpen,
    urlQuery,
    effectiveProfile.diet,
    effectiveProfile.allergens,
    handleApiError,
  ]);

  useEffect(() => {
    return loadRestaurants();
  }, [loadRestaurants]);

  const hasActiveFilters = Boolean(urlCuisine || urlRating || urlQuery || !urlOpen);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Explore Restaurants' }]} />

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
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search restaurant or dish (e.g. Biryani, Dosa)"
              className="w-full rounded-xl border border-[#E9E2DA] bg-[#FFF8F1]/50 pl-10 pr-3.5 py-2.5 text-sm text-[#252525] placeholder:text-[#858585] focus:outline-none focus:border-[#F36B43] focus:bg-white"
            />
          </div>

          <select
            aria-label="Filter by city"
            value={urlCity}
            onChange={(e) => updateUrlParams({ city: e.target.value })}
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
            value={urlRating}
            onChange={(e) => updateUrlParams({ rating: e.target.value || null })}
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
              checked={urlOpen}
              onChange={(e) => updateUrlParams({ open: e.target.checked ? null : 'false' })}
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
            onClick={() => updateUrlParams({ cuisine: null })}
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
              urlCuisine === ''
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
              onClick={() => updateUrlParams({ cuisine: c })}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                urlCuisine === c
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
          <strong className="text-[#252525]">{totalMatches}</strong> restaurants in {urlCity}
        </span>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setQueryInput('');
              router.replace(`/explore?city=${encodeURIComponent(urlCity)}`, { scroll: false });
            }}
            className="font-semibold text-[#F36B43] hover:underline"
          >
            Reset filters
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800">
          <span className="inline-flex items-center gap-2 font-medium">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => loadRestaurants()}
            className="inline-flex items-center gap-1 rounded-full bg-red-600 text-white px-3 py-1 font-semibold"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        conflictExplainer ? (
          <GuardrailConflictExplainerCard
            explainer={conflictExplainer}
            appliedDiet={appliedDiet}
            excludedAllergens={excludedAllergens}
            searchTerm={urlQuery || urlCuisine || undefined}
            onResetFilters={
              hasActiveFilters
                ? () => {
                    setQueryInput('');
                    router.replace(`/explore?city=${encodeURIComponent(urlCity)}`, { scroll: false });
                  }
                : undefined
            }
          />
        ) : (
          <div className="rounded-2xl bg-white border border-[#E9E2DA] p-10 text-center space-y-4">
            <p className="font-display font-bold text-base text-[#252525]">
              {urlCuisine && availableCitiesForCuisine.length > 0
                ? `No ${urlCuisine} restaurants in ${urlCity}`
                : 'No restaurants found'}
            </p>
            <p className="text-xs text-[#6B6560] max-w-md mx-auto">
              {urlCuisine && availableCitiesForCuisine.length > 0
                ? `${urlCity} doesn't have any ${urlCuisine} kitchens in Twiggy's catalog right now. You can switch to a city that serves ${urlCuisine}, or browse all kitchens in ${urlCity}.`
                : 'Try clearing a filter or unchecking "Open only" to view closed kitchens too.'}
            </p>
            {urlCuisine && availableCitiesForCuisine.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {availableCitiesForCuisine.map((cityOption) => (
                  <button
                    key={cityOption}
                    type="button"
                    onClick={() => updateUrlParams({ city: cityOption })}
                    className="rounded-full bg-[#FFF0EB] hover:bg-[#F36B43] border border-[#F3D2BE] hover:border-[#F36B43] text-[#D94E26] hover:text-white px-3.5 py-1.5 text-xs font-semibold transition-colors"
                  >
                    Try {urlCuisine} in {cityOption}
                  </button>
                ))}
              </div>
            )}
            {hasActiveFilters && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setQueryInput('');
                    router.replace(`/explore?city=${encodeURIComponent(urlCity)}`, { scroll: false });
                  }}
                  className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2 text-xs font-semibold"
                >
                  Clear all filters
                </button>
              </div>
            )}
          </div>
        )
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
  );
}

export default function ExplorePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 py-12 text-sm text-[#858585]">
          Loading restaurants...
        </div>
      }
    >
      <ExplorePageContent />
    </Suspense>
  );
}
