import type { AppSettings } from '../db/db';
import { memoriserUnites } from '../utils/unites';
import { apiGet } from './api';

/** Réglages de la boutique. Retient au passage ses unités de vente, voir utils/unites.ts. */
export async function lireReglages(): Promise<AppSettings> {
  const reglages = await apiGet<AppSettings>('/settings');
  memoriserUnites(reglages.unites);
  return reglages;
}
