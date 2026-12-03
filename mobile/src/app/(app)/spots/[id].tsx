/** Fiche spot : en-tête plage, conditions, prévisions, marée et spots voisins. */
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import { useMe, useSession } from '@/auth/session';
import { Icon, type IconName } from '@/components/icon';
import { NearbyMap } from '@/components/nearby-map';
import { Screen } from '@/components/screen';
import { SwellForecast, TideForecast } from '@/components/spot-forecast';
import { SpotTabBar } from '@/components/tab-bar';
import { Button, ErrorText, IconButton, Loading, MeteoCredit, OsmCredit, T } from '@/components/ui';
import { useWeather } from '@/components/weather-card';
import { compass, decimal } from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { SKY_IMAGES, wetsuit } from '@/lib/weather';
import { colors, fonts, maxContentWidth, shadowCard } from '@/theme';

export default function SpotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { setMe } = useSession();
  const insets = useSafeAreaInsets();
  const [saving, setSaving] = useState(false);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const q = useQuery(() => api.spot(Number(id)), `spot-${id}`);
  const spot = q.data;
  const { weather: w, error: weatherError } = useWeather(spot);
  const nearby = useQuery(
    () => (spot ? api.spots({ lat: spot.lat, lon: spot.lon, limit: 6 }) : Promise.resolve([])),
    `nearby-${spot?.id}`,
  );
  const back = () => router.canGoBack() ? router.back() : router.replace('/home');
  const favorite = me.favorite_spot?.id === spot?.id;
  const toggleFavorite = async () => {
    if (!spot || saving) return;
    setSaving(true);
    setFavoriteError(null);
    try {
      setMe(await api.updateMe({ favorite_spot_id: favorite ? null : spot.id }));
    } catch (e) {
      setFavoriteError(e instanceof Error ? e.message : 'Impossible de modifier le favori.');
    } finally {
      setSaving(false);
    }
  };

  if (!spot) return (
    <Screen header={<View style={{ padding: 16 }}><IconButton icon="back" label="Retour" onPress={back} /></View>}>
      {q.error ? <ErrorText error={q.error} /> : <Loading />}
    </Screen>
  );

  return (
    <View style={styles.root}>
      <View style={styles.page}>
        <ScrollView key={spot.id} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View style={[styles.hero, { height: 320 + Math.max(0, insets.top - 28) }]}>
            <Image source={SKY_IMAGES[w?.sky ?? 'soleil']} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
            <View style={[styles.controls, { paddingTop: Math.max(insets.top, 28) + 24 }]}>
              <IconButton icon="back" label="Retour" onPress={back} style={styles.roundButton} />
              <Pressable onPress={toggleFavorite} disabled={saving} accessibilityRole="button"
                accessibilityLabel={favorite ? 'Retirer des favoris' : 'Définir comme spot favori'}
                accessibilityState={{ selected: favorite, disabled: saving }} style={styles.roundButton}>
                {saving ? <ActivityIndicator color={colors.accent} /> : <Icon name="star" color={favorite ? colors.accent : colors.ink2} fill={favorite ? colors.accent : 'none'} />}
              </Pressable>
            </View>
          </View>

          <View style={styles.content}>
            <View style={[styles.conditions, shadowCard]}>
              <View style={styles.identity}>
                <View style={{ flex: 1, gap: 4 }}>
                  <T v="title" style={{ fontSize: 32 }}>{spot.name}</T>
                  {!!spot.region && <T v="small" style={{ fontSize: 15 }}>{spot.region}</T>}
                </View>
                <View style={styles.skyChip}><T v="caption" style={{ color: colors.ink2 }}>{w?.skyLabel ?? (weatherError ? 'Indisponible' : 'Chargement…')}</T></View>
              </View>
              {favoriteError && <ErrorText error={favoriteError} />}
              {!w ? (
                <View style={styles.weatherLoading}>
                  {weatherError ? <T v="small">Impossible de charger la météo pour le moment.</T> : <ActivityIndicator color={colors.accent} />}
                </View>
              ) : (
                <>
                  <View style={styles.swellRow}>
                    <View style={{ gap: 5 }}>
                      <T v="label" style={{ color: colors.muted }}>Houle</T>
                      <Text style={styles.swell}>{w.swellHeight != null ? decimal(w.swellHeight) : '–'}<Text style={styles.unit}> m</Text></Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 5, paddingBottom: 8 }}>
                      <T v="bodyMedium" style={{ fontSize: 18 }}>{w.swellPeriod != null ? `${Math.round(w.swellPeriod)} s` : '–'}</T>
                      {w.swellDirection != null && <View style={styles.direction}><Direction degrees={w.swellDirection} /><T v="small" accessibilityLabel={compass(w.swellDirection)}>{shortCompass(w.swellDirection)}</T></View>}
                    </View>
                  </View>
                  <View style={styles.metrics}>
                    <Metric icon="wind" label="Vent" value={w.windSpeed != null ? `${Math.round(w.windSpeed)} km/h` : '–'} note={w.windDirection != null ? compass(w.windDirection) : ''} degrees={w.windDirection} />
                    <Metric icon="thermometer" label="Eau" value={w.waterTemp != null ? `${Math.round(w.waterTemp)} °C` : '–'} note={w.waterTemp != null ? wetsuit(w.waterTemp) : ''} />
                    <Metric icon="sun" label="Air" value={w.airTemp != null ? `${Math.round(w.airTemp)} °C` : '–'} note={w.airNote} />
                  </View>
                </>
              )}
            </View>

            {w && w.hourly.length > 0 && <SwellForecast weather={w} />}
            {w && (w.tideLevels.length > 1 || w.tides.length > 0) && <TideForecast weather={w} />}
            <NearbyMap spot={spot} nearby={nearby.data ?? []} />
            {nearby.error && <ErrorText error={nearby.error} />}
            <Button label="Logger une session ici" style={{ minHeight: 52 }}
              onPress={() => router.push({ pathname: '/log', params: { spotId: String(spot.id) } })} />
            <View style={{ gap: 4 }}>
              {w && <MeteoCredit />}
              {spot.osm_ref && <OsmCredit />}
            </View>
          </View>
        </ScrollView>
        <SpotTabBar />
      </View>
    </View>
  );
}

function Direction({ degrees }: { degrees: number }) {
  return <View style={styles.directionCircle}><View style={{ transform: [{ rotate: `${degrees + 90}deg` }] }}><Icon name="arrow" size={14} color={colors.accent} /></View></View>;
}

function shortCompass(degrees: number) {
  return ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'][Math.round(((degrees % 360) + 360) % 360 / 22.5) % 16];
}

function Metric({ icon, label, value, note, degrees }: { icon: IconName; label: string; value: string; note: string; degrees?: number | null }) {
  return (
    <View style={styles.metric} accessibilityLabel={`${label} : ${value}, ${note}`}>
      <Icon name={icon} size={20} color={colors.muted} />
      <T v="bodyMedium" style={{ fontSize: 17 }}>{value}</T>
      <View style={styles.direction}>
        {degrees != null && <Direction degrees={degrees} />}
        <T v="small" style={{ fontSize: 12, flexShrink: 1 }}>{note}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  page: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  scroll: { paddingBottom: 20 },
  hero: { backgroundColor: colors.shade },
  controls: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  roundButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.light, backgroundColor: colors.clear, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 16, marginTop: -120, gap: 30 },
  conditions: { borderRadius: 24, backgroundColor: colors.light, padding: 20, paddingBottom: 18, gap: 14 },
  identity: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: colors.rule },
  skyChip: { borderRadius: 30, backgroundColor: colors.accentSoft, paddingHorizontal: 12, paddingVertical: 7 },
  weatherLoading: { minHeight: 170, justifyContent: 'center', alignItems: 'center' },
  swellRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  swell: { fontFamily: fonts.displayLight, fontSize: 64, lineHeight: 64, letterSpacing: -2.7, color: colors.ink },
  unit: { fontSize: 28, letterSpacing: -0.5 },
  direction: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  directionCircle: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  metrics: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: colors.rule, paddingTop: 14 },
  metric: { flex: 1, gap: 4 },
});
