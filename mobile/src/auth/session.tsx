/**
 * Session utilisateur.
 * - Natif : jeton Bearer dans expo-secure-store (Keychain / Keystore).
 * - Web : cookie HttpOnly posé par l’API, rien n’est stocké côté JavaScript ;
 *   au démarrage, GET /me dit simplement si le cookie est encore valide.
 */
import * as SecureStore from 'expo-secure-store';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { api, ApiError, setToken, setUnauthorizedHandler } from '@/api/client';
import type { AuthResponse, Me } from '@/api/types';

const TOKEN_KEY = 'surf.token';
const WEB = Platform.OS === 'web';

const tokenStore = {
  get: () => (WEB ? Promise.resolve(null) : SecureStore.getItemAsync(TOKEN_KEY)),
  set: (v: string) => (WEB ? Promise.resolve() : SecureStore.setItemAsync(TOKEN_KEY, v)),
  clear: () => (WEB ? Promise.resolve() : SecureStore.deleteItemAsync(TOKEN_KEY)),
};

type SessionContext = {
  /** `undefined` tant que la session n’a pas été vérifiée au démarrage. */
  me: Me | null | undefined;
  signIn: (auth: AuthResponse) => Promise<void>;
  signOut: () => Promise<void>;
  /** Met à jour le profil en mémoire après un PATCH /me ou un nouveau log. */
  setMe: (me: Me) => void;
  refreshMe: () => Promise<void>;
};

const Ctx = createContext<SessionContext | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const clearLocal = async () => {
    setToken(null);
    setMe(null);
    await tokenStore.clear().catch(() => {});
  };

  useEffect(() => {
    setUnauthorizedHandler(() => void clearLocal());
    (async () => {
      const t = await tokenStore.get().catch(() => null);
      if (!WEB && !t) return setMe(null);
      setToken(t);
      try {
        setMe(await api.me());
      } catch {
        // Pas de session valide (ou serveur injoignable) : écran de connexion.
        await clearLocal();
      }
    })();
    return () => setUnauthorizedHandler(null);
  }, []);

  const value: SessionContext = {
    me,
    signIn: async ({ token, user }) => {
      if (token) {
        setToken(token);
        await tokenStore.set(token);
      }
      setMe(user);
    },
    signOut: async () => {
      // Sur le web, ne pas annoncer une déconnexion si le cookie reste valide.
      try {
        await api.logout();
      } catch (error) {
        if (WEB && !(error instanceof ApiError && error.status === 401)) throw error;
      }
      await clearLocal();
    },
    setMe,
    refreshMe: async () => setMe(await api.me()),
  };

  return <Ctx value={value}>{children}</Ctx>;
}

export function useSession() {
  const ctx = use(Ctx);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}

/** Profil de l’utilisateur connecté (sous le groupe (app), où il est garanti). */
export function useMe() {
  const { me } = useSession();
  if (!me) throw new Error('useMe used without an authenticated session');
  return me;
}
