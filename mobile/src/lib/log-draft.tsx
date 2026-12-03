/** Brouillon partagé par les étapes du Log (modale /log). */
import { createContext, use, useState, type ReactNode } from 'react';

import type { Spot } from '@/api/types';

export type LogDraft = {
  spot: Spot | null;
  /** 0 = aujourd’hui, 1 = hier, 2 = avant-hier */
  daysAgo: 0 | 1 | 2;
  minutes: number;
  title: string;
  notes: string;
  tagged: number[];
  taggedNames: string[];
  /** Session créée à la validation de l’étape 2. */
  sessionId: number | null;
};

const Ctx = createContext<{ draft: LogDraft; update: (p: Partial<LogDraft>) => void } | null>(null);

export function LogDraftProvider({ initialSpot, children }: { initialSpot: Spot | null; children: ReactNode }) {
  const [draft, setDraft] = useState<LogDraft>({
    spot: initialSpot,
    daysAgo: 0,
    minutes: 90,
    title: '',
    notes: '',
    tagged: [],
    taggedNames: [],
    sessionId: null,
  });
  return <Ctx value={{ draft, update: (p) => setDraft((d) => ({ ...d, ...p })) }}>{children}</Ctx>;
}

export function useLogDraft() {
  const ctx = use(Ctx);
  if (!ctx) throw new Error('useLogDraft must be used inside the /log layout');
  return ctx;
}
