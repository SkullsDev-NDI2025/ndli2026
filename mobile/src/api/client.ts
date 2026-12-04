/**
 * Client HTTP de l’API. Toutes les routes sont décrites dans backend/api.md.
 */
import { apiErrorMessage } from '@/lib/api-errors';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type {
  AuthResponse,
  Comment,
  IncidentReport,
  McpAccess,
  McpAction,
  Me,
  MyStats,
  NewIncident,
  NewSession,
  NotificationsPage,
  Session,
  SessionPhoto,
  SessionPatch,
  Shakas,
  Spot,
  SpotDetail,
  Symptom,
  User,
} from './types';

/**
 * URL de l’API :
 * 1. sur le web, EXPO_PUBLIC_WEB_API_URL si défini (localhost en développement,
 *    pour que la page et le cookie de session restent sur le même site) ;
 * 2. EXPO_PUBLIC_API_URL si défini (.env.preview / .env.production, ou .env.local pour forcer) ;
 * 3. en dev natif : la machine qui sert Metro, port 8080. Le téléphone y est déjà connecté
 *    (Wi-Fi ou câble), donc aucune IP à configurer, même quand le réseau change ;
 * 4. sinon localhost (web, simulateur).
 */
function devServerApiUrl() {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:8080` : undefined;
}

export const API_URL =
  (Platform.OS === 'web' ? process.env.EXPO_PUBLIC_WEB_API_URL : undefined) ??
  process.env.EXPO_PUBLIC_API_URL ??
  (__DEV__ && Platform.OS !== 'web' ? devServerApiUrl() : undefined) ??
  'http://localhost:8080';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public readonly details?: string,
  ) {
    super(message);
  }
}

/**
 * Web : session par cookie HttpOnly posé par l’API (jamais lisible en JavaScript).
 * `X-Requested-With` est exigé par l’API sur les requêtes authentifiées par cookie (anti-CSRF).
 * Natif : jeton Bearer gardé dans SecureStore.
 */
const WEB = Platform.OS === 'web';

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

/** Jeton Bearer (natif uniquement ; ignoré sur le web). */
export function setToken(t: string | null) {
  token = WEB ? null : t;
}

/** Appelé quand l’API renvoie 401 sur une route authentifiée (jeton expiré ou révoqué). */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(WEB && { 'X-Auth-Mode': 'cookie', 'X-Requested-With': 'surf' }),
      },
      ...(WEB && { credentials: 'include' as const }),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, apiErrorMessage(0, null));
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const authRoute = path.startsWith('/auth/');
    if (res.status === 401 && !authRoute && (token || WEB)) onUnauthorized?.();
    throw new ApiError(res.status, apiErrorMessage(res.status, data?.error), typeof data?.error === 'string' ? data.error : undefined);
  }
  if (data === null) throw new ApiError(502, apiErrorMessage(502, null));
  return data as T;
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {});
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
const del = <T = void>(path: string) => request<T>('DELETE', path);

function qs(params: Record<string, string | number | undefined | null>) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export const api = {
  register: (b: { email: string; password: string; display_name: string; health_consent: boolean }) =>
    post<AuthResponse>('/auth/register', b),
  login: (b: { email: string; password: string }) => post<AuthResponse>('/auth/login', b),
  logout: () => post<void>('/auth/logout'),
  mcpAccesses: () => get<McpAccess[]>('/me/mcp-tokens'),
  createMcpAccess: (name: string, allow_write: boolean) => post<{ token: string; access: McpAccess }>('/me/mcp-tokens', { name, allow_write }),
  revokeMcpAccess: (id: number) => del(`/me/mcp-tokens/${id}`),
  mcpAction: (id: string) => get<McpAction>(`/me/mcp-actions/${encodeURIComponent(id)}`),
  approveMcpAction: (id: string) => post<McpAction>(`/me/mcp-actions/${encodeURIComponent(id)}/approve`),

  me: () => get<Me>('/me'),
  updateMe: (b: { display_name?: string; favorite_spot_id?: number | null; health_consent?: boolean; share_sessions?: boolean; public_profile?: boolean; onboarding_completed?: boolean }) =>
    patch<Me>('/me', b),
  following: () => get<User[]>('/me/following'),
  myStats: (year?: number) => get<MyStats>(`/me/stats${qs({ year })}`),
  mySessions: (before?: number) => get<Session[]>(`/me/sessions${qs({ before })}`),
  pendingHealthChecks: () => get<Session[]>('/me/health-checks'),
  notifications: (before?: number) => get<NotificationsPage>(`/me/notifications${qs({ before })}`),
  unreadNotifications: () => get<{ unread_count: number }>('/me/notifications/unread-count'),
  readNotification: (id: number) => patch<void>(`/me/notifications/${id}/read`, {}),
  readAllNotifications: (through_id: number) => post<void>('/me/notifications/read-all', { through_id }),

  feed: (before?: number) => get<Session[]>(`/feed${qs({ before })}`),

  spots: (p: { q?: string; lat?: number; lon?: number; limit?: number } = {}) =>
    get<Spot[]>(`/spots${qs(p)}`),
  spot: (id: number) => get<SpotDetail>(`/spots/${id}`),
  createSpot: (b: { name: string; region?: string; country: string; lat: number; lon: number }) =>
    post<Spot>('/spots', b),

  reportIncident: (id: number, body: NewIncident) => post<IncidentReport>(`/sessions/${id}/incidents`, body),
  incident: (id: number) => get<IncidentReport>(`/incidents/${id}`),
  createSession: (b: NewSession) => post<Session>('/sessions', b),
  sessionPhotos: (id: number) => get<SessionPhoto[]>(`/sessions/${id}/photos`),
  addSessionPhoto: (id: number, request_key: string, data: string) => post<SessionPhoto>(`/sessions/${id}/photos`, { request_key, data }),
  deleteSessionPhoto: (id: number, photoId: number) => del(`/sessions/${id}/photos/${photoId}`),
  session: (id: number) => get<Session>(`/sessions/${id}`),
  updateSession: (id: number, b: SessionPatch) => patch<Session>(`/sessions/${id}`, b),
  deleteSession: (id: number) => del(`/sessions/${id}`),
  healthOk: (id: number) => post<Session>(`/sessions/${id}/health-check`, { status: 'ok' }),
  reportHealth: (id: number, b: { symptoms: Symptom[]; onset_date: string; notes?: string }) =>
    post<Session>(`/sessions/${id}/health-reports`, b),

  shaka: (id: number) => post<Shakas>(`/sessions/${id}/shaka`),
  unshaka: (id: number) => del<Shakas>(`/sessions/${id}/shaka`),
  comments: (id: number) => get<Comment[]>(`/sessions/${id}/comments`),
  comment: (id: number, body: string) => post<Comment>(`/sessions/${id}/comments`, { body }),
  deleteComment: (id: number) => del(`/comments/${id}`),

  user: (id: number) => get<User>(`/users/${id}`),
  searchUsers: (q: string) => get<User[]>(`/users${qs({ q })}`),
  follow: (id: number) => post<User>(`/users/${id}/follow`),
  unfollow: (id: number) => del(`/users/${id}/follow`),
};
