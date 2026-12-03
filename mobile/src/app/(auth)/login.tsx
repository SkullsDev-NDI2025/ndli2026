import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { Screen } from '@/components/screen';
import { Button, ErrorText, Field, IconButton, T } from '@/components/ui';

export default function Login() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(await api.login({ email, password }));
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg === 'invalid credentials' ? 'E-mail ou mot de passe incorrect.' : msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      header={
        <View style={{ padding: 16 }}>
          <IconButton icon="back" label="Retour" onPress={() => router.back()} />
        </View>
      }
      contentStyle={{ gap: 20 }}
      footer={<Button label="Se connecter" loading={busy} disabled={!email || !password} onPress={submit} />}>
      <T v="title">Content de te revoir</T>
      <Field
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <Field
        label="Mot de passe"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
      />
      <ErrorText error={error} />
    </Screen>
  );
}
