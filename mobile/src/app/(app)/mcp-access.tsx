import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { api } from '@/api/client';
import { Screen } from '@/components/screen';
import { Button, Card, Choice, ErrorText, Field, IconButton, Loading, T } from '@/components/ui';
import { useQuery } from '@/lib/use-query';
import { colors } from '@/theme';

export default function McpAccess() {
  const query = useQuery(() => api.mcpAccesses(), 'mcp-accesses');
  const [name, setName] = useState('Mon assistant');
  const [write, setWrite] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(useCallback(() => () => setSecret(null), []));
  const create = async () => {
    if (busy || !name.trim()) return;
    setBusy(true); setError(null); setSecret(null);
    try { const result = await api.createMcpAccess(name.trim(), write); setSecret(result.token); await query.reload(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const revoke = async (id: number) => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await api.revokeMcpAccess(id); setSecret(null); await query.reload(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <Screen header={<View style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    <IconButton icon="back" label="Retour au profil" onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} />
    <T v="h2">Connecter une IA</T>
  </View>} contentStyle={{ gap: 20 }}>
    <T v="title">Ton carnet, avec ton assistant</T>
    <T>L’assistant peut chercher des spots et consulter tes sessions et statistiques. Tes réponses de santé restent privées.</T>
    <Field label="Nom de l’accès" value={name} onChangeText={setName} maxLength={50} editable={!busy} />
    <View style={{ gap: 10 }}>
      <Choice label="Lecture seule" selected={!write} onPress={() => { if (!busy) setWrite(false); }} />
      <Choice label="Lecture et ajout de sessions" selected={write} onPress={() => { if (!busy) setWrite(true); }} />
    </View>
    {write && <T v="small">Chaque ajout devra être autorisé par toi dans Laut. L’IA ne peut ni modifier ni supprimer tes données.</T>}
    <Button label="Créer un accès de 7 jours" loading={busy} disabled={!name.trim()} onPress={create} />
    <ErrorText error={error ?? query.error} />
    {secret && <Card>
      <T v="strong">Copie ce jeton maintenant</T>
      <T selectable accessibilityLabel="Jeton MCP">{secret}</T>
      <T v="small">Il ne sera plus affiché après avoir quitté cet écran. Ajoute-le aux réglages de ton client MCP, jamais dans une conversation avec l’IA.</T>
      <Button kind="ghost" label="Masquer le jeton" onPress={() => setSecret(null)} />
    </Card>}
    <T v="h2">Accès actifs</T>
    {query.loading && !query.data && <Loading />}
    {query.data?.length === 0 && <T v="small">Aucun assistant connecté.</T>}
    {query.data?.map((access) => <Card key={access.id}>
      <T v="strong">{access.name}</T>
      <T v="small">{access.allow_write ? 'Lecture et ajout avec validation' : 'Lecture seule'} · expire le {new Date(access.expires_at).toLocaleString('fr-FR')}</T>
      <Button kind="ghost" label={`Révoquer ${access.name}`} disabled={busy} onPress={() => revoke(access.id)} style={{ backgroundColor: colors.paper2 }} />
    </Card>)}
  </Screen>;
}
