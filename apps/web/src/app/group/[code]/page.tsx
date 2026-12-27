'use client';

import {
  DIET_TYPES,
  HIGH_VALUE_THRESHOLD_INR,
  KNOWN_ALLERGENS,
  checkAllergenSafety,
  checkDietCompatibility,
  type DietType,
  type GetMenuOutput,
  type GroupOrderView,
} from '@twiggy/shared';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Flame,
  Lock,
  MapPin,
  Minus,
  Plus,
  Radio,
  Search,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Unlock,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Breadcrumbs,
  ErrorStatePanel,
  SmartBackButton,
} from '@/components/NavigationChrome';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { useApp } from '@/context/AppContext';
import {
  ApiClientError,
  checkoutGroupOrder,
  fetchGroupOrder,
  fetchRestaurantMenu,
  getGroupOrderStreamUrl,
  setGroupOrderLock,
  upsertGroupOrderItem,
} from '@/lib/api-client';
import {
  dishGroupMatchesQuery,
  groupDishesByVariant,
  type DishGroup,
} from '@/lib/dish-grouping';
import { getDishImage, getRestaurantImage } from '@/lib/food-images';

interface LocalGuestIdentity {
  token: string | null;
  name: string;
  diet: DietType;
  allergens: string[];
}

function guestStorageKey(code: string): string {
  return `twiggy_group_guest_${code.toUpperCase()}`;
}

function loadLocalGuest(code: string): LocalGuestIdentity {
  if (typeof window === 'undefined') {
    return { token: null, name: '', diet: 'veg', allergens: [] };
  }
  try {
    const raw = window.localStorage.getItem(guestStorageKey(code));
    if (!raw) return { token: null, name: '', diet: 'veg', allergens: [] };
    const parsed = JSON.parse(raw) as Partial<LocalGuestIdentity>;
    return {
      token: typeof parsed.token === 'string' ? parsed.token : null,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      diet: (DIET_TYPES as readonly string[]).includes(parsed.diet ?? '')
        ? (parsed.diet as DietType)
        : 'veg',
      allergens: Array.isArray(parsed.allergens)
        ? parsed.allergens.filter((a): a is string => typeof a === 'string')
        : [],
    };
  } catch {
    return { token: null, name: '', diet: 'veg', allergens: [] };
  }
}

function saveLocalGuest(code: string, identity: LocalGuestIdentity): void {
  try {
    window.localStorage.setItem(guestStorageKey(code), JSON.stringify(identity));
  } catch {
    // ignore storage failures
  }
}

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const shareCode = decodeURIComponent(params.code || '').toUpperCase();

  const {
    token,
    profile,
    refreshCartAndOrders,
    showToast,
    handleApiError,
  } = useApp();

  const [group, setGroup] = useState<GroupOrderView | null>(null);
  const [menu, setMenu] = useState<GetMenuOutput | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  // Guest / friend local identity & safety preferences
  const [guest, setGuest] = useState<LocalGuestIdentity>(() => loadLocalGuest(shareCode));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVariantByGroup, setSelectedVariantByGroup] = useState<Record<string, string>>({});
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Host controls
  const [lockBusy, setLockBusy] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [highValueConfirmed, setHighValueConfirmed] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const isHost = Boolean(profile && group && profile.user_id === group.host_user_id);

  // Pre-fill guest name/diet from logged-in non-host account if empty
  useEffect(() => {
    if (!profile || isHost) return;
    setGuest((prev) => {
      if (prev.name) return prev;
      const next: LocalGuestIdentity = {
        ...prev,
        name: profile.name,
        diet: profile.diet,
        allergens: profile.allergens,
      };
      saveLocalGuest(shareCode, next);
      return next;
    });
  }, [profile, isHost, shareCode]);

  const loadGroupAndMenu = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotFound(false);

    fetchGroupOrder(shareCode)
      .then(async (g) => {
        if (cancelled) return;
        setGroup(g);
        setDeliveryAddress((prev) => prev || g.delivery_address);
        // Fetch complete restaurant menu (include_unsafe: true) so each friend filters by THEIR OWN diet/allergens
        const menuRes = await fetchRestaurantMenu(null, g.restaurant_id, {
          include_unsafe: true,
        });
        if (!cancelled) {
          setMenu(menuRes);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(handleApiError(err, 'Could not load this group order.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shareCode, handleApiError]);

  useEffect(() => {
    return loadGroupAndMenu();
  }, [loadGroupAndMenu]);

  // Live SSE updates so friends & host see shared-bag changes in real time
  useEffect(() => {
    if (!group || group.status === 'PLACED' || group.status === 'CANCELLED') return;
    const es = new EventSource(getGroupOrderStreamUrl(shareCode));

    es.onopen = () => setLiveConnected(true);
    es.onerror = () => setLiveConnected(false);

    const handleSnapshot = (evt: MessageEvent) => {
      try {
        const next = JSON.parse(evt.data) as GroupOrderView;
        setGroup(next);
        setLiveConnected(true);
      } catch {
        // ignore malformed SSE frame
      }
    };

    es.addEventListener('snapshot', handleSnapshot);
    es.addEventListener('update', handleSnapshot);

    return () => {
      es.close();
      setLiveConnected(false);
    };
  }, [shareCode, group?.group_id, group?.status]);

  // Active safety profile for the current viewer (Host uses authoritative profile; Friend uses their chosen safety profile)
  const activeDiet: DietType = isHost && profile ? profile.diet : guest.diet;
  const activeAllergens: string[] = useMemo(
    () => (isHost && profile ? profile.allergens : guest.allergens),
    [isHost, profile, guest.allergens],
  );
  const activeName = isHost && profile ? profile.name : guest.name;

  // Identify current participant row in group to highlight & allow editing own quantities
  const currentParticipantId = useMemo(() => {
    if (!group) return null;
    if (isHost) {
      return group.participants.find((p) => p.is_host)?.participant_id ?? null;
    }
    if (guest.name.trim()) {
      const normalized = guest.name.trim().toLowerCase();
      return (
        group.participants.find(
          (p) => !p.is_host && p.participant_name.trim().toLowerCase() === normalized,
        )?.participant_id ?? null
      );
    }
    return null;
  }, [group, isHost, guest.name]);

  const myQtyByDish = useMemo(() => {
    const map: Record<string, number> = {};
    if (!group || !currentParticipantId) return map;
    for (const item of group.items) {
      if (item.participant_id === currentParticipantId) {
        map[item.dish_id] = item.quantity;
      }
    }
    return map;
  }, [group, currentParticipantId]);

  // Filter restaurant dishes strictly by THIS viewer's diet & allergens
  const { safeGroups, hiddenUnsafeCount } = useMemo(() => {
    if (!menu) return { safeGroups: [] as DishGroup[], hiddenUnsafeCount: 0 };
    const r = menu.restaurant;
    let hidden = 0;
    const allowedDishes = [];

    for (const d of menu.dishes) {
      const dietCheck = checkDietCompatibility(activeDiet, {
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        name: d.name,
      });
      const allergenCheck = checkAllergenSafety(activeAllergens, {
        allergens: d.allergens,
        name: d.name,
        veg_type: d.veg_type,
      });
      if (dietCheck.allowed && allergenCheck.safe) {
        allowedDishes.push({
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
        });
      } else {
        hidden += 1;
      }
    }

    const grouped = groupDishesByVariant(allowedDishes).filter((g) =>
      dishGroupMatchesQuery(g, searchQuery),
    );
    return { safeGroups: grouped, hiddenUnsafeCount: hidden };
  }, [menu, activeDiet, activeAllergens, searchQuery]);

  function updateGuestField(patch: Partial<LocalGuestIdentity>) {
    setGuest((prev) => {
      const next = { ...prev, ...patch };
      saveLocalGuest(shareCode, next);
      return next;
    });
  }

  function toggleGuestAllergen(allergen: string) {
    const exists = guest.allergens.includes(allergen);
    const nextAllergens = exists
      ? guest.allergens.filter((a) => a !== allergen)
      : [...guest.allergens, allergen];
    updateGuestField({ allergens: nextAllergens });
  }

  async function handleCopyShareLink() {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/group/${encodeURIComponent(shareCode)}`
        : `/group/${shareCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      showToast('Group invite link copied! Share it with friends.');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToast(`Share code: ${shareCode}`);
    }
  }

  async function handleItemChange(
    dishId: string,
    quantity: number,
    mode: 'increment' | 'set',
  ) {
    if (!group) return;
    if (!isHost && !guest.name.trim()) {
      showToast('Enter your name above before adding dishes to the group bag.', 'error');
      return;
    }

    setBusyDishId(dishId);
    try {
      const res = await upsertGroupOrderItem(
        group.share_code,
        {
          participant_token: isHost ? undefined : (guest.token ?? undefined),
          participant_name: isHost ? undefined : guest.name.trim(),
          diet: isHost ? undefined : guest.diet,
          allergens: isHost ? undefined : guest.allergens,
          dish_id: dishId,
          quantity,
          mode,
        },
        isHost ? token : null,
      );
      setGroup(res.group);
      if (!isHost && res.participant_token && res.participant_token !== guest.token) {
        updateGuestField({ token: res.participant_token });
      }
      showToast(res.message);
    } catch (err) {
      showToast(handleApiError(err, 'Could not update group order item.'), 'error');
    } finally {
      setBusyDishId(null);
    }
  }

  async function handleToggleLock() {
    if (!token || !group || !isHost) return;
    setLockBusy(true);
    try {
      const nextLocked = group.status === 'OPEN';
      const updated = await setGroupOrderLock(token, group.share_code, nextLocked);
      setGroup(updated);
      showToast(
        nextLocked
          ? 'Group bag locked — ready for checkout.'
          : 'Group bag unlocked — friends can add dishes again.',
      );
    } catch (err) {
      showToast(handleApiError(err, 'Could not update group lock state.'), 'error');
    } finally {
      setLockBusy(false);
    }
  }

  async function handleHostCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !group || !isHost) return;
    if (group.requires_high_value_confirmation && !highValueConfirmed) {
      setCheckoutError(
        `Group order total exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Tick the confirmation box first.`,
      );
      return;
    }

    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const res = await checkoutGroupOrder(token, group.share_code, {
        delivery_address: deliveryAddress.trim() || group.delivery_address,
        high_value_confirmed: highValueConfirmed,
      });
      setGroup(res.group);
      await refreshCartAndOrders(token);
      showToast(res.message);
    } catch (err) {
      setCheckoutError(handleApiError(err, 'Could not place group order.'));
    } finally {
      setCheckoutBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-44 rounded-3xl bg-white border border-[#E9E2DA] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-96 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
          <div className="lg:col-span-5 h-96 rounded-2xl bg-white border border-[#E9E2DA] animate-pulse" />
        </div>
      </div>
    );
  }

  if (notFound || !group) {
    return (
      <ErrorStatePanel
        title="Group order not found"
        message={`We couldn't find a group order with code "${shareCode}". Ask your friend to re-share the link, or start a new one from any restaurant.`}
        primaryHref="/explore"
        primaryLabel="Explore Restaurants"
      />
    );
  }

  if (error) {
    return (
      <ErrorStatePanel
        title="Unable to load group order"
        message={error}
        primaryHref="/explore"
        primaryLabel="Back to Explore"
        onRetry={loadGroupAndMenu}
      />
    );
  }

  const isEditable = group.status === 'OPEN';
  const restaurantImg = getRestaurantImage(group.restaurant_id, group.restaurant_cuisine);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton
          label="Back to restaurant"
          fallbackHref={`/restaurants/${encodeURIComponent(group.restaurant_id)}`}
          preferHistory
        />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            {
              label: group.restaurant_name,
              href: `/restaurants/${encodeURIComponent(group.restaurant_id)}`,
            },
            { label: `Group Order (${group.share_code})` },
          ]}
        />
      </div>

      {/* Group Header Banner */}
      <div className="rounded-3xl bg-white border border-[#E9E2DA] overflow-hidden shadow-[0_8px_28px_rgba(37,37,37,0.05)]">
        <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            <SafeFoodImage
              src={restaurantImg}
              alt={group.restaurant_name}
              cuisine={group.restaurant_cuisine}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover shrink-0 border border-[#E9E2DA]"
            />
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFEFE6] border border-[#F3D2BE] px-2.5 py-0.5 text-[11px] font-bold text-[#D94E26]">
                  <Users className="w-3 h-3" /> Group Order · {group.share_code}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    group.status === 'OPEN'
                      ? 'bg-[#EBF7F1] text-[#26845B]'
                      : group.status === 'LOCKED'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-[#26845B] text-white'
                  }`}
                >
                  {group.status === 'OPEN'
                    ? 'Open for friends'
                    : group.status === 'LOCKED'
                      ? 'Locked for checkout'
                      : 'Order Placed'}
                </span>
                {liveConnected && group.status !== 'PLACED' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#26845B]">
                    <Radio className="w-3 h-3 animate-pulse" /> Live sync
                  </span>
                )}
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111111] truncate">
                {group.title}
              </h1>
              <p className="text-xs sm:text-sm text-[#6B6560] flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Hosted by <strong className="text-[#252525]">{group.host_name}</strong>
                </span>
                <span>·</span>
                <span>
                  {group.restaurant_name} ({group.restaurant_cuisine})
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#F36B43]" />
                  {group.restaurant_city}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2.5 text-xs font-semibold shadow-sm shadow-[#F36B43]/25 transition-colors"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              {copiedLink ? 'Invite Link Copied' : 'Copy Invite Link'}
            </button>

            {isHost && group.status !== 'PLACED' && group.status !== 'CANCELLED' && (
              <button
                type="button"
                disabled={lockBusy}
                onClick={() => void handleToggleLock()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E2DA] hover:border-[#252525] bg-white px-4 py-2.5 text-xs font-semibold text-[#252525] transition-colors disabled:opacity-50"
              >
                {group.status === 'OPEN' ? (
                  <>
                    <Lock className="w-3.5 h-3.5" /> Lock Bag
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" /> Unlock Bag
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Placed Order Celebration Banner */}
      {group.status === 'PLACED' && (
        <div className="rounded-2xl bg-[#EBF7F1] border border-[#26845B]/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#26845B] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display font-bold text-lg text-[#111111]">
                Group order placed by {group.host_name}!
              </h2>
              <p className="text-xs sm:text-sm text-[#26845B]">
                Delivering to <strong>{group.delivery_address}</strong>
                {group.estimated_delivery_minutes
                  ? ` · Est. ${group.estimated_delivery_minutes} mins`
                  : ''}
                . Check your individual share in the Split Bill panel below.
              </p>
            </div>
          </div>
          {isHost && group.placed_order_id && (
            <Link
              href={`/orders/${encodeURIComponent(group.placed_order_id)}/track`}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#26845B] hover:bg-[#1E6C4A] text-white px-5 py-2.5 text-xs font-semibold shrink-0 transition-colors"
            >
              <Clock className="w-3.5 h-3.5" /> Track Live Order
            </Link>
          )}
        </div>
      )}

      {/* Main Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Identity & Safe Menu Picker */}
        <div className="lg:col-span-7 space-y-5">
          {/* Friend / Host Identity & Guardrail Bar */}
          <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base text-[#111111] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#26845B]" />
                {isHost ? 'Ordering as Group Host' : 'Join as a Friend (No Sign-Up Needed)'}
              </h2>
              <span className="text-[11px] font-medium text-[#26845B] bg-[#F1FAF6] border border-[#26845B]/20 rounded-full px-2.5 py-0.5">
                Per-person diet &amp; allergen checks active
              </span>
            </div>

            {isHost && profile ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#FFF8F1] border border-[#EFE2D5] px-4 py-3 text-xs text-[#57534E]">
                <span>
                  <strong className="text-[#111111]">{profile.name}</strong> · Diet:{' '}
                  <strong className="text-[#111111]">{profile.diet.toUpperCase()}</strong>
                  {profile.allergens.length > 0
                    ? ` · Blocking ${profile.allergens.map((a) => a.replace(/_/g, ' ')).join(', ')}`
                    : ' · No allergens blocked'}
                </span>
                <Link
                  href="/profile/preferences"
                  className="font-semibold text-[#F36B43] hover:underline"
                >
                  Edit profile
                </Link>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="friend-name"
                      className="block text-xs font-semibold text-[#252525] mb-1"
                    >
                      Your name *
                    </label>
                    <input
                      id="friend-name"
                      type="text"
                      value={guest.name}
                      onChange={(e) => updateGuestField({ name: e.target.value })}
                      placeholder="e.g., Rohan or Priya"
                      disabled={!isEditable}
                      className="w-full rounded-xl border border-[#E9E2DA] px-3 py-2 text-sm text-[#252525] focus:outline-none focus:border-[#F36B43] disabled:bg-[#F7F1E9]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="friend-diet"
                      className="block text-xs font-semibold text-[#252525] mb-1"
                    >
                      Your diet preference
                    </label>
                    <select
                      id="friend-diet"
                      value={guest.diet}
                      onChange={(e) => updateGuestField({ diet: e.target.value as DietType })}
                      disabled={!isEditable}
                      className="w-full rounded-xl border border-[#E9E2DA] bg-white px-3 py-2 text-sm text-[#252525] focus:outline-none focus:border-[#F36B43] disabled:bg-[#F7F1E9]"
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="jain">Jain (No onion/garlic)</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-Vegetarian</option>
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#252525] mb-1.5">
                    Your allergens (optional — dishes with these are hidden &amp; blocked)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {KNOWN_ALLERGENS.map((allergen) => {
                      const active = guest.allergens.includes(allergen);
                      return (
                        <button
                          key={allergen}
                          type="button"
                          disabled={!isEditable}
                          onClick={() => toggleGuestAllergen(allergen)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'bg-[#252525] border-[#252525] text-white'
                              : 'bg-[#FFF8F1] border-[#E7DACD] text-[#57534E] hover:border-[#F36B43]'
                          }`}
                        >
                          {active ? 'No ' : ''}
                          {allergen.replace(/_/g, ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Menu Search & Dish Picker */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#111111]">
                  Pick your dishes from {group.restaurant_name}
                </h2>
                <p className="text-xs text-[#6B6560]">
                  Showing {safeGroups.length} safe dish{' '}
                  {safeGroups.length === 1 ? 'option' : 'options'} for{' '}
                  <strong>{activeName.trim() || 'you'}</strong> ({activeDiet.toUpperCase()}
                  {activeAllergens.length > 0 ? `, no ${activeAllergens.join(', ')}` : ''})
                  {hiddenUnsafeCount > 0 ? ` · ${hiddenUnsafeCount} incompatible hidden` : ''}
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#858585] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search menu..."
                  aria-label="Search group menu"
                  className="w-full rounded-full bg-white border border-[#E9E2DA] pl-9 pr-3.5 py-2 text-xs text-[#252525] focus:outline-none focus:border-[#F36B43]"
                />
              </div>
            </div>

            {safeGroups.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E9E2DA] p-8 text-center text-sm text-[#6B6560]">
                No dishes match your search and dietary filters at this restaurant.
              </div>
            ) : (
              <div className="space-y-3">
                {safeGroups.map((dishGroup) => {
                  const firstVariant = dishGroup.variants[0];
                  if (!firstVariant) return null;
                  const chosenId = selectedVariantByGroup[dishGroup.groupKey] ?? firstVariant.id;
                  const d =
                    dishGroup.variants.find((v) => v.id === chosenId) ?? firstVariant;
                  const myQty = myQtyByDish[d.id] ?? 0;
                  const isBusy = busyDishId === d.id;
                  const dAllergens = d.allergens ?? [];

                  return (
                    <div
                      key={dishGroup.groupKey}
                      className="bg-white rounded-2xl border border-[#E9E2DA] p-3.5 sm:p-4 flex gap-3.5 items-start shadow-[0_2px_10px_rgba(37,37,37,0.03)]"
                    >
                      <SafeFoodImage
                        src={getDishImage(d.id, d.name)}
                        alt={dishGroup.baseName}
                        cuisine={group.restaurant_cuisine}
                        className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover shrink-0 bg-[#F7F1E9]"
                      />

                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-display font-bold text-base text-[#111111] truncate">
                              {dishGroup.baseName}
                            </h3>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B6560] mt-0.5">
                              <span className="inline-flex items-center gap-0.5 font-semibold text-[#252525]">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                {d.rating.toFixed(1)}
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Flame className="w-3 h-3 text-[#F36B43]" />
                                Spice {d.spice_level}/5
                              </span>
                              {d.jain_friendly && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#26845B] font-semibold">Jain-friendly</span>
                                </>
                              )}
                            </div>
                          </div>
                          <span className="font-display font-bold text-base text-[#111111] shrink-0">
                            ₹{d.price}
                          </span>
                        </div>

                        {dishGroup.variants.length > 1 && (
                          <div className="flex flex-wrap gap-1.5">
                            {dishGroup.variants.map((v) => {
                              const selected = v.id === d.id;
                              return (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() =>
                                    setSelectedVariantByGroup((prev) => ({
                                      ...prev,
                                      [dishGroup.groupKey]: v.id,
                                    }))
                                  }
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border transition-colors ${
                                    selected
                                      ? 'bg-[#252525] border-[#252525] text-white'
                                      : 'bg-[#FFF8F1] border-[#E7DACD] text-[#57534E] hover:border-[#F36B43]'
                                  }`}
                                >
                                  {v.variantLabel} · ₹{v.price}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11px] text-[#858585] truncate">
                            Allergens:{' '}
                            {dAllergens.length > 0
                              ? dAllergens.map((a) => a.replace(/_/g, ' ')).join(', ')
                              : 'None listed'}
                          </span>

                          {isEditable ? (
                            myQty > 0 ? (
                              <div className="inline-flex items-center rounded-full border border-[#F36B43] bg-[#FFF0EB] overflow-hidden shrink-0">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleItemChange(d.id, myQty - 1, 'set')}
                                  aria-label={`Decrease quantity of ${d.name}`}
                                  className="px-2.5 py-1 text-[#D94E26] hover:bg-[#F36B43] hover:text-white transition-colors"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="px-2 text-xs font-bold text-[#111111]">
                                  {myQty}
                                </span>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleItemChange(d.id, 1, 'increment')}
                                  aria-label={`Increase quantity of ${d.name}`}
                                  className="px-2.5 py-1 text-[#D94E26] hover:bg-[#F36B43] hover:text-white transition-colors"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleItemChange(d.id, 1, 'increment')}
                                className="inline-flex items-center gap-1 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                {isBusy ? 'Adding...' : 'Add'}
                              </button>
                            )
                          ) : (
                            <span className="text-[11px] font-medium text-[#858585]">
                              {group.status === 'LOCKED' ? 'Bag locked' : 'Order placed'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Live Shared Bag, Per-Person Split Bill & Host Checkout */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white rounded-2xl border border-[#E9E2DA] p-5 space-y-4 shadow-[0_8px_24px_rgba(37,37,37,0.05)]">
            <div className="flex items-center justify-between gap-2 border-b border-[#F3ECE4] pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-[#F36B43]" />
                <h2 className="font-display font-bold text-lg text-[#111111]">
                  Shared Bag ({group.item_count})
                </h2>
              </div>
              <span className="text-xs font-semibold text-[#6B6560]">
                {group.participants.length}{' '}
                {group.participants.length === 1 ? 'person' : 'people'}
              </span>
            </div>

            {group.items.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[#252525]">Shared bag is empty</p>
                <p className="text-xs text-[#6B6560]">
                  Add dishes from the menu on the left or copy the invite link so friends can add
                  theirs!
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyShareLink()}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] hover:bg-[#FFE3D9] text-[#D94E26] px-3.5 py-1.5 text-xs font-semibold transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Invite Link
                </button>
              </div>
            ) : (
              <>
                {/* Items grouped by participant */}
                <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                  {group.participants
                    .filter((p) => p.item_count > 0)
                    .map((participant) => {
                      const pItems = group.items.filter(
                        (i) => i.participant_id === participant.participant_id,
                      );
                      const isMine = participant.participant_id === currentParticipantId;

                      return (
                        <div
                          key={participant.participant_id}
                          className="rounded-xl bg-[#FFF8F1] border border-[#EFE2D5] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-6 h-6 rounded-full bg-[#F36B43] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                {participant.participant_name.charAt(0).toUpperCase()}
                              </span>
                              <span className="text-xs font-bold text-[#111111] truncate">
                                {participant.participant_name}
                                {participant.is_host ? ' (Host)' : ''}
                              </span>
                              <span className="text-[10px] font-semibold uppercase rounded-full bg-white border border-[#E7DACD] px-1.5 py-0.5 text-[#57534E]">
                                {participant.diet}
                              </span>
                            </div>
                            <span className="text-xs font-bold text-[#111111] shrink-0">
                              ₹{participant.total_share}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {pItems.map((item) => (
                              <div
                                key={item.item_id}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-[#252525] truncate">
                                  {item.quantity}x {item.dish_name}
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  {isMine && isEditable && (
                                    <div className="inline-flex items-center rounded-full border border-[#E7DACD] bg-white">
                                      <button
                                        type="button"
                                        disabled={busyDishId === item.dish_id}
                                        onClick={() =>
                                          void handleItemChange(
                                            item.dish_id,
                                            item.quantity - 1,
                                            'set',
                                          )
                                        }
                                        className="px-1.5 py-0.5 text-[#57534E] hover:text-[#F36B43]"
                                        aria-label={`Remove one ${item.dish_name}`}
                                      >
                                        <Minus className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyDishId === item.dish_id}
                                        onClick={() =>
                                          void handleItemChange(item.dish_id, 1, 'increment')
                                        }
                                        className="px-1.5 py-0.5 text-[#57534E] hover:text-[#F36B43]"
                                        aria-label={`Add one ${item.dish_name}`}
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                  <span className="font-semibold text-[#57534E]">
                                    ₹{item.line_total}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* Exact Itemized Split Bill Breakdown */}
                <div className="border-t border-[#F3ECE4] pt-3 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#858585]">
                    Split Bill Summary
                  </div>
                  <div className="space-y-1 text-xs">
                    {group.participants
                      .filter((p) => p.item_count > 0)
                      .map((p) => (
                        <div
                          key={`split-${p.participant_id}`}
                          className="flex items-center justify-between text-[#57534E]"
                        >
                          <span>
                            {p.participant_name} (food ₹{p.subtotal} + fees ₹{p.share_of_fees})
                          </span>
                          <strong className="text-[#111111]">₹{p.total_share}</strong>
                        </div>
                      ))}
                  </div>
                </div>

                {/* Combined Totals */}
                <div className="border-t border-[#F3ECE4] pt-3 space-y-1.5 text-xs text-[#6B6560]">
                  <div className="flex justify-between">
                    <span>Food subtotal</span>
                    <span className="font-semibold text-[#252525]">₹{group.subtotal}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery fee</span>
                    <span className="font-semibold text-[#252525]">
                      {group.delivery_fee === 0 ? 'FREE' : `₹${group.delivery_fee}`}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>GST (5%)</span>
                    <span className="font-semibold text-[#252525]">₹{group.taxes}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#F3ECE4] text-base font-display font-bold text-[#111111]">
                    <span>Group Total</span>
                    <span>₹{group.total}</span>
                  </div>
                </div>

                {/* Host Checkout Form OR Friend Status Note */}
                {group.status !== 'PLACED' && group.status !== 'CANCELLED' && (
                  isHost ? (
                    <form onSubmit={handleHostCheckout} className="space-y-3 pt-2 border-t border-[#F3ECE4]">
                      <div>
                        <label
                          htmlFor="group-delivery-address"
                          className="block text-xs font-semibold text-[#252525] mb-1"
                        >
                          Delivery address
                        </label>
                        <input
                          id="group-delivery-address"
                          type="text"
                          required
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          className="w-full rounded-xl border border-[#E9E2DA] px-3 py-2 text-xs text-[#252525] focus:outline-none focus:border-[#F36B43]"
                        />
                      </div>

                      {group.requires_high_value_confirmation && (
                        <label className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={highValueConfirmed}
                            onChange={(e) => setHighValueConfirmed(e.target.checked)}
                            className="mt-0.5 accent-[#F36B43]"
                          />
                          <span>
                            <strong className="inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> High-value
                              guardrail:
                            </strong>{' '}
                            This group order is over ₹{HIGH_VALUE_THRESHOLD_INR}. I confirm placing
                            it for ₹{group.total}.
                          </span>
                        </label>
                      )}

                      {checkoutError && (
                        <p className="text-xs text-red-600 font-medium">{checkoutError}</p>
                      )}

                      <button
                        type="submit"
                        disabled={checkoutBusy}
                        className="w-full rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-50 text-white font-semibold py-3 text-sm shadow-sm shadow-[#F36B43]/25 transition-colors inline-flex items-center justify-center gap-2"
                      >
                        <Sparkles className="w-4 h-4" />
                        {checkoutBusy
                          ? 'Placing group order...'
                          : `Place Group Order · ₹${group.total}`}
                      </button>
                    </form>
                  ) : (
                    <div className="rounded-xl bg-[#FFF8F1] border border-[#EFE2D5] px-3.5 py-2.5 text-xs text-[#6B6560]">
                      Waiting for <strong className="text-[#252525]">{group.host_name}</strong> to
                      review and place the combined order. Your bag updates live automatically!
                    </div>
                  )
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
