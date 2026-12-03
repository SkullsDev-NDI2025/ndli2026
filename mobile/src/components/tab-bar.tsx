/**
 * Barre du bas des maquettes : Feed, bouton Log central (ouvre la modale), Profil.
 */
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, shadowCard } from '@/theme';

import { Icon, type IconName } from './icon';

const ITEMS: Record<string, { label: string; icon: IconName }> = {
  home: { label: 'Feed', icon: 'waves' },
  new: { label: 'Log', icon: 'plus' },
  profile: { label: 'Profil', icon: 'user' },
};

/** La fiche spot est au-dessus des onglets dans la pile, mais garde leur navigation. */
export function SpotTabBar({ active = 'home' }: { active?: 'home' | 'profile' }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]} accessibilityRole="tablist">
      {Object.entries(ITEMS).map(([name, item]) => {
        const isLog = name === 'new';
        const tint = name === active ? colors.accent : colors.ink2;
        return (
          <Pressable key={name} accessibilityRole={isLog ? 'button' : 'tab'} accessibilityLabel={item.label}
            accessibilityState={isLog ? undefined : { selected: name === active }}
            aria-selected={isLog ? undefined : name === active}
            onPress={() => isLog ? router.push('/log') : router.dismissTo(name === 'home' ? '/home' : '/profile')}
            style={styles.item}>
            {isLog ? <View style={[styles.logButton, shadowCard]}><Icon name="plus" size={22} color={colors.accentInk} /></View>
              : <Icon name={item.icon} size={24} color={tint} />}
            <Text style={[styles.label, { color: tint }, name === active && styles.labelFocused]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]} accessibilityRole="tablist">
      {state.routes.map((route, i) => {
        const item = ITEMS[route.name];
        if (!item) return null;
        const focused = state.index === i;
        const isLog = route.name === 'new';
        const onPress = () => {
          if (isLog) return router.push('/log');
          const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !e.defaultPrevented) navigateToTab(route.key);
        };
        const tint = focused ? colors.accent : colors.ink2;
        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole={isLog ? 'button' : 'tab'}
            accessibilityState={isLog ? undefined : { selected: focused }}
            aria-selected={isLog ? undefined : focused}
            accessibilityLabel={isLog ? 'Logger une session' : item.label}
            style={styles.item}>
            {isLog ? (
              <View style={[styles.logButton, shadowCard]}>
                <Icon name="plus" size={22} color={colors.accentInk} strokeWidth={2.2} />
              </View>
            ) : (
              <Icon name={item.icon} size={24} color={tint} strokeWidth={focused ? 1.9 : 1.75} />
            )}
            <Text style={[styles.label, { color: tint }, focused && styles.labelFocused]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 94,
    flexDirection: 'row',
    paddingTop: 8,
    backgroundColor: 'rgba(250, 249, 245, 0.96)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.rule,
  },
  item: { flex: 1, alignItems: 'center', gap: 4, minHeight: 48 },
  logButton: {
    width: 52,
    height: 36,
    borderRadius: 999,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontFamily: fonts.bodyMedium, fontSize: 12 },
  labelFocused: { fontFamily: fonts.bodySemi },
});
