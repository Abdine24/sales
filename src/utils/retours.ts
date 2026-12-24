import type { LigneVente, Retour, Vente } from '../db/db';
import { arrondiQuantite, montantLigne } from './unites';

const cle = (l: { produit_id: number; variant_id?: string | null }) => `${l.produit_id}|${l.variant_id || ''}`;

export interface LigneRendable {
  cle: string;
  ligne: LigneVente;
  vendu: number;
  dejaRendu: number;
  restant: number;
}

/** Articles d'une vente et ce que le client peut encore en rapporter. */
export function lignesRendables(lignes: LigneVente[], retours: Retour[]): LigneRendable[] {
  const parCle = new Map<string, LigneRendable>();
  for (const ligne of lignes) {
    const k = cle(ligne);
    const connue = parCle.get(k);
    if (connue) connue.vendu = arrondiQuantite(connue.vendu + ligne.quantite);
    else parCle.set(k, { cle: k, ligne, vendu: ligne.quantite, dejaRendu: 0, restant: 0 });
  }
  for (const l of retours.flatMap((r) => r.lignes ?? [])) {
    const r = parCle.get(cle(l));
    if (r) r.dejaRendu = arrondiQuantite(r.dejaRendu + Number(l.quantite));
  }
  const resultat = [...parCle.values()];
  resultat.forEach((r) => (r.restant = Math.max(0, arrondiQuantite(r.vendu - r.dejaRendu))));
  return resultat;
}

/**
 * Somme due au client pour ces quantités, remise de la vente déduite au prorata.
 * Même calcul que server/src/routes/retours.js, qui fait foi.
 */
export function montantRetour(vente: Vente, lignes: LigneVente[], retours: Retour[], quantites: Record<string, number>): number {
  const rendables = lignesRendables(lignes, retours);
  const sousTotal = lignes.reduce((s, l) => s + montantLigne(l.quantite, l.prix_unitaire), 0);
  const net = (brut: number) => (sousTotal > vente.total ? Math.round((brut * vente.total) / sousTotal) : brut);
  const avant = rendables.reduce((s, r) => s + montantLigne(r.dejaRendu, r.ligne.prix_unitaire), 0);
  const apres = rendables.reduce((s, r) => s + montantLigne(arrondiQuantite(r.dejaRendu + (quantites[r.cle] || 0)), r.ligne.prix_unitaire), 0);
  const dejaRembourse = retours.reduce((s, r) => s + r.montant_total, 0);
  return Math.max(0, Math.min(net(apres) - net(avant), vente.total - dejaRembourse));
}
