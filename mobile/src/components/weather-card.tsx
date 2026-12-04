/** Carte météo du spot (haut du Feed et de la fiche spot), sur fond aérien selon le ciel. */
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Spot } from '@/api/types';
import { clock, compass, decimal, shortCompass } from '@/lib/format';
import { getWeather, SHORE_LABEL, SKY_IMAGES, wetsuit, type Weather } from '@/lib/weather';
import { colors, fonts, radius, shadowCard } from '@/theme';

import { Icon } from './icon';
import { MeteoCredit, T } from './ui';

export function useWeather(spot: Pick<Spot, 'lat' | 'lon'> | null | undefined) {
  const lat = spot?.lat;
  const lon = spot?.lon;
  const key = lat != null && lon != null ? `${lat},${lon}` : null;
  // Le résultat est étiqueté par spot : celui d’un spot précédent n’est jamais affiché.
  const [res, setRes] = useState<{ key: string; weather: Weather | null; error: boolean } | null>(null);

  useEffect(() => {
    if (lat == null || lon == null) return;
    const k = `${lat},${lon}`;
    let alive = true;
    getWeather(lat, lon)
      .then((weather) => alive && setRes({ key: k, weather, error: false }))
      .catch(() => alive && setRes({ key: k, weather: null, error: true }));
    return () => {
      alive = false;
    };
  }, [lat, lon]);

  const current = res && res.key === key ? res : null;
  return { weather: current?.weather ?? null, error: current?.error ?? false };
}

export function WeatherCard({ spot, link = true }: { spot: Spot; link?: boolean }) {
  const { weather: w, error } = useWeather(spot);

  const body = (
    <View style={[styles.aerial, shadowCard]}>
      <Image source={SKY_IMAGES[w?.sky ?? 'soleil']} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
      <View style={styles.chips}>
        <Text style={[styles.chip, styles.chipStrong]}>{w ? w.skyLabel : error ? 'Météo indisponible' : 'Chargement…'}</Text>
        {w && <Text style={styles.chip}>Coef. {w.tideCoefficient} · MAJ {clock(w.updatedAt)}</Text>}
      </View>

      <View style={[styles.glass]}>
        {!w ? (
          <View style={{ height: 150, alignItems: 'center', justifyContent: 'center' }}>
            {error ? <T v="small">Impossible de charger la météo pour le moment.</T> : <ActivityIndicator color={colors.accent} />}
          </View>
        ) : (
          <>
            <View style={styles.swellRow}>
              <View style={{ gap: 2 }}>
                <T v="label" style={{ color: colors.muted }}>
                  Houle
                </T>
                <Text style={styles.swell}>
                  {w.swellHeight != null ? decimal(w.swellHeight) : '–'}
                  <Text style={styles.swellUnit}> m</Text>
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2, paddingBottom: 6 }}>
                <T v="bodyMedium" style={{ fontSize: 17 }}>
                  {w.swellPeriod != null ? `${Math.round(w.swellPeriod)} s` : '–'}
                </T>
                <T v="small">{w.swellDirection != null ? compass(w.swellDirection) : ''}</T>
              </View>
            </View>
            <View style={styles.grid}>
              <Metric label="Vent" value={w.windSpeed != null ? `${Math.round(w.windSpeed)} km/h` : '–'} note={w.windDirection == null ? '' : w.windShore ? `${shortCompass(w.windDirection)} · ${SHORE_LABEL[w.windShore]}` : compass(w.windDirection)} />
              <Metric label="Eau" value={w.waterTemp != null ? `${Math.round(w.waterTemp)} °C` : '–'} note={w.waterTemp != null ? wetsuit(w.waterTemp) : ''} />
              <Metric label="Air" value={w.airTemp != null ? `${Math.round(w.airTemp)} °C` : '–'} note={w.airNote} />
            </View>
            {link && (
              <View style={styles.more}>
                <T v="bodyMedium" style={{ color: colors.accent, fontSize: 15 }}>
                  Prévisions, marée et carte
                </T>
                <Icon name="chevronRight" size={20} color={colors.accent} strokeWidth={1.9} />
              </View>
            )}
          </>
        )}
        <MeteoCredit />
      </View>
    </View>
  );

  if (!link) return body;
  return (
    <Link href={{ pathname: '/spots/[id]', params: { id: spot.id } }} asChild>
      <Pressable accessibilityLabel={`Voir la météo détaillée de ${spot.name}`}>{body}</Pressable>
    </Link>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <T v="caption">{label}</T>
      <T v="bodyMedium" style={{ fontSize: 18 }}>
        {value}
      </T>
      <T v="caption" style={{ fontFamily: fonts.body }} numberOfLines={1}>
        {note}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  aerial: { borderRadius: 28, padding: 12, gap: 12, overflow: 'hidden', backgroundColor: colors.shade },
  chips: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 40, padding: 2, gap: 8 },
  chip: {
    overflow: 'hidden',
    backgroundColor: colors.clear,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.ink2,
  },
  chipStrong: { fontFamily: fonts.bodyMedium, color: colors.ink },
  glass: { backgroundColor: colors.clear, borderRadius: radius.card, padding: 20, gap: 16 },
  swellRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  swell: { fontFamily: fonts.displayLight, fontSize: 68, lineHeight: 66, letterSpacing: -2.7, color: colors.ink },
  swellUnit: { fontSize: 28, letterSpacing: -0.5 },
  grid: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: colors.rule, paddingTop: 16 },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.rule,
    paddingTop: 14,
  },
});
