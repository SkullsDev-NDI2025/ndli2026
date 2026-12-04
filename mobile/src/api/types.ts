/** Types de l’API backend : voir backend/api.md. */

export type Crowd = 'calm' | 'ok' | 'crowded';
export type Visibility = 'public' | 'friends' | 'private';
export type HealthStatus = 'ok' | 'issue';
export type Symptom = 'gastro' | 'ear' | 'eye' | 'skin' | 'respiratory' | 'fever' | 'other';

export type Spot = {
  id: number;
  name: string;
  region: string | null;
  country: string;
  lat: number;
  lon: number;
  /** Spot issu d’OpenStreetMap ("way/123") : afficher l’attribution ODbL. */
  osm_ref: string | null;
  distance_km?: number;
};

export type SpotDetail = Spot & {
  last_7_days: {
    sessions: number;
    avg_wave_quality: number | null;
    crowd: Record<Crowd, number>;
  };
};

export type Me = {
  id: number;
  email: string;
  display_name: string;
  favorite_spot: Spot | null;
  last_spot: Spot | null;
  health_consent: boolean;
  share_sessions: boolean;
  /** Sessions visibles de tous, même sans compte (sauf celles en `private`). */
  public_profile: boolean;
  onboarding_completed: boolean;
  created_at: string;
};

export type UserRef = { id: number; display_name: string };

export type User = UserRef & { i_follow: boolean; follows_me: boolean };

export type Conditions = {
  swell_height_m: number | null;
  swell_period_s: number | null;
  swell_direction_deg: number | null;
  wind_speed_kmh: number | null;
  wind_direction_deg: number | null;
  water_temp_c: number | null;
  air_temp_c: number | null;
};

export type Shakas = { count: number; mine: boolean; recent: UserRef[] };

export type HealthReport = {
  id: number;
  symptoms: Symptom[];
  onset_date: string;
  notes: string | null;
  created_at: string;
};

export type SessionPhoto = { id: number; url: string; width: number; height: number; byte_size: number };

export type Session = {
  id: number;
  user: UserRef;
  spot: Spot;
  title: string | null;
  session_date: string;
  start_time: string | null;
  duration_min: number;
  notes: string | null;
  crowd: Crowd | null;
  wave_quality: number | null;
  conditions: Conditions | null;
  visibility: Visibility;
  tagged: UserRef[];
  shakas: Shakas;
  comment_count: number;
  created_at: string;
  updated_at: string;
  // Propriétaire uniquement
  water_dirty?: boolean | null;
  water_dirty_revised_at?: string | null;
  health_status?: HealthStatus | null;
  health_checked_at?: string | null;
  health_reports?: HealthReport[];
};

export type Comment = {
  id: number;
  user: UserRef;
  body: string;
  created_at: string;
  can_delete: boolean;
};

export type MyStats = {
  year: number;
  sessions: number;
  minutes: number;
  spots: number;
  by_month: number[];
  top_spots: { spot: Spot; sessions: number }[];
};

/** `token` est absent sur le web : la session y est un cookie HttpOnly. */
export type AuthResponse = { token?: string; user: Me };

type NotificationBase = {
  id: number;
  reminder_hours: 24 | 48 | null;
  created_at: string;
  read_at: string | null;
};

export type AppNotification = NotificationBase & ({
  kind: 'shaka' | 'comment' | 'tag' | 'health_reminder';
  session_id: number;
  actor: UserRef | null;
  spot_name: string;
  session_date: string;
} | {
  kind: 'follow';
  session_id: null;
  actor: UserRef;
  spot_name: null;
  session_date: null;
});

export type NotificationsPage = {
  items: AppNotification[];
  unread_count: number;
  next_before: number | null;
};

export type NewSession = {
  spot_id?: number;
  session_date?: string;
  start_time?: string | null;
  duration_min: number;
  title?: string | null;
  notes?: string | null;
  crowd?: Crowd | null;
  wave_quality?: number | null;
  water_dirty?: boolean | null;
  conditions?: Partial<Conditions> | null;
  visibility?: Visibility;
  tagged_user_ids?: number[];
};

export type SessionPatch = Partial<Omit<NewSession, 'duration_min'>> & { duration_min?: number };

export type McpAccess = { id: number; name: string; allow_write: boolean; created_at: string; expires_at: string };
export type McpAction = {
  id: string;
  access_name: string;
  session: { spot_id: number; session_date: string; start_time: string | null; duration_min: number; title: string | null; notes: string | null; wave_quality: number | null; crowd: Crowd | null; visibility: Visibility };
  spot: Spot | null;
  expires_at: string;
  expired: boolean;
  approved_at: string | null;
  executed_at: string | null;
  session_id: number | null;
};


export type IncidentCategory = 'water' | 'odor' | 'waste' | 'foam' | 'discharge' | 'algae';
export type NewIncident = {
  request_key: string; categories: IncidentCategory[]; notes?: string;
  contact_allowed: boolean; share_identity: true;
  symptoms: Symptom[]; onset_date?: string; health_consent: boolean;
};
export type IncidentReport = {
  context: { spot: Spot; session_date: string; start_time: string | null };
  id: number; session_id: number; categories: IncidentCategory[]; notes: string | null;
  contact_allowed: boolean; created_at: string; has_health_report: boolean;
};
