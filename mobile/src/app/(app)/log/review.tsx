/**
 * Log, étape 3 : avis sur le spot (maquette "Log 3 : avis sur le spot").
 * La spec demande aussi "eau sale ou non" dans ce rapport : ajouté sous les vagues.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import type { Crowd } from '@/api/types';
import { Icon } from '@/components/icon';
import { useCloseLog } from '@/components/log-header';
import { Screen } from '@/components/screen';
import { Button, Card, Choice, ErrorText, T } from '@/components/ui';
import { CROWD_LABEL, daysAgo, duration, relativeDay, WAVE_LABEL } from '@/lib/format';
import { useLogDraft } from '@/lib/log-draft';
import { colors, fonts } from '@/theme';

export default function LogReview() {
  const { draft } = useLogDraft();
  const close = useCloseLog();
  const [crowd, setCrowd] = useState<Crowd | null>(null);
  const [waves, setWaves] = useState<number | null>(null);
  const [dirty, setDirty] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const spot = draft.spot!;

  const send = async () => {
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

  return (
    <Screen
      contentStyle={{ paddingTop: 24, gap: 24 }}
      footer={
        <>
          <Button label="Envoyer mon avis" loading={busy} disabled={!crowd && !waves && dirty === null} onPress={send} />
          <Button kind="ghost" label="Plus tard" onPress={close} />
        </>
      }>
      <View style={styles.done}>
        <View style={styles.check}>
          <Icon name="check" size={26} color={colors.accentInk} strokeWidth={2.4} />
        </View>
        <T v="title">C’est loggé</T>
        <T v="small">
          {spot.name}, {relativeDay(daysAgo(draft.daysAgo))}, {duration(draft.minutes)}
          {draft.tagged.length ? `, avec ${draft.tagged.length} pote${draft.tagged.length > 1 ? 's' : ''}` : ''}
        </T>
      </View>

      <Card style={{ gap: 22, padding: 20 }}>
        <T v="h2">Ton avis sur {spot.name}</T>

        <View style={{ gap: 10 }}>
          <T v="label">Le monde à l’eau</T>
          <View style={styles.row}>
            {(Object.keys(CROWD_LABEL) as Crowd[]).map((c) => (
              <Choice key={c} label={CROWD_LABEL[c]} selected={crowd === c} onPress={() => setCrowd(crowd === c ? null : c)} style={{ flex: 1 }} />
            ))}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <View style={styles.between}>
            <T v="label">Les vagues</T>
            {waves && <T v="caption">{`${waves} sur 5, ${WAVE_LABEL[waves - 1]!.toLowerCase()}`}</T>}
          </View>
          <View style={styles.row}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Choice
                key={n}
                label={String(n)}
                selected={waves !== null && n <= waves}
                onPress={() => setWaves(waves === n ? null : n)}
                style={{ flex: 1, paddingHorizontal: 0 }}
                textStyle={{ fontFamily: fonts.display, fontSize: 18 }}
              />
            ))}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <T v="label">Et l’eau ?</T>
          <View style={styles.row}>
            <Choice label="Propre" selected={dirty === false} onPress={() => setDirty(dirty === false ? null : false)} style={{ flex: 1 }} />
            <Choice label="Sale, odeur" selected={dirty === true} onPress={() => setDirty(dirty === true ? null : true)} style={{ flex: 1 }} />
          </View>
          <T v="caption" style={{ fontFamily: fonts.body }}>
            Visible de toi seul. Sert, anonymisé, au suivi de la qualité de l’eau.
          </T>
        </View>
      </Card>
      <ErrorText error={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  done: { gap: 8, paddingHorizontal: 4 },
  check: {
    width: 48,
    height: 48,
    borderRadius: 999,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  row: { flexDirection: 'row', gap: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});
