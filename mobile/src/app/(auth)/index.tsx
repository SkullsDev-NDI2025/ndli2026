import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, T } from '@/components/ui';
import { SKY_IMAGES } from '@/lib/weather';
import { colors, radius, shadowCard } from '@/theme';

/** Accueil de l’onboarding. */
export default function Welcome() {
  return (
    <Screen
      contentStyle={styles.content}
      footer={
        <>
          <Button label="Créer mon compte" onPress={() => router.push('/register')} />
          <Button kind="ghost" label="J’ai déjà un compte" onPress={() => router.push('/login')} />
        </>
      }>
      <View style={[styles.hero, shadowCard]}>
        <Image source={SKY_IMAGES.soleil} style={StyleSheet.absoluteFill} contentFit="cover" />
      </View>
      <View style={{ gap: 12 }}>
        <T v="title" style={{ fontSize: 40, lineHeight: 42 }}>
          Logge tes sessions,{'\n'}aide à surveiller l’eau.
        </T>
        <T style={{ color: colors.ink2 }}>
          Garde la trace de chaque session, suis tes potes à l’eau, et signale l’eau sale ou un souci de santé
          après le surf. Tes signalements, anonymisés, aident l’association à suivre la qualité de l’eau.
        </T>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 28, paddingTop: 16, justifyContent: 'flex-end' },
  hero: { height: 300, borderRadius: radius.card + 6, overflow: 'hidden', backgroundColor: colors.shade },
});
