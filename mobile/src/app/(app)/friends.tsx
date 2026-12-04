/** Trouver des potes : recherche, suivre / ne plus suivre. Amis = suivi mutuel. */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';

import { api } from '@/api/client';
import type { User } from '@/api/types';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { Avatar, Button, ErrorText, IconButton, T } from '@/components/ui';
import { colors, fonts, radius } from '@/theme';

export default function Friends() {
  const { user } = useLocalSearchParams<{ user?: string }>();
  const target = user && Number.isSafeInteger(Number(user)) && Number(user) > 0 ? Number(user) : undefined;
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      (q.trim() ? api.searchUsers(q.trim()) : target ? api.user(target).then((u) => [u]) : api.following())
        .then((u) => alive && (setUsers(u), setError(null)))
        .catch((e) => alive && setError(e.message));
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, target]);

  const toggle = async (u: User) => {
    try {
      if (u.i_follow) await api.unfollow(u.id);
      else await api.follow(u.id);
      setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, i_follow: !x.i_follow } : x)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen
      scroll={false}
      header={
        <View style={styles.header}>
          <IconButton icon="back" label="Retour" onPress={() => router.back()} />
          <T v="title" style={{ fontSize: 28, flex: 1 }}>
            Tes potes
          </T>
        </View>
      }>
      <View style={styles.search}>
        <Icon name="search" size={20} color={colors.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Chercher par nom"
          placeholderTextColor={colors.muted}
          style={styles.input}
          autoCorrect={false}
          accessibilityLabel="Chercher un pote"
        />
      </View>
      <T v="caption" style={{ paddingHorizontal: 4, paddingVertical: 10 }}>
        {q.trim() ? 'Résultats' : target ? 'Ce surfeur' : 'Les gens que tu suis'} · vous êtes potes quand vous vous suivez tous les deux
      </T>
      <ErrorText error={error} />
      <FlatList
        data={users}
        keyExtractor={(u) => String(u.id)}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        ListEmptyComponent={<T v="small" style={{ padding: 4 }}>{q.trim() ? 'Personne trouvé.' : "Tu ne suis encore personne. Cherche tes potes par leur nom."}</T>}
        renderItem={({ item: u }) => (
          <View style={styles.row}>
            <Avatar name={u.display_name} size={40} warm={u.i_follow && u.follows_me} />
            <View style={{ flex: 1 }}>
              <T v="strong">{u.display_name}</T>
              <T v="caption">{u.i_follow && u.follows_me ? 'Potes' : u.follows_me ? 'Te suit' : u.i_follow ? 'Tu le suis' : ''}</T>
            </View>
            <Button
              kind={u.i_follow ? 'secondary' : 'primary'}
              label={u.i_follow ? 'Suivi' : u.follows_me ? 'Suivre aussi' : 'Suivre'}
              onPress={() => toggle(u)}
              style={{ minHeight: 40, paddingHorizontal: 16 }}
            />
          </View>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: radius.inner,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.light,
  },
  input: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 17, color: colors.ink, minHeight: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.rule },
});
