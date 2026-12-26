import fs from 'node:fs';
import path from 'node:path';
import type { VegType } from '@twiggy/shared';
import { describe, expect, it } from 'vitest';
import {
  dishGroupMatchesQuery,
  getDishDetailsHref,
  groupDishesByVariant,
  parseDishVariant,
  slugifyDishBaseName,
  type GroupableDishInput,
} from '../src/lib/dish-grouping';

interface RawRestaurant {
  id: string;
  name: string;
  cuisine: string;
  is_open: boolean;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const DATA_DIR = path.join(REPO_ROOT, 'data', 'twiggy_genie_v1');

const restaurants = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, 'restaurants.json'), 'utf8'),
) as RawRestaurant[];
const dishes = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, 'dishes.json'), 'utf8'),
) as RawDish[];

const restById = new Map(restaurants.map((r) => [r.id, r]));

function toGroupable(list: RawDish[]): GroupableDishInput[] {
  return list.map((d) => {
    const r = restById.get(d.restaurant_id)!;
    return {
      ...d,
      restaurant_name: r.name,
      restaurant_cuisine: r.cuisine,
      restaurant_is_open: r.is_open,
      estimated_delivery_minutes: d.prep_minutes + 15,
    };
  });
}

describe('Dish grouping with variants & duplicate detection', () => {
  it('normalizes variant suffixes without collapsing culinary qualifiers or unrelated dishes', () => {
    expect(parseDishVariant('Idli Sambar')).toEqual({
      baseName: 'Idli Sambar',
      variantLabel: 'Standard',
      isExplicitVariant: false,
    });
    expect(parseDishVariant('Idli Sambar (Special)')).toEqual({
      baseName: 'Idli Sambar',
      variantLabel: 'Special',
      isExplicitVariant: true,
    });
    expect(parseDishVariant('Idli Sambar Large')).toEqual({
      baseName: 'Idli Sambar',
      variantLabel: 'Large',
      isExplicitVariant: true,
    });
    expect(parseDishVariant('Veg Thali (Coastal) (Combo)')).toEqual({
      baseName: 'Veg Thali (Coastal)',
      variantLabel: 'Combo',
      isExplicitVariant: true,
    });
    expect(parseDishVariant('Veg Thali (Coastal)')).toEqual({
      baseName: 'Veg Thali (Coastal)',
      variantLabel: 'Standard',
      isExplicitVariant: false,
    });
    // Must NEVER collapse Masala Dosa and Mysore Masala Dosa
    expect(parseDishVariant('Masala Dosa').baseName).not.toBe(
      parseDishVariant('Mysore Masala Dosa').baseName,
    );
  });

  it('groups real dataset dishes per restaurant, accounts for all 3,000 original dish IDs, and never merges across restaurants', () => {
    const allGroups = groupDishesByVariant(toGroupable(dishes));
    expect(allGroups.length).toBeGreaterThan(500);
    expect(allGroups.length).toBeLessThan(dishes.length);

    const seenDishIds = new Set<string>();
    for (const g of allGroups) {
      expect(g.variants.length).toBeGreaterThan(0);
      expect(g.startingPrice).toBe(Math.min(...g.variants.map((v) => v.price)));
      // Visible variants within a group must have unique variant labels (no duplicates shown in UI)
      const labels = g.variants.map((v) => v.variantLabel.toLowerCase());
      expect(new Set(labels).size).toBe(labels.length);

      for (const v of [...g.variants, ...g.hiddenDuplicates]) {
        expect(v.restaurant_id).toBe(g.restaurant_id);
        seenDishIds.add(v.id);
      }
    }
    expect(seenDishIds.size).toBe(3000);
  });

  it('groups real R001 dishes cleanly (Mysore Masala Dosa, Idli Sambar) and hides duplicate same-name options from UI variants', () => {
    const r001Dishes = toGroupable(dishes.filter((d) => d.restaurant_id === 'R001'));
    const groups = groupDishesByVariant(r001Dishes);

    const mysore = groups.find((g) => g.baseName === 'Mysore Masala Dosa');
    expect(mysore).toBeDefined();
    expect(mysore!.variants.map((v) => v.id).sort()).toEqual(['D0001', 'D0012', 'D0025']);
    expect(mysore!.variants.map((v) => v.variantLabel)).toEqual(['Standard', 'Special', 'Large']);
    expect(mysore!.possibleDuplicateCount).toBe(0);

    // R001 has two records both named "Idli Sambar (Regular)" (D0013 & D0022):
    // UI variants must show only ONE "Regular" option, with the extra duplicate hidden.
    const idli = groups.find((g) => g.baseName === 'Idli Sambar');
    expect(idli).toBeDefined();
    const visibleRegularIdlis = idli!.variants.filter((v) => v.variantLabel === 'Regular');
    expect(visibleRegularIdlis).toHaveLength(1);
    expect(idli!.hiddenDuplicates.length).toBeGreaterThanOrEqual(1);

    // Masala Dosa and Mysore Masala Dosa remain separate cards at R001
    const plainDosa = groups.find((g) => g.baseName === 'Masala Dosa');
    expect(plainDosa).toBeDefined();
    expect(plainDosa!.groupKey).not.toBe(mysore!.groupKey);
  });

  it('supports searching by parent name OR variant name and builds stable Dish Details routes', () => {
    const r001Groups = groupDishesByVariant(
      toGroupable(dishes.filter((d) => d.restaurant_id === 'R001')),
    );
    const mysore = r001Groups.find((g) => g.baseName === 'Mysore Masala Dosa')!;

    expect(dishGroupMatchesQuery(mysore, 'Mysore Masala Dosa')).toBe(true);
    expect(dishGroupMatchesQuery(mysore, 'Special')).toBe(true);
    expect(dishGroupMatchesQuery(mysore, 'Large')).toBe(true);
    expect(dishGroupMatchesQuery(mysore, 'Biryani')).toBe(false);

    expect(getDishDetailsHref('R001', 'Mysore Masala Dosa (Special)')).toBe(
      '/restaurants/R001/dishes/mysore-masala-dosa',
    );
    expect(slugifyDishBaseName('Veg Thali (Coastal)')).toBe('veg-thali-coastal');
  });
});
