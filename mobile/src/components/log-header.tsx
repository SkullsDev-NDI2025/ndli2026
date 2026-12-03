/** En-tête des étapes du Log : fermer/retour + barre de progression. */
import { router, useNavigation } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme';

import { IconButton, T } from './ui';

/** Ferme toute la modale de log et revient à l’écran d’où elle a été ouverte. */
export function useCloseLog() {
  const navigation = useNavigation();
  return () => {
    const parent = navigation.getParent();
    if (parent?.canGoBack()) parent.goBack();
    else router.replace('/home');
  };
}

export function LogHeader({ step, mode }: { step: 1 | 2; mode: 'close' | 'back' }) {
  const close = useCloseLog();
  return (
    <View style={styles.header}>
      {mode === 'close' ? (
        <IconButton icon="close" label="Annuler le log" onPress={close} />
      ) : (
        <IconButton icon="back" label="Étape précédente" onPress={() => router.back()} />
      )}
      <View
        style={styles.progress}
        accessibilityRole="progressbar"
        accessibilityLabel={`Étape ${step} sur 2`}
        accessibilityValue={{ min: 1, max: 2, now: step }}>
        <View style={[styles.bar, styles.on]} />
        <View style={[styles.bar, step === 2 && styles.on]} />
      </View>
      <T v="caption" style={{ width: 44, textAlign: 'right' }}>
        {step} sur 2
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12 },
  progress: { flex: 1, flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 5, borderRadius: 999, backgroundColor: colors.paper3 },
  on: { backgroundColor: colors.accent },
});
