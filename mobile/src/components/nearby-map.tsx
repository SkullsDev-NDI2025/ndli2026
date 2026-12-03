/** Carte légère en tuiles OSM : les marqueurs utilisent les coordonnées des vrais spots. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import type { Spot } from '@/api/types';
import { colors, shadowCard } from '@/theme';

import { T } from './ui';

function project(spot: Spot, zoom: number) {
  const sin = Math.sin((Math.max(-85.0511, Math.min(85.0511, spot.lat)) * Math.PI) / 180);
  const size = 256 * 2 ** zoom;
  return {
    x: ((spot.lon + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

export function NearbyMap({ spot, nearby }: { spot: Spot; nearby: Spot[] }) {
  const [width, setWidth] = useState(360);
  const [failed, setFailed] = useState(false);
  const spots = [spot, ...nearby.filter((s) => s.id !== spot.id).slice(0, 3)];
  const height = 200;
  let zoom = 13;
  while (zoom > 3) {
    const ps = spots.map((s) => project(s, zoom));
    if (Math.max(...ps.map((p) => p.x)) - Math.min(...ps.map((p) => p.x)) < width - 120 &&
        Math.max(...ps.map((p) => p.y)) - Math.min(...ps.map((p) => p.y)) < height - 64) break;
    zoom--;
  }
  const points = spots.map((s) => project(s, zoom));
  const left = (Math.min(...points.map((p) => p.x)) + Math.max(...points.map((p) => p.x))) / 2 - width / 2;
  const top = (Math.min(...points.map((p) => p.y)) + Math.max(...points.map((p) => p.y))) / 2 - height / 2;
  const labels = points.map((p, i) => ({ i, y: p.y - top - 12 })).sort((a, b) => a.y - b.y);
  labels.forEach((label, i) => { label.y = Math.max(4, label.y, i > 0 ? labels[i - 1].y + 30 : 4); });
  for (let i = labels.length - 1; i >= 0; i--) labels[i].y = Math.min(labels[i].y, i === labels.length - 1 ? height - 42 : labels[i + 1].y - 30);
  const tiles = [];
  for (let x = Math.floor(left / 256); x <= Math.floor((left + width) / 256); x++) {
    for (let y = Math.max(0, Math.floor(top / 256)); y <= Math.min(2 ** zoom - 1, Math.floor((top + height) / 256)); y++) tiles.push({ x, y });
  }
  const explore = () => Linking.openURL(`https://www.openstreetmap.org/#map=${zoom}/${spot.lat}/${spot.lon}`);
  return (
    <View style={{ gap: 20 }}>
      <View style={styles.heading}>
        <T v="h2" style={{ flex: 1 }}>Autour de {spot.name}</T>
        <Pressable onPress={explore} accessibilityRole="link" hitSlop={10}>
          <T v="bodyMedium" style={{ color: colors.accent }}>Explorer</T>
        </Pressable>
      </View>
      <View style={[styles.frame, shadowCard]}>
        <View style={styles.map} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {tiles.map(({ x, y }) => (
            <Image key={`${zoom}/${x}/${y}`} source={{ uri: `https://tile.openstreetmap.org/${zoom}/${(x + 2 ** zoom) % 2 ** zoom}/${y}.png`, headers: { 'User-Agent': 'SurfMobile/1.0 (spot map)' } }}
              onError={() => setFailed(true)} style={{ position: 'absolute', width: 256, height: 256, left: x * 256 - left, top: y * 256 - top }} />
          ))}
          {spots.map((s, i) => {
            const onPress = () => i === 0 ? explore() : router.push({ pathname: '/spots/[id]', params: { id: s.id } });
            return (
              <View key={s.id} style={StyleSheet.absoluteFill} pointerEvents="box-none">
                <Pressable accessibilityRole="link" accessibilityLabel={`Voir ${s.name}`} onPress={onPress}
                  style={[styles.label, { left: Math.max(4, points[i].x - left - 130), top: labels.find((label) => label.i === i)!.y }, i === 0 && styles.active]}>
                  <T v="caption" numberOfLines={1} style={{ color: i === 0 ? colors.accentInk : colors.ink2, fontSize: 11 }}>{s.name}</T>
                </Pressable>
                <Pressable onPress={onPress} accessible={false}
                  style={[styles.marker, { left: points[i].x - left - 14, top: points[i].y - top - 14 }]}>
                  <View style={[styles.dot, i === 0 && styles.activeDot]} />
                </Pressable>
              </View>
            );
          })}
          <Pressable onPress={explore} accessibilityRole="link" style={styles.credit}>
            <T v="caption" style={{ fontSize: 9 }}>© OpenStreetMap</T>
          </Pressable>
        </View>
      </View>
      {failed && <T v="small">Fond de carte indisponible. « Explorer » ouvre la carte complète.</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingHorizontal: 4 },
  frame: { borderRadius: 24, backgroundColor: colors.shade },
  map: { height: 200, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.paper2 },
  marker: { position: 'absolute', width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  label: { position: 'absolute', width: 100, borderRadius: 20, backgroundColor: colors.light, paddingHorizontal: 8, paddingVertical: 4 },
  active: { backgroundColor: colors.accent },
  dot: { width: 14, height: 14, borderRadius: 10, backgroundColor: colors.ink2, borderWidth: 3, borderColor: colors.light },
  activeDot: { width: 22, height: 22, borderRadius: 12, backgroundColor: colors.accent, borderWidth: 4 },
  credit: { position: 'absolute', bottom: 0, right: 0, paddingHorizontal: 5, backgroundColor: colors.light },
});
