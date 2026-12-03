/** Onb3 : choix et enregistrement du spot favori, avec aperçu météo réel. */
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/api/client';
import type { Spot } from '@/api/types';
import { useMe, useSession } from '@/auth/session';
import { Icon } from '@/components/icon';
import { OnboardingFrame, OnboardingHeader } from '@/components/onboarding';
import { Button, ErrorText, MeteoCredit, OsmCredit, T } from '@/components/ui';
import { useWeather } from '@/components/weather-card';
import { decimal } from '@/lib/format';
import { SKY_IMAGES } from '@/lib/weather';
import { colors, fonts, shadowCard } from '@/theme';

type Coords = { lat: number; lon: number };

export default function OnboardingSpot() {
  const me = useMe();
  const { setMe } = useSession();
  const [selected, setSelected] = useState<Spot | null>(me.favorite_spot);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<Coords | null>(null);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const { weather, error: weatherError } = useWeather(selected);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setSearchError(null);
      api.spots({ q: query.trim() || undefined, lat: coords?.lat, lon: coords?.lon, limit: 4 })
        .then((results) => {
          if (!alive) return;
          setSpots(results);
          setSelected((current) => current ?? results[0] ?? null);
        })
        .catch((e: Error) => { if (alive) setSearchError(e.message); })
        .finally(() => { if (alive) setLoading(false); });
    }, 200);
    return () => { alive = false; clearTimeout(timer); };
  }, [query, coords, retry]);

  const locate = async () => {
    if (locating) return;
    setLocating(true);
    setError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') { setError('Localisation refusée. Tu peux rechercher ton spot par son nom.'); return; }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setCoords({ lat: position.coords.latitude, lon: position.coords.longitude });
      setQuery('');
    } catch { setError('Position indisponible. Recherche ton spot par son nom.'); }
    finally { setLocating(false); }
  };
  const next = async () => {
    if (!selected || saving) return;
    setSaving(true);
    setError(null);
    try {
      setMe(await api.updateMe({ favorite_spot_id: selected.id }));
      router.push('/onboarding/sharing');
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <OnboardingFrame header={<OnboardingHeader step={1} />} contentStyle={{ paddingTop: 24 }}
      footer={<Button label="C’est mon spot" disabled={!selected} loading={saving} onPress={next} />}>
      <View style={styles.searchSection}>
        <T style={styles.title}>Ton spot favori ?</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={styles.search}>
            <Icon name="search" size={20} color={colors.muted} />
            <TextInput accessibilityLabel="Rechercher un spot" placeholder="Rechercher un spot" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" style={styles.input} editable={!saving} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Spots autour de moi" disabled={locating || saving} onPress={locate} style={styles.locate}>
            {locating ? <ActivityIndicator color={colors.accent} /> : <Icon name="navigation" size={22} color={colors.accent} strokeWidth={1.9} />}
          </Pressable>
        </View>
      </View>
      <View style={styles.results} accessibilityRole="radiogroup" accessibilityLabel="Choix du spot favori">
        <T v="caption" style={{ paddingVertical: 8 }}>{query.trim() ? 'Résultats de recherche' : coords ? 'Autour de toi' : 'Spots à découvrir'}</T>
        {loading ? <ActivityIndicator color={colors.accent} style={{ padding: 20 }} /> : searchError ? <View style={{ gap: 8 }}>
          <ErrorText error={searchError} /><Button kind="ghost" label="Réessayer" onPress={() => setRetry((n) => n + 1)} />
        </View> : spots.map((spot) => (
          <Pressable key={spot.id} accessibilityRole="radio" accessibilityLabel={`${spot.name}${spot.region ? `, ${spot.region}` : ''}`} accessibilityState={{ checked: selected?.id === spot.id }} aria-checked={selected?.id === spot.id} onPress={() => setSelected(spot)} disabled={saving} style={styles.spot}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="bodyMedium">{spot.name}</T>
              <T v="small" style={{ fontSize: 13 }}>{[spot.region, spot.distance_km != null ? `${decimal(spot.distance_km)} km` : null].filter(Boolean).join(' · ') || spot.country}</T>
            </View>
            <View style={[styles.radio, selected?.id === spot.id && styles.radioOn]}>{selected?.id === spot.id && <Icon name="check" size={14} color={colors.accentInk} strokeWidth={3} />}</View>
          </Pressable>
        ))}
        {!loading && !searchError && spots.length === 0 && <T v="small" style={{ paddingVertical: 16 }}>Aucun spot trouvé. Essaie un autre nom ou une région.</T>}
        {spots.some((spot) => spot.osm_ref) && <OsmCredit />}
        <ErrorText error={error} />
      </View>
      <View style={{ flex: 1, minHeight: 24 }} />
      <View style={styles.preview} accessibilityLabel="Aperçu de la météo">
        <Image source={SKY_IMAGES[weather?.sky ?? 'soleil']} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
        <View style={[styles.previewCard, shadowCard]}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="caption">{selected ? `${selected.name}, maintenant` : 'Choisis ton spot'}</T>
            {weather ? <Text style={styles.swell}>{weather.swellHeight != null ? decimal(weather.swellHeight) : '–'}<Text style={{ fontSize: 18 }}> m</Text></Text>
              : selected && !weatherError ? <ActivityIndicator color={colors.accent} style={{ alignSelf: 'flex-start', height: 42 }} /> : <T v="small">{weatherError ? 'Météo indisponible' : 'Les conditions s’afficheront ici.'}</T>}
          </View>
          {weather && <View style={{ alignItems: 'flex-end', gap: 2, paddingBottom: 4 }}>
            <T v="bodyMedium" style={{ fontSize: 14 }}>{weather.swellPeriod != null ? `${Math.round(weather.swellPeriod)} s` : '–'}</T>
            <T v="small" style={{ fontSize: 13 }}>Eau {weather.waterTemp != null ? `${Math.round(weather.waterTemp)} °C` : '–'}</T>
          </View>}
        </View>
      </View>
      {weather && <View style={{ paddingHorizontal: 20, paddingTop: 4 }}><MeteoCredit /></View>}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  searchSection: { paddingHorizontal: 20, gap: 16 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 33.6, letterSpacing: -1.024 },
  search: { flex: 1, height: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.rule, backgroundColor: colors.light },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.body, fontSize: 16, color: colors.ink, height: 48, paddingVertical: 0 },
  locate: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  results: { paddingTop: 12, paddingHorizontal: 20 },
  spot: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.rule },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: colors.rule, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  preview: { marginHorizontal: 16, borderRadius: 24, padding: 10, paddingTop: 36, overflow: 'hidden', backgroundColor: colors.shade },
  previewCard: { borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: colors.clear, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  swell: { fontFamily: fonts.displayLight, fontSize: 44, lineHeight: 44, letterSpacing: -1.76, color: colors.ink },
});
