/** Log, étape 1 : durée (maquette "Log 1 : durée"). */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import { Icon } from '@/components/icon';
import { LogHeader } from '@/components/log-header';
import { Screen } from '@/components/screen';
import { Button, Choice, Pill, T } from '@/components/ui';
import { duration } from '@/lib/format';
import { useLogDraft } from '@/lib/log-draft';
import { colors, fonts } from '@/theme';

const QUICK = [45, 60, 90, 120];
const DAY_LABEL = ["Aujourd’hui", 'Hier', 'Avant-hier'] as const;

export default function LogDuration() {
  const { draft, update } = useLogDraft();
  const { spotId } = useLocalSearchParams<{ spotId?: string }>();

  // Ouvert depuis "Logger une session ici" sur une fiche spot.
  useEffect(() => {
    if (spotId && Number(spotId) !== draft.spot?.id) {
      api.spot(Number(spotId)).then((spot) => update({ spot })).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotId]);

  const setMinutes = (m: number) => update({ minutes: Math.min(600, Math.max(15, m)) });

  return (
    <Screen
      header={<LogHeader step={1} mode="close" />}
      contentStyle={{ paddingTop: 28, gap: 20 }}
      footer={<Button label="Continuer" disabled={!draft.spot} onPress={() => router.push('/log/details')} />}>
      <View style={styles.pills}>
        <Pill icon="pin" label={draft.spot ? draft.spot.name : 'Choisir un spot'} onPress={() => router.push('/log/spot')} />
        <Pill
          icon="calendar"
          label={DAY_LABEL[draft.daysAgo]}
          onPress={() => update({ daysAgo: ((draft.daysAgo + 1) % 3) as 0 | 1 | 2 })}
        />
      </View>

      <T v="title">Combien de temps dans l’eau ?</T>

      <View style={styles.center}>
        <View style={styles.stepper}>
          <Stepper icon="minus" label="Retirer 15 minutes" onPress={() => setMinutes(draft.minutes - 15)} />
          <T style={styles.value} accessibilityLiveRegion="polite">
            {duration(draft.minutes)}
          </T>
          <Stepper icon="plus" label="Ajouter 15 minutes" onPress={() => setMinutes(draft.minutes + 15)} />
        </View>
        <View style={styles.quick} accessibilityLabel="Durées rapides">
          {QUICK.map((m) => (
            <Choice key={m} label={duration(m)} selected={draft.minutes === m} onPress={() => setMinutes(m)} style={{ flex: 1 }} />
          ))}
        </View>
      </View>
    </Screen>
  );
}

function Stepper({ icon, label, onPress }: { icon: 'plus' | 'minus'; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.stepButton, pressed && { transform: [{ scale: 0.95 }] }]}>
      <Icon name={icon} size={24} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 4 },
  center: { flex: 1, justifyContent: 'center', gap: 28, paddingHorizontal: 4 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepButton: {
    width: 56,
    height: 56,
    borderRadius: 999,
    backgroundColor: colors.paper2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: { fontFamily: fonts.displayLight, fontSize: 64, lineHeight: 70, letterSpacing: -2.8 },
  quick: { flexDirection: 'row', gap: 8 },
});
