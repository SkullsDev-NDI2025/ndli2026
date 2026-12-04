/** Validation réservée à l’utilisateur connecté dans Laut, jamais au jeton de son IA. */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Field, IconButton, Loading, T } from '@/components/ui';
import { CROWD_LABEL, duration } from '@/lib/format';
import { useQuery } from '@/lib/use-query';

export default function McpConfirmation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useSession();
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.self !== window.top) {
    return <Screen><T>Ouvre cette demande directement dans Laut, en dehors d’une page intégrée.</T></Screen>;
  }
  if (!me) return <SignIn />;
  return <Confirmation key={`${me.id}-${id}`} id={id} />;
}

function SignIn() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const login = async () => {
    if (busy || !email || !password) return;
    setBusy(true); setError(null);
    try { await signIn(await api.login({ email, password })); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <Screen contentStyle={{ paddingTop: 32, gap: 20 }}>
    <T v="title">Valider une demande de ton IA</T>
    <T>Connecte-toi au compte Laut qui a créé l’accès pour consulter le récapitulatif. Aucune session n’est ajoutée à cette étape.</T>
    <Field label="E-mail" accessibilityLabel="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
    <Field label="Mot de passe" accessibilityLabel="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={login} />
    <ErrorText error={error} />
    <Button label="Se connecter" loading={busy} disabled={!email || !password} onPress={login} />
  </Screen>;
}

function Confirmation({ id }: { id: string }) {
  const query = useQuery(() => api.mcpAction(id), `mcp-action-${id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const action = query.data;
  const approve = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try { query.setData(await api.approveMcpAction(id)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <Screen header={<View style={{ padding: 16 }}><IconButton icon="close" label="Fermer la demande" onPress={() => router.replace('/app')} /></View>}
    contentStyle={{ gap: 20 }}>
    <T v="title">Autoriser cet ajout ?</T>
    <ErrorText error={error ?? query.error} />
    {!action && query.loading && <Loading />}
    {query.error && <Button kind="ghost" label="Réessayer" onPress={query.reload} />}
    {action && <>
      <T>Demande préparée par « {action.access_name} ».</T>
      <Card>
        <T v="h2">{action.spot?.name ?? `Spot ${action.session.spot_id}`}</T>
        <T>{action.session.session_date}{action.session.start_time ? ` à ${action.session.start_time}` : ''} · {duration(action.session.duration_min)}</T>
        {!!action.session.title && <T v="strong">{action.session.title}</T>}
        {!!action.session.notes && <T>{action.session.notes}</T>}
        {action.session.wave_quality != null && <T>Vagues : {action.session.wave_quality}/5</T>}
        {action.session.crowd && <T>Affluence : {CROWD_LABEL[action.session.crowd]}</T>}
        <T v="strong">Visibilité : {action.session.visibility === 'private' ? 'toi uniquement' : action.session.visibility === 'friends' ? 'tes amis' : 'publique'}</T>
      </Card>
      {action.executed_at ? <>
        <T>Cette session a déjà été ajoutée. Aucune copie ne sera créée.</T>
        {action.session_id && <Button label="Voir la session" onPress={() => router.push({ pathname: '/sessions/[id]', params: { id: action.session_id! } })} />}
      </> : action.expired ? <T>Cette demande a expiré. Demande à ton assistant d’en préparer une nouvelle.</T>
        : action.approved_at ? <T>Demande autorisée. Reviens à ton assistant et demande-lui de finaliser l’ajout. Le récapitulatif ne peut plus être modifié.</T>
          : <>
            <T>Ton assistant pourra ajouter exactement cette session pendant 10 minutes à compter de sa préparation. Aucun autre changement n’est autorisé.</T>
            <Button label="Autoriser cet ajout" loading={busy} onPress={approve} />
            <Button kind="ghost" label="Ne pas autoriser" disabled={busy} onPress={() => router.replace('/app')} />
          </>}
    </>}
  </Screen>;
}
