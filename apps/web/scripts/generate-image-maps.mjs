/* global console */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const DATA_DIR = path.join(ROOT, 'data', 'twiggy_genie_v1');
const SOURCE_IMAGES_DIR = path.join(ROOT, 'data', 'images');
const PUBLIC_FOOD_DIR = path.join(ROOT, 'apps', 'web', 'public', 'food');
const PUBLIC_DISHES_DIR = path.join(PUBLIC_FOOD_DIR, 'dishes');
const OUT_FILE = path.join(ROOT, 'apps', 'web', 'src', 'lib', 'image-maps.generated.json');

const restaurants = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, 'restaurants.json'), 'utf8'),
);
const dishes = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dishes.json'), 'utf8'));

/**
 * Exact 1-to-1 mapping from every unique base dish name in dishes.json to the
 * user's uploaded source file inside `data/images/` (45 unique files; Egg Biryani
 * intentionally shares `egg fried rice.jpg` per user specification).
 */
const BASE_DISH_SOURCE_FILES = {
  // Chinese (listed before Egg Biryani so shared `egg fried rice.jpg` is named `egg-fried-rice.jpg`)
  'Veg Hakka Noodles': 'veg hakka noodles.jpeg',
  'Veg Manchurian': 'veg manchurian.jpg',
  'Chilli Paneer': 'chilli paneer.webp',
  'Schezwan Fried Rice': 'schezwan fried rice.jpg',
  'Egg Fried Rice': 'egg fried rice.jpg',
  'Kung Pao Chicken': 'kung pao chicken.jpg',
  // Biryani
  'Hyderabadi Chicken Biryani': 'hyderabadi chicken biryani.jpg',
  'Mutton Biryani': 'mutton biryani.jpg',
  'Egg Biryani': 'egg fried rice.jpg',
  'Paneer Biryani': 'paneer biryani.jpg',
  'Veg Dum Biryani': 'veg dum biryani.jpg',
  // Desserts
  'Gulab Jamun': 'gulab jamun.webp',
  Rasmalai: 'rasmalai.jpg',
  'Chocolate Brownie': 'chocolate brownie.webp',
  'Fruit Custard': 'fruit custard.jpg',
  'Peanut Chikki': 'peanut chikki.jpg',
  // Healthy
  'Quinoa Salad': 'quinoa salad.jpg',
  'Grilled Chicken Bowl': 'grilled chicken bowl.avif',
  'Paneer Tikka Salad': 'paneer tikka salad.webp',
  'Millet Khichdi': 'millet khichdi.avif',
  'Sprouts Chaat': 'sprouts chaaat.jpg',
  // North Indian
  'Butter Chicken': 'butter chicken.jpg',
  'Paneer Butter Masala': 'paneer butter masala.jpg',
  'Kadai Paneer': 'kadai paneer.jpg',
  'Dal Makhani': 'dal makhani.jpg',
  'Chole Bhature': 'chole bhature.avif',
  'Aloo Paratha': 'aloo paratha.jpg',
  'Rogan Josh': 'rogan josh.jpg',
  'Jeera Rice': 'jeera rice.jpg',
  // Seafood
  'Prawn Curry': 'prawn curry.jpg',
  'Fish Fry': 'fish fry.jpg',
  'Crab Masala': 'crab masala.jpg',
  'Veg Thali (Coastal)': 'veg thali.jpg',
  // South Indian
  'Masala Dosa': 'masala dosa.avif',
  'Mysore Masala Dosa': 'mysore masala dosa.jpg',
  'Idli Sambar': 'idli sambar.jpg',
  'Medu Vada': 'medu wada.jpg',
  'Rava Upma': 'rava upma.webp',
  'Lemon Rice': 'lemon rice.webp',
  'Chettinad Chicken': 'chettinad chicken new.jpg',
  // Street Food
  'Pani Puri': 'pani puri_new.jpg',
  'Pav Bhaji': 'Pav-bhaji.jpg',
  'Vada Pav': 'Vada-Pav.webp',
  'Bhel Puri': 'bhel puri.jpg',
  Dabeli: 'dabeli_new.avif',
  'Chicken Kathi Roll': 'chicken kathi roll.jpg',
};

function slugify(input) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// 1. Clean `apps/web/public/food` completely so ONLY the user's uploaded `data/images` files exist
fs.rmSync(PUBLIC_FOOD_DIR, { recursive: true, force: true });
fs.mkdirSync(PUBLIC_DISHES_DIR, { recursive: true });

const copiedSourceToWebPath = new Map();
const BASE_DISH_IMAGE_MAP = {};

for (const [baseName, srcFilename] of Object.entries(BASE_DISH_SOURCE_FILES)) {
  const srcAbs = path.join(SOURCE_IMAGES_DIR, srcFilename);
  if (!fs.existsSync(srcAbs)) {
    throw new Error(`Missing source image in data/images: "${srcFilename}" for "${baseName}"`);
  }
  const size = fs.statSync(srcAbs).size;
  if (size < 3_000) {
    throw new Error(`Source image unexpectedly small (${size} bytes): ${srcFilename}`);
  }

  let webPath = copiedSourceToWebPath.get(srcFilename);
  if (!webPath) {
    const ext = path.extname(srcFilename).toLowerCase();
    const outSlug = slugify(baseName);
    const outFilename = `${outSlug}${ext}`;
    fs.copyFileSync(srcAbs, path.join(PUBLIC_DISHES_DIR, outFilename));
    webPath = `/food/dishes/${outFilename}`;
    copiedSourceToWebPath.set(srcFilename, webPath);
  }
  BASE_DISH_IMAGE_MAP[baseName] = webPath;
}

// 2. Cuisine category & restaurant pools strictly derived from the uploaded `data/images` set
const CUISINE_RESTAURANT_POOLS = {
  Biryani: [
    BASE_DISH_IMAGE_MAP['Hyderabadi Chicken Biryani'],
    BASE_DISH_IMAGE_MAP['Mutton Biryani'],
    BASE_DISH_IMAGE_MAP['Paneer Biryani'],
    BASE_DISH_IMAGE_MAP['Veg Dum Biryani'],
    BASE_DISH_IMAGE_MAP['Egg Biryani'],
  ],
  'South Indian': [
    BASE_DISH_IMAGE_MAP['Masala Dosa'],
    BASE_DISH_IMAGE_MAP['Mysore Masala Dosa'],
    BASE_DISH_IMAGE_MAP['Idli Sambar'],
    BASE_DISH_IMAGE_MAP['Medu Vada'],
    BASE_DISH_IMAGE_MAP['Rava Upma'],
    BASE_DISH_IMAGE_MAP['Lemon Rice'],
    BASE_DISH_IMAGE_MAP['Chettinad Chicken'],
  ],
  'North Indian': [
    BASE_DISH_IMAGE_MAP['Paneer Butter Masala'],
    BASE_DISH_IMAGE_MAP['Butter Chicken'],
    BASE_DISH_IMAGE_MAP['Dal Makhani'],
    BASE_DISH_IMAGE_MAP['Chole Bhature'],
    BASE_DISH_IMAGE_MAP['Kadai Paneer'],
    BASE_DISH_IMAGE_MAP['Aloo Paratha'],
    BASE_DISH_IMAGE_MAP['Rogan Josh'],
    BASE_DISH_IMAGE_MAP['Jeera Rice'],
  ],
  Chinese: [
    BASE_DISH_IMAGE_MAP['Veg Hakka Noodles'],
    BASE_DISH_IMAGE_MAP['Veg Manchurian'],
    BASE_DISH_IMAGE_MAP['Chilli Paneer'],
    BASE_DISH_IMAGE_MAP['Schezwan Fried Rice'],
    BASE_DISH_IMAGE_MAP['Egg Fried Rice'],
    BASE_DISH_IMAGE_MAP['Kung Pao Chicken'],
  ],
  'Street Food': [
    BASE_DISH_IMAGE_MAP['Pav Bhaji'],
    BASE_DISH_IMAGE_MAP['Pani Puri'],
    BASE_DISH_IMAGE_MAP['Vada Pav'],
    BASE_DISH_IMAGE_MAP['Bhel Puri'],
    BASE_DISH_IMAGE_MAP['Dabeli'],
    BASE_DISH_IMAGE_MAP['Chicken Kathi Roll'],
  ],
  Healthy: [
    BASE_DISH_IMAGE_MAP['Quinoa Salad'],
    BASE_DISH_IMAGE_MAP['Grilled Chicken Bowl'],
    BASE_DISH_IMAGE_MAP['Paneer Tikka Salad'],
    BASE_DISH_IMAGE_MAP['Millet Khichdi'],
    BASE_DISH_IMAGE_MAP['Sprouts Chaat'],
  ],
  Seafood: [
    BASE_DISH_IMAGE_MAP['Prawn Curry'],
    BASE_DISH_IMAGE_MAP['Fish Fry'],
    BASE_DISH_IMAGE_MAP['Crab Masala'],
    BASE_DISH_IMAGE_MAP['Veg Thali (Coastal)'],
  ],
  Desserts: [
    BASE_DISH_IMAGE_MAP['Gulab Jamun'],
    BASE_DISH_IMAGE_MAP['Rasmalai'],
    BASE_DISH_IMAGE_MAP['Chocolate Brownie'],
    BASE_DISH_IMAGE_MAP['Fruit Custard'],
    BASE_DISH_IMAGE_MAP['Peanut Chikki'],
  ],
};

const CUISINE_CATEGORY_IMAGE = {
  Biryani: BASE_DISH_IMAGE_MAP['Hyderabadi Chicken Biryani'],
  'South Indian': BASE_DISH_IMAGE_MAP['Masala Dosa'],
  'North Indian': BASE_DISH_IMAGE_MAP['Paneer Butter Masala'],
  Chinese: BASE_DISH_IMAGE_MAP['Veg Hakka Noodles'],
  'Street Food': BASE_DISH_IMAGE_MAP['Pav Bhaji'],
  Healthy: BASE_DISH_IMAGE_MAP['Quinoa Salad'],
  Seafood: BASE_DISH_IMAGE_MAP['Prawn Curry'],
  Desserts: BASE_DISH_IMAGE_MAP['Gulab Jamun'],
};

// 3. Deterministic restaurant ID -> image map (round-robin per city+cuisine, staggered across cities)
const CITY_OFFSETS = {
  Bengaluru: 0,
  Mumbai: 1,
  Delhi: 2,
  Hyderabad: 3,
  Pune: 4,
  Chennai: 5,
};

const cityCuisineCounters = new Map();
const restaurantMap = {};

for (const r of [...restaurants].sort((a, b) => a.id.localeCompare(b.id))) {
  const pool = CUISINE_RESTAURANT_POOLS[r.cuisine];
  if (!pool || pool.length === 0) {
    throw new Error(`No restaurant image pool for cuisine: ${r.cuisine}`);
  }
  const key = `${r.city}::${r.cuisine}`;
  const idxInGroup = cityCuisineCounters.get(key) ?? 0;
  cityCuisineCounters.set(key, idxInGroup + 1);
  const cityOffset = CITY_OFFSETS[r.city] ?? 0;
  restaurantMap[r.id] = pool[(idxInGroup + cityOffset) % pool.length];
}

// 4. Deterministic dish ID -> image map (every variant in a dish group gets the exact same uploaded image)
function extractBaseDishName(name) {
  return name.replace(/\s*\((Regular|Large|Combo|Special)\)$/i, '').trim();
}

const dishMap = {};
for (const d of [...dishes].sort((a, b) => a.id.localeCompare(b.id))) {
  const base = extractBaseDishName(d.name);
  const img = BASE_DISH_IMAGE_MAP[base];
  if (!img) {
    throw new Error(`Unmapped dish base name "${base}" for ${d.id} (${d.name})`);
  }
  dishMap[d.id] = img;
}

const payload = {
  version: 3,
  source: 'data/images',
  uniqueAssetCount: copiedSourceToWebPath.size,
  restaurantCount: Object.keys(restaurantMap).length,
  dishCount: Object.keys(dishMap).length,
  cuisineImages: CUISINE_CATEGORY_IMAGE,
  baseDishImages: BASE_DISH_IMAGE_MAP,
  restaurants: restaurantMap,
  dishes: dishMap,
};

fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log(
  `Synced ${payload.uniqueAssetCount} unique files from data/images -> apps/web/public/food/dishes/ and generated ${OUT_FILE} (${payload.restaurantCount} restaurants, ${payload.dishCount} dishes).`,
);
