import { Stack } from 'expo-router';

import { useMe } from '@/auth/session';
import { LogDraftProvider } from '@/lib/log-draft';
import { colors } from '@/theme';

/** Modale de log : durée → photos et potes → avis sur le spot. */
export default function LogLayout() {
  const me = useMe();
  return (
    <LogDraftProvider initialSpot={me.last_spot ?? me.favorite_spot}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
        <Stack.Screen name="spot" options={{ presentation: 'modal' }} />
        <Stack.Screen name="review" options={{ gestureEnabled: false }} />
      </Stack>
    </LogDraftProvider>
  );
}
