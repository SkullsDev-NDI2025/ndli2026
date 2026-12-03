/** Icônes en trait, reprises telles quelles du canvas (viewBox 24). */
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors } from '@/theme';

const PATHS = {
  chevronDown: <Path d="M6 9l6 6 6-6" />,
  chevronRight: <Path d="M9 6l6 6-6 6" />,
  back: <Path d="M15 6l-6 6 6 6" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  bell: (
    <>
      <Path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <Path d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  ),
  camera: (
    <>
      <Path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <Circle cx={12} cy={13} r={3.5} />
    </>
  ),
  shaka: (
    <Path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 11V9.5a1.5 1.5 0 0 1 3 0V11M13 11v-.5a1.5 1.5 0 0 1 3 0V12M16 11.5V5a1.5 1.5 0 0 1 3 0v8a8 8 0 0 1-8 8h-.5a6 6 0 0 1-5-2.7l-2.2-3.4a1.5 1.5 0 0 1 2.5-1.6L7 15" />
  ),
  comment: <Path d="M4 5h16v11H9l-5 4z" />,
  waves: (
    <Path d="M3 9c2 0 2-2 4.5-2S10 9 12 9s2-2 4.5-2S19 9 21 9M3 15c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2" />
  ),
  user: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />
    </>
  ),
  pin: (
    <>
      <Path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <Circle cx={12} cy={9.5} r={2.5} />
    </>
  ),
  calendar: (
    <>
      <Rect x={4} y={5} width={16} height={16} rx={2} />
      <Path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  edit: (
    <>
      <Path d="M4 20h4L19 9l-4-4L4 16z" />
      <Path d="M13.5 6.5l4 4" />
    </>
  ),
  shield: <Path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />,
  search: (
    <>
      <Circle cx={11} cy={11} r={6.5} />
      <Path d="M16 16l4.5 4.5" />
    </>
  ),
  drop: <Path d="M12 3.5s-6 6.6-6 11a6 6 0 0 0 12 0c0-4.4-6-11-6-11z" />,
  logout: (
    <>
      <Path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <Path d="M10 8l-4 4 4 4M6 12h10" />
    </>
  ),
  trash: <Path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" />,
  locate: (
    <>
      <Circle cx={12} cy={12} r={4} />
      <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 22,
  color = colors.ink,
  strokeWidth = 1.75,
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {PATHS[name]}
    </Svg>
  );
}
