import type { AchatStock, LigneVente, Retour, Vente, Zone } from '../db/db';
import { versYMD, type Periode } from './dates';
import { arrondiQuantite, montantLigne } from './unites';

export interface Donnees {
  ventes: Vente[];
  lignes: LigneVente[];
  retours: Retour[];
  achats: AchatStock[];
  zones: Zone[];
}

export interface Rang {
  cle: string;
  nom: string;
  montant: number;
  nombre: number;
  quantite?: number;
  unite?: string | null;
}

export interface VenteNette extends Vente {
  /** Total moins ce qui a été rendu au client, quelle que soit la date du retour. */
  net: number;
}

const cleLigne = (venteId: string, l: { produit_id: number; variant_id?: string | null }) => `${venteId}|${l.produit_id}|${l.variant_id || ''}`;

export const joursEntre = ({ debut, fin }: Periode) =>
  Math.round((Date.parse(`${fin}T12:00:00Z`) - Date.parse(`${debut}T12:00:00Z`)) / 86_400_000) + 1;

const decaler = (ymd: string, jours: number) => {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + jours);
  return versYMD(d);
};

/** Période de même durée, juste avant. */
export const periodePrecedente = (p: Periode): Periode => ({ debut: decaler(p.debut, -joursEntre(p)), fin: decaler(p.debut, -1) });

/**
 * Chiffres d'une période. Un retour est déduit de la vente d'origine : le total, le graphique et
 * les classements parlent ainsi tous du même montant.
 */
export function calculer({ ventes, lignes, retours, achats, zones }: Donnees, periode: Periode) {
  const rembourse = new Map<string, number>();
  const rendu = new Map<string, number>();
  for (const r of retours) {
    rembourse.set(r.vente_id, (rembourse.get(r.vente_id) ?? 0) + r.montant_total);
    for (const l of r.lignes ?? []) {
      const k = cleLigne(r.vente_id, l);
      rendu.set(k, arrondiQuantite((rendu.get(k) ?? 0) + Number(l.quantite)));
    }
  }
  const retenues = new Map<string, VenteNette>();
  for (const v of ventes) {
    const jour = versYMD(new Date(v.date));
    if (jour >= periode.debut && jour <= periode.fin) retenues.set(v.id, { ...v, net: Math.max(0, v.total - (rembourse.get(v.id) ?? 0)) });
  }

  // Coût d'une ligne : celui noté à la vente, sinon le dernier achat connu du produit.
  const dernierCout = new Map<number, { date: string; cout: number }>();
  for (const a of achats) {
    if (!(a.quantite > 0) || !(a.cout_total > 0)) continue;
    if ((dernierCout.get(a.produit_id)?.date ?? '') < a.date) dernierCout.set(a.produit_id, { date: a.date, cout: a.cout_total / a.quantite });
  }

  let cout = 0;
  let sansCout = 0;
  const produits = new Map<string, Rang>();
  for (const l of lignes) {
    if (!retenues.has(l.vente_id)) continue;
    const k = cleLigne(l.vente_id, l);
    const enMoins = Math.min(l.quantite, rendu.get(k) ?? 0);
    if (enMoins > 0) rendu.set(k, arrondiQuantite(rendu.get(k)! - enMoins));
    const quantite = arrondiQuantite(l.quantite - enMoins);
    if (quantite === 0) continue;
    const coutUnitaire = Number(l.cout_unitaire) || dernierCout.get(l.produit_id)?.cout || 0;
    if (coutUnitaire > 0) cout += coutUnitaire * quantite;
    else sansCout += 1;
    const cle = String(l.produit_id);
    const p = produits.get(cle) ?? { cle, nom: '', montant: 0, nombre: 0, quantite: 0 };
    p.nom = l.produit_nom;
    p.unite = l.unite;
    p.montant += montantLigne(quantite, l.prix_unitaire);
    p.quantite = arrondiQuantite(p.quantite! + quantite);
    p.nombre += 1;
    produits.set(cle, p);
  }

  const liste = [...retenues.values()];
  const total = liste.reduce((s, v) => s + v.net, 0);
  const grouper = (cle: (v: VenteNette) => [string, string] | null): Rang[] => {
    const groupes = new Map<string, Rang>();
    for (const v of liste) {
      const c = cle(v);
      if (!c) continue;
      const g = groupes.get(c[0]) ?? { cle: c[0], nom: c[1], montant: 0, nombre: 0 };
      g.montant += v.net;
      g.nombre += 1;
      groupes.set(c[0], g);
    }
    return [...groupes.values()].sort((a, b) => b.montant - a.montant);
  };

  return {
    ventes: liste,
    total,
    nombre: liste.length,
    moyenne: liste.length ? Math.round(total / liste.length) : 0,
    rendu: liste.reduce((s, v) => s + v.total - v.net, 0),
    benefice: Math.round(total - cout),
    /** Lignes vendues dont on ne connaît pas le prix d'achat : le bénéfice est alors surestimé. */
    sansCout,
    coutConnu: cout > 0,
    produits: [...produits.values()].sort((a, b) => b.montant - a.montant),
    clients: grouper((v) => (v.client_id ? [String(v.client_id), v.client_nom || 'Client'] : null)),
    vendeurs: grouper((v) => [String(v.vendeur_id ?? v.vendeur_nom ?? ''), v.vendeur_nom || 'Vendeur inconnu']),
    magasins: grouper((v) => [String(v.zone_id ?? ''), zones.find((z) => z.id === v.zone_id)?.nom ?? 'Sans magasin']),
  };
}

export interface Colonne {
  cle: string;
  /** Sous la colonne. */
  court: string;
  /** Dans le détail : « samedi 12 décembre ». */
  long: string;
  montant: number;
  nombre: number;
}

const texteDate = (ymd: string, options: Intl.DateTimeFormatOptions) => new Date(`${ymd}T12:00:00`).toLocaleDateString('fr-FR', options);

/** Découpe la période en heures (un seul jour), jours, semaines ou mois, selon sa longueur. */
export function colonnes(ventes: VenteNette[], periode: Periode): Colonne[] {
  const cols = new Map<string, Colonne>();
  const ajouter = (cle: string, court: string, long: string) => cols.set(cle, { cle, court, long, montant: 0, nombre: 0 });
  let cleDe: (d: Date) => string;

  if (periode.debut === periode.fin) {
    const heures = ventes.map((v) => new Date(v.date).getHours());
    for (let h = Math.min(8, ...heures); h <= Math.max(18, ...heures); h += 1) ajouter(String(h), `${h} h`, `de ${h} h à ${h + 1} h`);
    cleDe = (d) => String(d.getHours());
  } else {
    // « Depuis le début » commence à la première vente, pas en 2020.
    const premiere = ventes.reduce((min, v) => (v.date < min ? v.date : min), new Date().toISOString());
    const longue = joursEntre(periode) > 400;
    const debut = longue ? versYMD(new Date(premiere)) : periode.debut;
    const jours = joursEntre({ debut, fin: periode.fin });
    if (jours <= 31) {
      for (let j = debut; j <= periode.fin; j = decaler(j, 1)) {
        ajouter(j, texteDate(j, jours <= 7 ? { weekday: 'short' } : { day: 'numeric' }), texteDate(j, { weekday: 'long', day: 'numeric', month: 'long' }));
      }
      cleDe = versYMD;
    } else if (jours <= 126) {
      const semaine = (ymd: string) => decaler(ymd, -((new Date(`${ymd}T12:00:00`).getDay() + 6) % 7));
      for (let j = semaine(debut); j <= periode.fin; j = decaler(j, 7)) ajouter(j, texteDate(j, { day: 'numeric', month: 'short' }), `semaine du ${texteDate(j, { day: 'numeric', month: 'long' })}`);
      cleDe = (d) => semaine(versYMD(d));
    } else {
      const d = new Date(`${debut.slice(0, 7)}-01T12:00:00`);
      for (; versYMD(d) <= periode.fin; d.setMonth(d.getMonth() + 1)) {
        const ymd = versYMD(d);
        ajouter(ymd.slice(0, 7), texteDate(ymd, { month: 'short' }), texteDate(ymd, { month: 'long', year: 'numeric' }));
      }
      cleDe = (date) => versYMD(date).slice(0, 7);
    }
  }
  for (const v of ventes) {
    const c = cols.get(cleDe(new Date(v.date)));
    if (!c) continue;
    c.montant += v.net;
    c.nombre += 1;
  }
  return [...cols.values()];
}
