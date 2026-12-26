'use client';

import { checkAllergenSafety, checkDietCompatibility } from '@twiggy/shared';
import { Heart, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { DishGroupCard, RestaurantCard } from '@/components/FoodCards';
import { Breadcrumbs, ProtectedRoute } from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { fetchRestaurants } from '@/lib/api-client';
import { groupDishesByVariant } from '@/lib/dish-grouping';

function FavouritesPageContent() {
  const {
    token,
    effectiveProfile,
    favourites,
    cartQtyByDish,
    cartBusy,
    addDish,
    updateCartQty,
    toggleFavouriteRestaurant,
    toggleFavouriteDish,
  } = useApp();

  const [compatibleRestaurantIds, setCompatibleRestaurantIds] = useState<Set<string> | null>(null);

  const savedRestaurantCitiesKey = useMemo(
    () => Array.from(new Set(favourites.restaurants.map((r) => r.city))).sort().join('|'),
    [favourites.restaurants],
  );

  useEffect(() => {
    if (!savedRestaurantCitiesKey) {
      setCompatibleRestaurantIds(new Set());
      return;
    }
    let cancelled = false;
    const cities = savedRestaurantCitiesKey.split('|').filter(Boolean);

    Promise.all(
      cities.map((city) => fetchRestaurants(token, { city, open_only: false, limit: 30 })),
    )
      .then((responses) => {
        if (cancelled) return;
        const ids = new Set<string>();
        for (const res of responses) {
          for (const rest of res.restaurants) {
            ids.add(rest.id);
          }
        }
        setCompatibleRestaurantIds(ids);
      })
      .catch(() => {
        if (!cancelled) setCompatibleRestaurantIds(null);
      });

    return () => {
      cancelled = true;
    };
  }, [token, savedRestaurantCitiesKey, effectiveProfile.diet, effectiveProfile.allergens]);

  const { compatibleDishes, hiddenDishCount } = useMemo(() => {
    const safe = favourites.dishes.filter((dish) => {
      const dietOk = checkDietCompatibility(effectiveProfile.diet, {
        veg_type: dish.veg_type,
        jain_friendly: dish.jain_friendly,
        name: dish.name,
      }).allowed;
      if (!dietOk) return false;

      const allergenOk = checkAllergenSafety(effectiveProfile.allergens, {
        allergens: dish.allergens ?? [],
        name: dish.name,
        veg_type: dish.veg_type,
      }).safe;
      return allergenOk;
    });

    return {
      compatibleDishes: safe,
      hiddenDishCount: favourites.dishes.length - safe.length,
    };
  }, [favourites.dishes, effectiveProfile.diet, effectiveProfile.allergens]);

  const { compatibleRestaurants, hiddenRestaurantCount } = useMemo(() => {
    if (!compatibleRestaurantIds) {
      return { compatibleRestaurants: favourites.restaurants, hiddenRestaurantCount: 0 };
    }
    const safe = favourites.restaurants.filter((r) => compatibleRestaurantIds.has(r.id));
    return {
      compatibleRestaurants: safe,
      hiddenRestaurantCount: favourites.restaurants.length - safe.length,
    };
  }, [favourites.restaurants, compatibleRestaurantIds]);

  const groupedFavouriteDishes = useMemo(
    () => groupDishesByVariant(compatibleDishes),
    [compatibleDishes],
  );

  const totalHiddenCount = hiddenDishCount + hiddenRestaurantCount;
  const isEmpty = compatibleRestaurants.length === 0 && groupedFavouriteDishes.length === 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-16 space-y-8">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Favourites' }]} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
            Your Favourites
          </h1>
          <p className="text-sm text-[#6B6560]">
            Saved dishes and restaurants filtered for your {effectiveProfile.diet.toUpperCase()}{' '}
            preferences.
          </p>
        </div>
      </div>

      {totalHiddenCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F1FAF6] border border-[#26845B]/20 px-4 py-3 text-xs text-[#26845B] font-medium">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {totalHiddenCount} saved {totalHiddenCount === 1 ? 'favourite is' : 'favourites are'}{' '}
            hidden because {totalHiddenCount === 1 ? 'it does' : 'they do'} not match your current{' '}
            <strong>{effectiveProfile.diet.toUpperCase()}</strong>
            {effectiveProfile.allergens.length > 0
              ? ` / allergen (${effectiveProfile.allergens.join(', ')})`
              : ''}{' '}
            preferences.
          </span>
          <Link
            href="/profile/preferences"
            className="underline font-semibold hover:text-[#1D6B49]"
          >
            Review preferences
          </Link>
        </div>
      )}

      {isEmpty ? (
        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-12 text-center space-y-3">
          <Heart className="w-10 h-10 mx-auto text-[#F36B43]/60" />
          <h2 className="font-display font-bold text-lg text-[#252525]">
            {totalHiddenCount > 0 ? 'No favourites match your current preferences' : 'Nothing saved yet'}
          </h2>
          <p className="text-sm text-[#6B6560]">
            {totalHiddenCount > 0
              ? `Explore dishes and restaurants tailored to your ${effectiveProfile.diet.toUpperCase()} profile.`
              : 'Tap the heart icon on any restaurant or dish to keep your favourites handy.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/explore"
              className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white font-semibold px-5 py-2.5 text-sm transition-colors"
            >
              Explore Restaurants
            </Link>
            <Link
              href="/"
              className="rounded-full border border-[#E9E2DA] hover:border-[#252525] text-[#252525] font-semibold px-5 py-2.5 text-sm transition-colors"
            >
              Discover Dishes
            </Link>
          </div>
        </div>
      ) : (
        <>
          {groupedFavouriteDishes.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display font-bold text-xl text-[#252525]">
                Saved Dishes ({groupedFavouriteDishes.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {groupedFavouriteDishes.map((group) => (
                  <DishGroupCard
                    key={group.groupKey}
                    group={group}
                    cartQtyByDish={cartQtyByDish}
                    isFavourite
                    busy={cartBusy}
                    onAddSingle={(d) => void addDish(d)}
                    onSetSingleQty={(id, q) => void updateCartQty(id, q)}
                    onToggleFavourite={toggleFavouriteDish}
                  />
                ))}
              </div>
            </section>
          )}

          {compatibleRestaurants.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display font-bold text-xl text-[#252525]">
                Saved Restaurants ({compatibleRestaurants.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {compatibleRestaurants.map((rest) => (
                  <RestaurantCard
                    key={rest.id}
                    restaurant={rest}
                    isFavourite
                    onToggleFavourite={toggleFavouriteRestaurant}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default function FavouritesPage() {
  return (
    <ProtectedRoute>
      <FavouritesPageContent />
    </ProtectedRoute>
  );
}
