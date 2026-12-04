/** Icônes en trait, reprises telles quelles du canvas (viewBox 24). */
import { Platform } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { colors } from '@/theme';

const PATHS = {
  ear: <><Path d="M7 9a5 5 0 0 1 10 0c0 2.4-1.6 3.6-2.7 4.6-1 .9-1.3 1.6-1.3 2.9a3 3 0 0 1-6 0" /><Path d="M10 9a2 2 0 0 1 4 0c0 1-1 1.5-1.5 2" /></>,
  germ: <><Circle cx={12} cy={12} r={5} /><Path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" /></>,
  skin: <><Path d="M3 17c3-3 6-4.5 9-4.5s6 1.5 9 4.5" /><Circle cx={8} cy={9} r={1} /><Circle cx={12} cy={7} r={1} /><Circle cx={16} cy={9} r={1} /></>,
  mail: <><Rect x={3} y={5} width={18} height={14} rx={2} /><Path d="M3.5 6.5 12 13l8.5-6.5" /></>,
  lock: <><Rect x={5} y={11} width={14} height={9} rx={2} /><Path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  navigation: <Path d="m3 11 18-8-8 18-2-8z" />,
  incident: <><Path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" /><Path d="M12 10v4M12 16.5v.5" /></>,
  star: <Path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z" />,
  wind: <Path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h6" />,
  thermometer: <><Path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0Z" /><Path d="M12 8v9" /></>,
  sun: <><Circle cx={12} cy={12} r={4} /><Path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></>,
  settings: <><Path d="M10 2h4l.6 3.1 1.3.8 3-1 2 3.4-2.4 2.1v3.2l2.4 2.1-2 3.4-3-1-1.3.8L14 22h-4l-.6-3.1-1.3-.8-3 1-2-3.4 2.4-2.1v-3.2L3.1 8.3l2-3.4 3 1 1.3-.8z" /><Circle cx={12} cy={12} r={3.2} /></>,
  arrow: <Path d="M5 12h14M14 7l5 5-5 5" />,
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
    <G transform="rotate(-12 12 12)">
      <Path d="M10 21v-3.6c-1.2-.6-2-1.8-2-3.2V11L5.3 5.2a1.5 1.5 0 0 1 2.7-1.3L10.6 9h4.6a1.6 1.6 0 0 1 1.6 1.6v3h3.8a1.4 1.4 0 0 1 0 2.8h-4c-.4 1-1.2 1.6-2.1 1.8V21" />
      <Path d="M12.4 9v2.6M14.6 9v2.6" />
    </G>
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
  fill = 'none',
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  fill?: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(Platform.OS === 'web'
        ? { 'aria-hidden': true, focusable: false }
        : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const })}>
      {PATHS[name]}
    </Svg>
  );
}
