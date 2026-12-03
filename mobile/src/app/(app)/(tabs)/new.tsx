import { Redirect } from 'expo-router';

/** Onglet "Log" : la barre ouvre la modale /log, cet écran n’est jamais affiché. */
export default function NewTab() {
  return <Redirect href="/log" />;
}
