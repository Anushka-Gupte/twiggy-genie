import { CITIES, CITY_CENTROIDS, type City, type Coordinates } from '../constants.js';

const EARTH_RADIUS_KM = 6371;
const BASE_DISPATCH_MINUTES = 4;
const MINUTES_PER_KM = 2.5;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Resolve city string case-insensitively to a canonical Twiggy city. */
export function normalizeCity(input: string): City | null {
  const cleaned = input.trim().toLowerCase();
  const aliases: Record<string, City> = {
    bangalore: 'Bengaluru',
    bengaluru: 'Bengaluru',
    bombay: 'Mumbai',
    mumbai: 'Mumbai',
    'new delhi': 'Delhi',
    delhi: 'Delhi',
    hyderabad: 'Hyderabad',
    pune: 'Pune',
    madras: 'Chennai',
    chennai: 'Chennai',
  };
  if (cleaned in aliases) {
    return aliases[cleaned] ?? null;
  }
  return CITIES.find((c) => c.toLowerCase() === cleaned) ?? null;
}

export function getCityCentroid(city: City): Coordinates {
  return CITY_CENTROIDS[city];
}

/** Great-circle Haversine distance in kilometers, rounded to 2 decimal places. */
export function haversineKm(from: Coordinates, to: Coordinates): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export function calculateTravelMinutes(distanceKm: number): number {
  if (distanceKm <= 0) return BASE_DISPATCH_MINUTES;
  return Math.ceil(BASE_DISPATCH_MINUTES + distanceKm * MINUTES_PER_KM);
}

/**
 * Delivery ETA = dish prep_minutes + distance-based travel time.
 */
export function calculateDeliveryEtaMinutes(
  prepMinutes: number,
  restaurantCoords: Coordinates,
  userCoords: Coordinates,
): { distanceKm: number; travelMinutes: number; totalEtaMinutes: number } {
  const distanceKm = haversineKm(userCoords, restaurantCoords);
  const travelMinutes = calculateTravelMinutes(distanceKm);
  return {
    distanceKm,
    travelMinutes,
    totalEtaMinutes: prepMinutes + travelMinutes,
  };
}
