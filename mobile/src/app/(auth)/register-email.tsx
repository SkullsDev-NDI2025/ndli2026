/** Saisie du compte e-mail, entre Onb2 et le choix du spot. */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { OnboardingFrame, OnboardingHeader } from '@/components/onboarding';
import { Button, ErrorText, Field, T } from '@/components/ui';
import { colors } from '@/theme';

export default function RegisterEmail() {
  const { signIn } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim().length > 0 && /\S+@\S+\.\S+/.test(email.trim()) && password.length >= 8;
  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(await api.register({ email: email.trim(), password, display_name: name.trim(), health_consent: false }));
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  };
  return (
    <OnboardingFrame header={<OnboardingHeader onBack={busy ? undefined : () => router.back()} />}
      contentStyle={{ padding: 20, paddingTop: 32, gap: 20 }}
      footer={<Button label="Créer mon compte" disabled={!valid} loading={busy} onPress={submit} />}>
      <View style={{ gap: 10 }}>
        <T v="title">Crée ton compte</T>
        <T style={{ color: colors.ink2 }}>Pour retrouver tes sessions sur ton téléphone et sur le web.</T>
      </View>
      <Field label="Prénom ou pseudo" accessibilityLabel="Prénom ou pseudo" value={name} onChangeText={setName} autoComplete="name" maxLength={50} editable={!busy} />
      <Field label="E-mail" accessibilityLabel="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="emailAddress" editable={!busy} />
      <Field label="Mot de passe" accessibilityLabel="Mot de passe" hint="8 caractères minimum" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" editable={!busy} onSubmitEditing={submit} />
      <ErrorText error={error} />
      <Button kind="ghost" label="J’ai déjà un compte" disabled={busy} onPress={() => router.replace('/login')} />
    </OnboardingFrame>
  );
}
