/** Cadre et progression communs aux prototypes Onb1 à Onb4 (390 × 844). */
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, maxContentWidth } from '@/theme';

import { IconButton, T } from './ui';

export function OnboardingFrame({ children, header, footer, contentStyle }: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {header}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[{ flexGrow: 1 }, contentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
        {footer && <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: Math.max(insets.bottom, 32) }}>{footer}</View>}
      </KeyboardAvoidingView>
    </View>
  );
}

export function OnboardingHeader({ step, onBack }: { step?: 1 | 2; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: Math.max(56, insets.top + 12) }]}>
      {onBack && <IconButton icon="back" label={step === 2 ? 'Retour au choix du spot' : 'Retour'} onPress={onBack} />}
      {step && <>
        <View style={styles.progress} accessibilityRole="progressbar" accessibilityLabel={`Étape ${step} sur 2`} accessibilityValue={{ min: 1, max: 2, now: step }}>
          <View style={[styles.bar, { backgroundColor: colors.accent }]} />
          <View style={[styles.bar, { backgroundColor: step === 2 ? colors.accent : colors.paper3 }]} />
        </View>
        <T v="small" style={{ fontSize: 13 }}>{step} sur 2</T>
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  page: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  progress: { flex: 1, flexDirection: 'row', gap: 6, paddingLeft: 4 },
  bar: { height: 5, borderRadius: 999, flex: 1 },
});
