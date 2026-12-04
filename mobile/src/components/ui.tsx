/** Briques d’interface communes (typo, boutons, puces, cartes), d’après le canvas. */
import { Image } from 'expo-image';
import type { ComponentRef, ReactNode, Ref } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { colors, fonts, radius, shadowCard } from '@/theme';
import { initials } from '@/lib/format';

import { Icon, type IconName } from './icon';

// ---------------------------------------------------------------------------
// Texte
// ---------------------------------------------------------------------------

type Variant = 'display' | 'title' | 'h2' | 'body' | 'bodyMedium' | 'strong' | 'small' | 'label' | 'caption';

export function T({ v = 'body', style, ...rest }: TextProps & { v?: Variant }) {
  return <Text style={[styles.textBase, text[v], style]} {...rest} />;
}

const text = StyleSheet.create({
  display: { fontFamily: fonts.displayLight, fontSize: 68, lineHeight: 66, letterSpacing: -2.7 },
  title: { fontFamily: fonts.display, fontSize: 34, lineHeight: 36, letterSpacing: -1.1 },
  h2: { fontFamily: fonts.display, fontSize: 20, lineHeight: 22, letterSpacing: -0.6 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23 },
  bodyMedium: { fontFamily: fonts.bodyMedium, fontSize: 16, lineHeight: 22 },
  strong: { fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 21 },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.muted },
  label: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 19, color: colors.ink2 },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 17, color: colors.muted },
});

// ---------------------------------------------------------------------------
// Boutons
// ---------------------------------------------------------------------------

type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  kind?: 'primary' | 'secondary' | 'ghost';
  loading?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, kind = 'primary', loading, icon, disabled, style, ...rest }: ButtonProps) {
  const fg = kind === 'primary' ? colors.accentInk : kind === 'secondary' ? colors.ink : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' && [styles.buttonPrimary, shadowCard],
        kind === 'secondary' && styles.buttonSecondary,
        kind === 'ghost' && styles.buttonGhost,
        (disabled || loading) && { opacity: 0.5 },
        pressed && styles.pressed,
        style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && <Icon name={icon} size={20} color={fg} />}
          <Text style={[styles.buttonLabel, { color: fg }, kind === 'ghost' && styles.buttonGhostLabel]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Bouton rond à icône (fermer, retour, notifications…). */
export function IconButton({
  icon,
  label,
  onPress,
  size = 44,
  style,
}: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        { width: size, height: size },
        pressed && styles.pressed,
        style,
      ]}>
      <Icon name={icon} size={20} strokeWidth={1.9} />
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Puces
// ---------------------------------------------------------------------------

/** Puce sélectionnable (durées rapides, affluence, potes…). */
export function Choice({
  label,
  selected,
  onPress,
  style,
  textStyle,
  children,
}: {
  label?: string;
  selected: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  children?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, selected ? [styles.choiceOn, shadowCard] : styles.choiceOff, pressed && styles.pressed, style]}>
      {selected && <Image source={require('@/assets/images/lit.png')} style={StyleSheet.absoluteFill} contentFit="cover" />}
      {children ?? (
        <Text style={[styles.choiceText, selected && styles.choiceTextOn, textStyle]}>{label}</Text>
      )}
    </Pressable>
  );
}

/** Étiquette non interactive ("Peu de monde", "Vagues 4 sur 5"). */
export function Tag({ label }: { label: string }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

/** Puce cliquable avec icône (spot, date dans le Log). */
export function Pill({ icon, label, onPress }: { icon: IconName; label: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
      <Icon name={icon} size={16} color={colors.ink2} strokeWidth={1.9} />
      <Text style={styles.pillText}>{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Conteneurs
// ---------------------------------------------------------------------------

/** Carte "verre" (.clear du canvas). */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, shadowCard, style]}>{children}</View>;
}

export function Avatar({ name, size = 42, warm }: { name: string; size?: number; warm?: boolean }) {
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size },
        warm ? { backgroundColor: colors.warmSoft, borderColor: colors.warm, borderWidth: 2 } : null,
      ]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.36, color: warm ? colors.warmInk : colors.accentHi }]}>
        {initials(name)}
      </Text>
    </View>
  );
}

export function Field({ label, hint, style, inputRef, ...rest }: TextInputProps & { label: string; hint?: string; inputRef?: Ref<ComponentRef<typeof TextInput>> }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.fieldHead}>
        <T v="label">{label}</T>
        {hint && <T v="caption">{hint}</T>}
      </View>
      <TextInput
        ref={inputRef}
        placeholderTextColor={colors.muted}
        style={[styles.input, rest.multiline && styles.inputMultiline, style]}
        {...rest}
      />
    </View>
  );
}

export function ErrorText({ error }: { error: string | null | undefined }) {
  if (!error) return null;
  return (
    <T v="small" style={{ color: colors.danger }} accessibilityLiveRegion="polite">
      {error}
    </T>
  );
}

export function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

/** Mention de licence obligatoire (CC BY 4.0) sous toute donnée météo. */
export function MeteoCredit() {
  return <T v="caption" style={{ fontSize: 11 }}>Données météo : Open-Meteo.com (CC BY 4.0)</T>;
}

/** Mention de licence obligatoire (ODbL) pour les spots issus d’OpenStreetMap. */
export function OsmCredit() {
  return <T v="caption" style={{ fontSize: 11 }}>Spots : © les contributeurs OpenStreetMap (ODbL)</T>;
}

const styles = StyleSheet.create({
  textBase: { color: colors.ink },
  pressed: { transform: [{ scale: 0.97 }] },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  button: {
    minHeight: 56,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  buttonPrimary: { backgroundColor: colors.accent },
  buttonSecondary: { backgroundColor: colors.paper2 },
  buttonGhost: { minHeight: 48, backgroundColor: 'transparent' },
  buttonLabel: { fontFamily: fonts.bodySemi, fontSize: 17 },
  buttonGhostLabel: { fontFamily: fonts.bodyMedium, fontSize: 15 },
  iconButton: {
    borderRadius: radius.pill,
    backgroundColor: colors.paper2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choice: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  choiceOn: { backgroundColor: colors.shade },
  choiceOff: { backgroundColor: colors.paper2 },
  choiceText: { fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink2 },
  choiceTextOn: { fontFamily: fonts.bodySemi, color: colors.ink },
  tag: { backgroundColor: colors.paper2, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.pill },
  tagText: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.ink2 },
  pill: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.paper2,
  },
  pillText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.ink2 },
  card: { backgroundColor: colors.clear, borderRadius: radius.card, padding: 16, gap: 14 },
  avatar: {
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.bodySemi },
  fieldHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4 },
  input: {
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: radius.inner,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.light,
    fontFamily: fonts.bodyMedium,
    fontSize: 17,
    color: colors.ink,
  },
  inputMultiline: { minHeight: 96, paddingTop: 14, fontFamily: fonts.body, fontSize: 16, textAlignVertical: 'top' },
});
