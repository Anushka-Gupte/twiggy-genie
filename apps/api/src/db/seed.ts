import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DishDatasetSchema, RestaurantDatasetSchema } from '@twiggy/shared';
import { sql } from 'drizzle-orm';
import { loadEnv } from '../config/env.js';
import { createDatabase, type AppDatabase } from './client.js';
import { dishes, restaurants } from './schema.js';

const DEFAULT_DATA_DIR = resolve(import.meta.dirname, '../../../../data/twiggy_genie_v1');

export interface SeedSummary {
  restaurantsUpserted: number;
  dishesUpserted: number;
}

/**
 * Idempotently seeds all 120 restaurants (R001..R120) and 3,000 dishes (D0001..D3000)
 * while preserving exact dataset IDs required by automated tests.
 */
export async function seedCatalog(
  db: AppDatabase,
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<SeedSummary> {
  const restaurantsRaw = JSON.parse(
    readFileSync(resolve(dataDir, 'restaurants.json'), 'utf8'),
  ) as unknown[];
  const dishesRaw = JSON.parse(
    readFileSync(resolve(dataDir, 'dishes.json'), 'utf8'),
  ) as unknown[];

  const parsedRestaurants = restaurantsRaw.map((row) => RestaurantDatasetSchema.parse(row));
  const parsedDishes = dishesRaw.map((row) => DishDatasetSchema.parse(row));

  const restaurantRows = parsedRestaurants.map((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    openHours: r.open_hours,
    isOpen: r.is_open,
    priceBand: r.price_band,
  }));

  await db
    .insert(restaurants)
    .values(restaurantRows)
    .onConflictDoUpdate({
      target: restaurants.id,
      set: {
        name: sql`excluded.name`,
        city: sql`excluded.city`,
        cuisine: sql`excluded.cuisine`,
        description: sql`excluded.description`,
        lat: sql`excluded.lat`,
        lng: sql`excluded.lng`,
        rating: sql`excluded.rating`,
        openHours: sql`excluded.open_hours`,
        isOpen: sql`excluded.is_open`,
        priceBand: sql`excluded.price_band`,
      },
    });

  const BATCH_SIZE = 250;
  for (let i = 0; i < parsedDishes.length; i += BATCH_SIZE) {
    const batch = parsedDishes.slice(i, i + BATCH_SIZE).map((d) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: d.allergens,
      price: Math.round(d.price),
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    }));

    await db
      .insert(dishes)
      .values(batch)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
  }

  return {
    restaurantsUpserted: restaurantRows.length,
    dishesUpserted: parsedDishes.length,
  };
}

async function main(): Promise<void> {
  const env = loadEnv();
  const { db, pool } = createDatabase(env.DATABASE_URL);
  try {
    const summary = await seedCatalog(db);
    console.log(
      `Seeded Twiggy catalog: ${summary.restaurantsUpserted} restaurants, ${summary.dishesUpserted} dishes.`,
    );
  } finally {
    await pool.end();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
