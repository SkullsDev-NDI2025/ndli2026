/** Carte de session du feed, et bouton shaka partagé avec le détail. */
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api/client';
import type { Session, Shakas } from '@/api/types';
import { duration, FEED_CROWD_LABEL, firstName, joinNames, when } from '@/lib/format';
import { colors, fonts } from '@/theme';

import { Icon } from './icon';
import { Avatar, Card, T, Tag } from './ui';

export function SessionCard({ session: s, meId }: { session: Session; meId: number }) {
  const mine = s.user.id === meId;
  const others = s.tagged.filter((t) => t.id !== s.user.id).map((t) => (t.id === meId ? 'toi' : firstName(t.display_name)));
  const subtitle = `${s.spot.name}, ${when(s)}${others.length ? `, avec ${joinNames(others)}` : ''}`;

  return (
    <Card>
      <Link href={{ pathname: '/sessions/[id]', params: { id: s.id } }} asChild>
        <Pressable style={styles.head} accessibilityLabel={`Voir la session de ${s.user.display_name}`}>
          <Avatar name={s.user.display_name} warm={!mine} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T v="strong" numberOfLines={1}>
              {mine ? 'Toi' : s.user.display_name}
            </T>
            <T v="small" numberOfLines={2}>
              {subtitle}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T style={styles.duration}>{duration(s.duration_min)}</T>
            <T v="caption" style={{ fontFamily: fonts.body, fontSize: 12 }}>
              dans l’eau
            </T>
          </View>
        </Pressable>
      </Link>

      {s.title && <T v="bodyMedium">{s.title}</T>}

      {(s.crowd || s.wave_quality) && (
        <View style={styles.tags}>
          {s.crowd && <Tag label={FEED_CROWD_LABEL[s.crowd]} />}
          {s.wave_quality != null && <Tag label={`Vagues ${s.wave_quality} sur 5`} />}
        </View>
      )}

      <View style={styles.actions}>
        <ShakaButton session={s} disabled={mine} />
        <Link href={{ pathname: '/sessions/[id]', params: { id: s.id } }} asChild>
          <Pressable style={styles.action} accessibilityLabel={`${s.comment_count} commentaires`}>
            <Icon name="comment" size={18} />
            <T v="bodyMedium" style={{ fontSize: 14 }}>
              {s.comment_count}
            </T>
          </Pressable>
        </Link>
      </View>
    </Card>
  );
}

/** Shaka (le "like" des maquettes). Désactivé sur ses propres sessions. */
export function ShakaButton({ session, disabled }: { session: Pick<Session, 'id' | 'shakas'>; disabled?: boolean }) {
  const [shakas, setShakas] = useState<Shakas>(session.shakas);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (busy || disabled) return;
    setBusy(true);
    // Mise à jour optimiste, puis valeur du serveur.
    setShakas((s) => ({ ...s, mine: !s.mine, count: s.count + (s.mine ? -1 : 1) }));
    try {
      setShakas(shakas.mine ? await api.unshaka(session.id) : await api.shaka(session.id));
    } catch {
      setShakas(shakas);
    } finally {
      setBusy(false);
    }
  };

  const on = shakas.mine;
  return (
    <Pressable
      onPress={toggle}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled }}
      accessibilityLabel={`Shaka, ${shakas.count}`}
      style={({ pressed }) => [styles.action, on && styles.actionOn, pressed && { transform: [{ scale: 0.97 }] }]}>
      <Icon name="shaka" size={18} color={on ? colors.warmInk : colors.ink} />
      <T v="bodyMedium" style={[{ fontSize: 14 }, on && { color: colors.warmInk, fontFamily: fonts.bodySemi }]}>
        Shaka <T v="bodyMedium" style={{ fontSize: 14, color: on ? colors.warmInk : colors.muted }}>{shakas.count}</T>
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  duration: { fontFamily: fonts.display, fontSize: 22, letterSpacing: -0.4 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actions: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: colors.rule, paddingTop: 12 },
  action: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: colors.paper2,
  },
  actionOn: { backgroundColor: colors.warmSoft, borderWidth: 1.5, borderColor: colors.warm },
});
