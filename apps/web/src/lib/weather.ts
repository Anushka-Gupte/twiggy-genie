import { getCityCentroid, normalizeCity } from '@twiggy/shared';
import type { TimeOfDaySuggestion } from './time-of-day';

export type WeatherMood = 'rainy' | 'hot' | 'cool' | 'pleasant';

export interface CityWeatherSnapshot {
  city: string;
  temperatureC: number;
  apparentTemperatureC: number;
  weatherCode: number;
  conditionLabel: string;
  mood: WeatherMood;
  fetchedAt: string;
}

export interface WeatherMealContext {
  mood: WeatherMood;
  badge: string;
  headline: string;
  subtext: string;
  featuredCuisines: string[];
  quickChips: TimeOfDaySuggestion[];
  promptSummary: string;
}

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes per city
const serverWeatherCache = new Map<string, { value: CityWeatherSnapshot; expiresAt: number }>();
const serverWeatherInFlight = new Map<string, Promise<CityWeatherSnapshot | null>>();

/**
 * Maps WMO weather interpretation codes (used by Open-Meteo) to readable labels.
 */
export function describeWmoWeatherCode(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Hazy / Foggy';
  if (code >= 51 && code <= 57) return 'Light drizzle';
  if (code === 61 || code === 63) return 'Rain';
  if (code === 65 || code === 66 || code === 67) return 'Heavy rain';
  if (code >= 71 && code <= 77) return 'Chilly showers';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95 && code <= 99) return 'Thunderstorm';
  return 'Mild weather';
}

export function isRainyWmoCode(code: number): boolean {
  return (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    (code >= 95 && code <= 99)
  );
}

/**
 * Classifies live weather into an Indian food-craving mood.
 */
export function classifyWeatherMood(temperatureC: number, weatherCode: number): WeatherMood {
  if (isRainyWmoCode(weatherCode)) return 'rainy';
  if (temperatureC >= 31) return 'hot';
  if (temperatureC <= 21) return 'cool';
  return 'pleasant';
}

/**
 * Converts a live city weather snapshot into tailored cuisines, headline, and Genie prompt chips.
 */
export function getWeatherMealContext(weather: CityWeatherSnapshot): WeatherMealContext {
  const temp = Math.round(weather.temperatureC);
  const city = weather.city;

  if (weather.mood === 'rainy') {
    return {
      mood: 'rainy',
      badge: `Rainy Comfort · ${temp}°C`,
      headline: `Hot comfort food for ${city} rain`,
      subtext: 'Piping-hot street snacks, crisp dosas, spicy curries, and fragrant dum biryani.',
      featuredCuisines: ['Street Food', 'South Indian', 'Biryani', 'North Indian'],
      quickChips: [
        {
          label: 'Rainy-day street food',
          prompt: `It is ${temp}°C and ${weather.conditionLabel.toLowerCase()} in ${city} — suggest hot, crispy street food or snacks safe for my profile.`,
          cuisine: 'Street Food',
        },
        {
          label: 'Piping-hot biryani',
          prompt: `Suggest a steaming hot biryani for this rainy weather in ${city} within my budget.`,
          cuisine: 'Biryani',
        },
        {
          label: 'Warm comforting curry',
          prompt: `Recommend a warm, comforting North Indian curry for rainy weather in ${city}.`,
          cuisine: 'North Indian',
        },
      ],
      promptSummary: `${temp}°C, ${weather.conditionLabel} in ${city} (rainy — great for hot street food, crispy dosas, biryani, and warm curries)`,
    };
  }

  if (weather.mood === 'hot') {
    return {
      mood: 'hot',
      badge: `Beat the Heat · ${temp}°C`,
      headline: `Light & refreshing picks for warm ${city}`,
      subtext: 'Fresh healthy bowls, light South Indian plates, and chilled Indian desserts.',
      featuredCuisines: ['Healthy', 'Desserts', 'South Indian'],
      quickChips: [
        {
          label: 'Cooling healthy bowl',
          prompt: `It is warm (${temp}°C) in ${city} — suggest a light, refreshing healthy meal within my budget.`,
          cuisine: 'Healthy',
        },
        {
          label: 'Sweet treat to cool down',
          prompt: `It is ${temp}°C in ${city} — suggest a delicious Indian dessert to cool down.`,
          cuisine: 'Desserts',
        },
        {
          label: 'Light, not-too-spicy meal',
          prompt: `Recommend a light, mild-spice meal for warm weather in ${city}.`,
          cuisine: 'South Indian',
        },
      ],
      promptSummary: `${temp}°C, ${weather.conditionLabel} in ${city} (warm/hot — great for light healthy bowls, mild South Indian meals, and desserts)`,
    };
  }

  if (weather.mood === 'cool') {
    return {
      mood: 'cool',
      badge: `Cozy Weather · ${temp}°C`,
      headline: `Warm, hearty picks for cool ${city}`,
      subtext: 'Rich North Indian gravies, aromatic biryanis, and sizzling wok-tossed Chinese.',
      featuredCuisines: ['North Indian', 'Biryani', 'Chinese'],
      quickChips: [
        {
          label: 'Cozy North Indian',
          prompt: `It is cool (${temp}°C) in ${city} — recommend a warm, hearty North Indian dish within my budget.`,
          cuisine: 'North Indian',
        },
        {
          label: 'Spicy hot biryani',
          prompt: `Suggest a rich, spicy biryani for this cool ${temp}°C weather in ${city}.`,
          cuisine: 'Biryani',
        },
        {
          label: 'Hot Chinese noodles',
          prompt: `Find steaming hot Chinese noodles or soup-style comfort dishes in ${city}.`,
          cuisine: 'Chinese',
        },
      ],
      promptSummary: `${temp}°C, ${weather.conditionLabel} in ${city} (cool — great for rich North Indian curries, spicy biryani, and hot Chinese)`,
    };
  }

  return {
    mood: 'pleasant',
    badge: `${weather.conditionLabel} · ${temp}°C`,
    headline: `Fresh picks for ${city} right now`,
    subtext: `Pleasant ${temp}°C weather in ${city} — great for anything you're craving.`,
    featuredCuisines: ['Biryani', 'North Indian', 'South Indian', 'Street Food'],
    quickChips: [
      {
        label: `Weather picks (${temp}°C)`,
        prompt: `It is ${temp}°C and ${weather.conditionLabel.toLowerCase()} in ${city} right now — what should I order within my budget?`,
      },
    ],
    promptSummary: `${temp}°C, ${weather.conditionLabel} in ${city} (pleasant weather)`,
  };
}

export function formatWeatherForPrompt(weather: CityWeatherSnapshot | null): string | null {
  if (!weather) return null;
  return getWeatherMealContext(weather).promptSummary;
}

/**
 * Fetches live city weather from Open-Meteo (free, no API key) with a 15-minute
 * in-memory server cache and safe null fallback if offline or timed out.
 */
export async function fetchLiveCityWeather(cityInput: string): Promise<CityWeatherSnapshot | null> {
  const city = normalizeCity(cityInput) ?? 'Bengaluru';
  const now = Date.now();

  const cached = serverWeatherCache.get(city);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const pending = serverWeatherInFlight.get(city);
  if (pending) {
    return pending;
  }

  const coords = getCityCentroid(city);
  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${coords.lat}&longitude=${coords.lng}` +
    `&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`;

  const promise = (async (): Promise<CityWeatherSnapshot | null> => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!res.ok) return null;
        const json = (await res.json()) as {
          current?: {
            temperature_2m?: number;
            apparent_temperature?: number;
            weather_code?: number;
          };
        };
        const temp = json.current?.temperature_2m;
        const code = json.current?.weather_code;
        if (typeof temp !== 'number' || typeof code !== 'number') {
          return null;
        }
        const apparent =
          typeof json.current?.apparent_temperature === 'number'
            ? json.current.apparent_temperature
            : temp;

        const snapshot: CityWeatherSnapshot = {
          city,
          temperatureC: Math.round(temp * 10) / 10,
          apparentTemperatureC: Math.round(apparent * 10) / 10,
          weatherCode: code,
          conditionLabel: describeWmoWeatherCode(code),
          mood: classifyWeatherMood(temp, code),
          fetchedAt: new Date().toISOString(),
        };
        serverWeatherCache.set(city, {
          value: snapshot,
          expiresAt: Date.now() + WEATHER_CACHE_TTL_MS,
        });
        return snapshot;
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return null;
    } finally {
      serverWeatherInFlight.delete(city);
    }
  })();

  serverWeatherInFlight.set(city, promise);
  return promise;
}
