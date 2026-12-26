'use client';

import {
  getCityCentroid,
  normalizeCity,
  type OrderView,
  type UserProfile,
  type ViewCartOutput,
} from '@twiggy/shared';
import { AlertTriangle, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ApiClientError,
  addDishToCart,
  clearUserCart,
  fetchCart,
  fetchOrders,
  fetchProfile,
  patchProfile,
  updateCartQuantity,
} from '@/lib/api-client';
import { AuthModal } from './AuthModal';
import type { DishCardData, RestaurantCardData } from './FoodCards';
import { TopNav, type AppView } from './TopNav';
import { CartCheckoutView } from './views/CartCheckoutView';
import { DiscoverView } from './views/DiscoverView';
import { ExploreView } from './views/ExploreView';
import { FavouritesView } from './views/FavouritesView';
import { GenieChatView } from './views/GenieChatView';
import { OrdersView } from './views/OrdersView';
import { ProfileView } from './views/ProfileView';
import { RestaurantDetailView } from './views/RestaurantDetailView';

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

interface SavedFavourites {
  restaurants: RestaurantCardData[];
  dishes: DishCardData[];
}

function loadFavourites(userId: string): SavedFavourites {
  try {
    const raw = window.localStorage.getItem(`twiggy_favs_${userId}`);
    if (!raw) return { restaurants: [], dishes: [] };
    const parsed = JSON.parse(raw) as Partial<SavedFavourites>;
    return {
      restaurants: Array.isArray(parsed.restaurants) ? parsed.restaurants : [],
      dishes: Array.isArray(parsed.dishes) ? parsed.dishes : [],
    };
  } catch {
    return { restaurants: [], dishes: [] };
  }
}

function makeGuestProfile(cityInput: string): UserProfile {
  const city = normalizeCity(cityInput) ?? 'Bengaluru';
  const coords = getCityCentroid(city);
  return {
    user_id: 'guest',
    email: '',
    name: 'Guest',
    address: `Central ${city}`,
    city,
    lat: coords.lat,
    lng: coords.lng,
    diet: 'nonveg',
    allergens: [],
    budget: 500,
  };
}

export function GenieApp() {
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [guestCity, setGuestCity] = useState<string>('Bengaluru');
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [postAuthView, setPostAuthView] = useState<AppView | null>(null);
  const [cartData, setCartData] = useState<ViewCartOutput | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [cartBusy, setCartBusy] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('home');
  const [selectedCuisine, setSelectedCuisine] = useState<string | undefined>(undefined);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);
  const [pendingGeniePrompt, setPendingGeniePrompt] = useState<string | null>(null);
  const [configuredProviders, setConfiguredProviders] = useState<string[]>([]);

  const [favourites, setFavourites] = useState<SavedFavourites>({ restaurants: [], dishes: [] });
  const [replacePromptDish, setReplacePromptDish] = useState<DishCardData | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  const showToast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshCartAndOrders = useCallback(async (activeToken: string) => {
    try {
      const [c, o] = await Promise.all([fetchCart(activeToken), fetchOrders(activeToken)]);
      setCartData(c);
      setOrders(o);
    } catch {
      // Ignore transient refresh errors
    }
  }, []);

  useEffect(() => {
    fetch('/api/providers')
      .then((r) => r.json())
      .then((data: { configured?: string[] }) => {
        setConfiguredProviders(data.configured ?? []);
      })
      .catch(() => {});

    const stored = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!stored) {
      setBootstrapping(false);
      return;
    }

    fetchProfile(stored)
      .then((prof) => {
        setToken(stored);
        setProfile(prof);
        setFavourites(loadFavourites(prof.user_id));
        return refreshCartAndOrders(stored);
      })
      .catch(() => {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      })
      .finally(() => setBootstrapping(false));
  }, [refreshCartAndOrders]);

  const persistFavourites = useCallback(
    (next: SavedFavourites) => {
      setFavourites(next);
      if (profile) {
        window.localStorage.setItem(`twiggy_favs_${profile.user_id}`, JSON.stringify(next));
      }
    },
    [profile],
  );

  const cartQtyByDish = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cartData?.cart.items ?? []) {
      map[item.dish_id] = item.quantity;
    }
    return map;
  }, [cartData]);

  const favouriteRestaurantIds = useMemo(
    () => new Set(favourites.restaurants.map((r) => r.id)),
    [favourites.restaurants],
  );

  const favouriteDishIds = useMemo(
    () => new Set(favourites.dishes.map((d) => d.id)),
    [favourites.dishes],
  );

  const activeOrderCount = useMemo(
    () => orders.filter((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED').length,
    [orders],
  );

  const isAuthenticated = Boolean(token && profile);
  const effectiveProfile = useMemo(
    () => profile ?? makeGuestProfile(guestCity),
    [profile, guestCity],
  );

  function requireSignIn(targetView?: AppView, reason?: string) {
    if (targetView) setPostAuthView(targetView);
    if (reason) showToast(reason);
    setAuthModalOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleAuthenticated(nextToken: string, nextProfile: UserProfile) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    setToken(nextToken);
    setProfile(nextProfile);
    setFavourites(loadFavourites(nextProfile.user_id));
    setAuthModalOpen(false);
    setActiveView(postAuthView ?? 'home');
    setPostAuthView(null);
    void refreshCartAndOrders(nextToken);
  }

  function handleLogout() {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setProfile(null);
    setCartData(null);
    setOrders([]);
    setFavourites({ restaurants: [], dishes: [] });
    setAuthModalOpen(false);
    setActiveView('home');
    showToast('Signed out');
  }

  async function handleChangeCity(nextCity: string) {
    if (!token || !profile) {
      setGuestCity(nextCity);
      showToast(`Browsing restaurants in ${nextCity}`);
      return;
    }
    if (nextCity === profile.city) return;
    try {
      const updated = await patchProfile(token, { city: nextCity });
      setProfile(updated);
      showToast(`Switched delivery city to ${updated.city}`);
      void refreshCartAndOrders(token);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to switch city', 'error');
    }
  }

  async function handleAddDish(dish: DishCardData, replaceCart = false) {
    if (!token) {
      requireSignIn(activeView, 'Sign in to add dishes to your cart');
      return;
    }
    setCartBusy(true);
    try {
      await addDishToCart(token, {
        dish_id: dish.id,
        quantity: 1,
        mode: 'increment',
        replace_cart: replaceCart,
      });
      await refreshCartAndOrders(token);
      setReplacePromptDish(null);
      showToast(`Added "${dish.name}" to cart`);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'DIFFERENT_RESTAURANT_IN_CART') {
        setReplacePromptDish(dish);
      } else {
        showToast(err instanceof Error ? err.message : 'Could not add dish to cart', 'error');
      }
    } finally {
      setCartBusy(false);
    }
  }

  async function handleCartQtyChange(dishId: string, qty: number) {
    if (!token) return;
    setCartBusy(true);
    try {
      await updateCartQuantity(token, dishId, Math.max(0, qty));
      await refreshCartAndOrders(token);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update cart', 'error');
    } finally {
      setCartBusy(false);
    }
  }

  async function handleClearCart() {
    if (!token) return;
    setCartBusy(true);
    try {
      await clearUserCart(token);
      await refreshCartAndOrders(token);
      showToast('Cart cleared');
    } finally {
      setCartBusy(false);
    }
  }

  function handleToggleFavouriteRestaurant(restaurant: RestaurantCardData) {
    if (!token) {
      requireSignIn(activeView, 'Sign in to save favourites');
      return;
    }
    const exists = favouriteRestaurantIds.has(restaurant.id);
    const nextRestaurants = exists
      ? favourites.restaurants.filter((r) => r.id !== restaurant.id)
      : [restaurant, ...favourites.restaurants];
    persistFavourites({ ...favourites, restaurants: nextRestaurants });
    showToast(exists ? `Removed ${restaurant.name} from favourites` : `Saved ${restaurant.name}`);
  }

  function handleToggleFavouriteDish(dish: DishCardData) {
    if (!token) {
      requireSignIn(activeView, 'Sign in to save favourites');
      return;
    }
    const exists = favouriteDishIds.has(dish.id);
    const nextDishes = exists
      ? favourites.dishes.filter((d) => d.id !== dish.id)
      : [dish, ...favourites.dishes];
    persistFavourites({ ...favourites, dishes: nextDishes });
    showToast(exists ? `Removed ${dish.name} from favourites` : `Saved ${dish.name}`);
  }

  function handleNavigate(view: AppView) {
    const authOnlyViews: AppView[] = ['genie', 'orders', 'favourites', 'cart', 'profile'];
    if (!isAuthenticated && authOnlyViews.includes(view)) {
      requireSignIn(view, 'Sign in to continue');
      return;
    }
    setAuthModalOpen(false);
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleAskGenie(prompt?: string) {
    if (prompt) setPendingGeniePrompt(prompt);
    if (!isAuthenticated) {
      requireSignIn('genie', 'Sign in so Genie can personalize and order safely for you');
      return;
    }
    setAuthModalOpen(false);
    setActiveView('genie');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleExploreCuisine(cuisine?: string) {
    setSelectedCuisine(cuisine);
    setAuthModalOpen(false);
    setActiveView('explore');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenRestaurant(restaurantId: string) {
    setSelectedRestaurantId(restaurantId);
    setAuthModalOpen(false);
    setActiveView('restaurant');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFF8F1] text-sm text-[#858585]">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (authModalOpen && !isAuthenticated) {
    return (
      <AuthModal
        onAuthenticated={handleAuthenticated}
        onBackToDiscover={() => {
          setAuthModalOpen(false);
          setPostAuthView(null);
        }}
      />
    );
  }

  const showStandaloneLandingHero = !isAuthenticated && activeView === 'home';

  return (
    <div className="min-h-screen bg-[#FFF8F1] text-[#252525]">
      {!showStandaloneLandingHero && (
        <TopNav
          activeView={activeView}
          isAuthenticated={isAuthenticated}
          profile={effectiveProfile}
          cartItemCount={cartData?.cart.item_count ?? 0}
          activeOrderCount={activeOrderCount}
          onNavigate={handleNavigate}
          onChangeCity={(c) => void handleChangeCity(c)}
          onOpenAuth={() => requireSignIn(activeView)}
          onLogout={handleLogout}
        />
      )}

      {activeView === 'home' && (
        <DiscoverView
          token={token}
          isAuthenticated={isAuthenticated}
          profile={effectiveProfile}
          cartItemCount={cartData?.cart.item_count ?? 0}
          cartQtyByDish={cartQtyByDish}
          favouriteRestaurantIds={favouriteRestaurantIds}
          favouriteDishIds={favouriteDishIds}
          cartBusy={cartBusy}
          onNavigate={handleNavigate}
          onOpenAuth={() => requireSignIn('home')}
          onAskGenie={handleAskGenie}
          onExploreCuisine={handleExploreCuisine}
          onOpenRestaurant={handleOpenRestaurant}
          onAddDish={(d) => void handleAddDish(d)}
          onSetDishQty={(id, q) => void handleCartQtyChange(id, q)}
          onToggleFavouriteRestaurant={handleToggleFavouriteRestaurant}
          onToggleFavouriteDish={handleToggleFavouriteDish}
        />
      )}

      {activeView === 'explore' && (
        <ExploreView
          token={token}
          profile={effectiveProfile}
          initialCuisine={selectedCuisine}
          favouriteRestaurantIds={favouriteRestaurantIds}
          onOpenRestaurant={handleOpenRestaurant}
          onToggleFavouriteRestaurant={handleToggleFavouriteRestaurant}
        />
      )}

      {activeView === 'restaurant' && selectedRestaurantId && (
        <RestaurantDetailView
          token={token}
          restaurantId={selectedRestaurantId}
          cartQtyByDish={cartQtyByDish}
          isFavouriteRestaurant={favouriteRestaurantIds.has(selectedRestaurantId)}
          favouriteDishIds={favouriteDishIds}
          cartBusy={cartBusy}
          onBack={() => handleNavigate('explore')}
          onAskGenieAboutRestaurant={(name) =>
            handleAskGenie(`Suggest the best safe dishes from ${name} within my budget`)
          }
          onAddDish={(d) => void handleAddDish(d)}
          onSetDishQty={(id, q) => void handleCartQtyChange(id, q)}
          onToggleFavouriteRestaurant={handleToggleFavouriteRestaurant}
          onToggleFavouriteDish={handleToggleFavouriteDish}
        />
      )}

      {activeView === 'genie' && token && profile && (
        <GenieChatView
          token={token}
          profile={profile}
          cartData={cartData}
          orders={orders}
          cartBusy={cartBusy}
          pendingPrompt={pendingGeniePrompt}
          configuredProviders={configuredProviders}
          onConsumePendingPrompt={() => setPendingGeniePrompt(null)}
          onRefreshCartAndOrders={() => void refreshCartAndOrders(token)}
          onUpdateCartQty={(id, q) => void handleCartQtyChange(id, q)}
          onClearCart={() => void handleClearCart()}
        />
      )}

      {activeView === 'cart' && token && profile && (
        <CartCheckoutView
          token={token}
          profile={profile}
          cartData={cartData}
          busy={cartBusy}
          onUpdateQty={(id, q) => void handleCartQtyChange(id, q)}
          onClearCart={() => void handleClearCart()}
          onOrderPlaced={() => {
            void refreshCartAndOrders(token);
            showToast('Order placed! Tracking live updates now.');
            handleNavigate('orders');
          }}
          onBrowseFood={() => handleNavigate('home')}
        />
      )}

      {activeView === 'orders' && token && (
        <OrdersView
          token={token}
          orders={orders}
          onRefreshOrders={() => void refreshCartAndOrders(token)}
          onReorderWithGenie={handleAskGenie}
          onBrowseFood={() => handleNavigate('home')}
        />
      )}

      {activeView === 'favourites' && token && (
        <FavouritesView
          favouriteRestaurants={favourites.restaurants}
          favouriteDishes={favourites.dishes}
          cartQtyByDish={cartQtyByDish}
          cartBusy={cartBusy}
          onOpenRestaurant={handleOpenRestaurant}
          onAddDish={(d) => void handleAddDish(d)}
          onSetDishQty={(id, q) => void handleCartQtyChange(id, q)}
          onToggleFavouriteRestaurant={handleToggleFavouriteRestaurant}
          onToggleFavouriteDish={handleToggleFavouriteDish}
          onBrowseFood={() => handleNavigate('home')}
        />
      )}

      {activeView === 'profile' && token && profile && (
        <ProfileView
          token={token}
          profile={profile}
          onUpdated={(updated) => {
            setProfile(updated);
            void refreshCartAndOrders(token);
          }}
          onLogout={handleLogout}
        />
      )}

      {/* Single-restaurant cart conflict modal */}
      {replacePromptDish && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E9E2DA] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[#252525]">
                <AlertTriangle className="w-5 h-5 text-[#F36B43] shrink-0" />
                <h3 className="font-display font-bold text-base">Replace items in cart?</h3>
              </div>
              <button
                type="button"
                onClick={() => setReplacePromptDish(null)}
                className="text-[#858585] hover:text-[#252525]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#6B6560]">
              Your cart currently has items from{' '}
              <strong className="text-[#252525]">{cartData?.cart.restaurant_name}</strong>. Clear
              it and add <strong className="text-[#252525]">{replacePromptDish.name}</strong> from{' '}
              <strong className="text-[#252525]">{replacePromptDish.restaurant_name}</strong>?
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReplacePromptDish(null)}
                className="rounded-xl border border-[#E9E2DA] px-4 py-2 text-xs font-semibold text-[#55514D] hover:bg-[#FFF8F1]"
              >
                Keep current cart
              </button>
              <button
                type="button"
                disabled={cartBusy}
                onClick={() => void handleAddDish(replacePromptDish, true)}
                className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2 text-xs font-semibold"
              >
                Replace &amp; add dish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 md:bottom-6 right-4 z-50 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg border ${
            toast.tone === 'error'
              ? 'bg-red-600 border-red-700 text-white'
              : 'bg-[#252525] border-[#252525] text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
