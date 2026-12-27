import React from 'react';
import { cleanPhoneNumber } from '../../utils/whatsapp';
import { dateLongue } from '../../utils/dates';
import { evaluateLicenceStatus } from '../../utils/license';
import { Badge } from '../../components/ui/Badge';
import type { Boutique, Cle } from './types';

export const ETATS_BOUTIQUE = {
  active: { teinte: 'green', nom: 'Active' },
  provisioning: { teinte: 'amber', nom: 'En création' },
  suspended: { teinte: 'gray', nom: 'Suspendue' },
  failed: { teinte: 'red', nom: 'Création échouée' },
} as const;

export const EtatBoutique: React.FC<{ boutique: Boutique }> = ({ boutique }) => (
  <Badge variant={ETATS_BOUTIQUE[boutique.status].teinte}>{ETATS_BOUTIQUE[boutique.status].nom}</Badge>
);

export const jours = (n: number) => `${n} ${n > 1 ? 'jours' : 'jour'}`;

/** À renouveler : il reste 15 jours ou moins. */
export function abonnement(b: Boutique): { etat: 'ok' | 'bientot' | 'fini'; texte: string; restants: number } {
  const { state, daysRemaining, expireLe } = evaluateLicenceStatus(b.licence);
  if (state === 'absente') return { etat: 'fini', texte: 'Sans abonnement', restants: -9999 };
  if (state === 'expiree') {
    const depuis = Math.floor((Date.now() - new Date(expireLe!).getTime()) / 86_400_000);
    return { etat: 'fini', texte: depuis < 1 ? "Expiré aujourd'hui" : `Expiré depuis ${jours(depuis)}`, restants: -depuis };
  }
  if (b.licence?.duree_jours === 7) return { etat: 'bientot', texte: `Essai, encore ${jours(daysRemaining)}`, restants: daysRemaining };
  if (daysRemaining <= 15) return { etat: 'bientot', texte: `Expire dans ${jours(daysRemaining)}`, restants: daysRemaining };
  return { etat: 'ok', texte: `Jusqu'au ${dateLongue(expireLe!)}`, restants: daysRemaining };
}

export type FiltreBoutiques = 'toutes' | 'actives' | 'bientot' | 'fini' | 'suspendues';

export const dansFiltre = (b: Boutique, filtre: FiltreBoutiques) => {
  if (filtre === 'toutes') return true;
  if (filtre === 'suspendues') return b.status === 'suspended';
  return b.status === 'active' && (filtre === 'actives' || abonnement(b).etat === filtre);
};

export const DUREES = [
  ['essai', '7 jours (essai)', 7],
  ['mois', '1 mois', 30],
  ['trimestre', '3 mois', 90],
  ['semestre', '6 mois', 180],
  ['an', '1 an', 365],
] as const;
export type Preset = (typeof DUREES)[number][0];

export const dureeCle = (cle: Cle) => DUREES.find(([, , j]) => j === cle.duree_jours)?.[1] ?? jours(cle.duree_jours);

/** Sans numéro connu, WhatsApp demande à qui envoyer le message. */
export const lienWhatsApp = (telephone: string | null | undefined, texte = '') =>
  `https://wa.me/${telephone ? cleanPhoneNumber(telephone) : ''}${texte ? `?text=${encodeURIComponent(texte)}` : ''}`;

export type Info = [string, React.ReactNode];

/** Lignes « libellé, valeur » d'une fiche. */
export const Infos: React.FC<{ infos: Info[] }> = ({ infos }) => (
  <dl className="-mx-4 divide-y divide-line border-y border-line bg-surface px-4 text-base md:mx-0 md:rounded-xl md:border md:text-sm">
    {infos.map(([nom, valeur]) => (
      <div key={nom} className="flex min-h-12 items-center justify-between gap-4 py-2.5 md:min-h-11">
        <dt className="shrink-0 text-ink-muted">{nom}</dt>
        <dd className="min-w-0 select-text break-words text-right text-ink">{valeur}</dd>
      </div>
    ))}
  </dl>
);

export const TitreGroupe: React.FC<{ children: React.ReactNode }> = ({ children }) => <h2 className="text-sm font-medium text-ink-muted">{children}</h2>;
