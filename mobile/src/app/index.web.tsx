import Head from 'expo-router/head';
import { router } from 'expo-router';
import type { MouseEvent } from 'react';

import { landingCss, landingHtml } from '@/components/landing-content';

/** HTML statique de la landing fournie ; les liens /app ouvrent Expo Router. */
export default function Landing() {
  const navigate = (event: MouseEvent<HTMLElement>) => {
    const link = (event.target as Element).closest('a');
    if (link?.getAttribute('href') !== '/app' || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.push('/app');
  };

  return (
    <>
      <Head>
        <title>Laut : le carnet de surf</title>
        <meta name="description" content="Logge tes sessions, protège ton spot. Le carnet de surf qui aide à surveiller la qualité de l’eau." />
        <link href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@300;400;500&family=Funnel+Sans:wght@400;500;600&display=swap" rel="stylesheet" />
      </Head>
      <style>{landingCss}</style>
      <main style={{ height: '100%', overflowY: 'auto' }} onClick={navigate} dangerouslySetInnerHTML={{ __html: landingHtml }} />
    </>
  );
}
