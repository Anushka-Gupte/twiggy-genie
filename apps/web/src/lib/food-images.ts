/**
 * Curated local food photography mapping for Twiggy Genie.
 * The dataset (restaurants.json / dishes.json) does not include image URLs,
 * so every cuisine, restaurant, and dish deterministically maps to verified
 * high-resolution local imagery under /public/food/.
 */

const CUISINE_IMAGE_MAP: Record<string, string[]> = {
  Biryani: ['/food/biryani.jpg', '/food/indian-thali.jpg', '/food/thali-bowls.jpg'],
  'South Indian': ['/food/dosa.jpg', '/food/south-indian.jpg', '/food/indian-thali.jpg'],
  'North Indian': ['/food/north-indian.jpg', '/food/paneer-tikka.jpg', '/food/curry-bowls.jpg', '/food/indian-thali.jpg'],
  Chinese: ['/food/chinese.jpg', '/food/noodles.jpg'],
  'Street Food': ['/food/street-food.jpg', '/food/dosa.jpg', '/food/paneer-tikka.jpg'],
  Healthy: ['/food/healthy.jpg', '/food/south-indian.jpg', '/food/thali-bowls.jpg'],
  Seafood: ['/food/seafood.jpg', '/food/curry-bowls.jpg', '/food/biryani.jpg'],
  Desserts: ['/food/gulab-jamun.jpg', '/food/desserts.jpg'],
};

const DISH_KEYWORD_IMAGES: ReadonlyArray<{ pattern: RegExp; image: string }> = [
  { pattern: /\b(dosa|uttapam|appam|pesarattu)\b/i, image: '/food/dosa.jpg' },
  { pattern: /\b(idli|vada|pongal|upma|sambar)\b/i, image: '/food/south-indian.jpg' },
  { pattern: /\b(biryani|pulao|khichdi|fried rice)\b/i, image: '/food/biryani.jpg' },
  { pattern: /\b(tikka|tandoori|kebab|grill|skewers)\b/i, image: '/food/paneer-tikka.jpg' },
  { pattern: /\b(paneer|makhani|butter|korma|kadai|masala|dal)\b/i, image: '/food/north-indian.jpg' },
  { pattern: /\b(noodle|hakka|chowmein|ramen|lo mein|schezwan)\b/i, image: '/food/chinese.jpg' },
  { pattern: /\b(manchurian|dimsum|momo|spring roll|chilli|wonton)\b/i, image: '/food/noodles.jpg' },
  { pattern: /\b(samosa|chaat|bhel|pani puri|sev|pav|vada pav|kachori|pakora)\b/i, image: '/food/street-food.jpg' },
  { pattern: /\b(salad|quinoa|bowl|avocado|sprout|millet|wrap|smoothie|soup|oats)\b/i, image: '/food/healthy.jpg' },
  { pattern: /\b(prawn|fish|crab|squid|coastal|malabar|goan|seafood)\b/i, image: '/food/seafood.jpg' },
  { pattern: /\b(gulab|jamun|rasmalai|jalebi|halwa|kheer|ladoo|barfi|payasam|kulfi)\b/i, image: '/food/gulab-jamun.jpg' },
  { pattern: /\b(cake|brownie|ice cream|tiramisu|pastry|waffle|mousse|dessert|chocolate)\b/i, image: '/food/desserts.jpg' },
  { pattern: /\b(thali|combo|meal|platter)\b/i, image: '/food/indian-thali.jpg' },
];

function stableHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getCuisineImage(cuisine: string): string {
  return CUISINE_IMAGE_MAP[cuisine]?.[0] ?? '/food/indian-thali.jpg';
}

export function getRestaurantImage(restaurantId: string, cuisine: string): string {
  const pool = CUISINE_IMAGE_MAP[cuisine] ?? ['/food/indian-thali.jpg', '/food/north-indian.jpg'];
  return pool[stableHash(restaurantId) % pool.length] ?? '/food/indian-thali.jpg';
}

export function getDishImage(dishId: string, dishName: string, cuisine?: string): string {
  for (const rule of DISH_KEYWORD_IMAGES) {
    if (rule.pattern.test(dishName)) {
      return rule.image;
    }
  }
  const pool = (cuisine && CUISINE_IMAGE_MAP[cuisine]) || [
    '/food/north-indian.jpg',
    '/food/curry-bowls.jpg',
    '/food/thali-bowls.jpg',
    '/food/indian-thali.jpg',
  ];
  return pool[stableHash(dishId) % pool.length] ?? '/food/north-indian.jpg';
}
