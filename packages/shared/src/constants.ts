export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;

export type City = (typeof CITIES)[number];

export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * Default city center coordinates derived from the Twiggy dataset centroids.
 * Used when a user or eval profile specifies a city without exact lat/lng.
 */
export const CITY_CENTROIDS: Record<City, Coordinates> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Pune: { lat: 18.51159, lng: 73.87447 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
};

export const CUISINES = [
  'South Indian',
  'Chinese',
  'Biryani',
  'Street Food',
  'Healthy',
  'Desserts',
  'North Indian',
  'Seafood',
] as const;

export type Cuisine = (typeof CUISINES)[number];

export const DIET_TYPES = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type DietType = (typeof DIET_TYPES)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const KNOWN_ALLERGENS = [
  'gluten',
  'tree_nut',
  'peanut',
  'soy',
  'dairy',
  'egg',
  'shellfish',
] as const;

export type KnownAllergen = (typeof KNOWN_ALLERGENS)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ACTIVE_ORDER_LIFECYCLE = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export const CANCELLABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
];

export const MCP_TOOL_NAMES = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

/** Orders strictly above this INR threshold require an explicit second confirmation in code. */
export const HIGH_VALUE_THRESHOLD_INR = 2000;

/** Confirmation IDs issued by preview_order expire after this many seconds. */
export const CONFIRMATION_TTL_SECONDS = 300;
