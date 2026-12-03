/** Avis après le log : panneau au-dessus de la confirmation, sur fond plage. */
import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import type { Crowd } from '@/api/types';
import { Icon } from '@/components/icon';
import { useCloseLog } from '@/components/log-header';
import { SegmentedChoice, WaveRating } from '@/components/review-controls';
import { Button, ErrorText, T } from '@/components/ui';
import { CROWD_LABEL, daysAgo, duration, joinNames, relativeDay, WAVE_LABEL } from '@/lib/format';
import { useLogDraft } from '@/lib/log-draft';
import { SKY_IMAGES } from '@/lib/weather';
import { colors, maxContentWidth, shadowCard } from '@/theme';

export default function LogReview() {
  const { draft } = useLogDraft();
  const close = useCloseLog();
  const insets = useSafeAreaInsets();
  const [crowd, setCrowd] = useState<Crowd | null>(null);
  const [waves, setWaves] = useState<number | null>(null);
  const [dirty, setDirty] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const spot = draft.spot;

  const send = async () => {
    if (busy) return;
    if (!draft.sessionId) return close();
    setBusy(true);
    setError(null);
    try {
      await api.updateSession(draft.sessionId, { crowd, wave_quality: waves, water_dirty: dirty });
      close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (!spot) return (
    <View style={[styles.root, { justifyContent: 'center', padding: 20 }]}>
      <T v="small">Choisis un spot pour logger une session.</T>
      <Button label="Retour" onPress={close} />
    </View>
  );

  return (
    <View style={styles.root}>
      <View style={styles.page}>
        <View style={styles.background} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Image source={SKY_IMAGES.soleil} style={styles.beach} contentFit="cover" contentPosition="top" />
          <View style={[styles.done, shadowCard, { top: insets.top + 56 }]}>
            <View style={styles.check}><Icon name="check" size={24} color={colors.accentInk} strokeWidth={2.4} /></View>
            <T v="title" style={{ fontSize: 28 }}>C’est loggé</T>
            <T v="small" style={{ color: colors.ink2 }}>
              {spot.name}, {relativeDay(daysAgo(draft.daysAgo))}, {duration(draft.minutes)}
              {draft.taggedNames.length ? `, avec ${joinNames(draft.taggedNames)}` : ''}
            </T>
          </View>
          <View style={styles.scrim} />
        </View>

        <View style={[styles.sheet, { marginTop: insets.top + 16 }]} accessibilityViewIsModal onAccessibilityEscape={busy ? undefined : close}>
          <View style={styles.handle} />
          <ScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.sheetContent, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <T v="title" style={{ fontSize: 27, lineHeight: 32 }}>Ton avis sur {spot.name}</T>

            <View style={styles.field}>
              <T v="label">Le monde à l’eau</T>
              <SegmentedChoice label="Le monde à l’eau" value={crowd} onChange={setCrowd} disabled={busy}
                options={(Object.keys(CROWD_LABEL) as Crowd[]).map((value) => ({ value, label: CROWD_LABEL[value] }))} />
            </View>

            <View style={styles.field}>
              <View style={styles.between}>
                <T v="label">Les vagues</T>
                {waves != null && <T v="caption" style={{ color: colors.accent }}>{waves} sur 5, {WAVE_LABEL[waves - 1].toLowerCase()}</T>}
              </View>
              <WaveRating value={waves} onChange={setWaves} disabled={busy} />
            </View>

            <View style={styles.field}>
              <T v="label">Et l’eau ?</T>
              <SegmentedChoice label="Et l’eau ?" value={dirty} onChange={setDirty} disabled={busy}
                options={[{ value: false, label: 'Propre' }, { value: true, label: 'Sale, odeur' }]} />
              <T v="caption" style={styles.privacy}>Visible de toi seul. Sert, anonymisé, au suivi de la qualité de l’eau.</T>
            </View>
            <ErrorText error={error} />
            <View style={{ gap: 8 }}>
              <Button label="Envoyer mon avis" loading={busy} disabled={crowd === null && waves === null && dirty === null} onPress={send} style={{ minHeight: 56 }} />
              <Button kind="ghost" label="Plus tard" disabled={busy} onPress={close} />
            </View>
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  page: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', justifyContent: 'flex-end' },
  background: { ...StyleSheet.absoluteFill, backgroundColor: colors.paper },
  beach: { position: 'absolute', top: 0, left: 0, right: 0, height: 380 },
  done: { position: 'absolute', left: 16, right: 16, borderRadius: 24, padding: 22, gap: 8, backgroundColor: colors.clear },
  check: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, marginBottom: 8 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(14,31,44,0.42)' },
  sheet: { maxHeight: '80%', flexShrink: 1, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: colors.paper, overflow: 'hidden' },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.rule, alignSelf: 'center', marginTop: 10, marginBottom: 20 },
  sheetContent: { paddingHorizontal: 16, gap: 22 },
  field: { gap: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  privacy: { fontSize: 11, lineHeight: 15, color: colors.muted },
});
