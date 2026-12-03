/**
 * Jetons de design, repris du canvas "App surf : design" (Design system : Fondations).
 * Les couleurs du canvas sont en oklch ; React Native ne le gère pas, d’où les hex convertis.
 */
import { Platform, type ViewStyle } from 'react-native';

export const colors = {
  paper: '#FAF9F5',
  paper2: '#F4F3EF',
  paper3: '#EBEAE4',
  ink: '#0E1F2C',
  ink2: '#2E3F4F',
  muted: '#576570',
  rule: '#D7DDE1',
  accent: '#006C9C',
  accentHi: '#005A8B',
  accentInk: '#FCFCF9',
  accentSoft: '#DAF0F7',
  focus: '#007FB9',
  shade: '#ACDAE4',
  shade2: '#77B6CA',
  light: '#FFFEFB',
  warm: '#EE8266',
  warmSoft: '#FFE7DD',
  warmInk: '#812E19',
  danger: '#B42318',
  /** Fond des cartes "verre" (.clear du canvas) */
  clear: 'rgba(255, 254, 251, 0.84)',
} as const;

/** Chaque graisse est une famille distincte avec les polices chargées par expo-font. */
export const fonts = {
  displayLight: 'FunnelDisplay_300Light',
  display: 'FunnelDisplay_400Regular',
  displayMedium: 'FunnelDisplay_500Medium',
  body: 'FunnelSans_400Regular',
  bodyMedium: 'FunnelSans_500Medium',
  bodySemi: 'FunnelSans_600SemiBold',
} as const;

export const radius = { card: 22, inner: 12, pill: 999 } as const;

/** --shadow-card du canvas, approché pour iOS / Android / web. */
export const shadowCard: ViewStyle = Platform.select<ViewStyle>({
  web: { boxShadow: '18px 28px 48px -26px rgba(19,116,141,0.38), 2px 3px 6px -2px rgba(14,31,44,0.12)' },
  // Sur iOS, une boxShadow suit les bords arrondis même sur un fond translucide.
  // L’ancienne shadowOpacity imposait un calcul coûteux à partir du contenu.
  // RN convertit blurRadius / 2 en shadowRadius : 36 préserve l’ancien rayon de 18.
  ios: { boxShadow: '6px 14px 36px rgba(19,116,141,0.22)' },
  default: {
    shadowColor: '#13748D',
    elevation: 4,
  },
});

/** Largeur maximale du contenu sur le web (l’app est pensée mobile). */
export const maxContentWidth = 520;
