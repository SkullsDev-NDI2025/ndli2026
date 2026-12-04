/** Sections de la fiche spot : prévisions texturées et courbe du niveau marin. */
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { clock, decimal } from '@/lib/format';
import type { Weather } from '@/lib/weather';
import { colors, fonts } from '@/theme';

import { T } from './ui';

export function SwellForecast({ weather }: { weather: Weather }) {
  const max = Math.max(0.5, ...weather.hourly.map((h) => h.swell));
  const hour = Number(weather.hourly[0]?.time.slice(0, 2));
  const title = hour < 12 ? 'Ce matin' : hour < 18 ? 'Cet après-midi' : 'Ce soir';
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <T v="h2">{title}</T>
        <T v="small">Houle en mètres</T>
      </View>
      <View style={styles.chart} accessibilityLabel="Prévisions de houle heure par heure">
        {weather.hourly.map((h, i) => (
          <View key={h.time} style={styles.column}>
            <T v="caption" style={i === 0 && styles.selected}>{decimal(h.swell)}</T>
            <View style={[styles.bar, { height: 48 + (h.swell / max) * 60 }, i === 0 && styles.selectedBar]}>
              <Image source={require('@/assets/images/lit.png')} style={styles.waterTexture} contentFit="cover" />
            </View>
          </View>
        ))}
      </View>
      <View style={styles.hours}>
        {weather.hourly.map((h, i) => (
          <T key={h.time} v="caption" style={[styles.hour, i === 0 && styles.selected]}>
            {i === 0 ? 'Maint.' : `${Number(h.time.slice(0, 2))} h`}
          </T>
        ))}
      </View>
    </View>
  );
}

export function TideForecast({ weather }: { weather: Weather }) {
  const levels = weather.tideLevels;
  const min = Math.min(...levels.map((p) => p.height));
  const range = Math.max(0.05, Math.max(...levels.map((p) => p.height)) - min);
  const points = levels.map((p, i) => ({
    x: (i / Math.max(1, levels.length - 1)) * 360,
    y: 80 - ((p.height - min) / range) * 62,
  }));
  // Interpolation cubique entre les relevés horaires, sans inventer des extrema.
  const path = points.reduce((d, p, i) => {
    if (!i) return `M${p.x},${p.y}`;
    const prev = points[i - 1];
    const before = points[Math.max(0, i - 2)];
    const after = points[Math.min(points.length - 1, i + 1)];
    return `${d} C${prev.x + (p.x - before.x) / 6},${prev.y + (p.y - before.y) / 6} ${p.x - (after.x - prev.x) / 6},${p.y - (after.y - prev.y) / 6} ${p.x},${p.y}`;
  }, '');
  const currentIndex = levels.findIndex((p) => p.time.slice(11, 13) === weather.updatedAt.slice(0, 2));
  const current = currentIndex >= 0 ? points[currentIndex] : null;
  const nextHigh = weather.tides.find((t) => t.kind === 'high');
  const nextLow = weather.tides.find((t) => t.kind === 'low');
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <T v="h2">Marée</T>
        {weather.tideRising != null && <T v="small">{weather.tideRising ? 'Montante' : 'Descendante'}</T>}
      </View>
      {points.length > 1 && (
        <Svg width="100%" height={106} viewBox="0 0 360 96" preserveAspectRatio="none" accessibilityLabel="Évolution estimée du niveau de la mer">
          {current && <Line x1={current.x} x2={current.x} y1={2} y2={94} stroke={colors.rule} />}
          <Path d={path} fill="none" stroke={colors.shade2} strokeWidth={2.5} />
          {current && <Circle cx={current.x} cy={current.y} r={5.5} fill={colors.accent} stroke={colors.light} strokeWidth={2} />}
        </Svg>
      )}
      <View style={styles.tides}>
        {[{ label: 'Pleine mer', value: nextHigh ? clock(nextHigh.time) : 'Indisponible' },
          { label: 'Basse mer', value: nextLow ? clock(nextLow.time) : 'Indisponible' },
          { label: 'Coefficient', value: String(weather.tideCoefficient) }].map(({ label, value }) => (
          <View key={label} style={{ flex: 1, gap: 3 }}>
            <T v="caption">{label}</T>
            <T style={styles.tideTime}>{value}</T>
          </View>
        ))}
      </View>
      <T v="caption" style={styles.disclaimer}>Estimation du modèle océanique, coefficient calculé (référence Brest). Vérifie l’annuaire des marées avant de partir.</T>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 16, paddingHorizontal: 4 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingTop: 4 },
  column: { flex: 1, gap: 6, alignItems: 'center' },
  bar: { width: '100%', overflow: 'hidden', borderRadius: 9, backgroundColor: colors.shade },
  selectedBar: { borderWidth: 2, borderColor: colors.accent },
  waterTexture: { position: 'absolute', width: 340, height: 340, left: -100, top: -80 },
  selected: { color: colors.accent, fontFamily: fonts.bodySemi },
  hours: { flexDirection: 'row', gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.rule },
  hour: { flex: 1, textAlign: 'center', fontSize: 11 },
  tides: { flexDirection: 'row', paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.rule },
  tideTime: { fontFamily: fonts.bodyMedium, fontSize: 18 },
  disclaimer: { fontSize: 10, lineHeight: 14 },
});
