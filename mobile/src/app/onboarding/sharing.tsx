/** Onb4 : choix indépendant et facultatif du partage avec l’association. */
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import { useMe, useSession } from '@/auth/session';
import { Icon } from '@/components/icon';
import { OnboardingFrame, OnboardingHeader } from '@/components/onboarding';
import { Button, ErrorText, T } from '@/components/ui';
import { colors, fonts, shadowCard } from '@/theme';

export default function OnboardingSharing() {
  const me = useMe();
  const { setMe } = useSession();
  const [share, setShare] = useState(me.share_sessions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { setMe(await api.updateMe({ share_sessions: share, onboarding_completed: true })); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!me.favorite_spot) return <Redirect href="/onboarding" />;

  return (
    <OnboardingFrame header={<OnboardingHeader step={2} onBack={busy ? undefined : () => router.replace('/onboarding')} />}
      contentStyle={{ paddingTop: 28 }} footer={<Button label="C’est parti" loading={busy} onPress={finish} />}>
      <View style={styles.intro}>
        <T style={styles.title}>Tes sessions comptent.</T>
        <T style={{ fontSize: 16, lineHeight: 24, color: colors.ink2 }}>L’association s’en sert pour repérer où et quand l’eau rend les surfeurs malades.</T>
      </View>
      <View style={styles.points} accessibilityLabel="Ce qui est partagé">
        <View style={styles.point}>
          <View style={[styles.pointIcon, { backgroundColor: colors.accentSoft }]}><Icon name="check" size={16} color={colors.accent} strokeWidth={2.4} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="strong" style={{ fontSize: 15 }}>Partagé, sans ton nom</T>
            <T v="small" style={{ lineHeight: 20.3 }}>Spot, date, durée et ce que tu as vu dans l’eau.</T>
          </View>
        </View>
        <View style={[styles.point, { borderBottomWidth: 1 }]}>
          <View style={[styles.pointIcon, { backgroundColor: colors.paper2 }]}><Icon name="lock" size={16} color={colors.ink2} strokeWidth={2} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="strong" style={{ fontSize: 15 }}>Jamais sans ton accord</T>
            <T v="small" style={{ lineHeight: 20.3 }}>Ta santé. On te le demandera au moment où tu signales un symptôme.</T>
          </View>
        </View>
      </View>
      <View style={{ flex: 1, minHeight: 32 }} />
      <View style={{ paddingHorizontal: 16 }}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel="Je partage mes sessions avec l’association" accessibilityState={{ checked: share, disabled: busy }} aria-checked={share} disabled={busy} onPress={() => setShare(!share)} style={[styles.consent, shadowCard]}>
          <View style={[styles.checkbox, share && styles.checked]}>{share && <Icon name="check" size={16} strokeWidth={3} color={colors.accentInk} />}</View>
          <T v="strong" style={{ flex: 1, fontSize: 16, lineHeight: 21.6 }}>Je partage mes sessions avec l’association</T>
        </Pressable>
        <T v="small" style={{ fontSize: 13, textAlign: 'center', paddingTop: 10 }}>Tu pourras changer d’avis dans ton profil.</T>
        <ErrorText error={error} />
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: 20, gap: 10 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 33.6, letterSpacing: -1.024 },
  points: { paddingTop: 24, paddingHorizontal: 20 },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14, borderTopWidth: 1, borderColor: colors.rule },
  pointIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: colors.clear },
  checkbox: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.shade2, backgroundColor: colors.light, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.accent, borderColor: colors.accent },
});
