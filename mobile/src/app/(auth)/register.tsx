/**
 * Inscription en deux étapes : le compte, puis le consentement santé (RGPD art. 9),
 * demandé à part et expliqué, avec un vrai choix "Pas maintenant".
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Field, IconButton, T } from '@/components/ui';
import { colors } from '@/theme';

export default function Register() {
  const { signIn } = useSession();
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const accountValid = name.trim().length > 0 && /\S+@\S+\.\S+/.test(email) && password.length >= 8;

  const submit = async (consent: boolean) => {
    setBusy(consent ? 'yes' : 'no');
    setError(null);
    try {
      await signIn(await api.register({ email, password, display_name: name.trim(), health_consent: consent }));
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg === 'email already registered' ? 'Cet e-mail a déjà un compte.' : msg);
      if (msg === 'email already registered') setStep(1);
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <View style={styles.header}>
      <IconButton icon="back" label="Retour" onPress={() => (step === 2 ? setStep(1) : router.back())} />
      <View style={styles.progress} accessibilityLabel={`Étape ${step} sur 2`}>
        <View style={[styles.bar, styles.barOn]} />
        <View style={[styles.bar, step === 2 && styles.barOn]} />
      </View>
      <T v="caption" style={{ width: 44, textAlign: 'right' }}>
        {step} sur 2
      </T>
    </View>
  );

  if (step === 1) {
    return (
      <Screen
        header={header}
        contentStyle={{ gap: 20, paddingTop: 12 }}
        footer={<Button label="Continuer" disabled={!accountValid} onPress={() => setStep(2)} />}>
        <T v="title">Ton compte</T>
        <Field label="Prénom ou pseudo" value={name} onChangeText={setName} autoComplete="name" maxLength={50} />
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
          hint="8 caractères minimum"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
        <ErrorText error={error} />
      </Screen>
    );
  }

  return (
    <Screen
      header={header}
      contentStyle={{ gap: 20, paddingTop: 12 }}
      footer={
        <>
          <Button label="J’accepte" loading={busy === 'yes'} disabled={!!busy} onPress={() => submit(true)} />
          <Button kind="ghost" label="Pas maintenant" loading={busy === 'no'} disabled={!!busy} onPress={() => submit(false)} />
        </>
      }>
      <T v="title">Ta santé après le surf</T>
      <T style={{ color: colors.ink2 }}>
        Après une session, l’app peut te demander si tout va bien. Tes réponses aident l’association partenaire à
        repérer les spots où l’eau rend malade.
      </T>
      <Card>
        {[
          ['shield', 'Ce que l\'association reçoit', 'Uniquement des chiffres agrégés par spot et par mois, jamais ton nom. Un spot n\'apparaît qu\'à partir de 5 surfeurs.'],
          ['user', 'Qui voit tes réponses', 'Toi seul. Elles ne sont jamais affichées à tes potes ni dans le feed.'],
          ['edit', 'Ton choix reste modifiable', 'Tu peux retirer ton accord à tout moment depuis ton profil.'],
        ].map(([icon, title, text]) => (
          <View key={title} style={styles.point}>
            <Icon name={icon as 'shield'} size={20} color={colors.accent} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="strong" style={{ fontSize: 15 }}>
                {title}
              </T>
              <T v="small">{text}</T>
            </View>
          </View>
        ))}
      </Card>
      <T v="caption">
        J’accepte que mes réponses de santé (symptômes après une session) soient traitées pour le suivi de la
        qualité de l’eau.
      </T>
      <ErrorText error={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  progress: { flex: 1, flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 5, borderRadius: 999, backgroundColor: colors.paper3 },
  barOn: { backgroundColor: colors.accent },
  point: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
});
