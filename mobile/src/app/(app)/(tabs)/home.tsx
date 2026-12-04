/** Feed : météo du spot favori, puis l’activité des potes (maquette "Feed"). */
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import type { Session } from '@/api/types';
import { useMe } from '@/auth/session';
import { Icon } from '@/components/icon';
import { SessionCard } from '@/components/session-card';
import { Button, Card, ErrorText, IconButton, T } from '@/components/ui';
import { WeatherCard } from '@/components/weather-card';
import { longToday } from '@/lib/format';
import { useQuery } from '@/lib/use-query';
import { colors, fonts, maxContentWidth } from '@/theme';

const PAGE = 20;

export default function Feed() {
  const me = useMe();
  const feed = useQuery(() => api.feed(), 'feed');
  const notifications = useQuery(() => api.unreadNotifications(), 'notification-count');
  const unread = notifications.data?.unread_count ?? 0;
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState<{ items: Session[]; done: boolean; busy: boolean }>({ items: [], done: false, busy: false });

  const first = feed.data ?? [];
  const items = [...first, ...more.items];
  const canLoadMore = first.length === PAGE && !more.done;

  const loadMore = async () => {
    const last = items.at(-1);
    if (!canLoadMore || more.busy || !last) return;
    setMore((m) => ({ ...m, busy: true }));
    try {
      const page = await api.feed(last.id);
      setMore((m) => ({ items: [...m.items, ...page], done: page.length < PAGE, busy: false }));
    } catch {
      setMore((m) => ({ ...m, busy: false }));
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      setMore({ items: [], done: false, busy: false });
      await Promise.all([feed.reload(), notifications.reload()]);
    } finally {
      setRefreshing(false);
    }
  };

  const spot = me.favorite_spot;

  const header = (
    <View style={{ gap: 20 }}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 4 }}>
          <T v="small" style={{ fontSize: 15 }}>
            {longToday()}
          </T>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Changer de spot favori"
            onPress={() => router.push({ pathname: '/spots/pick', params: { for: 'favorite' } })}
            style={styles.spotButton}>
            <T style={styles.spotName} numberOfLines={1}>
              {spot?.name ?? 'Choisis ton spot'}
            </T>
            <Icon name="chevronDown" size={22} />
          </Pressable>
          <T v="small" style={{ fontSize: 15 }}>
            {spot ? `${spot.region ? `${spot.region.split(',')[0]}, ` : ''}ton spot favori` : 'Pour voir la météo de ton coin'}
          </T>
        </View>
        <View>
          <IconButton icon="bell" label={unread ? `Notifications, ${unread} non lues` : 'Notifications'}
            onPress={() => router.push('/notifications')} style={{ backgroundColor: colors.paper2 }} />
          {unread > 0 && <View pointerEvents="none" accessible={false} style={styles.badge}>
            <T style={styles.badgeText}>{unread > 99 ? '99+' : unread}</T>
          </View>}
        </View>
      </View>

      {spot && <WeatherCard spot={spot} />}

      <T v="h2" style={{ paddingHorizontal: 4, paddingTop: 8 }}>
        Tes potes à l’eau
      </T>
      <ErrorText error={feed.error} />
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <FlatList
        style={styles.list}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        contentContainerStyle={styles.content}
        data={items}
        keyExtractor={(s) => String(s.id)}
        renderItem={({ item }) => <SessionCard session={item} meId={me.id} />}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        ListHeaderComponent={header}
        ListHeaderComponentStyle={{ marginBottom: 14 }}
        ListEmptyComponent={feed.loading ? undefined : <EmptyFeed />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

function EmptyFeed() {
  return (
    <Card style={{ alignItems: 'flex-start' }}>
      <T v="strong">Personne à l’eau pour l’instant</T>
      <T v="small">Ajoute tes potes pour voir leurs sessions ici, ou logge ta première session.</T>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button kind="secondary" icon="user" label="Trouver des potes" onPress={() => router.push('/friends')} style={{ minHeight: 44 }} />
        <Button kind="ghost" label="Logger une session" onPress={() => router.push('/log')} style={{ minHeight: 44 }} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  list: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 28, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  header: { paddingTop: 16, paddingHorizontal: 4, flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.accentInk, fontFamily: fonts.bodySemi, fontSize: 11, lineHeight: 16 },
  spotButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  spotName: { fontFamily: fonts.display, fontSize: 36, lineHeight: 40, letterSpacing: -1.1, flexShrink: 1 },
});
