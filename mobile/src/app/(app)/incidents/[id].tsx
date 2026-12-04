/** Signalement privé : catégories, précisions, santé consentie et contact. */
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { api } from '@/api/client';
import type { IncidentCategory, Session, Symptom } from '@/api/types';
import { useMe } from '@/auth/session';
import { Icon } from '@/components/icon';
import { SegmentedChoice } from '@/components/review-controls';
import { Screen } from '@/components/screen';
import { SessionDateField } from '@/components/session-date-field';
import { Button, ErrorText, Field, IconButton, Loading, Pill, T } from '@/components/ui';
import { clock, isoDate, relativeDay, SYMPTOM_LABEL } from '@/lib/format';
import { INCIDENT_LABEL } from '@/lib/incidents';
import { useInputScroll } from '@/lib/use-input-scroll';
import { useQuery } from '@/lib/use-query';
import { colors } from '@/theme';

const requestKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
const back = () => router.canGoBack() ? router.back() : router.replace('/profile');
export default function ReportIncident() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => api.session(Number(id)), `incident-session-${id}`);
  return q.data ? <IncidentForm key={id} session={q.data} /> : <Screen>
    <IconButton icon="back" label="Retour à la session" onPress={back} />
    {q.error ? <ErrorText error={q.error} /> : <Loading />}
  </Screen>;
}
function IncidentForm({ session: s }: { session: Session }) {
  const me = useMe();
  const keyboard = useInputScroll();
  const notesInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [categories, setCategories] = useState<IncidentCategory[]>([]);
  const [notes, setNotes] = useState('');
  const [sick, setSick] = useState<boolean | null>(null);
  const [symptoms, setSymptoms] = useState<Symptom[]>([]);
  const [onset, setOnset] = useState(isoDate());
  const [healthConsent, setHealthConsent] = useState(false);
  const [contact, setContact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Même clé après une réponse perdue ; une modification du formulaire démarre une nouvelle soumission.
  const submission = useRef<{ payload: string; key: string } | null>(null);
  const blocked = busy;
  const ready = (categories.length > 0 || (sick === true && symptoms.length > 0))
    && (sick !== true || (symptoms.length > 0 && healthConsent && onset >= s.session_date)) && !blocked;
  const send = async () => {
    if (!ready) return;
    setBusy(true); setError(null);
    try {
      const body = {
        categories, notes: notes.trim() || undefined,
        contact_allowed: contact, share_identity: true as const,
        symptoms: sick ? symptoms : [], onset_date: sick ? onset : undefined, health_consent: sick ? healthConsent : false,
      };
      const payload = JSON.stringify(body);
      if (submission.current?.payload !== payload) submission.current = { payload, key: requestKey() };
      const incident = await api.reportIncident(s.id, { ...body, request_key: submission.current.key });
      router.replace({ pathname: '/incidents/sent/[id]', params: { id: incident.id } });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  if (s.user.id !== me.id) return <Screen><T>Tu peux signaler un incident depuis tes propres sessions.</T><Button label="Retour" onPress={back} /></Screen>;
  return <Screen scrollViewProps={keyboard.scrollViewProps}
    header={<View style={styles.header}><IconButton icon="back" label="Retour à la session" onPress={busy ? undefined : back} style={{ backgroundColor: colors.paper2 }} /><T v="strong">Signaler un incident</T></View>}
    contentStyle={{ paddingTop: 20, gap: 24 }}
    footer={<Button label={categories.length || (sick && symptoms.length) ? 'Envoyer le signalement' : 'Choisis au moins un type'} loading={busy} disabled={!ready} onPress={send} style={{ minHeight: 56 }} />}>
    <View style={{ gap: 12, paddingHorizontal: 4 }}>
      <T v="title" style={{ fontSize: 30 }}>Qu’as-tu constaté ?</T>
      <View style={styles.row}><Pill icon="pin" label={s.spot.name} /><Pill icon="calendar" label={`${relativeDay(s.session_date)}${s.start_time ? `, ${clock(s.start_time)}` : ''}`} /></View>
    </View>
    <View style={styles.grid} accessibilityLabel="Type d’incident, plusieurs choix possibles">
      {(Object.keys(INCIDENT_LABEL) as IncidentCategory[]).map((category) => {
        const selected = categories.includes(category);
        return <Pressable key={category} disabled={blocked} accessibilityRole="button" accessibilityState={{ selected }}
          onPress={() => setCategories(selected ? categories.filter((c) => c !== category) : [...categories, category])}
          style={[styles.category, selected && styles.categoryOn]}>
          <T v="bodyMedium" style={{ flex: 1, fontSize: 15, color: selected ? colors.warmInk : colors.ink2 }}>{INCIDENT_LABEL[category]}</T>
          {selected && <Icon name="check" color={colors.warmInk} size={18} strokeWidth={2.4} />}
        </Pressable>;
      })}
    </View>
    <Field label="Précisions" hint="Facultatif" value={notes} onChangeText={setNotes} multiline maxLength={1000} editable={!blocked}
      placeholder="Où exactement, depuis quand, quelle étendue…" inputRef={notesInput}
      onFocus={() => keyboard.focus(notesInput.current)} onBlur={() => keyboard.blur(notesInput.current)} onContentSizeChange={keyboard.reveal} />
    <View style={{ gap: 10 }}>
      <T v="label">Tu as été malade après ?</T>
      <SegmentedChoice label="Malade après la session" options={[{ value: false, label: 'Non' }, { value: true, label: 'Oui' }]} value={sick} onChange={setSick} disabled={blocked} />
      {sick && <View style={styles.health}>
        <View style={styles.row}>{(Object.keys(SYMPTOM_LABEL) as Symptom[]).map((symptom) => {
          const checked = symptoms.includes(symptom);
          return <Pressable key={symptom} accessibilityRole="checkbox" accessibilityLabel={SYMPTOM_LABEL[symptom]} accessibilityState={{ checked, disabled: blocked }} disabled={blocked}
            onPress={() => setSymptoms(checked ? symptoms.filter((x) => x !== symptom) : [...symptoms, symptom])}
            style={[styles.symptom, checked && styles.categoryOn]}>
            <T v="bodyMedium" style={{ fontSize: 14, color: checked ? colors.warmInk : colors.ink2 }}>{SYMPTOM_LABEL[symptom]}</T>
          </Pressable>;
        })}</View>
        <T v="label">Depuis quand ?</T><SessionDateField value={onset} onChange={(value) => { if (!blocked) setOnset(value); }} />
        {onset < s.session_date && <ErrorText error="La date d’apparition doit être le jour de la session ou après." />}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: healthConsent, disabled: blocked }} disabled={blocked}
          onPress={() => setHealthConsent(!healthConsent)} style={styles.consent}>
          <View style={[styles.checkbox, healthConsent && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
            {healthConsent && <Icon name="check" size={16} color={colors.accentInk} strokeWidth={2.5} />}
          </View>
          <T v="label" style={{ flex: 1 }}>J’accepte de joindre ces symptômes à ce signalement pour l’association</T>
        </Pressable>
        <T v="small">Cet accord vaut pour ce signalement. Tes symptômes ne sont jamais visibles par tes potes ni par ton assistant IA.</T>
      </View>}
    </View>
    <View style={styles.contact}><View style={{ flex: 1, gap: 2 }}><T v="strong">L’asso peut me recontacter</T><T v="small">Par e-mail, à {me.email}</T></View>
      <Switch value={contact} onValueChange={setContact} disabled={blocked} accessibilityLabel="Accepter d’être recontacté" trackColor={{ false: colors.rule, true: colors.accent }} thumbColor={colors.light} />
    </View>
    <T v="small">En envoyant, tu partages avec l’association ton nom, la position du spot, la date et l’heure de la session, les catégories et précisions. Ton e-mail est partagé seulement si tu acceptes d’être recontacté. Le signalement n’apparaît pas dans le feed.</T>
    <ErrorText error={error} />
  </Screen>;
}
const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  category: { flexBasis: '47%', flexGrow: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 16, backgroundColor: colors.paper2, borderWidth: 1.5, borderColor: 'transparent' },
  categoryOn: { backgroundColor: colors.warmSoft, borderColor: colors.warm },
  symptom: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', backgroundColor: colors.light, borderWidth: 1.5, borderColor: 'transparent' },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderWidth: 1.5, borderColor: colors.muted, borderRadius: 5, justifyContent: 'center', alignItems: 'center' },
  health: { padding: 14, gap: 12, borderRadius: 16, backgroundColor: colors.paper2 },
  contact: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.rule },
});
