/** Profil : saison, suivi santé, dernières sessions, spots (maquette "Profil"). */
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import type { Session } from '@/api/types';
import { useMe, useSession } from '@/auth/session';
import { Icon, type IconName } from '@/components/icon';
import { Screen } from '@/components/screen';
import { Avatar, Button, Card, ErrorText, T } from '@/components/ui';
import { capitalize, duration, relativeDay } from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { colors, fonts } from '@/theme';

const MONTHS = ['j', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd'];

export default function Profile() {
  const me = useMe();
  const { setMe, signOut } = useSession();
  const stats = useQuery(() => api.myStats(), 'stats');
  const recent = useQuery(() => api.mySessions(), 'my-sessions');
  const pending = useQuery(() => api.pendingHealthChecks(), 'health-checks');
  const [error, setError] = useState<string | null>(null);

  const s = stats.data;
  const toCheck = pending.data?.[0];

  const answerOk = async (session: Session) => {
    try {
      await api.healthOk(session.id);
      await pending.reload();
    } catch (e) {
      setError((e as Error).message);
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

  return (
    <Screen
      edges={['top']}
      contentStyle={{ paddingTop: 20, gap: 24 }}
      refreshing={stats.loading && !!stats.data}
      onRefresh={() => {
        void stats.reload();
        void recent.reload();
        void pending.reload();
      }}>
      <View style={styles.identity}>
        <Avatar name={me.display_name} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="title" style={{ fontSize: 30 }}>
            {me.display_name}
          </T>
          <Pressable onPress={() => router.push({ pathname: '/spots/pick', params: { for: 'favorite' } })} accessibilityRole="button">
            <T v="small">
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
          <T v="strong">
            {toCheck.spot.name}, {relativeDay(toCheck.session_date)} : tout va bien ?
          </T>
          <T v="small" style={{ color: colors.ink2 }}>
            Un souci de santé depuis ? Dis-le, ça aide l’asso à suivre la qualité de l’eau.
          </T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Tout va bien" onPress={() => answerOk(toCheck)} style={{ flex: 1, minHeight: 48 }} />
            <Button
              kind="secondary"
              label="Signaler"
              onPress={() => router.push({ pathname: '/health/[id]', params: { id: toCheck.id } })}
              style={{ flex: 1, minHeight: 48 }}
            />
          </View>
        </Card>
      )}
      <ErrorText error={error} />

      <View style={{ gap: 12 }}>
        <T v="h2" style={{ paddingHorizontal: 4 }}>
          Ta saison
        </T>
        <Card>
          <T v="caption">Sessions par mois</T>
          <View style={styles.chart} accessibilityLabel={`Sessions par mois : ${s?.by_month.join(', ') ?? ''}`}>
            {(s?.by_month ?? Array(12).fill(0)).map((n, i) => {
              const max = Math.max(1, ...(s?.by_month ?? [1]));
              const current = i === new Date().getMonth() && s?.year === new Date().getFullYear();
              return (
                <View key={i} style={styles.barCol}>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.bar,
                        { height: `${Math.max(4, (n / max) * 100)}%`, backgroundColor: current ? colors.accent : n ? colors.shade2 : colors.paper3 },
                      ]}
                    />
                  </View>
                  <T v="caption" style={{ fontSize: 11 }}>
                    {MONTHS[i]}
                  </T>
                </View>
              );
            })}
          </View>
        </Card>
      </View>

      {!!recent.data?.length && (
        <View style={{ gap: 12 }}>
          <T v="h2" style={{ paddingHorizontal: 4 }}>
            Dernières sessions
          </T>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {recent.data.slice(0, 3).map((x, i) => (
              <Link key={x.id} href={{ pathname: '/sessions/[id]', params: { id: x.id } }} asChild>
                <Pressable style={[styles.sessionRow, i > 0 && styles.rowBorder]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="strong">{x.spot.name}</T>
                    <T v="small">
                      {capitalize(relativeDay(x.session_date))}, {duration(x.duration_min)}
                    </T>
                  </View>
                  {x.wave_quality != null && <T v="caption">Vagues {x.wave_quality} sur 5</T>}
                  <Icon name="chevronRight" size={18} color={colors.muted} />
                </Pressable>
              </Link>
            ))}
          </Card>
        </View>
      )}

      {!!s?.top_spots.length && (
        <View style={{ gap: 12 }}>
          <T v="h2" style={{ paddingHorizontal: 4 }}>
            Tes spots
          </T>
          <View style={styles.spots}>
            {s.top_spots.map(({ spot, sessions }) => (
              <Link key={spot.id} href={{ pathname: '/spots/[id]', params: { id: spot.id } }} asChild>
                <Pressable style={styles.spotChip}>
                  <Icon name="pin" size={16} color={colors.ink2} />
                  <T v="bodyMedium" style={{ fontSize: 15 }}>
                    {spot.name}
                  </T>
                  <T v="caption">{sessions}</T>
                </Pressable>
              </Link>
            ))}
          </View>
        </View>
      )}

      <Card style={{ gap: 0, paddingVertical: 4 }}>
        <Row icon="user" label="Trouver des potes" onPress={() => router.push('/friends')} />
        <Row
          icon="shield"
          label="Suivi santé après les sessions"
          value={me.health_consent ? 'Activé' : 'Désactivé'}
          onPress={toggleConsent}
          border
        />
        <Row icon="logout" label="Se déconnecter" onPress={signOut} border danger />
      </Card>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T style={{ fontFamily: fonts.display, fontSize: 30, letterSpacing: -0.8 }}>{value}</T>
      <T v="caption">{label}</T>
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
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 4 },
  stats: { flexDirection: 'row', gap: 12, paddingHorizontal: 4 },
  health: { backgroundColor: colors.warmSoft, borderWidth: 1, borderColor: colors.warm },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 120 },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 6 },
  sessionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule },
  spots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spotChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.paper2,
  },
});
