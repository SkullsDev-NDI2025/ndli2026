/** Feuille native : la saisie reste hors de la liste et suit le clavier. */
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import { Icon } from '@/components/icon';
import { Avatar, Button, ErrorText, IconButton, T } from '@/components/ui';
import { useQuery } from '@/lib/use-query';
import { colors, fonts, maxContentWidth, radius } from '@/theme';

export default function CommentsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Comments key={id} sessionId={Number(id)} />;
}

function Comments({ sessionId }: { sessionId: number }) {
  const insets = useSafeAreaInsets();
  const viewport = useRef<ComponentRef<typeof View>>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const comments = useQuery(() => api.comments(sessionId), `comments-${sessionId}`);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => router.canGoBack() ? router.back() : router.replace({ pathname: '/sessions/[id]', params: { id: sessionId } });
  const measure = () => {
    // Le haut d’une formSheet n’est pas celui de l’écran : convertir le repère du clavier.
    if (Platform.OS === 'ios') viewport.current?.measureInWindow((_, y) => setKeyboardOffset(y));
  };
  const send = async () => {
    if (busy || !body.trim()) return;
    setBusy(true); setError(null);
    try {
      await api.comment(sessionId, body.trim());
      setBody('');
      await comments.reload();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const remove = async (id: number) => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await api.deleteComment(id); await comments.reload(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  return <View ref={viewport} collapsable={false} onLayout={measure} style={styles.root}>
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={keyboardOffset}>
      <View style={styles.column}>
        <View style={styles.header}>
          <T v="h2" style={{ flex: 1 }}>Commentaires</T>
          <IconButton icon="close" label="Fermer les commentaires" onPress={close} />
        </View>
        <ErrorText error={error ?? comments.error} />
        {comments.error && <Button kind="ghost" label="Réessayer" onPress={comments.reload} />}
        <FlatList
          style={styles.flex}
          data={comments.data ?? []}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          ItemSeparatorComponent={() => <View style={{ height: 16 }} />}
          ListEmptyComponent={comments.loading ? <ActivityIndicator color={colors.accent} /> : !comments.error ? <T v="small">Sois le premier à commenter cette session.</T> : undefined}
          renderItem={({ item }) => <View style={styles.comment}>
            <Avatar name={item.user.display_name} size={30} />
            <View style={{ flex: 1, gap: 2 }}><T v="label">{item.user.display_name}</T><T>{item.body}</T></View>
            {item.can_delete && <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="Supprimer le commentaire" hitSlop={8} onPress={() => remove(item.id)}>
              <Icon name="trash" size={18} color={colors.muted} />
            </Pressable>}
          </View>}
        />
        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <TextInput value={body} onChangeText={setBody} editable={!busy} placeholder="Ajouter un commentaire…"
            placeholderTextColor={colors.muted} style={styles.input} maxLength={1000} multiline accessibilityLabel="Commentaire" />
          {busy ? <ActivityIndicator color={colors.accent} style={{ width: 44, height: 44 }} />
            : <IconButton icon="comment" label="Envoyer le commentaire" onPress={!body.trim() ? undefined : send} />}
        </View>
      </View>
    </KeyboardAvoidingView>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  column: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
  list: { paddingHorizontal: 20, paddingVertical: 12 },
  comment: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule },
  input: { flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, borderRadius: radius.inner, borderWidth: 1, borderColor: colors.rule, backgroundColor: colors.light, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
});
