/** Sélecteurs de l’avis : segments pour le monde/l’eau et échelle de vagues. */
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { WAVE_LABEL } from '@/lib/format';
import { colors, fonts, shadowCard } from '@/theme';

import { T } from './ui';

export function SegmentedChoice<TValue extends string | boolean>({ label, options, value, onChange, disabled }: {
  label: string;
  options: { value: TValue; label: string }[];
  value: TValue | null;
  onChange: (value: TValue | null) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => (
        <Pressable key={String(option.value)} disabled={disabled} accessibilityRole="radio"
          accessibilityLabel={option.label} accessibilityState={{ checked: value === option.value, disabled }}
          aria-checked={value === option.value}
          onPress={() => onChange(value === option.value ? null : option.value)}
          style={[styles.segment, value === option.value && styles.segmentOn]}>
          <T v="bodyMedium" style={[styles.segmentText, value === option.value && styles.segmentTextOn]}>{option.label}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function WaveRating({ value, onChange, disabled }: { value: number | null; onChange: (value: number | null) => void; disabled?: boolean }) {
  return (
    <View style={styles.waves} accessibilityRole="radiogroup" accessibilityLabel="Qualité des vagues">
      {WAVE_LABEL.map((label, i) => {
        const n = i + 1;
        const filled = value != null && n <= value;
        return (
          <Pressable key={n} disabled={disabled} accessibilityRole="radio" accessibilityLabel={`${n} sur 5, ${label.toLowerCase()}`}
            accessibilityState={{ checked: value === n, disabled }} onPress={() => onChange(value === n ? null : n)}
            aria-checked={value === n}
            style={[styles.wave, filled && shadowCard]}>
            <View style={styles.waveBackground}>
              {filled && <Image source={require('@/assets/images/lit.png')} style={styles.texture} contentFit="cover" />}
            </View>
            <T style={[styles.number, filled && { color: colors.ink }]}>{n}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', backgroundColor: colors.paper3, borderRadius: 999, padding: 4 },
  segment: { flex: 1, minHeight: 44, paddingVertical: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  segmentOn: { backgroundColor: colors.light, ...shadowCard },
  segmentText: { fontSize: 15, color: colors.muted, textAlign: 'center' },
  segmentTextOn: { color: colors.ink },
  waves: { flexDirection: 'row', gap: 8 },
  wave: { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.paper3 },
  waveBackground: { ...StyleSheet.absoluteFill, borderRadius: 16, overflow: 'hidden' },
  texture: { position: 'absolute', width: 340, height: 340, left: -100, top: -80 },
  number: { fontFamily: fonts.displayMedium, fontSize: 18, color: colors.muted },
});
