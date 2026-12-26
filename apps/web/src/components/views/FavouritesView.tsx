'use client';

import { Heart } from 'lucide-react';
import {
  DishCard,
  RestaurantCard,
  type DishCardData,
  type RestaurantCardData,
} from '../FoodCards';

interface FavouritesViewProps {
  favouriteRestaurants: RestaurantCardData[];
  favouriteDishes: DishCardData[];
  cartQtyByDish: Record<string, number>;
  cartBusy: boolean;
  onOpenRestaurant: (restaurantId: string) => void;
  onAddDish: (dish: DishCardData) => void;
  onSetDishQty: (dishId: string, qty: number) => void;
  onToggleFavouriteRestaurant: (restaurant: RestaurantCardData) => void;
  onToggleFavouriteDish: (dish: DishCardData) => void;
  onBrowseFood: () => void;
}

export function FavouritesView({
  favouriteRestaurants,
  favouriteDishes,
  cartQtyByDish,
  cartBusy,
  onOpenRestaurant,
  onAddDish,
  onSetDishQty,
  onToggleFavouriteRestaurant,
  onToggleFavouriteDish,
  onBrowseFood,
}: FavouritesViewProps) {
  const isEmpty = favouriteRestaurants.length === 0 && favouriteDishes.length === 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-16 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
          Your Favourites
        </h1>
        <p className="text-sm text-[#6B6560]">
          Saved dishes and restaurants ready for quick one-tap ordering.
        </p>
      </div>

      {isEmpty ? (
        <div className="bg-white rounded-2xl border border-[#E9E2DA] p-12 text-center space-y-3">
          <Heart className="w-10 h-10 mx-auto text-[#F36B43]/60" />
          <h2 className="font-display font-bold text-lg text-[#252525]">Nothing saved yet</h2>
          <p className="text-sm text-[#6B6560]">
            Tap the heart icon on any restaurant or dish to keep your favourites handy.
          </p>
          <button
            type="button"
            onClick={onBrowseFood}
            className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white font-semibold px-5 py-2.5 text-sm transition-colors"
          >
            Discover Dishes
          </button>
        </div>
      ) : (
        <>
          {favouriteDishes.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display font-bold text-xl text-[#252525]">
                Saved Dishes ({favouriteDishes.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {favouriteDishes.map((dish) => (
                  <DishCard
                    key={dish.id}
                    dish={dish}
                    quantityInCart={cartQtyByDish[dish.id] ?? 0}
                    isFavourite
                    busy={cartBusy}
                    onAdd={onAddDish}
                    onSetQty={onSetDishQty}
                    onOpenRestaurant={onOpenRestaurant}
                    onToggleFavourite={onToggleFavouriteDish}
                  />
                ))}
              </div>
            </section>
          )}

          {favouriteRestaurants.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display font-bold text-xl text-[#252525]">
                Saved Restaurants ({favouriteRestaurants.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {favouriteRestaurants.map((rest) => (
                  <RestaurantCard
                    key={rest.id}
                    restaurant={rest}
                    isFavourite
                    onSelect={onOpenRestaurant}
                    onToggleFavourite={onToggleFavouriteRestaurant}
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
