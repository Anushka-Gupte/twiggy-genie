import type { VegType } from '@twiggy/shared';

/**
 * Frontend / data-transformation layer for grouping dish variants per restaurant
 * WITHOUT modifying the underlying dataset (`data/twiggy_genie_v1/dishes.json`).
 *
 * Rules enforced:
 * 1. Only recognized size/tier descriptors (Regular, Special, Large, Combo, Mini, Half, Full,
 *    Small, Medium, Family Pack, Deluxe, Classic, Jumbo) are extracted as variant labels.
 *    Culinary qualifiers like "(Coastal)" in "Veg Thali (Coastal)" remain part of the base name.
 * 2. Unrelated dishes (e.g., "Masala Dosa" vs "Mysore Masala Dosa") are never grouped together.
 * 3. Variants are NEVER merged across different restaurants (`groupKey = restaurant_id::slug`).
 * 4. Every original `dish_id` and `restaurant_id` is strictly preserved on each variant.
 * 5. Records within the same restaurant that share the exact same name & variant label (with
 *    no clear variant distinction) are flagged with `isPossibleDuplicate: true` instead of
 *    inventing a synthetic variant label.
 */

export interface GroupableDishInput {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine?: string;
  restaurant_is_open?: boolean;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens?: string[];
  price: number;
  prep_minutes?: number;
  estimated_delivery_minutes: number;
  rating: number;
  safe_for_user?: boolean;
  safety_notes?: string[];
  group_id?: string;
  variant_group_id?: string;
}

export interface ParsedDishVariant {
  baseName: string;
  variantLabel: string;
  isExplicitVariant: boolean;
}

export interface DishVariantItem extends GroupableDishInput {
  baseName: string;
  variantLabel: string;
  isExplicitVariant: boolean;
  isPossibleDuplicate: boolean;
  duplicateNote: string | null;
}

export interface DishGroup {
  groupKey: string;
  slug: string;
  baseName: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine?: string;
  restaurant_is_open?: boolean;
  representativeDishId: string;
  startingPrice: number;
  maxPrice: number;
  optionCount: number;
  topRating: number;
  minEta: number;
  minSpice: number;
  maxSpice: number;
  vegTypes: VegType[];
  anyJainFriendly: boolean;
  shortDescription: string;
  possibleDuplicateCount: number;
  hiddenDuplicates: DishVariantItem[];
  variants: DishVariantItem[];
}

const VARIANT_LABEL_PATTERN =
  /\s*(?:\((Regular|Special|Large|Combo|Mini|Half|Full|Small|Medium|Family Pack|Deluxe|Classic|Jumbo)\)|\b(Regular|Special|Large|Combo|Mini|Half|Full|Family Pack|Deluxe|Jumbo))$/i;

const VARIANT_SORT_ORDER: Record<string, number> = {
  standard: 0,
  regular: 1,
  classic: 2,
  mini: 3,
  small: 4,
  half: 5,
  medium: 6,
  special: 7,
  deluxe: 8,
  large: 9,
  full: 10,
  combo: 11,
  jumbo: 12,
  'family pack': 13,
};

function toTitleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .map((word) => (word ? word[0]!.toUpperCase() + word.slice(1).toLowerCase() : ''))
    .join(' ');
}

export function slugifyDishBaseName(baseName: string): string {
  return baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Extracts normalized base dish name and variant label from a dish name.
 * Leaves culinary qualifiers like "(Coastal)" in "Veg Thali (Coastal)" intact.
 */
export function parseDishVariant(rawName: string): ParsedDishVariant {
  const trimmed = rawName.trim();
  const match = trimmed.match(VARIANT_LABEL_PATTERN);
  if (!match) {
    return {
      baseName: trimmed,
      variantLabel: 'Standard',
      isExplicitVariant: false,
    };
  }
  const captured = match[1] || match[2] || 'Standard';
  const baseName = trimmed.slice(0, match.index).trim();
  if (!baseName) {
    return {
      baseName: trimmed,
      variantLabel: 'Standard',
      isExplicitVariant: false,
    };
  }
  return {
    baseName,
    variantLabel: toTitleCase(captured),
    isExplicitVariant: true,
  };
}

export function getDishDetailsHref(restaurantId: string, dishNameOrBase: string): string {
  const { baseName } = parseDishVariant(dishNameOrBase);
  const slug = slugifyDishBaseName(baseName);
  return `/restaurants/${encodeURIComponent(restaurantId)}/dishes/${encodeURIComponent(slug)}`;
}

function buildShortDescription(
  baseName: string,
  cuisine: string | undefined,
  variants: DishVariantItem[],
): string {
  const distinctLabels = Array.from(new Set(variants.map((v) => v.variantLabel)));
  const lead = cuisine ? `${cuisine} specialty` : `Freshly prepared ${baseName}`;
  const sizeSummary =
    distinctLabels.length > 1
      ? `Sizes: ${distinctLabels.slice(0, 3).join(', ')}${distinctLabels.length > 3 ? ' & more' : ''}`
      : `${distinctLabels[0] ?? 'Standard'} portion`;

  return `${lead} · ${sizeSummary}`;
}

/**
 * Groups dishes per restaurant by explicit `group_id`/`variant_group_id` or normalized base name.
 * Never merges across restaurants; preserves all original dish IDs; flags same-name duplicates.
 */
export function groupDishesByVariant(dishes: readonly GroupableDishInput[]): DishGroup[] {
  const buckets = new Map<
    string,
    {
      slug: string;
      baseName: string;
      restaurant_id: string;
      restaurant_name: string;
      restaurant_cuisine?: string;
      restaurant_is_open?: boolean;
      rawVariants: Array<{ input: GroupableDishInput; parsed: ParsedDishVariant }>;
    }
  >();

  for (const dish of dishes) {
    const parsed = parseDishVariant(dish.name);
    const slug = slugifyDishBaseName(parsed.baseName);
    const explicitGroup = dish.variant_group_id || dish.group_id;
    const groupKey = explicitGroup
      ? `${dish.restaurant_id}::${explicitGroup}`
      : `${dish.restaurant_id}::${slug}`;

    const existing = buckets.get(groupKey);
    if (existing) {
      existing.rawVariants.push({ input: dish, parsed });
    } else {
      buckets.set(groupKey, {
        slug,
        baseName: parsed.baseName,
        restaurant_id: dish.restaurant_id,
        restaurant_name: dish.restaurant_name,
        restaurant_cuisine: dish.restaurant_cuisine,
        restaurant_is_open: dish.restaurant_is_open,
        rawVariants: [{ input: dish, parsed }],
      });
    }
  }

  const groups: DishGroup[] = [];

  for (const [groupKey, bucket] of buckets.entries()) {
    // Detect records sharing the exact same normalized name & variant label, keep one canonical
    // option for frontend display (preferring safe -> highest rating -> lowest price -> lowest ID),
    // and store extra same-name records in `hiddenDuplicates` without modifying the raw dataset.
    const byVariantKey = new Map<string, Array<{ input: GroupableDishInput; parsed: ParsedDishVariant }>>();
    for (const rv of bucket.rawVariants) {
      const key = `${rv.input.name.trim().toLowerCase()}::${rv.parsed.variantLabel.toLowerCase()}`;
      const list = byVariantKey.get(key) ?? [];
      list.push(rv);
      byVariantKey.set(key, list);
    }

    const variants: DishVariantItem[] = [];
    const hiddenDuplicates: DishVariantItem[] = [];

    for (const entries of byVariantKey.values()) {
      const sorted = [...entries].sort((a, b) => {
        const safeA = a.input.safe_for_user !== false ? 0 : 1;
        const safeB = b.input.safe_for_user !== false ? 0 : 1;
        if (safeA !== safeB) return safeA - safeB;
        if (b.input.rating !== a.input.rating) return b.input.rating - a.input.rating;
        if (a.input.price !== b.input.price) return a.input.price - b.input.price;
        return a.input.id.localeCompare(b.input.id);
      });

      const primary = sorted[0]!;
      const hasDupes = sorted.length > 1;
      variants.push({
        ...primary.input,
        baseName: primary.parsed.baseName,
        variantLabel: primary.parsed.variantLabel,
        isExplicitVariant: primary.parsed.isExplicitVariant,
        isPossibleDuplicate: false,
        duplicateNote: null,
      });

      if (hasDupes) {
        for (const extra of sorted.slice(1)) {
          hiddenDuplicates.push({
            ...extra.input,
            baseName: extra.parsed.baseName,
            variantLabel: extra.parsed.variantLabel,
            isExplicitVariant: extra.parsed.isExplicitVariant,
            isPossibleDuplicate: true,
            duplicateNote: `Duplicate of "${primary.input.name}" (${primary.input.id})`,
          });
        }
      }
    }

    variants.sort((a, b) => {
      const orderA = VARIANT_SORT_ORDER[a.variantLabel.toLowerCase()] ?? 50;
      const orderB = VARIANT_SORT_ORDER[b.variantLabel.toLowerCase()] ?? 50;
      if (orderA !== orderB) return orderA - orderB;
      if (a.price !== b.price) return a.price - b.price;
      return a.id.localeCompare(b.id);
    });

    const prices = variants.map((v) => v.price);
    const startingPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const topRating = Math.max(...variants.map((v) => v.rating));
    const minEta = Math.min(...variants.map((v) => v.estimated_delivery_minutes));
    const minSpice = Math.min(...variants.map((v) => v.spice_level));
    const maxSpice = Math.max(...variants.map((v) => v.spice_level));
    const vegTypes = Array.from(new Set(variants.map((v) => v.veg_type)));
    const anyJainFriendly = variants.some((v) => v.jain_friendly);
    const possibleDuplicateCount = hiddenDuplicates.length;
    const cheapestSafe =
      variants.find((v) => v.safe_for_user !== false && v.price === startingPrice) ?? variants[0]!;

    groups.push({
      groupKey,
      slug: bucket.slug,
      baseName: bucket.baseName,
      restaurant_id: bucket.restaurant_id,
      restaurant_name: bucket.restaurant_name,
      restaurant_cuisine: bucket.restaurant_cuisine,
      restaurant_is_open: bucket.restaurant_is_open,
      representativeDishId: cheapestSafe.id,
      startingPrice,
      maxPrice,
      optionCount: variants.length,
      topRating,
      minEta,
      minSpice,
      maxSpice,
      vegTypes,
      anyJainFriendly,
      shortDescription: buildShortDescription(
        bucket.baseName,
        bucket.restaurant_cuisine,
        variants,
      ),
      possibleDuplicateCount,
      hiddenDuplicates,
      variants,
    });
  }

  return groups;
}

/**
 * Matches a group against a search query across either its base name OR any variant name/label.
 */
export function dishGroupMatchesQuery(group: DishGroup, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (group.baseName.toLowerCase().includes(q)) return true;
  return group.variants.some(
    (v) => v.name.toLowerCase().includes(q) || v.variantLabel.toLowerCase().includes(q),
  );
}
