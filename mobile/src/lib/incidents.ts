import type { IncidentCategory } from '@/api/types';

export const INCIDENT_LABEL: Record<IncidentCategory, string> = {
  water: 'Eau sale ou trouble', odor: 'Odeur anormale', waste: 'Déchets, plastique',
  foam: 'Mousse, irisations', discharge: 'Rejet, canalisation', algae: 'Algues inhabituelles',
};
