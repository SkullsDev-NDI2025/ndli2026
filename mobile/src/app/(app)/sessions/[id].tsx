/** Détail fidèle aux prototypes Session.dc.html et SessionPote.dc.html. */
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import type { Comment, Crowd, Session, SessionPatch } from '@/api/types';
import { useMe } from '@/auth/session';
import { Icon } from '@/components/icon';
import { SegmentedChoice, WaveRating } from '@/components/review-controls';
import { Screen } from '@/components/screen';
import { ShakaButton } from '@/components/session-card';
import { SpotTabBar } from '@/components/tab-bar';
import { Avatar, Button, ErrorText, Field, IconButton, Loading, T } from '@/components/ui';
import { capitalize, clock, compass, CROWD_LABEL, decimal, duration, firstName, initials, joinNames, relativeDay, SYMPTOM_LABEL, WAVE_LABEL } from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { SKY_IMAGES } from '@/lib/weather';
import { colors, fonts, maxContentWidth, radius, shadowCard } from '@/theme';

export default function SessionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SessionContent key={id} id={Number(id)} />;
}

function SessionContent({ id }: { id: number }) {
  const me = useMe();
  const insets = useSafeAreaInsets();
  const q = useQuery(() => api.session(id), `session-${id}`);
  const comments = useQuery(() => api.comments(id), `comments-${id}`);
  const [panel, setPanel] = useState<'edit' | 'incident' | 'comments' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const back = () => router.canGoBack() ? router.back() : router.replace('/home');

  if (!q.data) return (
    <Screen header={<View style={{ padding: 16 }}><IconButton icon="back" label="Retour" onPress={back} /></View>}>
      {q.error ? <ErrorText error={q.error} /> : <Loading />}
    </Screen>
  );
  const s = q.data;
  const mine = s.user.id === me.id;
  const c = s.conditions;
  const companions = s.tagged.filter((t) => t.id !== s.user.id);
  const openPanel = (next: typeof panel) => { setError(null); setPanel(next); };
  const patch = async (body: SessionPatch) => {
    setError(null);
    try {
      q.setData(await api.updateSession(s.id, body));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  const remove = () => {
    const run = async () => {
      try {
        await api.deleteSession(s.id);
        setPanel(null);
        back();
      } catch (e) { setError((e as Error).message); }
    };
    if (Platform.OS === 'web') return globalThis.confirm?.('Supprimer cette session ?') && void run();
    Alert.alert('Supprimer cette session ?', 'Elle disparaîtra aussi du feed de tes potes.', [
      { text: 'Annuler', style: 'cancel' }, { text: 'Supprimer', style: 'destructive', onPress: run },
    ]);
  };

  return (
    <View style={styles.root}>
      <View style={styles.page}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
          <View style={[styles.hero, { height: 250 + Math.max(0, insets.top - 28) }]}>
            <Image source={SKY_IMAGES.soleil} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
            <View style={[styles.controls, { top: Math.max(52, insets.top + 16) }]}>
              <IconButton icon="back" label="Retour" onPress={back} style={[styles.clear, styles.backButton]} />
              {mine && <Pressable onPress={() => openPanel('edit')} accessibilityRole="button" style={[styles.clear, styles.editButton]}>
                <Icon name="edit" size={18} strokeWidth={1.8} /><T v="bodyMedium" style={{ fontSize: 15 }}>Modifier</T>
              </Pressable>}
            </View>
          </View>

          <View style={[styles.sessionCard, shadowCard]}>
            <View style={styles.author}>
              <View style={[styles.authorAvatar, !mine && styles.friendAvatar]}>
                <T style={[styles.authorInitials, !mine && { color: colors.warmInk }]}>{initials(s.user.display_name)}</T>
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <T v="strong" style={{ fontSize: 15, lineHeight: 18 }}>{s.user.display_name}{mine ? ', toi' : ''}</T>
                <T v="small" style={{ fontSize: 13, lineHeight: 16 }}>
                  {capitalize(relativeDay(s.session_date))}{s.start_time ? ` à ${clock(s.start_time)}` : ''}, {s.spot.name}
                </T>
              </View>
            </View>
            <T style={styles.title}>{s.title || `Session à ${s.spot.name}`}</T>
            <View style={styles.metrics}>
              <Metric label="Durée" value={duration(s.duration_min)} note="dans l’eau" />
              <Metric label="Houle" value={c?.swell_height_m != null ? `${decimal(c.swell_height_m)} m` : '–'} note={c?.swell_period_s != null ? `${Math.round(c.swell_period_s)} s` : ''} />
              <Metric label="Vent" value={c?.wind_speed_kmh != null ? `${Math.round(c.wind_speed_kmh)} km/h` : '–'} note={c?.wind_direction_deg != null ? compass(c.wind_direction_deg) : ''} />
            </View>
            {!!s.notes && <T style={styles.notes}>{s.notes}</T>}
            {companions.length > 0 && <View style={styles.companions}>
              <T v="small">Avec</T>
              {companions.map((t) => <View key={t.id} style={styles.person}>
                <View style={styles.personAvatar}><T style={styles.personInitials}>{initials(t.display_name)}</T></View>
                <T v="bodyMedium" style={{ fontSize: 14, color: colors.warmInk }}>{t.id === me.id ? 'Toi' : firstName(t.display_name)}</T>
              </View>)}
            </View>}
          </View>

          <View style={styles.photo} accessibilityLabel="Photo de session">
            <Icon name="camera" size={26} color={colors.muted} strokeWidth={1.5} />
            <T v="small" style={{ fontSize: 13 }}>Photo de session</T>
          </View>

          <View style={styles.review}>
            <T v="h2">Avis sur {s.spot.name}</T>
            <View style={styles.reviewGrid}>
              <ReviewValue label="Le monde à l’eau" value={s.crowd ? CROWD_LABEL[s.crowd] : 'Non renseigné'} />
              <ReviewValue label="Les vagues" value={s.wave_quality != null ? `${s.wave_quality} sur 5, ${WAVE_LABEL[s.wave_quality - 1].toLowerCase()}` : 'Non renseigné'} />
            </View>
          </View>

          {mine && <Pressable accessibilityRole="button" accessibilityLabel="Signaler un incident sur l’eau" onPress={() => openPanel('incident')} style={[styles.incident, shadowCard]}>
            <View style={styles.incidentIcon}><Icon name="incident" size={20} color={colors.warmInk} strokeWidth={1.9} /></View>
            <View style={{ flex: 1, gap: 3 }}>
              <T v="strong">Signaler un incident sur l’eau</T>
              <T v="small" style={{ fontSize: 13, lineHeight: 18 }}>Eau sale, odeur, ou souci de santé après la session. Pas affiché dans le feed.</T>
            </View>
            <Icon name="chevronRight" size={20} color={colors.muted} />
          </Pressable>}

          <View style={styles.reactions}>
            {mine ? s.shakas.count > 0 && <View style={styles.shakaLine}>
              <View style={styles.shakaCount}><Icon name="shaka" size={18} color={colors.warmInk} /><T v="strong" style={{ fontSize: 14, color: colors.warmInk }}>{s.shakas.count}</T></View>
              <T v="small" style={{ flex: 1 }}>{s.shakas.recent.length ? `Shakas de ${joinNames(s.shakas.recent.map((u) => firstName(u.display_name)))}${s.shakas.count > s.shakas.recent.length ? ' et d’autres' : ''}` : `${s.shakas.count} shaka${s.shakas.count > 1 ? 's' : ''}`}</T>
            </View> : <ShakaButton key={`${s.id}-${s.shakas.count}`} session={s} />}
            {(!mine || s.comment_count > 0) && <Pressable accessibilityRole="button" accessibilityLabel={`Voir les commentaires, ${s.comment_count}`} onPress={() => openPanel('comments')} style={styles.commentButton}>
              <Icon name="comment" size={18} /><T v="bodyMedium" style={{ fontSize: 15 }}>{s.comment_count}</T>
            </Pressable>}
          </View>
        </ScrollView>
        <SpotTabBar active={mine ? 'profile' : 'home'} />
      </View>

      {panel === 'edit' && mine && <EditSession session={s} error={error} onClose={() => setPanel(null)} onSave={async (body) => { if (await patch(body)) setPanel(null); }} onRemove={remove} />}
      {panel === 'incident' && mine && <Incident session={s} error={error} onChange={patch} onClose={() => setPanel(null)} />}
      {panel === 'comments' && <Sheet title="Commentaires" onClose={() => setPanel(null)}>
        <ErrorText error={comments.error} />
        <Comments sessionId={s.id} items={comments.data ?? []} onChange={() => { void comments.reload(); void q.reload(); }} />
      </Sheet>}
    </View>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <View style={{ flex: 1, gap: 4 }}>
    <T v="caption">{label}</T>
    <T v="bodyMedium" style={{ fontSize: 18, lineHeight: 22 }}>{value}</T>
    {!!note && <T v="small" style={{ fontSize: 13, lineHeight: 16 }}>{note}</T>}
  </View>;
}

function ReviewValue({ label, value }: { label: string; value: string }) {
  return <View style={{ flex: 1, gap: 2 }}><T v="caption">{label}</T><T v="bodyMedium" style={{ fontSize: 17 }}>{value}</T></View>;
}

function Sheet({ title, children, onClose, busy = false }: { title: string; children: ReactNode; onClose: () => void; busy?: boolean }) {
  const insets = useSafeAreaInsets();
  return <Modal transparent animationType="slide" onRequestClose={busy ? undefined : onClose}>
    <KeyboardAvoidingView style={styles.sheetBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : onClose} accessibilityLabel="Fermer" />
      <View style={[styles.sheet, { marginTop: insets.top + 16 }]} accessibilityViewIsModal>
        <View style={styles.sheetHeader}><T v="h2" style={{ flex: 1 }}>{title}</T><IconButton icon="close" label="Fermer" onPress={busy ? undefined : onClose} /></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 4, paddingBottom: Math.max(insets.bottom, 20), gap: 20 }}>
          {children}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

function EditSession({ session: s, error, onSave, onClose, onRemove }: { session: Session; error: string | null; onSave: (body: SessionPatch) => Promise<void>; onClose: () => void; onRemove: () => void }) {
  const [title, setTitle] = useState(s.title ?? '');
  const [notes, setNotes] = useState(s.notes ?? '');
  const [minutes, setMinutes] = useState(String(s.duration_min));
  const [crowd, setCrowd] = useState(s.crowd);
  const [waves, setWaves] = useState(s.wave_quality);
  const [dirty, setDirty] = useState(s.water_dirty ?? null);
  const [busy, setBusy] = useState(false);
  const validDuration = /^\d+$/.test(minutes) && Number(minutes) >= 15 && Number(minutes) <= 600;
  const save = async () => {
    if (busy || !validDuration) return;
    setBusy(true);
    try { await onSave({ title: title.trim() || null, notes: notes.trim() || null, duration_min: Number(minutes), crowd, wave_quality: waves, water_dirty: dirty }); }
    finally { setBusy(false); }
  };
  return <Sheet title="Modifier la session" onClose={onClose} busy={busy}>
    <Field label="Titre" value={title} onChangeText={setTitle} maxLength={80} editable={!busy} />
    <Field label="Durée en minutes" hint="15 à 600 min" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" maxLength={3} editable={!busy} />
    <Field label="Description" hint="Facultatif" value={notes} onChangeText={setNotes} maxLength={500} multiline editable={!busy} />
    <View style={{ gap: 8 }}><T v="label">Le monde à l’eau</T><SegmentedChoice label="Le monde à l’eau" options={(Object.keys(CROWD_LABEL) as Crowd[]).map((value) => ({ value, label: CROWD_LABEL[value] }))} value={crowd} onChange={setCrowd} disabled={busy} /></View>
    <View style={{ gap: 8 }}><T v="label">Les vagues{waves ? ` : ${waves} sur 5, ${WAVE_LABEL[waves - 1].toLowerCase()}` : ''}</T><WaveRating value={waves} onChange={setWaves} disabled={busy} /></View>
    <View style={{ gap: 8 }}><T v="label">Et l’eau ?</T><SegmentedChoice label="Et l’eau ?" options={[{ value: false, label: 'Propre' }, { value: true, label: 'Sale, odeur' }]} value={dirty} onChange={setDirty} disabled={busy} /></View>
    <ErrorText error={error} />
    <Button label="Enregistrer les modifications" onPress={save} loading={busy} disabled={!validDuration} />
    <Button kind="ghost" icon="trash" label="Supprimer la session" onPress={onRemove} disabled={busy} />
  </Sheet>;
}

function Incident({ session: s, error, onChange, onClose }: { session: Session; error: string | null; onChange: (body: SessionPatch) => Promise<boolean>; onClose: () => void }) {
  const [dirty, setDirty] = useState(s.water_dirty ?? null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try { if (await onChange({ water_dirty: dirty })) onClose(); } finally { setBusy(false); }
  };
  return <Sheet title="Signaler un incident sur l’eau" onClose={onClose} busy={busy}>
    <T v="small">Eau sale, odeur, ou souci de santé après la session. Pas affiché dans le feed.</T>
    <View style={{ gap: 8 }}><T v="label">Et l’eau ?</T><SegmentedChoice label="Et l’eau ?" options={[{ value: false, label: 'Propre' }, { value: true, label: 'Sale, odeur' }]} value={dirty} onChange={setDirty} disabled={busy} /></View>
    {s.health_status === 'ok' && !s.health_reports?.length && <T v="small">Tu as indiqué que tout allait bien.</T>}
    {s.health_reports?.map((r) => <T key={r.id} v="small">Signalé : {r.symptoms.map((x) => SYMPTOM_LABEL[x].toLowerCase()).join(', ')}, depuis le {r.onset_date.split('-').reverse().slice(0, 2).join('/')}</T>)}
    <ErrorText error={error} />
    <Button label="Enregistrer l’état de l’eau" onPress={save} loading={busy} />
    <Button kind="secondary" label="Un souci de santé" disabled={busy} onPress={() => { onClose(); router.push({ pathname: '/health/[id]', params: { id: s.id } }); }} />
  </Sheet>;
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
  root: { flex: 1, backgroundColor: colors.paper },
  page: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  hero: { backgroundColor: colors.shade },
  controls: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clear: { backgroundColor: colors.clear, borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', ...shadowCard },
  backButton: { width: 44, height: 44, borderRadius: 22 },
  editButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sessionCard: { marginHorizontal: 16, marginTop: -96, borderRadius: 22, padding: 20, gap: 16, backgroundColor: '#FFFEFB' },
  author: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  authorInitials: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.accentHi },
  friendAvatar: { backgroundColor: colors.warmSoft },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 29.4, letterSpacing: -0.896 },
  metrics: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: colors.rule, paddingTop: 14 },
  notes: { color: colors.ink2, fontSize: 16, lineHeight: 24.8 },
  companions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: colors.rule, paddingTop: 14 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3, paddingLeft: 3, paddingRight: 12, borderRadius: 999, backgroundColor: colors.warmSoft },
  personAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.light, alignItems: 'center', justifyContent: 'center' },
  personInitials: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.warmInk },
  photo: { marginHorizontal: 16, marginTop: 16, height: 200, borderRadius: 22, backgroundColor: colors.paper3, alignItems: 'center', justifyContent: 'center', gap: 8 },
  review: { paddingTop: 24, paddingHorizontal: 20, gap: 10 },
  reviewGrid: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: colors.rule, paddingTop: 12 },
  incident: { marginTop: 24, marginHorizontal: 16, borderRadius: 22, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.light, borderWidth: 1, borderColor: colors.warmSoft },
  incidentIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.warmSoft, alignItems: 'center', justifyContent: 'center' },
  reactions: { paddingTop: 24, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  shakaLine: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  shakaCount: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.warmSoft },
  commentButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 999, backgroundColor: colors.paper2 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(14,31,44,0.42)' },
  sheet: { width: '100%', maxWidth: maxContentWidth, maxHeight: '90%', alignSelf: 'center', borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.paper, overflow: 'hidden' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 20, paddingBottom: 12 },
  comment: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  composerInput: { flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, borderRadius: radius.inner, borderWidth: 1, borderColor: colors.rule, backgroundColor: colors.light, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
});
