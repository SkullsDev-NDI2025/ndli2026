/** Brouillon partagé par les étapes du Log (modale /log). */
import { createContext, use, useState, type ReactNode } from 'react';

import type { Spot } from '@/api/types';
import { isoDate } from '@/lib/format';
import type { PreparedPhoto } from '@/lib/session-photos';

export type LogDraft = {
  spot: Spot | null;
  /** Jour local choisi, au format YYYY-MM-DD de l’API. */
  sessionDate: string;
  minutes: number;
  title: string;
  notes: string;
  tagged: number[];
  taggedNames: string[];
  photos: PreparedPhoto[];
  /** Session créée à la validation de l’étape 2. */
  sessionId: number | null;
};

const Ctx = createContext<{ draft: LogDraft; update: (p: Partial<LogDraft>) => void } | null>(null);

export function LogDraftProvider({ initialSpot, children }: { initialSpot: Spot | null; children: ReactNode }) {
  const [draft, setDraft] = useState<LogDraft>({
    spot: initialSpot,
    sessionDate: isoDate(),
    minutes: 90,
    title: '',
    notes: '',
    tagged: [],
    taggedNames: [],
    photos: [],
    sessionId: null,
  });
  return <Ctx value={{ draft, update: (p) => setDraft((d) => ({ ...d, ...p })) }}>{children}</Ctx>;
}

export function useLogDraft() {
  const ctx = use(Ctx);
  if (!ctx) throw new Error('useLogDraft must be used inside the /log layout');
  return ctx;
}
