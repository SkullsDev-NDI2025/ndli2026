/** Log, étape 2 : titre, potes, description, photos (maquette "Log 2 : photos et potes"). */
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/api/client';
import type { User } from '@/api/types';
import { useSession } from '@/auth/session';
import { Icon } from '@/components/icon';
import { LogHeader } from '@/components/log-header';
import { Screen } from '@/components/screen';
import { SessionPhotoPicker } from '@/components/session-photo-picker';
import { Button, ErrorText, Field, T } from '@/components/ui';
import { duration, firstName, initials, isoDate, relativeDay } from '@/lib/format';
import { useLogDraft } from '@/lib/log-draft';
import { useInputScroll } from '@/lib/use-input-scroll';
import { getWeather, toConditions } from '@/lib/weather';
import { colors, fonts } from '@/theme';

/** Heure de début estimée : la session vient de se terminer. */
function startTimeEndingNow(minutes: number) {
  const start = new Date(Date.now() - minutes * 60_000);
  if (start.getDate() !== new Date().getDate()) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(start.getHours())}:${p(Math.floor(start.getMinutes() / 5) * 5)}`;
}

function defaultTitle(spotName: string, sessionDate: string) {
  const h = new Date().getHours();
  const part = sessionDate !== isoDate() ? 'Session' : h < 11 ? 'Session du matin' : h < 18 ? "Session de l’après-midi" : 'Session du soir';
  return `${part} à ${spotName}`;
}

export default function LogDetails() {
  const { draft, update } = useLogDraft();
  const keyboardScroll = useInputScroll();
  const titleInput = useRef<ComponentRef<typeof TextInput>>(null);
  const notesInput = useRef<ComponentRef<typeof TextInput>>(null);
  const { refreshMe } = useSession();
  const [friends, setFriends] = useState<User[]>([]);
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const spot = draft.spot!;

  useEffect(() => {
    if (!draft.title) update({ title: defaultTitle(spot.name, draft.sessionDate) });
    // Seuls les amis (suivi mutuel) peuvent être tagués.
    api.following().then((f) => setFriends(f.filter((u) => u.follows_me))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (id: number) =>
    update({ tagged: draft.tagged.includes(id) ? draft.tagged.filter((x) => x !== id) : [...draft.tagged, id] });

  const save = async (withDetails: boolean) => {
    if (busy || preparingPhotos) return;
    setBusy(withDetails ? 'save' : 'skip');
    setError(null);
    try {
      const details = {
        title: withDetails ? draft.title.trim() || null : null,
        notes: withDetails ? draft.notes.trim() || null : null,
        tagged_user_ids: withDetails ? draft.tagged : [],
      };
      const base = {
        spot_id: spot.id,
        session_date: draft.sessionDate,
        start_time: draft.sessionDate === isoDate() ? startTimeEndingNow(draft.minutes) : null,
        duration_min: draft.minutes,
        ...details,
      };
      let sessionId = draft.sessionId;
      if (sessionId) {
        await api.updateSession(sessionId, base);
      } else {
        // Relevé météo du moment (sessions du jour seulement), utile aux stats de l’association.
        const conditions =
          draft.sessionDate === isoDate() ? await getWeather(spot.lat, spot.lon).then(toConditions).catch(() => null) : null;
        const s = await api.createSession({ ...base, conditions });
        sessionId = s.id;
        update({ sessionId: s.id });
      }
      const photos = [...draft.photos];
      for (let i = 0; i < photos.length; i++) {
        const photo = photos[i];
        if (photo.uploadedId) continue;
        const uploaded = await api.addSessionPhoto(sessionId, photo.key, photo.data);
        photos[i] = { ...photo, uploadedId: uploaded.id };
        update({ photos: [...photos] });
      }
      update({ taggedNames: withDetails ? friends.filter((f) => draft.tagged.includes(f.id)).map((f) => firstName(f.display_name)) : [] });
      void refreshMe();
      router.push('/log/review');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      scrollViewProps={keyboardScroll.scrollViewProps}
      header={<LogHeader step={2} mode="back" />}
      contentStyle={{ paddingTop: 24, gap: 22 }}
      footer={
        <>
          <Button label="Valider le log" loading={busy === 'save'} disabled={!!busy || preparingPhotos} onPress={() => save(true)} />
          <Button kind="ghost" label="Passer cette étape" loading={busy === 'skip'} disabled={!!busy || preparingPhotos} onPress={() => save(false)} />
        </>
      }>
      <View style={{ gap: 6, paddingHorizontal: 4 }}>
        <T v="small">
          {spot.name}, {relativeDay(draft.sessionDate)}, {duration(draft.minutes)}
        </T>
        <T v="title" style={{ fontSize: 30, lineHeight: 32 }}>
          Un souvenir de la session ?
        </T>
      </View>

      <Field label="Titre" value={draft.title} onChangeText={(title) => update({ title })} maxLength={80}
        inputRef={titleInput} onFocus={() => keyboardScroll.focus(titleInput.current)} onBlur={() => keyboardScroll.blur(titleInput.current)} />

      <View style={{ gap: 10 }}>
        <T v="label" style={{ paddingHorizontal: 4 }}>
          Avec qui ?
        </T>
        <View style={styles.chips}>
          {friends.map((f) => {
            const on = draft.tagged.includes(f.id);
            return (
              <Pressable
                key={f.id}
                onPress={() => toggle(f.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.friend, on ? styles.friendOn : styles.friendOff]}>
                <View style={[styles.friendAvatar, { backgroundColor: on ? colors.light : colors.paper3 }]}>
                  <Text style={styles.friendInitials}>{initials(f.display_name)}</Text>
                </View>
                <Text style={[styles.friendName, on && { color: colors.warmInk, fontFamily: fonts.bodySemi }]}>
                  {firstName(f.display_name)}
                </Text>
                {on && <Icon name="check" size={16} color={colors.warmInk} strokeWidth={2.4} />}
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => router.push('/friends')}
            accessibilityRole="button"
            accessibilityLabel="Chercher un autre pote"
            style={styles.addFriend}>
            <Icon name="plus" size={20} strokeWidth={2} />
          </Pressable>
        </View>
        {friends.length === 0 && <T v="small" style={{ paddingHorizontal: 4 }}>Ajoute des potes pour les taguer (vous devez vous suivre mutuellement).</T>}
      </View>

      <Field
        label="Description"
        inputRef={notesInput}
        onFocus={() => keyboardScroll.focus(notesInput.current)}
        onBlur={() => keyboardScroll.blur(notesInput.current)}
        onContentSizeChange={keyboardScroll.reveal}
        hint="Facultatif"
        value={draft.notes}
        onChangeText={(notes) => update({ notes })}
        multiline
        maxLength={500}
        placeholder="Les sets, la session, le café après…"
      />

      <SessionPhotoPicker photos={draft.photos} onChange={(photos) => update({ photos })} disabled={!!busy}
        onBusyChange={setPreparingPhotos} onRemove={async (photo) => {
          if (photo.uploadedId && draft.sessionId) await api.deleteSessionPhoto(draft.sessionId, photo.uploadedId);
          update({ photos: draft.photos.filter((p) => p.key !== photo.key) });
        }} />
      <ErrorText error={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  friend: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 14,
    borderRadius: 999,
  },
  friendOn: { backgroundColor: colors.warmSoft, borderWidth: 1.5, borderColor: colors.warm },
  friendOff: { backgroundColor: colors.paper2 },
  friendAvatar: { width: 34, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  friendInitials: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.ink2 },
  friendName: { fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink2 },
  addFriend: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: colors.paper2,
    borderWidth: 1,
    borderColor: colors.rule,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
