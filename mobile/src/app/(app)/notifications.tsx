import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import type { AppNotification } from '@/api/types';
import { Icon, type IconName } from '@/components/icon';
import { Screen } from '@/components/screen';
import { Button, ErrorText, IconButton, T } from '@/components/ui';
import { relativeDay } from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { colors } from '@/theme';

const ICONS: Record<AppNotification['kind'], IconName> = {
  follow: 'user', shaka: 'shaka', comment: 'comment', tag: 'user', health_reminder: 'shield',
};

function message(item: AppNotification) {
  const name = item.actor?.display_name ?? 'Un surfeur';
  switch (item.kind) {
    case 'follow': return `${name} te suit maintenant.`;
    case 'shaka': return `${name} t’a envoyé un shaka.`;
    case 'comment': return `${name} a commenté ta session.`;
    case 'tag': return `${name} t’a identifié dans une session.`;
    case 'health_reminder': return 'Comment te sens-tu après ta session ?';
  }
}

export default function Notifications() {
  const page = useQuery(() => api.notifications(), 'notifications');
  const [more, setMore] = useState<{ items: AppNotification[]; next?: number | null; busy: boolean }>({ items: [], busy: false });
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(useCallback(() => { setMore({ items: [], busy: false }); }, []));
  const items = [...(page.data?.items ?? []), ...more.items];
  const next = more.next === undefined ? page.data?.next_before : more.next;

  const refresh = async () => {
    setRefreshing(true);
    setMore({ items: [], busy: false });
    setError(null);
    try { await page.reload(); } finally { setRefreshing(false); }
  };
  const loadMore = async () => {
    if (!next || more.busy || page.loading) return;
    setMore((value) => ({ ...value, busy: true }));
    try {
      const result = await api.notifications(next);
      setMore((value) => ({ items: [...value.items, ...result.items], next: result.next_before, busy: false }));
    } catch (e) {
      setError((e as Error).message);
      setMore((value) => ({ ...value, busy: false }));
    }
  };
  const open = async (item: AppNotification) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!item.read_at) await api.readNotification(item.id);
      if (item.kind === 'follow') {
        router.push({ pathname: '/friends', params: { user: item.actor.id } });
        return;
      }
      router.push({ pathname: item.kind === 'health_reminder' ? '/health/[id]' : '/sessions/[id]', params: { id: item.session_id } });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const readAll = async () => {
    if (!items.length || busy) return;
    const throughId = items[0].id;
    setBusy(true);
    setError(null);
    try {
      await api.readAllNotifications(throughId);
      const mark = (item: AppNotification) => item.id <= throughId ? { ...item, read_at: item.read_at ?? new Date().toISOString() } : item;
      page.setData((current) => current && ({ ...current, items: current.items.map(mark), unread_count: 0 }));
      setMore((value) => ({ ...value, items: value.items.map(mark) }));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <Screen scroll={false} header={<View style={styles.header}>
      <IconButton icon="back" label="Retour à l’accueil" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} />
      <T v="title" style={{ flex: 1, fontSize: 28 }}>Notifications</T>
    </View>}>
      {!!page.data?.unread_count && <Button kind="ghost" label="Tout marquer comme lu" loading={busy} onPress={readAll} />}
      <ErrorText error={error ?? page.error} />
      {page.error && <Button kind="ghost" label="Réessayer" onPress={refresh} />}
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        refreshing={refreshing}
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={more.busy ? <ActivityIndicator color={colors.accent} style={{ padding: 16 }} /> : undefined}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={page.loading ? <ActivityIndicator color={colors.accent} style={{ padding: 32 }} /> : !page.error ? <View style={styles.empty}>
          <Icon name="bell" size={32} color={colors.muted} />
          <T v="h2">Tu es à jour</T>
          <T v="small" style={{ textAlign: 'center' }}>Tes nouveaux abonnés, shakas, commentaires et identifications dans une session apparaîtront ici. Le suivi santé s’affiche si tu l’as activé.</T>
        </View> : undefined}
        renderItem={({ item }) => <Pressable disabled={busy} accessibilityRole="button"
          accessibilityLabel={`${item.read_at ? '' : 'Non lue. '}${message(item)} ${item.spot_name ?? ''}`}
          onPress={() => open(item)} style={[styles.row, !item.read_at && styles.unread]}>
          <View style={styles.icon}><Icon name={ICONS[item.kind]} color={colors.accent} /></View>
          <View style={{ flex: 1, gap: 4 }}>
            <T v={item.read_at ? 'body' : 'strong'}>{message(item)}</T>
            <T v="small">{item.kind === 'follow' ? 'Voir ce surfeur dans tes potes' : `${item.spot_name} · ${relativeDay(item.session_date)}`}</T>
            {item.kind === 'health_reminder' && <T v="caption">Réponse privée · suivi après session</T>}
          </View>
          {!item.read_at && <View style={styles.dot} />}
        </Pressable>}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.light, borderRadius: 18, borderWidth: 1, borderColor: colors.rule },
  unread: { backgroundColor: colors.accentSoft, borderColor: colors.accentSoft },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.light, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 48, paddingHorizontal: 16 },
});
