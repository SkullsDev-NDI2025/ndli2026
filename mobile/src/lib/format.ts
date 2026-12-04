/** Mise en forme des textes de l’app (français, comme dans les maquettes). */
import type { Crowd, Session, Symptom } from '@/api/types';

export const CROWD_LABEL: Record<Crowd, string> = { calm: 'Calme', ok: 'Ça va', crowded: 'Bondé' };
export const FEED_CROWD_LABEL: Record<Crowd, string> = { calm: 'Peu de monde', ok: 'Du monde', crowded: 'Bondé' };
/** Notes de vagues 1 à 5, dans l’ordre du sélecteur. */
export const WAVE_LABEL = ['Plat', 'Petit', 'Correct', 'Bien', 'Épique'] as const;

export const SYMPTOM_LABEL: Record<Symptom, string> = {
  gastro: 'Troubles digestifs',
  ear: 'Oreilles',
  eye: 'Yeux',
  skin: 'Peau',
  respiratory: 'Respiration',
  fever: 'Fièvre',
  other: 'Autre',
};

/** 90 → "1 h 30", 45 → "45 min", 120 → "2 h" */
export function duration(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** "14:05" → "14 h 05", "08:00" → "8 h" */
export function clock(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Date locale au format de l’API (YYYY-MM-DD). */
export function isoDate(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDate(d);
}

function parseDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });
const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const SHORT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Jeudi 3 décembre" */
export function longToday() {
  return cap(DAY_MONTH.format(new Date()));
}

/** "aujourd’hui", "hier", "lundi", "dimanche 29 nov." */
export function relativeDay(iso: string) {
  const diff = Math.round((parseDate(isoDate()).getTime() - parseDate(iso).getTime()) / 86_400_000);
  if (diff === 0) return "aujourd’hui";
  if (diff === 1) return 'hier';
  if (diff > 1 && diff < 7) return WEEKDAY.format(parseDate(iso));
  return SHORT.format(parseDate(iso));
}

/** "ce matin à 8 h 10", "hier à 17 h 30", "aujourd’hui" */
export function when(s: Pick<Session, 'session_date' | 'start_time'>) {
  const day = relativeDay(s.session_date);
  if (!s.start_time) return day;
  const hour = Number(s.start_time.slice(0, 2));
  if (day === "aujourd’hui") {
    const part = hour < 12 ? 'ce matin' : hour < 18 ? 'cet après-midi' : 'ce soir';
    return `${part} à ${clock(s.start_time)}`;
  }
  return `${day} à ${clock(s.start_time)}`;
}

export const capitalize = cap;

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

/** ["Tom", "Inès", "Hugo"] → "Tom, Inès et Hugo" */
export function joinNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`;
}

export function firstName(name: string) {
  return name.split(/\s+/)[0] ?? name;
}

/** 1.4 → "1,4" */
export function decimal(n: number, digits = 1) {
  return n.toFixed(digits).replace('.', ',');
}

const DIRS = ['Nord', 'Nord-nord-est', 'Nord-est', 'Est-nord-est', 'Est', 'Est-sud-est', 'Sud-est', 'Sud-sud-est',
  'Sud', 'Sud-sud-ouest', 'Sud-ouest', 'Ouest-sud-ouest', 'Ouest', 'Ouest-nord-ouest', 'Nord-ouest', 'Nord-nord-ouest'];

/** Direction en degrés → "Ouest-nord-ouest" */
export function compass(deg: number) {
  return DIRS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16]!;
}

/** Direction en degrés → "ONO" */
export function shortCompass(deg: number) {
  return ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'][Math.round(((deg % 360) + 360) % 360 / 22.5) % 16]!;
}
