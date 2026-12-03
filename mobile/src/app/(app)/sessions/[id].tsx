/**
 * Détail d’une session (maquettes "Détail : ma session" et "Détail : session d’un pote").
 * Propriétaire : avis modifiable, incident sur l’eau et santé (jamais visibles des autres).
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { api } from '@/api/client';
import type { Comment, Crowd, Session, SessionPatch } from '@/api/types';
import { useMe } from '@/auth/session';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { ShakaButton } from '@/components/session-card';
import { Avatar, Button, Card, Choice, ErrorText, IconButton, Loading, T, Tag } from '@/components/ui';
import {
  capitalize,
  compass,
  CROWD_LABEL,
  decimal,
  duration,
  firstName,
  joinNames,
  SYMPTOM_LABEL,
  WAVE_LABEL,
  when,
} from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { colors, fonts, radius } from '@/theme';

export default function SessionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const q = useQuery(() => api.session(Number(id)), `session-${id}`);
  const comments = useQuery(() => api.comments(Number(id)), `comments-${id}`);
  const [error, setError] = useState<string | null>(null);

  const header = (
    <View style={styles.header}>
      <IconButton icon="back" label="Retour" onPress={() => router.back()} />
      <T v="bodyMedium" style={{ flex: 1, textAlign: 'center' }}>
        {q.data ? (q.data.user.id === me.id ? 'Ma session' : `Session de ${firstName(q.data.user.display_name)}`) : ''}
      </T>
      <View style={{ width: 44 }} />
    </View>
  );

  if (!q.data) {
    return (
      <Screen header={header} scroll={false}>
        {q.error ? <ErrorText error={q.error === 'session not found' ? 'Session introuvable.' : q.error} /> : <Loading />}
      </Screen>
    );
  }

  const s = q.data;
  const mine = s.user.id === me.id;

  const patch = async (b: SessionPatch) => {
    setError(null);
    try {
      q.setData(await api.updateSession(s.id, b));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = () => {
    const run = async () => {
      try {
        await api.deleteSession(s.id);
        router.back();
      } catch (e) {
        setError((e as Error).message);
      }
    };
    if (Platform.OS === 'web') return globalThis.confirm?.('Supprimer cette session ?') && run();
    Alert.alert('Supprimer cette session ?', 'Elle disparaîtra aussi du feed de tes potes.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: run },
    ]);
  };

  const c = s.conditions;

  return (
    <Screen header={header} contentStyle={{ gap: 22, paddingTop: 8 }} edges={['top', 'bottom']}>
      <View style={styles.author}>
        <Avatar name={s.user.display_name} warm={!mine} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="strong">{mine ? `${s.user.display_name}, toi` : s.user.display_name}</T>
          <T v="small">
            {capitalize(when(s))}, {s.spot.name}
          </T>
        </View>
      </View>

      {s.title && <T v="title" style={{ fontSize: 30, lineHeight: 33 }}>{s.title}</T>}

      <Card style={styles.metrics}>
        <Metric label="Durée" value={duration(s.duration_min)} note="dans l’eau" />
        <Metric
          label="Houle"
          value={c?.swell_height_m != null ? `${decimal(c.swell_height_m)} m` : '–'}
          note={c?.swell_period_s != null ? `${Math.round(c.swell_period_s)} s` : ''}
        />
        <Metric
          label="Vent"
          value={c?.wind_speed_kmh != null ? `${Math.round(c.wind_speed_kmh)} km/h` : '–'}
          note={c?.wind_direction_deg != null ? compass(c.wind_direction_deg) : ''}
        />
      </Card>

      {s.notes && <T style={{ color: colors.ink2 }}>{s.notes}</T>}

      {s.tagged.length > 0 && (
        <View style={{ gap: 10 }}>
          <T v="label">Avec</T>
          <View style={styles.wrap}>
            {s.tagged.map((t) => (
              <View key={t.id} style={styles.person}>
                <Avatar name={t.display_name} size={30} />
                <T v="bodyMedium" style={{ fontSize: 15 }}>
                  {t.id === me.id ? 'Toi' : firstName(t.display_name)}
                </T>
              </View>
            ))}
          </View>
        </View>
      )}

      <Review session={s} editable={mine} onChange={patch} />

      {mine && <Incident session={s} onChange={patch} />}

      <View style={{ gap: 12 }}>
        {mine ? (
          s.shakas.count > 0 && (
            <View style={styles.shakaLine}>
              <Icon name="shaka" size={18} color={colors.warmInk} />
              <T v="small">
                {s.shakas.count} shaka{s.shakas.count > 1 ? 's' : ''} de {joinNames(s.shakas.recent.map((u) => firstName(u.display_name)))}
                {s.shakas.count > s.shakas.recent.length ? ' et d\'autres' : ''}
              </T>
            </View>
          )
        ) : (
          <View style={{ flexDirection: 'row' }}>
            <ShakaButton session={s} />
          </View>
        )}
        <Comments
          sessionId={s.id}
          items={comments.data ?? []}
          onChange={() => {
            void comments.reload();
            void q.reload();
          }}
        />
      </View>

      <ErrorText error={error} />
      {mine && <Button kind="ghost" icon="trash" label="Supprimer la session" onPress={remove} style={{ alignSelf: 'center' }} />}
    </Screen>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <T v="caption">{label}</T>
      <T style={{ fontFamily: fonts.display, fontSize: 24, letterSpacing: -0.5 }}>{value}</T>
      <T v="caption" style={{ fontFamily: fonts.body }}>
        {note}
      </T>
    </View>
  );
}

function Review({ session: s, editable, onChange }: { session: Session; editable: boolean; onChange: (b: SessionPatch) => void }) {
  if (!editable) {
    if (!s.crowd && !s.wave_quality) return null;
    return (
      <Card>
        <T v="strong">Avis sur {s.spot.name}</T>
        <View style={styles.wrap}>
          {s.crowd && <Tag label={`Le monde à l’eau : ${CROWD_LABEL[s.crowd]}`} />}
          {s.wave_quality != null && <Tag label={`Vagues ${s.wave_quality} sur 5, ${WAVE_LABEL[s.wave_quality - 1]!.toLowerCase()}`} />}
        </View>
      </Card>
    );
  }
  return (
    <Card style={{ gap: 16 }}>
      <T v="strong">Avis sur {s.spot.name}</T>
      <View style={{ gap: 8 }}>
        <T v="label">Le monde à l’eau</T>
        <View style={styles.row}>
          {(Object.keys(CROWD_LABEL) as Crowd[]).map((c) => (
            <Choice key={c} label={CROWD_LABEL[c]} selected={s.crowd === c} onPress={() => onChange({ crowd: s.crowd === c ? null : c })} style={{ flex: 1 }} />
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <T v="label">
          Les vagues{s.wave_quality ? ` : ${s.wave_quality} sur 5, ${WAVE_LABEL[s.wave_quality - 1]!.toLowerCase()}` : ''}
        </T>
        <View style={styles.row}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Choice
              key={n}
              label={String(n)}
              selected={s.wave_quality != null && n <= s.wave_quality}
              onPress={() => onChange({ wave_quality: s.wave_quality === n ? null : n })}
              style={{ flex: 1, paddingHorizontal: 0 }}
            />
          ))}
        </View>
      </View>
    </Card>
  );
}

/** "Signaler un incident sur l’eau" : eau sale, et symptômes après coup. */
function Incident({ session: s, onChange }: { session: Session; onChange: (b: SessionPatch) => void }) {
  const reports = s.health_reports ?? [];
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <T v="strong">Signaler un incident sur l’eau</T>
        <T v="small">Eau sale, odeur, ou souci de santé après la session. Pas affiché dans le feed.</T>
      </View>
      <View style={styles.row}>
        <Choice
          selected={s.water_dirty === true}
          onPress={() => onChange({ water_dirty: s.water_dirty ? false : true })}
          style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="drop" size={18} color={s.water_dirty ? colors.ink : colors.ink2} />
            <T v="bodyMedium" style={{ fontSize: 15 }}>
              {s.water_dirty ? 'Eau sale signalée' : 'Eau sale'}
            </T>
          </View>
        </Choice>
        <Choice selected={false} onPress={() => router.push({ pathname: '/health/[id]', params: { id: s.id } })} style={{ flex: 1 }}>
          <T v="bodyMedium" style={{ fontSize: 15, color: colors.ink2 }}>
            Un souci de santé
          </T>
        </Choice>
      </View>
      {s.health_status === 'ok' && reports.length === 0 && <T v="caption">Tu as indiqué que tout allait bien.</T>}
      {reports.map((r) => (
        <T key={r.id} v="small">
          Signalé : {r.symptoms.map((x) => SYMPTOM_LABEL[x].toLowerCase()).join(', ')}, depuis le {r.onset_date.split('-').reverse().slice(0, 2).join('/')}
        </T>
      ))}
    </Card>
  );
}

function Comments({ sessionId, items, onChange }: { sessionId: number; items: Comment[]; onChange: () => void }) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.comment(sessionId, body.trim());
      setBody('');
      onChange();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      {items.map((c) => (
        <View key={c.id} style={styles.comment}>
          <Avatar name={c.user.display_name} size={30} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="label">{c.user.display_name}</T>
            <T>{c.body}</T>
          </View>
          {c.can_delete && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Supprimer le commentaire"
              hitSlop={8}
              onPress={async () => {
                await api.deleteComment(c.id).catch(() => {});
                onChange();
              }}>
              <Icon name="trash" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
      ))}
      <View style={styles.composer}>
        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder="Ajouter un commentaire…"
          placeholderTextColor={colors.muted}
          style={styles.composerInput}
          maxLength={1000}
          multiline
          accessibilityLabel="Commentaire"
        />
        <IconButton icon="comment" label="Envoyer le commentaire" onPress={busy ? undefined : send} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  metrics: { flexDirection: 'row', gap: 8, padding: 18 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 12,
    borderRadius: 999,
    backgroundColor: colors.paper2,
  },
  shakaLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  comment: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    borderRadius: radius.inner,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.light,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
});
