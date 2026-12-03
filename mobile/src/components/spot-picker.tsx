/**
 * Recherche de spot : par nom ou région, ou autour de soi (GPS).
 * Si le spot manque (base de spots encore jeune), on peut l’ajouter à sa position.
 */
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { api } from '@/api/client';
import type { Spot } from '@/api/types';
import { colors, fonts, radius } from '@/theme';

import { Icon } from './icon';
import { Button, ErrorText, OsmCredit, T } from './ui';

type Coords = { lat: number; lon: number };

export function SpotPicker({ onPick, selectedId }: { onPick: (spot: Spot) => void; selectedId?: number | null }) {
  const [q, setQ] = useState('');
  const [here, setHere] = useState<Coords | null>(null);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api
        .spots({ q: q.trim() || undefined, lat: here?.lat, lon: here?.lon, limit: 30 })
        .then((s) => alive && (setSpots(s), setError(null)))
        .catch((e) => alive && setError(e.message));
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, here]);

  const locate = async () => {
    setLocating(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Autorise la localisation pour voir les spots autour de toi.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setHere({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    } catch {
      setError('Position indisponible.');
    } finally {
      setLocating(false);
    }
  };

  const addHere = async () => {
    if (!here || !q.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const [place] = await Location.reverseGeocodeAsync({ latitude: here.lat, longitude: here.lon }).catch(() => []);
      const region = [place?.city, place?.subregion ?? place?.region].filter(Boolean).join(', ') || undefined;
      const spot = await api.createSpot({
        name: q.trim(),
        region,
        country: place?.isoCountryCode ?? 'FR',
        lat: here.lat,
        lon: here.lon,
      });
      onPick(spot);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAdding(false);
    }
  };

  return (
    <View style={{ flex: 1, gap: 12 }}>
      <View style={styles.search}>
        <Icon name="search" size={20} color={colors.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="La Nord, Hossegor, Biarritz…"
          placeholderTextColor={colors.muted}
          style={styles.input}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Rechercher un spot"
        />
      </View>
      <Button
        kind="secondary"
        icon="locate"
        label={here ? 'Triés par distance' : 'Autour de moi'}
        loading={locating}
        onPress={locate}
        style={{ minHeight: 44 }}
      />
      <ErrorText error={error} />
      <FlatList
        data={spots}
        keyExtractor={(s) => String(s.id)}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => onPick(item)}
            accessibilityRole="button"
            accessibilityState={{ selected: item.id === selectedId }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.paper2 }]}>
            <Icon name="pin" size={20} color={item.id === selectedId ? colors.accent : colors.muted} />
            <View style={{ flex: 1 }}>
              <T v="strong" style={item.id === selectedId && { color: colors.accent }}>
                {item.name}
              </T>
              {item.region && <T v="small">{item.region}</T>}
            </View>
            {item.distance_km != null && <T v="caption">{item.distance_km.toFixed(1).replace('.', ',')} km</T>}
            {item.id === selectedId && <Icon name="check" size={20} color={colors.accent} strokeWidth={2.2} />}
          </Pressable>
        )}
        ListFooterComponent={
          <View style={styles.footer}>
            {q.trim().length > 1 && (
              <>
                <T v="small">Ton spot n’est pas dans la liste ?</T>
                {here ? (
                  <Button kind="ghost" label={`Ajouter « ${q.trim()} » à ma position`} loading={adding} onPress={addHere} />
                ) : (
                  <T v="small">Active « Autour de moi » sur place pour l’ajouter à ta position.</T>
                )}
              </>
            )}
            {spots.some((s) => s.osm_ref) && <OsmCredit />}
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: radius.inner,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.light,
  },
  input: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 17, color: colors.ink, minHeight: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 4, minHeight: 56 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.rule },
  footer: { paddingTop: 16, gap: 4, alignItems: 'flex-start' },
});
