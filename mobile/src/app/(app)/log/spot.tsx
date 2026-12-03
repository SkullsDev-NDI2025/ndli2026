/** Choix du spot pendant le log. */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { SpotPicker } from '@/components/spot-picker';
import { IconButton, T } from '@/components/ui';
import { useLogDraft } from '@/lib/log-draft';

export default function LogSpot() {
  const { draft, update } = useLogDraft();
  return (
    <Screen
      scroll={false}
      header={
        <View style={styles.header}>
          <T v="title" style={{ fontSize: 28, flex: 1 }}>
            Où as-tu surfé ?
          </T>
          <IconButton icon="close" label="Fermer" onPress={() => router.back()} />
        </View>
      }>
      <SpotPicker
        selectedId={draft.spot?.id}
        onPick={(spot) => {
          update({ spot });
          router.back();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
});
