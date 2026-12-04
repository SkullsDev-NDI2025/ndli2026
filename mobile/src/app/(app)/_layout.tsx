import { Stack } from 'expo-router';

import { colors } from '@/theme';

/** Les liens profonds vers une modale (ex. /log) s’ouvrent par-dessus les onglets. */
export const unstable_settings = { anchor: '(tabs)' };

export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="comments/[id]" options={{
        presentation: 'formSheet',
        sheetAllowedDetents: [0.55, 0.9],
        sheetGrabberVisible: true,
        sheetCornerRadius: 28,
        sheetExpandsWhenScrolledToEdge: true,
      }} />
      <Stack.Screen name="log" options={{ presentation: 'fullScreenModal' }} />
      <Stack.Screen name="spots/pick" options={{ presentation: 'modal' }} />
      <Stack.Screen name="health/[id]" options={{ presentation: 'modal' }} />
    </Stack>
  );
}
