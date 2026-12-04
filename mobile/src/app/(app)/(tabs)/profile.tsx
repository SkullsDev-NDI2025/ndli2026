/** Profil : saison, suivi santé, dernières sessions, spots (maquette "Profil"). */
import { Image } from 'expo-image';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import type { Session } from '@/api/types';
import { useMe, useSession } from '@/auth/session';
import { Icon, type IconName } from '@/components/icon';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, IconButton, T, Tag } from '@/components/ui';
import { capitalize, duration, firstName, initials, joinNames, relativeDay } from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { colors, fonts, shadowCard } from '@/theme';

const MONTHS = ['j', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd'];

export default function Profile() {
  const me = useMe();
  const { setMe, signOut } = useSession();
  const stats = useQuery(() => api.myStats(), 'stats');
  const recent = useQuery(() => api.mySessions(), 'my-sessions');
  const pending = useQuery(() => api.pendingHealthChecks(), 'health-checks');
  const [settings, setSettings] = useState(false);
  const [healthBusy, setHealthBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const s = stats.data;
  const toCheck = pending.data?.[0];

  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([stats.reload(), recent.reload(), pending.reload()]);
    } finally {
      setRefreshing(false);
    }
  };

  const answerOk = async (session: Session) => {
    if (healthBusy) return;
    setHealthBusy(true);
    setError(null);
    try {
      await api.healthOk(session.id);
      await pending.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setHealthBusy(false);
    }
  };

  const toggleConsent = async () => {
    const run = async () => {
      try {
        setMe(await api.updateMe({ health_consent: !me.health_consent }));
        await pending.reload();
      } catch (e) {
        setError((e as Error).message);
      }
    };
    if (!me.health_consent) return run();
    const msg = "Tu ne recevras plus de suivi santé après tes sessions. Tes réponses passées sont conservées pour les statistiques anonymes.";
    if (Platform.OS === 'web') return globalThis.confirm?.(msg) && run();
    Alert.alert('Désactiver le suivi santé ?', msg, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Désactiver', style: 'destructive', onPress: run },
    ]);
  };

  const toggleSharing = async () => {
    setError(null);
    try { setMe(await api.updateMe({ share_sessions: !me.share_sessions })); }
    catch (e) { setError((e as Error).message); }
  };

  const togglePublic = async () => {
    const run = async () => {
      setError(null);
      try { setMe(await api.updateMe({ public_profile: !me.public_profile })); }
      catch (e) { setError((e as Error).message); }
    };
    if (me.public_profile) return run();
    const msg = 'Tes sessions seront visibles par tout le monde, même sans compte. Ta santé et la qualité de l’eau restent privées.';
    if (Platform.OS === 'web') return globalThis.confirm?.(msg) && run();
    Alert.alert('Rendre ton profil public ?', msg, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Rendre public', onPress: run },
    ]);
  };

  return (
    <Screen
      edges={['top']}
      contentStyle={{ paddingTop: 40, gap: 28 }}
      refreshing={refreshing}
      onRefresh={refresh}>
      <View style={styles.identity}>
        <View style={styles.identityTop}>
          <View style={[styles.avatar, shadowCard]} accessibilityLabel={me.display_name}>
            <Image source={require('@/assets/images/lit.png')} style={styles.avatarTexture} contentFit="cover" />
            <T style={styles.initials}>{initials(me.display_name)}</T>
          </View>
          <IconButton icon="settings" label="Réglages du profil" onPress={() => setSettings(true)} style={{ backgroundColor: colors.paper2 }} />
        </View>
        <View style={{ gap: 4 }}>
          <T v="title">{me.display_name}</T>
          <Pressable onPress={() => router.push({ pathname: '/spots/pick', params: { for: 'favorite' } })} accessibilityRole="button">
            <T v="small" style={{ fontSize: 15 }}>
              Spot maison : {me.favorite_spot ? `${me.favorite_spot.name}${me.favorite_spot.region ? `, ${me.favorite_spot.region.split(',')[0]}` : ''}` : 'à choisir'}
            </T>
          </Pressable>
        </View>
      </View>

      <View style={styles.stats}>
        <Stat value={s ? String(s.sessions) : '–'} label={`sessions en ${s?.year ?? new Date().getFullYear()}`} />
        <Stat value={s ? `${Math.round(s.minutes / 60)} h` : '–'} label="dans l’eau" />
        <Stat value={s ? String(s.spots) : '–'} label="spots surfés" />
      </View>

      {toCheck && (
        <Card style={styles.health}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={styles.healthIcon}><Icon name="drop" size={20} color={colors.accent} /></View>
            <View style={{ flex: 1, gap: 4 }}>
              <T v="strong">{toCheck.spot.name}, {relativeDay(toCheck.session_date)} : tout va bien ?</T>
              <T v="small" style={{ color: colors.ink2, lineHeight: 21 }}>
                Un souci de santé depuis ? Dis-le, ça aide l’asso à suivre la qualité de l’eau.
              </T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="secondary" label="Tout va bien" loading={healthBusy} onPress={() => answerOk(toCheck)} style={{ flex: 1, minHeight: 44 }} />
            <Button label="Signaler" disabled={healthBusy}
              onPress={() => router.push({ pathname: '/health/[id]', params: { id: toCheck.id } })}
              style={{ flex: 1, minHeight: 44 }} />
          </View>
        </Card>
      )}
      <ErrorText error={error ?? stats.error ?? recent.error ?? pending.error} />

      <View style={{ gap: 24, paddingHorizontal: 4 }}>
        <View style={styles.between}>
          <T v="h2">Ta saison</T>
          <T v="small">Sessions par mois</T>
        </View>
        <View style={styles.chart} accessibilityLabel={`Sessions par mois : ${s?.by_month.join(', ') ?? ''}`}>
          <View style={styles.chartBaseline} />
          {(s?.by_month ?? Array(12).fill(0)).map((n, i) => {
            const max = Math.max(1, ...(s?.by_month ?? [1]));
            const current = i === new Date().getMonth() && s?.year === new Date().getFullYear();
            return (
              <View key={i} style={styles.barCol}>
                <View style={styles.barTrack}>
                  <View style={[styles.bar, { height: n ? Math.max(6, (n / max) * 82) : 3 }, current && styles.currentBar]}>
                    {n > 0 && <Image source={require('@/assets/images/lit.png')} style={styles.barTexture} contentFit="cover" />}
                  </View>
                </View>
                <T v="caption" style={[{ fontSize: 11 }, current && styles.currentMonth]}>{MONTHS[i]}</T>
              </View>
            );
          })}
        </View>
      </View>

      {!!recent.data?.length && (
        <View style={{ gap: 12 }}>
          <T v="h2" style={{ paddingHorizontal: 4 }}>
            Dernières sessions
          </T>
          <View style={{ paddingHorizontal: 4 }}>
            {recent.data.slice(0, 3).map((x) => (
              <Link key={x.id} href={{ pathname: '/sessions/[id]', params: { id: x.id } }} asChild>
                <Pressable style={StyleSheet.flatten([styles.sessionRow, styles.sessionBorder])}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="strong">{x.spot.name}</T>
                    <T v="small">
                      {capitalize(relativeDay(x.session_date))}, {duration(x.duration_min)}
                      {x.tagged.filter((u) => u.id !== me.id).length > 0 ? `, avec ${joinNames(x.tagged.filter((u) => u.id !== me.id).map((u) => firstName(u.display_name)))}` : ''}
                    </T>
                  </View>
                  {x.wave_quality != null && <Tag label={`Vagues ${x.wave_quality} sur 5`} />}
                </Pressable>
              </Link>
            ))}
          </View>
        </View>
      )}

      {!!s?.top_spots.length && (
        <View style={{ gap: 12 }}>
          <T v="h2" style={{ paddingHorizontal: 4 }}>
            Tes spots
          </T>
          <View style={styles.spots}>
            {s.top_spots.map(({ spot }) => (
              <Link key={spot.id} href={{ pathname: '/spots/[id]', params: { id: spot.id } }} asChild>
                <Pressable style={StyleSheet.flatten([styles.spotChip, spot.id === me.favorite_spot?.id && styles.favoriteChip])}>
                  {spot.id === me.favorite_spot?.id && <Icon name="star" size={14} color={colors.accentInk} fill={colors.accentInk} />}
                  <T v="bodyMedium" style={{ fontSize: 14, color: spot.id === me.favorite_spot?.id ? colors.accentInk : colors.ink2 }}>
                    {spot.name}
                  </T>
                </Pressable>
              </Link>
            ))}
          </View>
        </View>
      )}

      <Modal visible={settings} transparent animationType="slide" onRequestClose={() => setSettings(false)}>
        <View style={styles.settingsBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSettings(false)} accessibilityLabel="Fermer les réglages" />
          <View style={styles.settingsSheet} accessibilityViewIsModal>
            <View style={styles.between}>
              <T v="h2">Réglages</T>
              <IconButton icon="close" label="Fermer les réglages" onPress={() => setSettings(false)} />
            </View>
            <Row icon="user" label="Trouver des potes" onPress={() => { setSettings(false); router.push('/friends'); }} />
            <Row icon="lock" label="Connecter une IA" onPress={() => { setSettings(false); router.push('/mcp-access'); }} border />
            <Row icon="shield" label="Suivi santé après les sessions" value={me.health_consent ? 'Activé' : 'Désactivé'} onPress={toggleConsent} border />
            <Row icon="waves" label="Partage avec l’association" value={me.share_sessions ? 'Activé' : 'Désactivé'} onPress={toggleSharing} border />
            <Row icon="shaka" label="Profil public" value={me.public_profile ? 'Activé' : 'Désactivé'} onPress={togglePublic} border />
            <Row icon="logout" label="Se déconnecter" onPress={() => {
              setError(null);
              void signOut().catch((e: Error) => setError(e.message));
            }} border danger />
            <ErrorText error={error} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={[styles.stat, shadowCard]}>
      <T style={{ fontFamily: fonts.display, fontSize: 32, lineHeight: 35, letterSpacing: -0.8 }}>{value}</T>
      <T v="small" style={{ fontSize: 13, lineHeight: 17 }}>{label}</T>
    </View>
  );
}

function Row({
  icon,
  label,
  value,
  onPress,
  border,
  danger,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress: () => void;
  border?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.sessionRow, border && styles.rowBorder]}>
      <Icon name={icon} size={20} color={danger ? colors.danger : colors.ink2} />
      <T v="bodyMedium" style={[{ flex: 1 }, danger && { color: colors.danger }]}>
        {label}
      </T>
      {value && <T v="caption">{value}</T>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  identity: { gap: 18, paddingHorizontal: 4 },
  identityTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.shade, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarTexture: { position: 'absolute', width: 240, height: 240, left: -60, top: -50 },
  initials: { fontFamily: fonts.display, fontSize: 28 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, padding: 14, gap: 2, minHeight: 98, borderRadius: 20, backgroundColor: colors.light },
  health: { backgroundColor: colors.light, borderWidth: 1, borderColor: colors.accentSoft, padding: 18, gap: 14 },
  healthIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 124 },
  chartBaseline: { position: 'absolute', left: 0, right: 0, bottom: 27, borderBottomWidth: 1, borderBottomColor: colors.rule },
  barCol: { flex: 1, alignItems: 'center', gap: 10, height: '100%' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', paddingBottom: 14 },
  bar: { width: '100%', borderRadius: 6, overflow: 'hidden', backgroundColor: colors.paper3 },
  barTexture: { position: 'absolute', width: 240, height: 240, left: -65, top: -55 },
  currentBar: { borderWidth: 2, borderColor: colors.accent },
  currentMonth: { color: colors.accent, fontFamily: fonts.bodySemi },
  sessionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingVertical: 12 },
  sessionBorder: { borderBottomWidth: 1, borderBottomColor: colors.rule },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule },
  spots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 4 },
  spotChip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.paper2 },
  favoriteChip: { backgroundColor: colors.accent },
  settingsBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(14,31,44,0.4)' },
  settingsSheet: { backgroundColor: colors.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 40, gap: 8, width: '100%', maxWidth: 520, alignSelf: 'center' },
});
