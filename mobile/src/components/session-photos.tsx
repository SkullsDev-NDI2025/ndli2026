import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import { Icon } from '@/components/icon';
import { Button, ErrorText, IconButton, Loading, T } from '@/components/ui';
import { MAX_SESSION_PHOTOS, pickSessionPhotos, type PreparedPhoto } from '@/lib/session-photos';
import { useQuery } from '@/lib/use-query';
import { colors, maxContentWidth } from '@/theme';

export function SessionPhotos({ sessionId, mine }: { sessionId: number; mine: boolean }) {
  const q = useQuery(() => api.sessionPhotos(sessionId), `session-photos-${sessionId}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PreparedPhoto[]>([]);
  const [preview, setPreview] = useState<number | null>(null);
  const refreshed = useRef(new Set<number>());
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const photoWidth = Math.min(width, maxContentWidth) - 32;
  const photos = q.data ?? [];

  const add = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const selected = pending.length ? pending : await pickSessionPhotos(MAX_SESSION_PHOTOS - photos.length);
      setPending(selected);
      for (let i = 0; i < selected.length; i++) {
        const photo = selected[i];
        await api.addSessionPhoto(sessionId, photo.key, photo.data);
        setPending(selected.slice(i + 1));
      }
    } catch (e) { setError((e as Error).message); }
    finally { await q.reload(); setBusy(false); }
  };
  const remove = (id: number) => {
    const run = async () => {
      setBusy(true); setError(null);
      try { await api.deleteSessionPhoto(sessionId, id); await q.reload(); }
      catch (e) { setError((e as Error).message); }
      finally { setBusy(false); }
    };
    if (Platform.OS === 'web') { if (globalThis.confirm?.('Supprimer cette photo ?')) void run(); }
    else Alert.alert('Supprimer cette photo ?', 'Elle sera retirée de la session.', [
      { text: 'Annuler', style: 'cancel' }, { text: 'Supprimer', style: 'destructive', onPress: () => void run() },
    ]);
  };
  return (
    <View style={styles.root}>
      {q.loading && !q.data ? <Loading /> : photos.length ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={styles.gallery}>
          {photos.map((photo, i) => <View key={photo.id} style={{ width: photoWidth, height: 200 }}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setPreview(photo.id)} accessibilityRole="button" accessibilityLabel={`Agrandir la photo ${i + 1} sur ${photos.length}`}>
              <Image source={{ uri: photo.url }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" onError={() => {
                if (!refreshed.current.has(photo.id)) { refreshed.current.add(photo.id); void q.reload(); }
                else setError('Impossible de charger cette photo. Vérifie ta connexion puis réessaie.');
              }} />
            </Pressable>
            <View style={styles.counter}><T v="caption" style={{ color: colors.light }}>{i + 1}/{photos.length}</T></View>
            {mine && !busy && <View style={styles.remove}><IconButton icon="close" size={32} label={`Supprimer la photo ${i + 1}`} onPress={() => remove(photo.id)} /></View>}
          </View>)}
        </ScrollView>
      ) : <View style={styles.empty}><Icon name="camera" size={26} color={colors.muted} /><T v="small">Photo de session</T></View>}
      {mine && !q.loading && !q.error && (photos.length < MAX_SESSION_PHOTOS || pending.length > 0) && <Button kind="secondary" icon="camera"
        label={pending.length ? 'Réessayer l’envoi des photos' : 'Ajouter des photos'} loading={busy} onPress={() => void add()} />}
      <ErrorText error={error || q.error} />
      {(error || q.error) && <Button kind="ghost" label="Recharger les photos" disabled={busy} onPress={() => { refreshed.current.clear(); setError(null); void q.reload(); }} />}
      <Modal visible={preview !== null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <View style={styles.preview} accessibilityViewIsModal onAccessibilityEscape={() => setPreview(null)}>
          {preview !== null && <Image source={{ uri: photos.find((p) => p.id === preview)?.url }} style={StyleSheet.absoluteFill} contentFit="contain" />}
          <View style={{ position: 'absolute', top: insets.top + 16, right: 16 }}><IconButton icon="close" label="Fermer la photo" onPress={() => setPreview(null)} /></View>
        </View>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { marginHorizontal: 16, marginTop: 16, gap: 10 },
  gallery: { height: 200, borderRadius: 22, overflow: 'hidden', backgroundColor: colors.paper3 },
  empty: { height: 200, borderRadius: 22, backgroundColor: colors.paper3, alignItems: 'center', justifyContent: 'center', gap: 8 },
  counter: { position: 'absolute', bottom: 10, right: 12, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(14,31,44,0.65)' },
  remove: { position: 'absolute', top: 8, right: 8 },
  preview: { flex: 1, backgroundColor: 'rgba(14,31,44,0.96)' },
});
