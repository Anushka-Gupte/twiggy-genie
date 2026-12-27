import type { UserProfile } from '@twiggy/shared';
import { describe, expect, it } from 'vitest';
import { buildGenieSystemPrompt } from '../src/lib/prompt';
import {
  classifyWeatherMood,
  describeWmoWeatherCode,
  formatWeatherForPrompt,
  getWeatherMealContext,
  type CityWeatherSnapshot,
} from '../src/lib/weather';

const sampleProfile: UserProfile = {
  user_id: 'u_weather',
  email: 'weather@twiggy.app',
  name: 'Riya',
  address: 'Bandra West, Mumbai',
  city: 'Mumbai',
  lat: 19.076,
  lng: 72.8777,
  diet: 'veg',
  allergens: ['peanut'],
  budget: 450,
};

describe('Phase 7 Bonus: Weather-based meal suggestions', () => {
  it('classifies rainy, hot, cool, and pleasant weather accurately', () => {
    expect(classifyWeatherMood(27, 61)).toBe('rainy');
    expect(classifyWeatherMood(33, 95)).toBe('rainy'); // thunderstorm overrides temperature
    expect(classifyWeatherMood(34, 0)).toBe('hot');
    expect(classifyWeatherMood(18, 2)).toBe('cool');
    expect(classifyWeatherMood(26, 1)).toBe('pleasant');
  });

  it('describes WMO weather codes cleanly', () => {
    expect(describeWmoWeatherCode(0)).toBe('Clear sky');
    expect(describeWmoWeatherCode(53)).toBe('Light drizzle');
    expect(describeWmoWeatherCode(63)).toBe('Rain');
    expect(describeWmoWeatherCode(95)).toBe('Thunderstorm');
  });

  it('maps each weather mood to relevant Indian cuisines and actionable prompt chips', () => {
    const rainySnapshot: CityWeatherSnapshot = {
      city: 'Mumbai',
      temperatureC: 26.4,
      apparentTemperatureC: 28,
      weatherCode: 61,
      conditionLabel: 'Rain',
      mood: 'rainy',
      fetchedAt: '2026-12-27T08:00:00.000Z',
    };
    const rainyCtx = getWeatherMealContext(rainySnapshot);
    expect(rainyCtx.featuredCuisines).toContain('Street Food');
    expect(rainyCtx.quickChips.length).toBeGreaterThanOrEqual(2);
    expect(rainyCtx.headline).toContain('Mumbai');

    const hotSnapshot: CityWeatherSnapshot = {
      ...rainySnapshot,
      city: 'Chennai',
      temperatureC: 36,
      weatherCode: 0,
      conditionLabel: 'Clear sky',
      mood: 'hot',
    };
    const hotCtx = getWeatherMealContext(hotSnapshot);
    expect(hotCtx.featuredCuisines).toContain('Healthy');
    expect(hotCtx.featuredCuisines).toContain('Desserts');

    const coolSnapshot: CityWeatherSnapshot = {
      ...rainySnapshot,
      city: 'Bengaluru',
      temperatureC: 19,
      weatherCode: 2,
      conditionLabel: 'Partly cloudy',
      mood: 'cool',
    };
    const coolCtx = getWeatherMealContext(coolSnapshot);
    expect(coolCtx.featuredCuisines).toContain('North Indian');
  });

  it('includes live weather context inside Genie system prompt when available', () => {
    const summary = formatWeatherForPrompt({
      city: 'Mumbai',
      temperatureC: 27,
      apparentTemperatureC: 29,
      weatherCode: 80,
      conditionLabel: 'Rain showers',
      mood: 'rainy',
      fetchedAt: '2026-12-27T08:00:00.000Z',
    });
    expect(summary).toContain('27°C');
    expect(summary).toContain('Rain showers');

    const promptWithWeather = buildGenieSystemPrompt(sampleProfile, [], summary);
    expect(promptWithWeather).toContain('Current Local Weather:');
    expect(promptWithWeather).toContain('Rain showers');

    const promptWithoutWeather = buildGenieSystemPrompt(sampleProfile, [], null);
    expect(promptWithoutWeather).not.toContain('Current Local Weather:');
  });
});
