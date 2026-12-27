'use client';

import { useEffect, useState } from 'react';
import type { CityWeatherSnapshot } from './weather';

const CLIENT_TTL_MS = 10 * 60 * 1000;
const clientWeatherCache = new Map<
  string,
  { value: CityWeatherSnapshot | null; expiresAt: number }
>();

/**
 * Lightweight client hook for fetching live city weather from `/api/weather`
 * with an in-memory per-city cache so route transitions render instantaneously.
 */
export function useCityWeather(city: string | null | undefined): CityWeatherSnapshot | null {
  const normalizedKey = (city || 'Bengaluru').trim();
  const [weather, setWeather] = useState<CityWeatherSnapshot | null>(() => {
    const cached = clientWeatherCache.get(normalizedKey);
    return cached && cached.expiresAt > Date.now() ? cached.value : null;
  });

  useEffect(() => {
    let cancelled = false;
    const cached = clientWeatherCache.get(normalizedKey);
    if (cached && cached.expiresAt > Date.now()) {
      setWeather(cached.value);
      return;
    }

    fetch(`/api/weather?city=${encodeURIComponent(normalizedKey)}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ weather: CityWeatherSnapshot | null }>) : null))
      .then((data) => {
        if (cancelled) return;
        const next = data?.weather ?? null;
        clientWeatherCache.set(normalizedKey, {
          value: next,
          expiresAt: Date.now() + CLIENT_TTL_MS,
        });
        setWeather(next);
      })
      .catch(() => {
        if (!cancelled) setWeather(null);
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedKey]);

  return weather;
}
