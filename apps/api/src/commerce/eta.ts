import {
  CITY_CENTERS,
  DEFAULT_DELIVERY_SPEED_KMH,
  MAX_TRAVEL_MINUTES,
  MIN_TRAVEL_MINUTES,
  type EtaBreakdownDto,
  type SupportedCity,
} from '@twiggy/shared';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two lat/lng coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export interface UserCoordinates {
  lat: number;
  lng: number;
  usesCityCenterFallback: boolean;
}

export function resolveUserCoordinates(profile: {
  city: string;
  lat: number | null;
  lng: number | null;
  usesCityCenterFallback: boolean;
}): UserCoordinates {
  if (
    typeof profile.lat === 'number' &&
    Number.isFinite(profile.lat) &&
    typeof profile.lng === 'number' &&
    Number.isFinite(profile.lng)
  ) {
    return {
      lat: profile.lat,
      lng: profile.lng,
      usesCityCenterFallback: profile.usesCityCenterFallback,
    };
  }

  const fallback = CITY_CENTERS[profile.city as SupportedCity] ?? CITY_CENTERS.Bengaluru;
  return {
    lat: fallback.lat,
    lng: fallback.lng,
    usesCityCenterFallback: true,
  };
}

/**
 * Simulated road travel minutes:
 *   ceil((distanceKm / speedKmh) * 60), clamped to [MIN_TRAVEL_MINUTES, MAX_TRAVEL_MINUTES].
 * Uses a configurable average urban two-wheeler speed (default 25 km/h).
 */
export function calculateTravelMinutes(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  speedKmh: number = DEFAULT_DELIVERY_SPEED_KMH,
): { distanceKm: number; travelMinutes: number } {
  const distanceKm = haversineDistanceKm(fromLat, fromLng, toLat, toLng);
  if (distanceKm === 0) {
    return { distanceKm: 0, travelMinutes: MIN_TRAVEL_MINUTES };
  }
  const safeSpeed = speedKmh > 0 ? speedKmh : DEFAULT_DELIVERY_SPEED_KMH;
  const rawMinutes = Math.ceil((distanceKm / safeSpeed) * 60);
  const travelMinutes = Math.min(MAX_TRAVEL_MINUTES, Math.max(MIN_TRAVEL_MINUTES, rawMinutes));
  return { distanceKm, travelMinutes };
}

/**
 * Multi-dish preparation time aggregation policy (single restaurant):
 *   max(prepMinutes) across items (parallel kitchen stations)
 *   + min(10, (distinctDishCount - 1) * 2) minutes packing buffer.
 */
export function aggregatePrepMinutes(items: readonly { prepMinutes: number }[]): number {
  if (items.length === 0) return 0;
  const maxPrep = Math.max(...items.map((item) => item.prepMinutes));
  const buffer = Math.min(10, Math.max(0, items.length - 1) * 2);
  return maxPrep + buffer;
}

export function calculateDeliveryEta(params: {
  restaurantLat: number;
  restaurantLng: number;
  userCoords: UserCoordinates;
  items: readonly { prepMinutes: number }[];
  speedKmh?: number;
}): EtaBreakdownDto {
  const { distanceKm, travelMinutes } = calculateTravelMinutes(
    params.restaurantLat,
    params.restaurantLng,
    params.userCoords.lat,
    params.userCoords.lng,
    params.speedKmh,
  );
  const prepMinutes = aggregatePrepMinutes(params.items);
  return {
    distanceKm,
    prepMinutes,
    travelMinutes,
    totalMinutes: prepMinutes + travelMinutes,
    usesCityCenterFallback: params.userCoords.usesCityCenterFallback,
    simulated: true,
  };
}
