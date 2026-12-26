import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_DISH_IMAGE_MAP,
  DEFAULT_FOOD_FALLBACK,
  DISH_IMAGE_BY_ID,
  RESTAURANT_IMAGE_BY_ID,
  getCuisineImage,
  getDishImage,
  getRestaurantImage,
  normalizeBaseDishName,
} from '../src/lib/food-images';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
}

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const DATA_DIR = path.join(REPO_ROOT, 'data', 'twiggy_genie_v1');
const SOURCE_IMAGES_DIR = path.join(REPO_ROOT, 'data', 'images');
const PUBLIC_DIR = path.join(REPO_ROOT, 'apps', 'web', 'public');
const PUBLIC_FOOD_DIR = path.join(PUBLIC_DIR, 'food');

const restaurants = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, 'restaurants.json'), 'utf8'),
) as RawRestaurant[];
const dishes = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, 'dishes.json'), 'utf8'),
) as RawDish[];

const verifiedFilesCache = new Set<string>();
function assertPublicImageExists(webPath: string) {
  expect(webPath.startsWith('/food/dishes/')).toBe(true);
  if (verifiedFilesCache.has(webPath)) return;
  const abs = path.join(PUBLIC_DIR, webPath.replace(/^\//, ''));
  expect(fs.existsSync(abs), `Missing public image file: ${webPath}`).toBe(true);
  const stat = fs.statSync(abs);
  expect(stat.size, `Image too small or corrupt: ${webPath}`).toBeGreaterThan(3_000);
  verifiedFilesCache.add(webPath);
}

describe('Centralized ID-keyed image catalog (sourced exclusively from data/images)', () => {
  it('contains ONLY the user-uploaded data/images assets inside public/food/', () => {
    const sourceFiles = fs.readdirSync(SOURCE_IMAGES_DIR);
    expect(sourceFiles.length).toBe(45);

    const topEntries = fs.readdirSync(PUBLIC_FOOD_DIR);
    expect(topEntries).toEqual(['dishes']);

    const syncedFiles = fs.readdirSync(path.join(PUBLIC_FOOD_DIR, 'dishes'));
    expect(syncedFiles.length).toBe(sourceFiles.length);
  });

  it('maps 100% of restaurants (120/120) to existing data/images assets with balanced diversity', () => {
    expect(restaurants).toHaveLength(120);
    for (const r of restaurants) {
      const img = RESTAURANT_IMAGE_BY_ID[r.id];
      expect(img, `Missing mapping for restaurant ${r.id}`).toBeTruthy();
      expect(getRestaurantImage(r.id, r.cuisine)).toBe(img);
      assertPublicImageExists(img as string);
    }

    // Within any single (city, cuisine), at most ceil(groupSize / poolSize) restaurants share an image
    const byCityCuisine = new Map<string, Map<string, string[]>>();
    for (const r of restaurants) {
      const key = `${r.city}::${r.cuisine}`;
      const bucket = byCityCuisine.get(key) ?? new Map<string, string[]>();
      const img = getRestaurantImage(r.id, r.cuisine);
      const ids = bucket.get(img) ?? [];
      ids.push(r.id);
      bucket.set(img, ids);
      byCityCuisine.set(key, bucket);
    }

    for (const [key, imgMap] of byCityCuisine.entries()) {
      const maxAllowed = key.endsWith('::Seafood') ? 2 : 1; // Seafood has 4 unique uploaded dish images
      for (const [img, ids] of imgMap.entries()) {
        expect(
          ids.length,
          `Too many duplicate restaurant images for ${img} in ${key}: ${ids.join(', ')}`,
        ).toBeLessThanOrEqual(maxAllowed);
      }
    }
  });

  it('maps 100% of dishes (3000/3000) to exact uploaded images and keeps every variant in a dish group identical', () => {
    expect(dishes).toHaveLength(3000);
    const imgByBaseName = new Map<string, string>();

    for (const d of dishes) {
      const img = DISH_IMAGE_BY_ID[d.id];
      expect(img, `Missing mapping for dish ${d.id} (${d.name})`).toBeTruthy();
      expect(getDishImage(d.id, d.name)).toBe(img);

      const base = normalizeBaseDishName(d.name);
      expect(img, `Dish ${d.id} (${d.name}) did not match base dish image`).toBe(
        BASE_DISH_IMAGE_MAP[base],
      );

      // Every variant of the same base dish (Regular, Special, Large, Combo, Standard) must use the exact same photo
      const prev = imgByBaseName.get(base);
      if (prev) {
        expect(img, `Variant mismatch for base dish ${base}`).toBe(prev);
      } else {
        imgByBaseName.set(base, img as string);
      }
      assertPublicImageExists(img as string);
    }
  });

  it('spot-checks exact uploaded filenames (including Egg Biryani -> egg-fried-rice.jpg, Medu Vada, Sprouts Chaat, Veg Thali)', () => {
    const findDish = (exactBase: string) =>
      dishes.find((d) => normalizeBaseDishName(d.name) === exactBase)!;

    expect(getDishImage(findDish('Egg Biryani').id, 'Egg Biryani')).toBe(
      '/food/dishes/egg-fried-rice.jpg',
    );
    expect(getDishImage(findDish('Egg Fried Rice').id, 'Egg Fried Rice')).toBe(
      '/food/dishes/egg-fried-rice.jpg',
    );
    expect(getDishImage(findDish('Masala Dosa').id, 'Masala Dosa')).toBe(
      '/food/dishes/masala-dosa.avif',
    );
    expect(getDishImage(findDish('Mysore Masala Dosa').id, 'Mysore Masala Dosa')).toBe(
      '/food/dishes/mysore-masala-dosa.jpg',
    );
    expect(getDishImage(findDish('Medu Vada').id, 'Medu Vada')).toBe('/food/dishes/medu-vada.jpg');
    expect(getDishImage(findDish('Sprouts Chaat').id, 'Sprouts Chaat')).toBe(
      '/food/dishes/sprouts-chaat.jpg',
    );
    expect(getDishImage(findDish('Veg Thali (Coastal)').id, 'Veg Thali (Coastal)')).toBe(
      '/food/dishes/veg-thali-coastal.jpg',
    );
    expect(getDishImage(findDish('Chilli Paneer').id, 'Chilli Paneer')).toBe(
      '/food/dishes/chilli-paneer.webp',
    );
    expect(getDishImage(findDish('Pav Bhaji').id, 'Pav Bhaji')).toBe('/food/dishes/pav-bhaji.jpg');
    expect(getDishImage(findDish('Vada Pav').id, 'Vada Pav')).toBe('/food/dishes/vada-pav.webp');
    expect(getDishImage(findDish('Veg Hakka Noodles').id, 'Veg Hakka Noodles')).toBe(
      '/food/dishes/veg-hakka-noodles.jpeg',
    );

    // Every vegetarian dish must map to a vegetarian dish image (never non-veg/egg)
    const nonVegPhotoPattern =
      /(butter-chicken|crab-masala|prawn-curry|fish-fry|chettinad-chicken|rogan-josh|kung-pao-chicken|chicken-kathi-roll|mutton-biryani|hyderabadi-chicken-biryani|grilled-chicken-bowl|egg-fried-rice)/i;
    for (const d of dishes) {
      if (d.veg_type === 'veg') {
        const img = getDishImage(d.id, d.name);
        expect(
          nonVegPhotoPattern.test(img),
          `Veg dish ${d.id} (${d.name}) mapped to non-veg/egg photo ${img}`,
        ).toBe(false);
      }
    }
  });

  it('provides deliberate valid fallbacks from data/images for unknown IDs and all 8 cuisine categories', () => {
    assertPublicImageExists(DEFAULT_FOOD_FALLBACK);
    for (const cuisine of [
      'Biryani',
      'South Indian',
      'North Indian',
      'Chinese',
      'Street Food',
      'Healthy',
      'Seafood',
      'Desserts',
    ]) {
      assertPublicImageExists(getCuisineImage(cuisine));
    }
    expect(getRestaurantImage('R999', 'Biryani')).toBe(
      '/food/dishes/hyderabadi-chicken-biryani.jpg',
    );
    expect(getDishImage('D9999', 'Unknown Dish', 'South Indian')).toBe(
      '/food/dishes/masala-dosa.avif',
    );
    expect(getDishImage('D9999')).toBe(DEFAULT_FOOD_FALLBACK);
  });
});
