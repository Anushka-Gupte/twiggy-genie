'use client';

import type { GetMenuOutput } from '@twiggy/shared';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DishGroupCard } from '@/components/FoodCards';
import { GuardrailConflictExplainerCard } from '@/components/GuardrailConflictExplainer';
import {
  Breadcrumbs,
  ErrorStatePanel,
  SmartBackButton,
} from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { ApiClientError, fetchRestaurantMenu } from '@/lib/api-client';
import { dishGroupMatchesQuery, groupDishesByVariant } from '@/lib/dish-grouping';

export default function RestaurantMenuPage() {
  const params = useParams<{ id: string }>();
  const restaurantId = decodeURIComponent(params.id || '');
  const {
    token,
    cartData,
    cartQtyByDish,
    favouriteDishIds,
    cartBusy,
    addDish,
    updateCartQty,
    toggleFavouriteDish,
    handleApiError,
  } = useApp();

  const [menu, setMenu] = useState<GetMenuOutput | null>(null);
  const [query, setQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [spiceBand, setSpiceBand] = useState<'all' | 'mild' | 'spicy'>('all');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const loadMenu = useCallback(
    (immediate = false) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      setNotFound(false);

      const execute = () => {
        fetchRestaurantMenu(token, restaurantId, {
          query: query.trim() || undefined,
          max_price: maxPrice ? Number(maxPrice) : undefined,
          min_spice_level: spiceBand === 'spicy' ? 4 : undefined,
          max_spice_level: spiceBand === 'mild' ? 2 : undefined,
          include_unsafe: false,
        })
          .then((res) => {
            if (!cancelled) setMenu(res);
          })
          .catch((err) => {
            if (cancelled) return;
            if (err instanceof ApiClientError && err.status === 404) {
              setNotFound(true);
            } else {
              setError(handleApiError(err, 'Failed to load restaurant menu.'));
            }
          })
          .finally(() => {
            if (!cancelled) {
              hasLoadedRef.current = true;
              setLoading(false);
            }
          });
      };

      if (immediate || !hasLoadedRef.current) {
        execute();
        return () => {
          cancelled = true;
        };
      }

      const timer = setTimeout(execute, 180);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    },
    [token, restaurantId, query, maxPrice, spiceBand, handleApiError],
  );

  useEffect(() => {
    hasLoadedRef.current = false;
  }, [token, restaurantId]);

  useEffect(() => {
    return loadMenu();
  }, [loadMenu]);

  const dishGroups = useMemo(() => {
    if (!menu) return [];
    const r = menu.restaurant;
    const grouped = groupDishesByVariant(
      menu.dishes.map((d) => ({
        id: d.id,
        restaurant_id: r.id,
        restaurant_name: r.name,
        restaurant_cuisine: r.cuisine,
        restaurant_is_open: r.is_open,
        name: d.name,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prep_minutes,
        estimated_delivery_minutes: d.estimated_delivery_minutes,
        rating: d.rating,
        safe_for_user: d.safe_for_user,
        safety_notes: d.safety_notes,
      })),
    );
    return grouped.filter((g) => dishGroupMatchesQuery(g, query));
  }, [menu, query]);

  if (loading && !menu) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-28 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <ErrorStatePanel
        title="Restaurant menu not found"
        message={`No restaurant exists with ID "${restaurantId}".`}
        primaryHref="/explore"
        primaryLabel="Explore Restaurants"
      />
    );
  }

  if (error || !menu) {
    return (
      <ErrorStatePanel
        title="Unable to load menu"
        message={error || 'Failed to fetch menu items.'}
        primaryHref={`/restaurants/${encodeURIComponent(restaurantId)}`}
        primaryLabel="Back to Restaurant"
        onRetry={() => loadMenu(true)}
      />
    );
  }

  const r = menu.restaurant;
  const detailHref = `/restaurants/${encodeURIComponent(r.id)}`;
  const activeCartCount = cartData?.cart.item_count ?? 0;
  const activeCartTotal = cartData?.cart.total ?? 0;
  const totalVisibleOptions = dishGroups.reduce((sum, g) => sum + g.optionCount, 0);
  const excludedAllergensLabel =
    menu.excluded_allergens.length > 0
      ? menu.excluded_allergens.map((a) => a.replace(/_/g, ' ')).join(', ')
      : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 md:pb-20 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton
          label={`Back to ${r.name}`}
          fallbackHref={detailHref}
          preferHistory={false}
        />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Explore', href: `/explore?city=${encodeURIComponent(r.city)}` },
            { label: r.name, href: detailHref },
            { label: 'Menu' },
          ]}
        />
      </div>

      {/* Compact Restaurant Context Header */}
      <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#252525]">
              {r.name} — Menu
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF8F1] border border-[#E9E2DA] px-2.5 py-0.5 text-xs font-bold text-[#252525]">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              {r.rating.toFixed(1)}
            </span>
          </div>
          <p className="text-xs text-[#6B6560] flex flex-wrap items-center gap-2">
            <span>{r.cuisine}</span>
            <span>·</span>
            <span>{r.city}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#F36B43]" /> {r.open_hours}
            </span>
          </p>
        </div>

        <Link
          href={`/genie?q=${encodeURIComponent(`Help me pick safe dishes from ${r.name}`)}`}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] hover:bg-[#F36B43] text-[#F36B43] hover:text-white px-4 py-2 text-xs font-semibold transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" /> Ask Genie about this menu
        </Link>
      </div>

      {!r.is_open && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>{r.name}</strong> is currently closed ({r.open_hours}). Adding dishes to cart is
            disabled while the kitchen is closed.
          </span>
        </div>
      )}

      {/* Safety Filter Notice + Menu Search & Filters */}
      <div className="bg-white rounded-2xl border border-[#E9E2DA] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-xs text-[#26845B] font-medium">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Showing <strong>{dishGroups.length}</strong>{' '}
            {dishGroups.length === 1 ? 'dish' : 'dishes'} ({totalVisibleOptions}{' '}
            {totalVisibleOptions === 1 ? 'safe option' : 'safe options'} for{' '}
            <strong>{menu.applied_diet.toUpperCase()}</strong>
            {excludedAllergensLabel ? ` · excluding ${excludedAllergensLabel}` : ''}
            {menu.hidden_unsafe_count > 0
              ? ` · ${menu.hidden_unsafe_count} restricted ${menu.hidden_unsafe_count === 1 ? 'option' : 'options'} hidden`
              : ''}
            )
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#858585] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes or sizes..."
              className="w-full rounded-xl border border-[#E9E2DA] pl-8 pr-3 py-1.5 text-xs text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
          </div>

          <select
            aria-label="Max dish price"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="rounded-xl border border-[#E9E2DA] bg-white px-2.5 py-1.5 text-xs font-medium text-[#252525] focus:outline-none focus:border-[#F36B43]"
          >
            <option value="">Any price</option>
            <option value="200">Under ₹200</option>
            <option value="300">Under ₹300</option>
            <option value="450">Under ₹450</option>
          </select>

          <select
            aria-label="Filter by spice level"
            value={spiceBand}
            onChange={(e) => setSpiceBand(e.target.value as 'all' | 'mild' | 'spicy')}
            className="rounded-xl border border-[#E9E2DA] bg-white px-2.5 py-1.5 text-xs font-medium text-[#252525] focus:outline-none focus:border-[#F36B43]"
          >
            <option value="all">Any spice</option>
            <option value="mild">Mild (0–2)</option>
            <option value="spicy">Spicy (4–5)</option>
          </select>
        </div>
      </div>

      {/* Grouped Dish Grid */}
      {dishGroups.length === 0 ? (
        menu.guardrail_explainer ? (
          <GuardrailConflictExplainerCard
            explainer={menu.guardrail_explainer}
            appliedDiet={menu.applied_diet}
            excludedAllergens={menu.excluded_allergens}
            searchTerm={query || undefined}
            contextLabel={r.name}
            onResetFilters={
              query || maxPrice || spiceBand !== 'all'
                ? () => {
                    setQuery('');
                    setMaxPrice('');
                    setSpiceBand('all');
                  }
                : undefined
            }
          />
        ) : (
          <div className="rounded-2xl bg-white border border-[#E9E2DA] p-10 text-center space-y-3">
            <p className="font-display font-bold text-base text-[#252525]">No matching dishes found</p>
            <p className="text-xs text-[#6B6560]">
              No safe dishes match your current search or filters at {r.name}.
            </p>
            {(query || maxPrice || spiceBand !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setMaxPrice('');
                  setSpiceBand('all');
                }}
                className="rounded-full bg-[#F36B43] text-white px-4 py-2 text-xs font-semibold"
              >
                Clear menu filters
              </button>
            )}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {dishGroups.map((group) => (
            <DishGroupCard
              key={group.groupKey}
              group={group}
              cartQtyByDish={cartQtyByDish}
              isFavourite={group.variants.some((v) => favouriteDishIds.has(v.id))}
              busy={cartBusy}
              showRestaurantLink={false}
              onAddSingle={(item) => void addDish(item)}
              onSetSingleQty={(id, q) => void updateCartQty(id, q)}
              onToggleFavourite={toggleFavouriteDish}
            />
          ))}
        </div>
      )}

      {/* Sticky View Cart Bar when items are in cart */}
      {activeCartCount > 0 && (
        <div className="fixed bottom-16 md:bottom-5 inset-x-4 z-30 pointer-events-none">
          <div className="max-w-2xl mx-auto pointer-events-auto rounded-2xl bg-[#252525] text-white px-5 py-3.5 shadow-2xl flex items-center justify-between gap-4 border border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#F36B43] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  {activeCartCount} {activeCartCount === 1 ? 'item' : 'items'} · ₹{activeCartTotal}
                </p>
                <p className="text-[11px] text-white/70 truncate">
                  {cartData?.cart.restaurant_name}
                </p>
              </div>
            </div>
            <Link
              href="/cart"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2 text-xs font-bold shrink-0 transition-colors"
            >
              View Cart <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
