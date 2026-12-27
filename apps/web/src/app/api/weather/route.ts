import { normalizeCity } from '@twiggy/shared';
import { fetchLiveCityWeather } from '@/lib/weather';

export const runtime = 'nodejs';

export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const rawCity = searchParams.get('city') ?? 'Bengaluru';
  const city = normalizeCity(rawCity) ?? 'Bengaluru';

  const weather = await fetchLiveCityWeather(city);

  return Response.json(
    { city, weather },
    {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      },
    },
  );
}
