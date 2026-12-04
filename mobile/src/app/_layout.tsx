import { FunnelDisplay_300Light } from '@expo-google-fonts/funnel-display/300Light';
import { FunnelDisplay_400Regular } from '@expo-google-fonts/funnel-display/400Regular';
import { FunnelDisplay_500Medium } from '@expo-google-fonts/funnel-display/500Medium';
import { FunnelSans_400Regular } from '@expo-google-fonts/funnel-sans/400Regular';
import { FunnelSans_500Medium } from '@expo-google-fonts/funnel-sans/500Medium';
import { FunnelSans_600SemiBold } from '@expo-google-fonts/funnel-sans/600SemiBold';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { SessionProvider, useSession } from '@/auth/session';
import { colors } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    FunnelDisplay_300Light,
    FunnelDisplay_400Regular,
    FunnelDisplay_500Medium,
    FunnelSans_400Regular,
    FunnelSans_500Medium,
    FunnelSans_600SemiBold,
  });

  return (
    <SessionProvider>
      <RootStack fontsReady={loaded || !!error} />
    </SessionProvider>
  );
}

function RootStack({ fontsReady }: { fontsReady: boolean }) {
  const { me } = useSession();
  const pathname = usePathname();
  // La landing web reste accessible même si l’API ne répond pas.
  // Les liens profonds attendent la session pour éviter une redirection prématurée.
  const ready = (Platform.OS === 'web' && pathname === '/') || (fontsReady && me !== undefined);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="app" />
        <Stack.Screen name="mcp/confirm/[id]" />
        <Stack.Protected guard={!!me && me.onboarding_completed} redirectTo="/app">
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!!me && !me.onboarding_completed} redirectTo="/app">
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={!me} redirectTo="/app">
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
