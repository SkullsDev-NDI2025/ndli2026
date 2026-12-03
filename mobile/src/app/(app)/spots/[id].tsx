/** Météo du spot : conditions, houle des prochaines heures, marée, spots voisins (maquette "Météo du spot"). */
import { Link, router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, IconButton, Loading, OsmCredit, T } from '@/components/ui';
import { useWeather, WeatherCard } from '@/components/weather-card';
import { clock, CROWD_LABEL, decimal } from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { colors, fonts } from '@/theme';

export default function SpotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => api.spot(Number(id)), `spot-${id}`);
  const spot = q.data;
  const { weather } = useWeather(spot);
  const nearby = useQuery(
    () => (spot ? api.spots({ lat: spot.lat, lon: spot.lon, limit: 6 }) : Promise.resolve([])),
    `nearby-${spot?.id}`,
  );

  const header = (
    <View style={styles.header}>
      <IconButton icon="back" label="Retour" onPress={() => router.back()} />
      <T v="bodyMedium" style={{ flex: 1, textAlign: 'center' }}>
        Météo du spot
      </T>
      <View style={{ width: 44 }} />
    </View>
  );

  if (!spot) return <Screen header={header}>{q.error ? <ErrorText error={q.error} /> : <Loading />}</Screen>;

  const stats = spot.last_7_days;
  const max = Math.max(0.5, ...(weather?.hourly.map((h) => h.swell) ?? [0]));
  const topCrowd = (Object.entries(stats.crowd) as [keyof typeof CROWD_LABEL, number][]).sort((a, b) => b[1] - a[1])[0];

  return (
    <Screen
      header={header}
      contentStyle={{ gap: 20, paddingTop: 4 }}
      footer={
        <Button
          label="Logger une session ici"
          onPress={() => router.push({ pathname: '/log', params: { spotId: String(spot.id) } })}
        />
      }>
      <View style={{ gap: 2, paddingHorizontal: 4 }}>
        <T v="title">{spot.name}</T>
        {spot.region && <T v="small">{spot.region}</T>}
        {spot.osm_ref && <OsmCredit />}
      </View>

      <WeatherCard spot={spot} link={false} />

      {weather && weather.hourly.length > 0 && (
        <Card>
          <View style={styles.between}>
            <T v="strong">Prochaines heures</T>
            <T v="caption">Houle en mètres</T>
          </View>
          <View style={styles.chart}>
            {weather.hourly.map((h, i) => (
              <View key={h.time} style={styles.col}>
                <T v="caption" style={{ color: i === 0 ? colors.ink : colors.muted }}>
                  {decimal(h.swell)}
                </T>
                <View style={[styles.bar, { height: 20 + (h.swell / max) * 86, backgroundColor: i === 0 ? colors.accent : colors.shade2 }]} />
                <T v="caption" style={{ fontSize: 11 }}>
                  {i === 0 ? 'Maint.' : clock(h.time).replace(' 00', '')}
                </T>
              </View>
            ))}
          </View>
        </Card>
      )}

      {weather && weather.tides.length > 0 && (
        <Card>
          <View style={styles.between}>
            <T v="strong">Marée</T>
            {weather.tideRising != null && <T v="caption">{weather.tideRising ? 'Montante' : 'Descendante'}</T>}
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {weather.tides.slice(0, 2).map((t) => (
              <View key={t.time + t.kind} style={{ flex: 1, gap: 2 }}>
                <T v="caption">{t.kind === 'high' ? 'Pleine mer' : 'Basse mer'}</T>
                <T style={{ fontFamily: fonts.display, fontSize: 24 }}>{clock(t.time)}</T>
              </View>
            ))}
          </View>
          <T v="caption" style={{ fontFamily: fonts.body, fontSize: 11 }}>
            Estimation d’après le modèle océanique, peu précise près des côtes : vérifie l’annuaire des marées.
          </T>
        </Card>
      )}

      {stats.sessions > 0 && (
        <Card>
          <T v="strong">Les surfeurs ces 7 derniers jours</T>
          <T v="small">
            {stats.sessions} session{stats.sessions > 1 ? 's' : ''}
            {stats.avg_wave_quality != null ? `, vagues ${decimal(stats.avg_wave_quality)} sur 5` : ''}
            {topCrowd && topCrowd[1] > 0 ? `, le plus souvent « ${CROWD_LABEL[topCrowd[0]].toLowerCase()} »` : ''}
          </T>
        </Card>
      )}

      {!!nearby.data?.length && (
        <View style={{ gap: 12 }}>
          <T v="h2" style={{ paddingHorizontal: 4 }}>
            Autour de {spot.name}
          </T>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {nearby.data
              .filter((n) => n.id !== spot.id)
              .slice(0, 5)
              .map((n, i) => (
                <Link key={n.id} href={{ pathname: '/spots/[id]', params: { id: n.id } }} asChild>
                  <Pressable style={[styles.row, i > 0 && styles.rowBorder]}>
                    <Icon name="pin" size={18} color={colors.muted} />
                    <T v="bodyMedium" style={{ flex: 1 }}>
                      {n.name}
                    </T>
                    {n.distance_km != null && <T v="caption">{decimal(n.distance_km)} km</T>}
                    <Icon name="chevronRight" size={18} color={colors.muted} />
                  </Pressable>
                </Link>
              ))}
          </Card>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  col: { flex: 1, alignItems: 'center', gap: 6 },
  bar: { width: '100%', borderRadius: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule },
});
