/** Signaler un souci de santé après une session (modale). */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import type { Symptom } from '@/api/types';
import { useMe, useSession } from '@/auth/session';
import { Screen } from '@/components/screen';
import { Button, Card, Choice, ErrorText, Field, IconButton, Loading, T } from '@/components/ui';
import { isoDate, relativeDay, SYMPTOM_LABEL } from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { colors } from '@/theme';

/** Jours possibles pour l’apparition : du jour de la session à aujourd’hui (max 5). */
function onsetOptions(sessionDate: string) {
  const out: string[] = [];
  const d = new Date(`${sessionDate}T12:00:00`);
  const today = isoDate();
  while (out.length < 5) {
    const iso = isoDate(d);
    if (iso > today) break;
    out.push(iso);
    d.setDate(d.getDate() + 1);
  }
  return out.length ? out : [today];
}

export default function HealthReport() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { setMe } = useSession();
  const q = useQuery(() => api.session(Number(id)), `session-${id}`);
  const [symptoms, setSymptoms] = useState<Symptom[]>([]);
  const [onset, setOnset] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const header = (
    <View style={styles.header}>
      <T v="title" style={{ fontSize: 28, flex: 1 }}>
        Un souci après la session ?
      </T>
      <IconButton icon="close" label="Fermer" onPress={() => router.back()} />
    </View>
  );

  if (!me.health_consent) {
    return (
      <Screen
        header={header}
        contentStyle={{ gap: 16 }}
        footer={
          <Button
            label="Activer le suivi santé"
            onPress={async () => {
              try {
                setMe(await api.updateMe({ health_consent: true }));
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
        }>
        <T style={{ color: colors.ink2 }}>
          Pour signaler un symptôme, active d’abord le suivi santé. Tes réponses restent visibles de toi seul ;
          l’association ne reçoit que des chiffres agrégés par spot, à partir de 5 surfeurs.
        </T>
        <ErrorText error={error} />
      </Screen>
    );
  }

  if (!q.data) return <Screen header={header}>{q.error ? <ErrorText error={q.error} /> : <Loading />}</Screen>;
  const s = q.data;
  const days = onsetOptions(s.session_date);

  const toggle = (x: Symptom) => setSymptoms((cur) => (cur.includes(x) ? cur.filter((y) => y !== x) : [...cur, x]));

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.reportHealth(s.id, { symptoms, onset_date: onset ?? days[0]!, notes: notes.trim() || undefined });
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Screen
      header={header}
      contentStyle={{ gap: 22 }}
      footer={<Button label="Envoyer" loading={busy} disabled={symptoms.length === 0} onPress={send} />}>
      <T v="small">
        Session à {s.spot.name}, {relativeDay(s.session_date)}.
      </T>

      <View style={{ gap: 10 }}>
        <T v="label">Ce que tu ressens</T>
        <View style={styles.grid}>
          {(Object.keys(SYMPTOM_LABEL) as Symptom[]).map((x) => (
            <Choice key={x} label={SYMPTOM_LABEL[x]} selected={symptoms.includes(x)} onPress={() => toggle(x)} style={styles.half} />
          ))}
        </View>
      </View>

      <View style={{ gap: 10 }}>
        <T v="label">Depuis quand ?</T>
        <View style={styles.grid}>
          {days.map((d, i) => (
            <Choice
              key={d}
              label={i === 0 ? 'Le jour même' : i === 1 ? 'Le lendemain' : relativeDay(d)}
              selected={(onset ?? days[0]) === d}
              onPress={() => setOnset(d)}
            />
          ))}
        </View>
      </View>

      <Field label="Précisions" hint="Facultatif" value={notes} onChangeText={setNotes} multiline maxLength={2000} />

      <Card>
        <T v="small">
          Visible de toi seul. L’association ne reçoit que des chiffres agrégés par spot et par mois. Ce n’est pas un
          avis médical : si les symptômes persistent, consulte un médecin.
        </T>
      </Card>
      <ErrorText error={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  half: { flexBasis: '47%', flexGrow: 1 },
});
