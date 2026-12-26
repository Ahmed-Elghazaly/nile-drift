import { DEG, R_EARTH } from './constants.ts';

/** Great-circle distance in metres. */
export function haversine(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const p1 = lat1 / DEG;
  const p2 = lat2 / DEG;
  const a =
    Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((lon2 - lon1) / DEG / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(Math.min(1, a)));
}
