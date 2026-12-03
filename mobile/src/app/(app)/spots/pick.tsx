/** Choix du spot favori (modale ouverte depuis le Feed ou le Profil). */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import { useMe, useSession } from '@/auth/session';
import { Screen } from '@/components/screen';
import { SpotPicker } from '@/components/spot-picker';
import { ErrorText, IconButton, T } from '@/components/ui';

export default function PickFavorite() {
  const me = useMe();
  const { setMe } = useSession();
  const [error, setError] = useState<string | null>(null);

  return (
    <Screen
      scroll={false}
      edges={['top', 'bottom']}
      header={
        <View style={styles.header}>
          <T v="title" style={{ fontSize: 28, flex: 1 }}>
            Ton spot favori
          </T>
          <IconButton icon="close" label="Fermer" onPress={() => router.back()} />
        </View>
      }>
      <ErrorText error={error} />
      <SpotPicker
        selectedId={me.favorite_spot?.id}
        onPick={async (spot) => {
          try {
            setMe(await api.updateMe({ favorite_spot_id: spot.id }));
            router.back();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
});
