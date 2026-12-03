/** Onb2 : choix du mode de création du compte. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { OnboardingFrame, OnboardingHeader } from '@/components/onboarding';
import { Button, T } from '@/components/ui';
import { SKY_IMAGES } from '@/lib/weather';
import { colors } from '@/theme';

export default function Register() {
  return (
    <OnboardingFrame header={<OnboardingHeader onBack={() => router.canGoBack() ? router.back() : router.replace('/welcome')} />}
      contentStyle={{ paddingTop: 32 }}
      footer={<View style={{ gap: 10 }}>
        <Button label="Continuer avec Apple" disabled style={{ backgroundColor: colors.ink, minHeight: 54 }} />
        <Button kind="secondary" label="Continuer avec Google" disabled style={{ backgroundColor: colors.light, borderWidth: 1, borderColor: colors.rule, minHeight: 54 }} />
        <Button kind="secondary" label="Continuer avec un e-mail" icon="mail" style={{ minHeight: 54 }} onPress={() => router.push('/register-email')} />
        <T v="small" style={{ fontSize: 12, textAlign: 'center' }}>Apple et Google seront disponibles prochainement.</T>
        <Button kind="ghost" label="J’ai déjà un compte" onPress={() => router.push('/login')} />
        <View style={styles.privacy}><Icon name="lock" size={14} color={colors.muted} /><T v="small" style={{ fontSize: 12, flex: 1 }}>Tes réponses de santé restent privées. Le partage avec l’association se choisit séparément.</T></View>
      </View>}>
      <View style={{ gap: 10, paddingHorizontal: 20 }}>
        <T v="title">Crée ton compte</T>
        <T style={{ color: colors.ink2 }}>Pour retrouver tes sessions sur ton téléphone et sur le web.</T>
      </View>
      <View style={styles.hero}><Image source={SKY_IMAGES.soleil} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" /></View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, minHeight: 120, marginHorizontal: 16, marginTop: 32, marginBottom: 10, borderRadius: 28, overflow: 'hidden', backgroundColor: colors.shade },
  privacy: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: 12 },
});
