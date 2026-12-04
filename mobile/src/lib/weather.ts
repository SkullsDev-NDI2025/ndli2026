/**
 * Météo d’un spot via Open-Meteo (Forecast API + Marine API), appelée depuis l’app.
 * Licence CC BY 4.0 : afficher "Données Open-Meteo.com" partout où ces données apparaissent.
 * À déplacer côté backend (cache partagé) quand la route /spots/:id/forecast existera.
 */
import type { Conditions } from '@/api/types';

export type Sky = 'soleil' | 'nuageux' | 'gros-temps';

export type Tide = { kind: 'high' | 'low'; time: string };

export type Shore = 'offshore' | 'onshore' | 'side-shore';

export const SHORE_LABEL: Record<Shore, string> = { offshore: 'Offshore', onshore: 'Onshore', 'side-shore': 'Side-shore' };

export type Weather = {
  sky: Sky;
  skyLabel: string;
  updatedAt: string;
  swellHeight: number | null;
  swellPeriod: number | null;
  swellDirection: number | null;
  windSpeed: number | null;
  windDirection: number | null;
  windGusts: number | null;
  /** Vent comparé à la houle : la houle arrive du large, donc un vent venant du même côté souffle vers la plage. */
  windShore: Shore | null;
  waterTemp: number | null;
  airTemp: number | null;
  airNote: string;
  /** Houle des prochaines heures (heure locale "HH:MM", mètres). */
  hourly: { time: string; swell: number }[];
  /** Prochaines pleines et basses mers, estimées depuis le niveau de la mer modélisé. */
  tides: Tide[];
  tideRising: boolean | null;
  /** Coefficient de marée du jour (20 à 120, référence Brest). */
  tideCoefficient: number;
  /** Niveau marin horaire autour de maintenant, pour tracer la marée réelle du modèle. */
  tideLevels: { time: string; height: number }[];
};

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const MARINE = 'https://marine-api.open-meteo.com/v1/marine';
const TTL_MS = 15 * 60 * 1000;
const cache = new Map<string, { at: number; data: Promise<Weather> }>();

export function getWeather(lat: number, lon: number): Promise<Weather> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  const data = fetchWeather(lat, lon);
  cache.set(key, { at: Date.now(), data });
  data.catch(() => cache.delete(key));
  return data;
}

async function fetchJson(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return res.json();
}

async function fetchWeather(lat: number, lon: number): Promise<Weather> {
  const loc = `latitude=${lat}&longitude=${lon}&timezone=auto`;
  const [f, m] = await Promise.all([
    fetchJson(
      `${FORECAST}?${loc}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m&forecast_days=1`,
    ),
    fetchJson(
      `${MARINE}?${loc}&current=swell_wave_height,swell_wave_period,swell_wave_direction,sea_surface_temperature` +
        `&hourly=swell_wave_height,sea_level_height_msl&forecast_days=2`,
    ),
  ]);

  const code: number = f.current?.weather_code ?? 0;
  const wind: number | null = f.current?.wind_speed_10m ?? null;
  const windDirection: number | null = f.current?.wind_direction_10m ?? null;
  const swellDirection: number | null = m.current?.swell_wave_direction ?? null;
  const sky = skyFor(code, wind);

  const now: string = m.current?.time ?? f.current?.time ?? '';
  const times: string[] = m.hourly?.time ?? [];
  const swells: (number | null)[] = m.hourly?.swell_wave_height ?? [];
  const levels: (number | null)[] = m.hourly?.sea_level_height_msl ?? [];
  const start = Math.max(0, times.findIndex((t) => t >= now.slice(0, 13)));

  const hourly = times
    .slice(start, start + 8)
    .map((t, i) => ({ time: t.slice(11, 16), swell: swells[start + i] ?? 0 }));

  return {
    sky,
    skyLabel: SKY_LABEL[sky],
    updatedAt: (f.current?.time ?? now).slice(11, 16),
    swellHeight: m.current?.swell_wave_height ?? null,
    swellPeriod: m.current?.swell_wave_period ?? null,
    swellDirection,
    windSpeed: wind,
    windDirection,
    windGusts: f.current?.wind_gusts_10m ?? null,
    windShore: shoreFor(windDirection, swellDirection),
    waterTemp: m.current?.sea_surface_temperature ?? null,
    airTemp: f.current?.temperature_2m ?? null,
    airNote: describe(code),
    hourly,
    tideCoefficient: tideCoefficient(new Date()),
    tideLevels: times.slice(Math.max(0, start - 3), start + 13).flatMap((time, i) => {
      const height = levels[Math.max(0, start - 3) + i];
      return height == null ? [] : [{ time, height }];
    }),
    ...tidesFrom(times, levels, start),
  };
}

/** Pleines et basses mers = extrema locaux du niveau de la mer horaire. */
function tidesFrom(times: string[], levels: (number | null)[], start: number) {
  const tides: Tide[] = [];
  for (let i = Math.max(start, 1); i < levels.length - 1 && tides.length < 4; i++) {
    const [a, b, c] = [levels[i - 1], levels[i], levels[i + 1]];
    if (a == null || b == null || c == null) continue;
    if (b > a && b >= c) tides.push({ kind: 'high', time: times[i]!.slice(11, 16) });
    if (b < a && b <= c) tides.push({ kind: 'low', time: times[i]!.slice(11, 16) });
  }
  const [cur, next] = [levels[start], levels[start + 1]];
  return { tides, tideRising: cur != null && next != null ? next > cur : null };
}

function shoreFor(wind: number | null, swell: number | null): Shore | null {
  if (wind == null || swell == null) return null;
  const diff = Math.abs(((((wind - swell) % 360) + 540) % 360) - 180);
  return diff <= 45 ? 'onshore' : diff >= 135 ? 'offshore' : 'side-shore';
}

const RAD = Math.PI / 180;

/**
 * Coefficient de marée façon SHOM : marnage semi-diurne à Brest (ondes M2, S2, N2, K2
 * avec corrections nodales) rapporté à l’unité de hauteur, calibré sur les coefficients publiés.
 */
export function tideCoefficient(date: Date) {
  const d = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const s = 218.3165 + 13.17639648 * d; // longitude moyenne de la Lune
  const h = 280.4665 + 0.98564736 * d; // du Soleil
  const p = 83.3532 + 0.11140353 * d; // du périgée lunaire
  const n = (125.0445 - 0.0529538 * d) * RAD; // du nœud ascendant
  const fM2 = 1 - 0.037 * Math.cos(n);
  const uM2 = -2.14 * Math.sin(n);
  const fK2 = 1.0241 + 0.2863 * Math.cos(n) + 0.0083 * Math.cos(2 * n);
  const uK2 = -17.74 * Math.sin(n) + 0.68 * Math.sin(2 * n);
  // [amplitude à Brest (m), phase relative à M2 (°)]
  const waves = [
    [2.05 * fM2, uM2],
    [0.75, 2 * (s - h) - 39],
    [0.42 * fM2, p - s + 18 + uM2],
    [0.21 * fK2, 2 * s - 37 + uK2],
  ];
  const re = waves.reduce((sum, [a, ph]) => sum + a * Math.cos(ph * RAD), 0);
  const im = waves.reduce((sum, [a, ph]) => sum + a * Math.sin(ph * RAD), 0);
  return Math.min(120, Math.max(20, Math.round((Math.hypot(re, im) / 2.87) * 100)));
}

const SKY_LABEL: Record<Sky, string> = { soleil: 'Ensoleillé', nuageux: 'Nuageux', 'gros-temps': 'Pluie et rafales' };

/** Codes météo WMO → ambiance du ciel des maquettes. */
function skyFor(code: number, wind: number | null): Sky {
  if (code >= 51 || (wind ?? 0) >= 35) return 'gros-temps';
  if (code >= 3) return 'nuageux';
  return 'soleil';
}

function describe(code: number) {
  if (code === 0) return 'Grand ciel';
  if (code <= 2) return 'Éclaircies';
  if (code === 3) return 'Couvert';
  if (code <= 48) return 'Brouillard';
  if (code <= 57) return 'Bruine';
  if (code <= 67) return 'Pluie';
  if (code <= 77) return 'Neige';
  if (code <= 82) return 'Averses';
  return 'Orage';
}

/** Épaisseur de combinaison conseillée selon la température de l’eau. */
export function wetsuit(waterTemp: number) {
  if (waterTemp >= 22) return 'Short ou lycra';
  if (waterTemp >= 18) return 'Combi 3/2';
  if (waterTemp >= 12) return 'Combi 4/3';
  if (waterTemp >= 9) return 'Combi 5/4';
  return 'Combi 6/5, chaussons';
}

/** Relevé envoyé avec une session (champ `conditions` de l’API). */
export function toConditions(w: Weather): Partial<Conditions> {
  const clamp = (v: number | null, min: number, max: number) =>
    v == null ? null : Math.min(max, Math.max(min, Math.round(v * 10) / 10));
  return {
    swell_height_m: clamp(w.swellHeight, 0, 30),
    swell_period_s: clamp(w.swellPeriod, 0, 30),
    swell_direction_deg: clamp(w.swellDirection, 0, 360),
    wind_speed_kmh: clamp(w.windSpeed, 0, 300),
    wind_direction_deg: clamp(w.windDirection, 0, 360),
    water_temp_c: clamp(w.waterTemp, -2, 40),
    air_temp_c: clamp(w.airTemp, -50, 60),
  };
}

export const SKY_IMAGES: Record<Sky, number> = {
  soleil: require('@/assets/images/sky-soleil.jpg'),
  nuageux: require('@/assets/images/sky-nuageux.jpg'),
  'gros-temps': require('@/assets/images/sky-gros-temps.jpg'),
};
