/** Rendu vectoriel OpenStreetMap natif ; aucune couche de végétation dans le style Laut. */
import type { MapProps } from '@maplibre/maplibre-react-native';
import { StyleSheet, TurboModuleRegistry, View } from 'react-native';

import type { Spot } from '@/api/types';
import { spotMapBounds } from '@/lib/spot-map';
import { colors } from '@/theme';

import mapStyle from '../../assets/maps/laut.json';
import { Icon } from './icon';
import { T } from './ui';

// Les anciens binaires continuent de fonctionner avant la prochaine compilation native.
const NativeMap = TurboModuleRegistry.get('MLRNMapViewModule')
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Charger le SDK seulement si le binaire contient ses modules natifs.
  ? require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native')
  : null;

export const canRenderSpotMap = NativeMap !== null;

export type SpotMapProps = { spots: Spot[]; activeId: number; onSelect: (spot: Spot) => void; onError: () => void };

export function SpotMap({ spots, activeId, onSelect, onError }: SpotMapProps) {
  if (!NativeMap) return <View style={styles.fallback}><Icon name="pin" size={28} color={colors.accent} /><T v="small">Retrouve les spots sur la carte avec « Explorer ».</T></View>;
  const { Map, Camera, Marker } = NativeMap;
  const bounds = spotMapBounds(spots);
  return (
    <Map key={spots.map((s) => `${s.id}:${s.lat}:${s.lon}`).join('|')} style={{ flex: 1 }} mapStyle={mapStyle as Exclude<MapProps['mapStyle'], string>}
      logo={false} attribution onDidFailLoadingMap={onError}>
      <Camera initialViewState={{ bounds, padding: { top: 40, bottom: 40, left: 60, right: 60 } }} maxZoom={17} />
      {spots.map((spot) => {
        const right = [...spots].sort((a, b) => b.lat - a.lat || a.id - b.id).findIndex((s) => s.id === spot.id) % 2 === 1;
        return <Marker key={spot.id} id={String(spot.id)} lngLat={[spot.lon, spot.lat]} anchor={right ? 'left' : 'right'} offset={right ? [-9, 0] : [9, 0]} onPress={() => onSelect(spot)}>
          <View style={[styles.marker, { flexDirection: right ? 'row' : 'row-reverse' }]} accessibilityRole="button" accessibilityLabel={`Voir ${spot.name}`}>
            <View style={[styles.dot, spot.id === activeId && styles.active]} />
            <View style={[styles.label, spot.id === activeId && styles.active]}><T v="caption" style={{ color: spot.id === activeId ? colors.accentInk : colors.ink2 }} numberOfLines={1}>{spot.name}</T></View>
          </View>
        </Marker>;
      })}
    </Map>
  );
}

const styles = StyleSheet.create({
  fallback: { flex: 1, padding: 24, gap: 12, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  marker: { alignItems: 'center', gap: 4, minHeight: 28 },
  label: { paddingHorizontal: 10, paddingVertical: 5, maxWidth: 140, borderRadius: 999, backgroundColor: colors.light },
  dot: { width: 18, height: 18, flexShrink: 0, borderRadius: 9, backgroundColor: colors.ink2, borderWidth: 3, borderColor: colors.light },
  active: { backgroundColor: colors.accent },
});
