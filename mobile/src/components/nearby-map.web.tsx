/** Carte web interactive OSM, isolée de toute dépendance de carte native. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import type { Spot } from '@/api/types';
import { colors, shadowCard } from '@/theme';

import { T } from './ui';

export function NearbyMap({ spot, nearby }: { spot: Spot; nearby: Spot[] }) {
  const [failed, setFailed] = useState(false);
  const spots = [spot, ...nearby.filter((s) => s.id !== spot.id).slice(0, 3)];
  const west = Math.max(-180, Math.min(...spots.map((s) => s.lon)) - 0.015);
  const east = Math.min(180, Math.max(...spots.map((s) => s.lon)) + 0.015);
  const south = Math.max(-85, Math.min(...spots.map((s) => s.lat)) - 0.01);
  const north = Math.min(85, Math.max(...spots.map((s) => s.lat)) + 0.01);
  const source = `https://www.openstreetmap.org/export/embed.html?bbox=${west},${south},${east},${north}&layer=mapnik&marker=${spot.lat},${spot.lon}`;
  const explore = () => Linking.openURL(`https://www.openstreetmap.org/#map=13/${spot.lat}/${spot.lon}`);

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.heading}>
        <T v="h2" style={{ flex: 1 }}>Autour de {spot.name}</T>
        <Pressable onPress={explore} accessibilityRole="link" hitSlop={10}>
          <T v="bodyMedium" style={{ color: colors.accent }}>Explorer</T>
        </Pressable>
      </View>
      <View style={[styles.frame, shadowCard]}>
        <iframe
          title={`Carte des spots autour de ${spot.name}`}
          src={source}
          loading="lazy"
          onError={() => setFailed(true)}
          style={{ display: 'block', width: '100%', height: 260, border: 0, borderRadius: 24 }}
        />
      </View>
      {failed && <T v="small">Fond de carte indisponible. « Explorer » ouvre la carte complète.</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {spots.map((s) => (
          <Pressable key={s.id} accessibilityRole="link" accessibilityLabel={`Voir ${s.name}`}
            onPress={() => s.id === spot.id ? explore() : router.push({ pathname: '/spots/[id]', params: { id: s.id } })}
            style={[styles.spot, s.id === spot.id && { backgroundColor: colors.accent }]}>
            <T v="small" style={{ color: s.id === spot.id ? colors.accentInk : colors.ink2 }}>{s.name}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingHorizontal: 4 },
  frame: { borderRadius: 24, backgroundColor: colors.shade },
  spot: { borderRadius: 20, backgroundColor: colors.light, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
});
