/** Conteneur d’écran : zone sûre, défilement, clavier, pied de page fixe (bouton principal). */
import type { ComponentRef, ReactNode, Ref } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ScrollViewProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { colors, maxContentWidth } from '@/theme';

type Props = {
  children: ReactNode;
  /** En-tête fixe (au-dessus du contenu défilant). */
  header?: ReactNode;
  /** Pied de page fixe (boutons d’action). */
  footer?: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  scrollViewProps?: Pick<ScrollViewProps, 'onScroll' | 'onLayout' | 'scrollEventThrottle'> & { ref?: Ref<ComponentRef<typeof ScrollView>> };
  edges?: Edge[];
  refreshing?: boolean;
  onRefresh?: () => void;
};

export function Screen({
  children,
  header,
  footer,
  scroll = true,
  contentStyle,
  scrollViewProps,
  edges = ['top', 'bottom'],
  refreshing,
  onRefresh,
}: Props) {
  const body = scroll ? (
    <ScrollView
      {...scrollViewProps}
      style={styles.flex}
      contentContainerStyle={[styles.content, contentStyle]}
      // SafeAreaView gère déjà les marges de sécurité.
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.accent} /> : undefined
      }>
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, styles.content, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.root} edges={edges}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.column}>
          {header}
          {body}
          {footer && <View style={styles.footer}>{footer}</View>}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  column: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 24 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.rule,
  },
});
