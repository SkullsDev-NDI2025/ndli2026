/** Spots alentour sur un fond OSM clair, sans couches de végétation. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Spot } from '@/api/types';
import { colors, shadowCard } from '@/theme';

import { SpotMap, canRenderSpotMap } from './spot-map';
import { Button, IconButton, T } from './ui';

export function NearbyMap({ spot, nearby }: { spot: Spot; nearby: Spot[] }) {
  const [exploring, setExploring] = useState(false);
  const [failed, setFailed] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const spots = [spot, ...nearby.filter((s) => s.id !== spot.id).slice(0, 3)];
  const externalMap = () => {
    setLinkError(false);
    void Linking.openURL(`https://www.openstreetmap.org/#map=13/${spot.lat}/${spot.lon}`).catch(() => setLinkError(true));
  };
  const explore = () => canRenderSpotMap && !failed ? setExploring(true) : externalMap();
  const select = (selected: Spot) => {
    if (selected.id === spot.id) { if (!exploring) explore(); return; }
    setExploring(false);
    router.push({ pathname: '/spots/[id]', params: { id: selected.id } });
  };
  const map = failed ? <View style={styles.unavailable}>
    <T v="small">La carte n’est pas disponible pour le moment.</T>
    <Button kind="ghost" label="Réessayer" onPress={() => setFailed(false)} />
  </View> : <SpotMap spots={spots} activeId={spot.id} onSelect={select} onError={() => setFailed(true)} />;

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.heading}>
        <T v="h2" style={{ flex: 1 }}>Autour de {spot.name}</T>
        <Pressable onPress={explore} accessibilityRole="button" hitSlop={10}>
          <T v="bodyMedium" style={{ color: colors.accent }}>Explorer</T>
        </Pressable>
      </View>
      <View style={[styles.frame, shadowCard]}><View style={styles.map}>{map}</View></View>
      <View style={styles.spots}>
        {spots.map((s) => <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`Voir ${s.name}`} onPress={() => select(s)} style={[styles.spot, s.id === spot.id && styles.active]}>
          <T v="small" style={{ color: s.id === spot.id ? colors.accentInk : colors.ink2 }}>{s.name}</T>
        </Pressable>)}
      </View>
      {linkError && <T v="small">Impossible d’ouvrir la carte pour le moment. Réessaie dans un instant.</T>}
      <Modal visible={exploring} animationType="slide" onRequestClose={() => setExploring(false)}>
        <SafeAreaView style={styles.fullScreen}>
          <View style={styles.modalHeader}>
            <T v="h2" style={{ flex: 1 }}>Autour de {spot.name}</T>
            <IconButton icon="close" label="Fermer la carte" onPress={() => setExploring(false)} />
          </View>
          <View style={{ flex: 1 }}>{exploring && map}</View>
          <View style={[styles.spots, { padding: 16 }]}>
            {spots.map((s) => <Pressable key={s.id} accessibilityRole="button" onPress={() => select(s)} style={[styles.spot, s.id === spot.id && styles.active]}>
              <T v="small" style={{ color: s.id === spot.id ? colors.accentInk : colors.ink2 }}>{s.name}</T>
            </Pressable>)}
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingHorizontal: 4 },
  frame: { borderRadius: 24, backgroundColor: colors.shade },
  map: { height: 220, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.paper },
  spots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spot: { borderRadius: 20, backgroundColor: colors.light, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  active: { backgroundColor: colors.accent },
  unavailable: { flex: 1, padding: 20, alignItems: 'center', justifyContent: 'center', gap: 8 },
  fullScreen: { flex: 1, backgroundColor: colors.paper },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
});
