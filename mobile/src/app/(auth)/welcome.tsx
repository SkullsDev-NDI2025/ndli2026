/** Onb1 : pourquoi Laut, repris du prototype fourni. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { OnboardingFrame } from '@/components/onboarding';
import { Button, T } from '@/components/ui';
import { SKY_IMAGES } from '@/lib/weather';
import { colors, fonts, shadowCard } from '@/theme';

export default function Welcome() {
  const insets = useSafeAreaInsets();
  return (
    <OnboardingFrame footer={<View style={{ gap: 14 }}>
      <T v="bodyMedium" style={{ fontSize: 15, textAlign: 'center' }}>Logge tes sessions, signale ce que tu vois.</T>
      <Button label="Continuer" onPress={() => router.push('/register')} />
    </View>}>
      <View style={styles.hero}>
        <Image source={SKY_IMAGES.soleil} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
        <View style={[styles.brand, shadowCard, { top: Math.max(60, insets.top + 16) }]}><T style={styles.brandText}>Laut</T></View>
      </View>
      <View style={styles.content}>
        <T style={styles.title}>L’eau où tu surfes n’est pas toujours propre.</T>
        <View style={styles.illnesses} accessibilityLabel="Maladies les plus fréquentes">
          {([['ear', 'Otites'], ['germ', 'Gastro'], ['skin', 'Irritations']] as [IconName, string][]).map(([icon, label]) => (
            <View key={label} style={styles.illness}>
              <Icon name={icon} size={26} color={colors.accent} strokeWidth={1.7} />
              <T v="strong" style={{ fontSize: 14, textAlign: 'center' }}>{label}</T>
            </View>
          ))}
        </View>
        <View style={{ gap: 4 }}>
          <T style={{ fontSize: 17, lineHeight: 24.65 }}>Plus d’un tiers des surfeurs interrogés ont déjà été malades après une session.</T>
          <T v="small" style={{ fontSize: 12 }}>Enquête Surfrider Europe, 2020, 1 770 répondants</T>
        </View>
        <T style={{ fontSize: 15, lineHeight: 22.5, color: colors.ink2 }}>En cause : pollutions bactériologiques, chimiques, et déchets. Oui, même une cuvette de toilettes.</T>
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  hero: { height: 250, backgroundColor: colors.shade },
  brand: { position: 'absolute', left: 20, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.clear },
  brandText: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.72 },
  content: { flex: 1, marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.paper, padding: 20, paddingTop: 28, gap: 20 },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 31.5, letterSpacing: -0.96 },
  illnesses: { flexDirection: 'row', gap: 8 },
  illness: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 6, backgroundColor: colors.paper2, borderRadius: 16 },
});
