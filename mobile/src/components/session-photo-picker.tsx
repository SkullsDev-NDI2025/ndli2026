import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, IconButton, T } from '@/components/ui';
import { MAX_SESSION_PHOTOS, pickSessionPhotos, type PreparedPhoto } from '@/lib/session-photos';
import { colors } from '@/theme';

export function SessionPhotoPicker({ photos, onChange, onRemove, disabled, onBusyChange }: {
  photos: PreparedPhoto[]; onChange: (photos: PreparedPhoto[]) => void;
  onRemove: (photo: PreparedPhoto) => Promise<void>; disabled: boolean; onBusyChange: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>) => {
    if (busy || disabled) return;
    setBusy(true); onBusyChange(true); setError(null);
    try { await action(); } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); onBusyChange(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <T v="label">Photos · {photos.length}/{MAX_SESSION_PHOTOS}</T>
      {photos.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {photos.map((photo, i) => <View key={photo.key} style={styles.thumb}>
          <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`Photo de session ${i + 1}`} />
          {!busy && !disabled && <View style={styles.remove}><IconButton icon="close" size={32} label={`Retirer la photo ${i + 1}`} onPress={() => void run(() => onRemove(photo))} /></View>}
        </View>)}
      </ScrollView>}
      {photos.length < MAX_SESSION_PHOTOS && <Button kind="secondary" icon="camera" label={busy ? 'Préparation des photos…' : 'Ajouter des photos'} disabled={disabled || busy}
        onPress={() => void run(async () => {
          const selected = await pickSessionPhotos(MAX_SESSION_PHOTOS - photos.length);
          onChange([...photos, ...selected]);
        })} />}
      <View style={styles.privacy}><Icon name="shield" size={15} color={colors.muted} /><T v="caption" style={{ flex: 1 }}>Photos allégées, sans position GPS. Visibles avec ta session.</T></View>
      <ErrorText error={error} />
    </View>
  );
}
const styles = StyleSheet.create({
  thumb: { width: 112, height: 112, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.paper3 },
  remove: { position: 'absolute', top: 4, right: 4 },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 4 },
});
