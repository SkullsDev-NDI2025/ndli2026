/** Cadrage commun aux cartes OSM mobile et web, y compris au passage de l’antiméridien. */
import type { Spot } from '@/api/types';

export function spotMapBounds(spots: Pick<Spot, 'lat' | 'lon'>[]): [number, number, number, number] {
  if (!spots.length) return [-180, -85, 180, 85];
  const origin = spots[0].lon;
  const longitudes = spots.map((s) => origin + ((s.lon - origin + 540) % 360) - 180);
  const latitudes = spots.map((s) => Math.max(-85, Math.min(85, s.lat)));
  return [
    Math.min(...longitudes) - 0.003,
    Math.max(-85, Math.min(...latitudes) - 0.003),
    Math.max(...longitudes) + 0.003,
    Math.min(85, Math.max(...latitudes) + 0.003),
  ];
}
