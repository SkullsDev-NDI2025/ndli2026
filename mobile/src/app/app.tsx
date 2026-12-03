import { Redirect } from 'expo-router';

import { useSession } from '@/auth/session';

/** Point d’entrée de l’app : restaure le cookie avant de choisir l’écran. */
export default function AppEntry() {
  const { me } = useSession();
  if (me === undefined) return null;
  if (!me) return <Redirect href="/welcome" />;
  if (!me.onboarding_completed) return <Redirect href={me.favorite_spot ? '/onboarding/sharing' : '/onboarding'} />;
  return <Redirect href="/home" />;
}
