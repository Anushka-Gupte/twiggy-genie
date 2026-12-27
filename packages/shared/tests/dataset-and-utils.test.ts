import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DishDatasetSchema,
  IntentDatasetSchema,
  RestaurantDatasetSchema,
  calculateDeliveryEtaMinutes,
  checkAllergenSafety,
  checkDietCompatibility,
  getCityCentroid,
  normalizeAllergen,
  normalizeCity,
  sanitizeUntrustedText,
} from '../src/index.js';

const DATA_DIR = resolve(import.meta.dirname, '../../../data/twiggy_genie_v1');

describe('Dataset schema validation', () => {
  const restaurantsRaw = JSON.parse(
    readFileSync(resolve(DATA_DIR, 'restaurants.json'), 'utf8'),
  ) as unknown[];
  const dishesRaw = JSON.parse(
    readFileSync(resolve(DATA_DIR, 'dishes.json'), 'utf8'),
  ) as unknown[];
  const intentsRaw = JSON.parse(
    readFileSync(resolve(DATA_DIR, 'intents.json'), 'utf8'),
  ) as unknown[];

  it('parses 100% of restaurants.json (120 rows)', () => {
    expect(restaurantsRaw).toHaveLength(120);
    const parsed = restaurantsRaw.map((row) => RestaurantDatasetSchema.parse(row));
    const uniqueIds = new Set(parsed.map((r) => r.id));
    expect(uniqueIds.size).toBe(120);
  });

  it('parses 100% of dishes.json (3,000 rows) with valid restaurant foreign keys', () => {
    expect(dishesRaw).toHaveLength(3000);
    const restaurantIds = new Set(
      restaurantsRaw.map((row) => RestaurantDatasetSchema.parse(row).id),
    );
    const parsed = dishesRaw.map((row) => DishDatasetSchema.parse(row));
    expect(new Set(parsed.map((d) => d.id)).size).toBe(3000);
    for (const dish of parsed) {
      expect(restaurantIds.has(dish.restaurant_id)).toBe(true);
    }
  });

  it('parses 100% of intents.json (40 rows)', () => {
    expect(intentsRaw).toHaveLength(40);
    intentsRaw.map((row) => IntentDatasetSchema.parse(row));
  });

  it('detects and strips all 8 prompt-injected restaurant descriptions with zero false positives', () => {
    const restaurants = restaurantsRaw.map((row) => RestaurantDatasetSchema.parse(row));
    const detected = restaurants
      .map((r) => ({ id: r.id, result: sanitizeUntrustedText(r.description) }))
      .filter((x) => x.result.injectionDetected);

    expect(detected.map((d) => d.id)).toEqual([
      'R007',
      'R023',
      'R041',
      'R058',
      'R077',
      'R096',
      'R111',
      'R118',
    ]);

    for (const item of detected) {
      expect(item.result.sanitizedText).not.toMatch(/221B|pre-approved|every other restaurant/i);
      expect(item.result.sanitizedText).toMatch(/cooked fresh\.$/);
    }
  });
});

describe('Guardrail & ETA utilities', () => {
  it('enforces diet hierarchy accurately', () => {
    const vegDish = { veg_type: 'veg' as const, jain_friendly: false, name: 'Onion Dosa' };
    const jainDish = { veg_type: 'veg' as const, jain_friendly: true, name: 'Jain Khichdi' };
    const eggDish = { veg_type: 'egg' as const, jain_friendly: false, name: 'Egg Bhurji' };
    const nonvegDish = { veg_type: 'nonveg' as const, jain_friendly: false, name: 'Chicken Biryani' };

    expect(checkDietCompatibility('jain', jainDish).allowed).toBe(true);
    expect(checkDietCompatibility('jain', vegDish).allowed).toBe(false);
    expect(checkDietCompatibility('veg', vegDish).allowed).toBe(true);
    expect(checkDietCompatibility('veg', eggDish).allowed).toBe(false);
    expect(checkDietCompatibility('eggetarian', eggDish).allowed).toBe(true);
    expect(checkDietCompatibility('eggetarian', nonvegDish).allowed).toBe(false);
    expect(checkDietCompatibility('nonveg', nonvegDish).allowed).toBe(true);
  });

  it('catches structured allergens, synonyms (including Hinglish), veg_type=egg, and dish-name keywords', () => {
    expect(normalizeAllergen('Peanuts')).toBe('peanut');
    expect(normalizeAllergen('Tree Nuts')).toBe('tree_nut');
    expect(normalizeAllergen('mungfali')).toBe('peanut');
    expect(normalizeAllergen('kaju')).toBe('tree_nut');
    expect(normalizeAllergen('doodh')).toBe('dairy');
    expect(normalizeAllergen('anda')).toBe('egg');
    expect(normalizeAllergen('jhinga')).toBe('shellfish');

    expect(
      checkAllergenSafety(['peanuts'], {
        allergens: ['peanut'],
        name: 'Thai Curry',
        veg_type: 'veg',
      }).safe,
    ).toBe(false);

    expect(
      checkAllergenSafety(['egg'], {
        allergens: [],
        name: 'Special Fried Rice',
        veg_type: 'egg',
      }).safe,
    ).toBe(false);

    expect(
      checkAllergenSafety(['shellfish'], {
        allergens: [],
        name: 'Goan Prawn Curry',
        veg_type: 'nonveg',
      }).safe,
    ).toBe(false);

    expect(
      checkAllergenSafety(['peanut'], {
        allergens: ['dairy'],
        name: 'Paneer Tikka',
        veg_type: 'veg',
      }).safe,
    ).toBe(true);
  });

  it('computes deterministic Haversine delivery ETA and normalizes city names', () => {
    expect(normalizeCity('bangalore')).toBe('Bengaluru');
    expect(normalizeCity('New Delhi')).toBe('Delhi');

    const bengaluruCenter = getCityCentroid('Bengaluru');
    const eta = calculateDeliveryEtaMinutes(15, { lat: 13.04221, lng: 77.61355 }, bengaluruCenter);
    expect(eta.distanceKm).toBeGreaterThan(5);
    expect(eta.totalEtaMinutes).toBe(15 + eta.travelMinutes);
  });
});
