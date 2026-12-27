'use client';

import {
  getCityCentroid,
  normalizeCity,
  type OrderView,
  type UserProfile,
  type ViewCartOutput,
} from '@twiggy/shared';
import { AlertTriangle, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiClientError,
  addDishToCart,
  clearApiReadCache,
  clearUserCart,
  fetchCart,
  fetchOrders,
  fetchProfile,
  patchProfile,
  setApiReadCacheScope,
  updateCartQuantity,
} from '@/lib/api-client';
import type { DishCardData, RestaurantCardData } from '@/components/FoodCards';
import { sanitizeRedirectPath } from '@/lib/navigation';

export { sanitizeRedirectPath };

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';
const GUEST_CITY_STORAGE_KEY = 'twiggy_guest_city';

export interface SavedFavourites {
  restaurants: RestaurantCardData[];
  dishes: DishCardData[];
}

export interface SavedAddressEntry {
  id: string;
  label: string;
  address: string;
  city: string;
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

function loadSavedAddresses(userId: string): SavedAddressEntry[] {
  try {
    const raw = window.localStorage.getItem(`twiggy_addrs_${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedAddressEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadProfilePhoto(userId: string): string | null {
  try {
    const raw = window.localStorage.getItem(`twiggy_avatar_${userId}`);
    if (!raw || !raw.startsWith('data:image/')) return null;
    return raw;
  } catch {
    return null;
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

interface AppContextValue {
  token: string | null;
  profile: UserProfile | null;
  effectiveProfile: UserProfile;
  profilePhoto: string | null;
  isAuthenticated: boolean;
  bootstrapping: boolean;
  cartData: ViewCartOutput | null;
  cartQtyByDish: Record<string, number>;
  cartBusy: boolean;
  orders: OrderView[];
  activeOrderCount: number;
  favourites: SavedFavourites;
  favouriteRestaurantIds: Set<string>;
  favouriteDishIds: Set<string>;
  savedAddresses: SavedAddressEntry[];
  configuredProviders: string[];
  previousPath: string | null;
  hasInAppHistory: boolean;
  showToast: (text: string, tone?: 'ok' | 'error') => void;
  handleAuthenticated: (nextToken: string, nextProfile: UserProfile) => void;
  handleLogout: (expired?: boolean) => void;
  handleApiError: (err: unknown, fallbackMsg?: string) => string;
  setProfile: (next: UserProfile) => void;
  updateProfilePhoto: (dataUrl: string | null) => void;
  refreshCartAndOrders: (overrideToken?: string) => Promise<void>;
  changeCity: (nextCity: string) => Promise<void>;
  addDish: (dish: DishCardData, replaceCart?: boolean, quantity?: number) => Promise<void>;
  switchVariantInCart: (
    fromDishId: string,
    toDish: DishCardData,
    quantity: number,
  ) => Promise<void>;
  updateCartQty: (dishId: string, qty: number) => Promise<void>;
  clearCart: () => Promise<void>;
  toggleFavouriteRestaurant: (restaurant: RestaurantCardData) => void;
  toggleFavouriteDish: (dish: DishCardData) => void;
  addSavedAddress: (entry: Omit<SavedAddressEntry, 'id'>) => void;
  removeSavedAddress: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfileState] = useState<UserProfile | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [guestCity, setGuestCity] = useState<string>('Bengaluru');
  const [cartData, setCartData] = useState<ViewCartOutput | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [cartBusy, setCartBusy] = useState(false);
  const [configuredProviders, setConfiguredProviders] = useState<string[]>([]);
  const [favourites, setFavourites] = useState<SavedFavourites>({ restaurants: [], dishes: [] });
  const [savedAddresses, setSavedAddresses] = useState<SavedAddressEntry[]>([]);
  const [replacePrompt, setReplacePrompt] = useState<{
    dish: DishCardData;
    quantity: number;
  } | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  // Track real in-app navigation history so Back buttons preserve context and fall back cleanly on direct loads
  const currentPathRef = useRef<string>(pathname || '/');
  const [previousPath, setPreviousPath] = useState<string | null>(null);
  const [historyDepth, setHistoryDepth] = useState<number>(0);

  useEffect(() => {
    const next = pathname || '/';
    if (next !== currentPathRef.current) {
      setPreviousPath(currentPathRef.current);
      currentPathRef.current = next;
      setHistoryDepth((d) => d + 1);
    }
  }, [pathname]);

  const showToast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const clearSessionState = useCallback(() => {
    clearApiReadCache();
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setProfileState(null);
    setProfilePhoto(null);
    setCartData(null);
    setOrders([]);
    setFavourites({ restaurants: [], dishes: [] });
    setSavedAddresses([]);
    setReplacePrompt(null);
  }, []);

  const handleLogout = useCallback(
    (expired = false) => {
      clearSessionState();
      if (expired) {
        showToast('Session expired. Please sign in again.', 'error');
        const currentFull =
          typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}`
            : '/';
        const redirectTarget = sanitizeRedirectPath(currentFull, '/');
        router.replace(`/login?expired=1&redirect=${encodeURIComponent(redirectTarget)}`);
      } else {
        showToast('Signed out');
        router.push('/');
      }
    },
    [clearSessionState, router, showToast],
  );

  const handleApiError = useCallback(
    (err: unknown, fallbackMsg = 'Something went wrong. Please try again.'): string => {
      if (err instanceof ApiClientError && err.status === 401) {
        handleLogout(true);
        return 'Your session has expired. Please sign in again.';
      }
      return err instanceof Error ? err.message : fallbackMsg;
    },
    [handleLogout],
  );

  const refreshCartAndOrders = useCallback(
    async (overrideToken?: string) => {
      const activeToken = overrideToken ?? token;
      if (!activeToken) return;
      try {
        const [c, o] = await Promise.all([fetchCart(activeToken), fetchOrders(activeToken)]);
        setCartData(c);
        setOrders(o);
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          handleLogout(true);
        }
      }
    },
    [token, handleLogout],
  );

  useEffect(() => {
    const savedGuestCity = window.localStorage.getItem(GUEST_CITY_STORAGE_KEY);
    if (savedGuestCity && normalizeCity(savedGuestCity)) {
      setGuestCity(normalizeCity(savedGuestCity)!);
    }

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
        setApiReadCacheScope(
          `${prof.user_id}|${prof.diet}|${[...prof.allergens].sort().join(',')}|${prof.budget}|${prof.city}`,
        );
        setToken(stored);
        setProfileState(prof);
        setProfilePhoto(loadProfilePhoto(prof.user_id));
        setFavourites(loadFavourites(prof.user_id));
        setSavedAddresses(loadSavedAddresses(prof.user_id));
        return refreshCartAndOrders(stored);
      })
      .catch(() => {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      })
      .finally(() => setBootstrapping(false));
  }, []);

  const persistFavourites = useCallback(
    (next: SavedFavourites) => {
      setFavourites(next);
      if (profile) {
        window.localStorage.setItem(`twiggy_favs_${profile.user_id}`, JSON.stringify(next));
      }
    },
    [profile],
  );

  const persistSavedAddresses = useCallback(
    (next: SavedAddressEntry[]) => {
      setSavedAddresses(next);
      if (profile) {
        window.localStorage.setItem(`twiggy_addrs_${profile.user_id}`, JSON.stringify(next));
      }
    },
    [profile],
  );

  const handleAuthenticated = useCallback(
    (nextToken: string, nextProfile: UserProfile) => {
      clearApiReadCache();
      setApiReadCacheScope(
        `${nextProfile.user_id}|${nextProfile.diet}|${[...nextProfile.allergens].sort().join(',')}|${nextProfile.budget}|${nextProfile.city}`,
      );
      window.localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
      setToken(nextToken);
      setProfileState(nextProfile);
      setProfilePhoto(loadProfilePhoto(nextProfile.user_id));
      setFavourites(loadFavourites(nextProfile.user_id));
      setSavedAddresses(loadSavedAddresses(nextProfile.user_id));
      void refreshCartAndOrders(nextToken);
    },
    [refreshCartAndOrders],
  );

  const setProfile = useCallback((next: UserProfile) => {
    clearApiReadCache();
    setApiReadCacheScope(
      `${next.user_id}|${next.diet}|${[...next.allergens].sort().join(',')}|${next.budget}|${next.city}`,
    );
    setProfileState(next);
  }, []);

  const updateProfilePhoto = useCallback(
    (dataUrl: string | null) => {
      if (!profile) return;
      const key = `twiggy_avatar_${profile.user_id}`;
      try {
        if (dataUrl) {
          window.localStorage.setItem(key, dataUrl);
          setProfilePhoto(dataUrl);
          showToast('Profile photo updated');
        } else {
          window.localStorage.removeItem(key);
          setProfilePhoto(null);
          showToast('Profile photo removed');
        }
      } catch {
        showToast('Could not save profile photo in browser storage.', 'error');
      }
    },
    [profile, showToast],
  );

  const redirectToLoginForAction = useCallback(
    (reason: string) => {
      showToast(reason);
      const currentFull =
        typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : '/';
      router.push(`/login?redirect=${encodeURIComponent(sanitizeRedirectPath(currentFull, '/'))}`);
    },
    [router, showToast],
  );

  const changeCity = useCallback(
    async (nextCity: string) => {
      if (!token || !profile) {
        setGuestCity(nextCity);
        window.localStorage.setItem(GUEST_CITY_STORAGE_KEY, nextCity);
        showToast(`Browsing restaurants in ${nextCity}`);
        return;
      }
      if (nextCity === profile.city) return;
      try {
        const updated = await patchProfile(token, { city: nextCity });
        setProfileState(updated);
        showToast(`Switched delivery city to ${updated.city}`);
        void refreshCartAndOrders(token);
      } catch (err) {
        showToast(handleApiError(err, 'Failed to switch city'), 'error');
      }
    },
    [token, profile, showToast, refreshCartAndOrders, handleApiError],
  );

  const addDish = useCallback(
    async (dish: DishCardData, replaceCart = false, quantity = 1) => {
      if (!token) {
        redirectToLoginForAction('Sign in to add dishes to your cart');
        return;
      }
      const safeQty = Math.max(1, Math.min(20, Math.round(quantity)));
      setCartBusy(true);
      try {
        await addDishToCart(token, {
          dish_id: dish.id,
          quantity: safeQty,
          mode: 'increment',
          replace_cart: replaceCart,
        });
        await refreshCartAndOrders(token);
        setReplacePrompt(null);
        showToast(
          safeQty > 1 ? `Added ${safeQty}x "${dish.name}" to cart` : `Added "${dish.name}" to cart`,
        );
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'DIFFERENT_RESTAURANT_IN_CART') {
          setReplacePrompt({ dish, quantity: safeQty });
        } else {
          showToast(handleApiError(err, 'Could not add dish to cart'), 'error');
        }
      } finally {
        setCartBusy(false);
      }
    },
    [token, redirectToLoginForAction, refreshCartAndOrders, showToast, handleApiError],
  );

  const switchVariantInCart = useCallback(
    async (fromDishId: string, toDish: DishCardData, quantity: number) => {
      if (!token) {
        redirectToLoginForAction('Sign in to update your cart');
        return;
      }
      const safeQty = Math.max(1, Math.min(20, Math.round(quantity)));
      setCartBusy(true);
      try {
        await updateCartQuantity(token, fromDishId, 0);
        await addDishToCart(token, {
          dish_id: toDish.id,
          quantity: safeQty,
          mode: 'increment',
        });
        await refreshCartAndOrders(token);
        showToast(`Switched cart item to "${toDish.name}"`);
      } catch (err) {
        showToast(handleApiError(err, 'Could not switch variant in cart'), 'error');
      } finally {
        setCartBusy(false);
      }
    },
    [token, redirectToLoginForAction, refreshCartAndOrders, showToast, handleApiError],
  );

  const updateCartQty = useCallback(
    async (dishId: string, qty: number) => {
      if (!token) return;
      setCartBusy(true);
      try {
        await updateCartQuantity(token, dishId, Math.max(0, qty));
        await refreshCartAndOrders(token);
      } catch (err) {
        showToast(handleApiError(err, 'Could not update cart'), 'error');
      } finally {
        setCartBusy(false);
      }
    },
    [token, refreshCartAndOrders, showToast, handleApiError],
  );

  const clearCart = useCallback(async () => {
    if (!token) return;
    setCartBusy(true);
    try {
      await clearUserCart(token);
      await refreshCartAndOrders(token);
      showToast('Cart cleared');
    } catch (err) {
      showToast(handleApiError(err, 'Could not clear cart'), 'error');
    } finally {
      setCartBusy(false);
    }
  }, [token, refreshCartAndOrders, showToast, handleApiError]);

  const toggleFavouriteRestaurant = useCallback(
    (restaurant: RestaurantCardData) => {
      if (!token) {
        redirectToLoginForAction('Sign in to save favourites');
        return;
      }
      const exists = favourites.restaurants.some((r) => r.id === restaurant.id);
      const nextRestaurants = exists
        ? favourites.restaurants.filter((r) => r.id !== restaurant.id)
        : [restaurant, ...favourites.restaurants];
      persistFavourites({ ...favourites, restaurants: nextRestaurants });
      showToast(exists ? `Removed ${restaurant.name} from favourites` : `Saved ${restaurant.name}`);
    },
    [token, redirectToLoginForAction, favourites, persistFavourites, showToast],
  );

  const toggleFavouriteDish = useCallback(
    (dish: DishCardData) => {
      if (!token) {
        redirectToLoginForAction('Sign in to save favourites');
        return;
      }
      const exists = favourites.dishes.some((d) => d.id === dish.id);
      const nextDishes = exists
        ? favourites.dishes.filter((d) => d.id !== dish.id)
        : [dish, ...favourites.dishes];
      persistFavourites({ ...favourites, dishes: nextDishes });
      showToast(exists ? `Removed ${dish.name} from favourites` : `Saved ${dish.name}`);
    },
    [token, redirectToLoginForAction, favourites, persistFavourites, showToast],
  );

  const addSavedAddress = useCallback(
    (entry: Omit<SavedAddressEntry, 'id'>) => {
      const next: SavedAddressEntry = {
        ...entry,
        id: `addr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      };
      persistSavedAddresses([next, ...savedAddresses]);
    },
    [savedAddresses, persistSavedAddresses],
  );

  const removeSavedAddress = useCallback(
    (id: string) => {
      persistSavedAddresses(savedAddresses.filter((a) => a.id !== id));
    },
    [savedAddresses, persistSavedAddresses],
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

  useEffect(() => {
    setApiReadCacheScope(
      `${effectiveProfile.user_id}|${effectiveProfile.diet}|${[...effectiveProfile.allergens].sort().join(',')}|${effectiveProfile.budget}|${effectiveProfile.city}`,
    );
  }, [effectiveProfile]);

  const value: AppContextValue = {
    token,
    profile,
    effectiveProfile,
    profilePhoto,
    isAuthenticated,
    bootstrapping,
    cartData,
    cartQtyByDish,
    cartBusy,
    orders,
    activeOrderCount,
    favourites,
    favouriteRestaurantIds,
    favouriteDishIds,
    savedAddresses,
    configuredProviders,
    previousPath,
    hasInAppHistory: historyDepth > 0,
    showToast,
    handleAuthenticated,
    handleLogout,
    handleApiError,
    setProfile,
    updateProfilePhoto,
    refreshCartAndOrders,
    changeCity,
    addDish,
    switchVariantInCart,
    updateCartQty,
    clearCart,
    toggleFavouriteRestaurant,
    toggleFavouriteDish,
    addSavedAddress,
    removeSavedAddress,
  };

  return (
    <AppContext.Provider value={value}>
      {children}

      {/* Global single-restaurant cart conflict modal */}
      {replacePrompt && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E9E2DA] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[#252525]">
                <AlertTriangle className="w-5 h-5 text-[#F36B43] shrink-0" />
                <h3 className="font-display font-bold text-base">Replace items in cart?</h3>
              </div>
              <button
                type="button"
                onClick={() => setReplacePrompt(null)}
                aria-label="Close modal"
                className="text-[#858585] hover:text-[#252525]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#6B6560]">
              Your cart currently has items from{' '}
              <strong className="text-[#252525]">{cartData?.cart.restaurant_name}</strong>. Clear
              it and add{' '}
              <strong className="text-[#252525]">
                {replacePrompt.quantity > 1
                  ? `${replacePrompt.quantity}x ${replacePrompt.dish.name}`
                  : replacePrompt.dish.name}
              </strong>{' '}
              from <strong className="text-[#252525]">{replacePrompt.dish.restaurant_name}</strong>
              ?
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReplacePrompt(null)}
                className="rounded-xl border border-[#E9E2DA] px-4 py-2 text-xs font-semibold text-[#55514D] hover:bg-[#FFF8F1]"
              >
                Keep current cart
              </button>
              <button
                type="button"
                disabled={cartBusy}
                onClick={() => void addDish(replacePrompt.dish, true, replacePrompt.quantity)}
                className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2 text-xs font-semibold"
              >
                Replace &amp; add dish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global toast feedback */}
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
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside <AppProvider>');
  }
  return ctx;
}
