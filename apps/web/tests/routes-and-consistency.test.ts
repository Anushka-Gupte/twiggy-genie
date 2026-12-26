import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sanitizeRedirectPath } from '../src/lib/navigation';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const APP_DIR = path.join(REPO_ROOT, 'apps', 'web', 'src', 'app');
const DATA_DIR = path.join(REPO_ROOT, 'data', 'twiggy_genie_v1');

const REQUIRED_APP_ROUTES: ReadonlyArray<{ name: string; relPath: string }> = [
  { name: 'Login', relPath: 'login/page.tsx' },
  { name: 'Signup', relPath: 'signup/page.tsx' },
  { name: 'Home / Discover', relPath: 'page.tsx' },
  { name: 'Explore Restaurants', relPath: 'explore/page.tsx' },
  { name: 'Restaurant Details', relPath: 'restaurants/[id]/page.tsx' },
  { name: 'Restaurant Menu', relPath: 'restaurants/[id]/menu/page.tsx' },
  { name: 'Dish Details (Variants)', relPath: 'restaurants/[id]/dishes/[slug]/page.tsx' },
  { name: 'Genie AI Chat', relPath: 'genie/page.tsx' },
  { name: 'Cart', relPath: 'cart/page.tsx' },
  { name: 'Checkout', relPath: 'checkout/page.tsx' },
  { name: 'Order Confirmation', relPath: 'orders/[id]/confirmation/page.tsx' },
  { name: 'Order Tracking', relPath: 'orders/[id]/track/page.tsx' },
  { name: 'My Orders', relPath: 'orders/page.tsx' },
  { name: 'Order Details', relPath: 'orders/[id]/page.tsx' },
  { name: 'Favourites', relPath: 'favourites/page.tsx' },
  { name: 'User Profile', relPath: 'profile/page.tsx' },
  { name: 'Dietary Preferences & Allergens', relPath: 'profile/preferences/page.tsx' },
  { name: 'Delivery Address Management', relPath: 'profile/addresses/page.tsx' },
];

describe('App Router completeness & dataset integrity', () => {
  it('implements all 17 required Next.js App Router pages + global not-found', () => {
    for (const route of REQUIRED_APP_ROUTES) {
      const fullPath = path.join(APP_DIR, route.relPath);
      expect(
        fs.existsSync(fullPath),
        `Missing required App Router page for ${route.name}: ${route.relPath}`,
      ).toBe(true);
    }
    expect(fs.existsSync(path.join(APP_DIR, 'not-found.tsx'))).toBe(true);
  });

  it('maintains 100% referential integrity between restaurants.json and dishes.json', () => {
    const restaurants = JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'restaurants.json'), 'utf8'),
    ) as Array<{ id: string; rating: number; cuisine: string; city: string }>;
    const dishes = JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'dishes.json'), 'utf8'),
    ) as Array<{ id: string; restaurant_id: string; price: number; rating: number }>;

    const restIds = new Set(restaurants.map((r) => r.id));
    expect(restIds.size).toBe(120);

    const dishIds = new Set<string>();
    for (const d of dishes) {
      expect(dishIds.has(d.id), `Duplicate dish ID ${d.id}`).toBe(false);
      dishIds.add(d.id);
      expect(
        restIds.has(d.restaurant_id),
        `Orphan dish ${d.id} references missing restaurant ${d.restaurant_id}`,
      ).toBe(true);
      expect(d.price).toBeGreaterThan(0);
      expect(d.rating).toBeGreaterThan(0);
      expect(d.rating).toBeLessThanOrEqual(5);
    }
    expect(dishIds.size).toBe(3000);
  });

  it('prevents open redirects and auth redirect loops in sanitizeRedirectPath', () => {
    expect(sanitizeRedirectPath('/cart')).toBe('/cart');
    expect(sanitizeRedirectPath('/restaurants/R001/menu?max_price=300')).toBe(
      '/restaurants/R001/menu?max_price=300',
    );
    expect(sanitizeRedirectPath('/login')).toBe('/');
    expect(sanitizeRedirectPath('/signup?redirect=/cart')).toBe('/');
    expect(sanitizeRedirectPath('//evil.com/phish')).toBe('/');
    expect(sanitizeRedirectPath('https://evil.com')).toBe('/');
    expect(sanitizeRedirectPath(null)).toBe('/');
  });
});
