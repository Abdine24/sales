import type { AttributProduit, Produit, VarianteProduit } from '../../db/db';
import { parseQuantite, quantiteEnTexte } from '../../utils/unites';

// Édition des modèles d'un produit (« Noir · M », « Blanc · L »…). Pendant la saisie, chaque
// caractéristique porte une clé fixe : renommer « Taille » en « Pointure » ne casse aucun modèle.
export interface Caracteristique {
  cle: string;
  nom: string;
  valeurs: string[];
}

export interface Modele {
  id: string;
  valeurs: Record<string, string>; // clé de caractéristique -> valeur
  /** Quantité de départ, seulement pour un modèle qui n'est pas encore enregistré. */
  stock: string;
  code: string;
  enBase?: VarianteProduit;
}

export interface Edition {
  caracteristiques: Caracteristique[];
  modeles: Modele[];
}

let compteur = 0;
const nouvelleCle = () => `c${(compteur += 1)}`;
const nouvelId = () => window.crypto?.randomUUID?.() ?? `v-${Date.now()}-${(compteur += 1)}`;

export const nouvelleCaracteristique = (): Caracteristique => ({ cle: nouvelleCle(), nom: '', valeurs: [] });

export const nomModele = (m: Modele, caracteristiques: Caracteristique[]) =>
  caracteristiques.map((c) => m.valeurs[c.cle]).filter(Boolean).join(' · ');

export function depuisProduit(produit: Produit | null): Edition {
  const variantes = (produit?.is_variable && produit.variantes_detaillees) || [];
  const definis: AttributProduit[] = produit?.attributs?.length
    ? produit.attributs
    : [...new Set(variantes.flatMap((v) => Object.keys(v.attributs || {})))].map((nom) => ({ nom, valeurs: [] }));
  const caracteristiques = definis.map((a) => ({
    cle: nouvelleCle(),
    nom: a.nom,
    valeurs: [...new Set([...(a.valeurs || []), ...variantes.map((v) => v.attributs?.[a.nom]).filter(Boolean)])],
  }));
  return {
    caracteristiques,
    modeles: variantes.map((v) => ({
      id: v.id,
      valeurs: Object.fromEntries(caracteristiques.map((c) => [c.cle, v.attributs?.[c.nom] ?? ''])),
      stock: quantiteEnTexte(v.stock || 0),
      code: v.code_barres ?? '',
      enBase: v,
    })),
  };
}

const combinaisons = (caracteristiques: Caracteristique[]): Record<string, string>[] =>
  caracteristiques
    .filter((c) => c.valeurs.length > 0)
    .reduce<Record<string, string>[]>((liste, c) => liste.flatMap((debut) => c.valeurs.map((v) => ({ ...debut, [c.cle]: v }))), [{}]);

/** Ajoute une valeur (« L ») et les modèles qui vont avec. `stock` : quantité du tout premier modèle. */
export function ajouterValeur(edition: Edition, cle: string, valeur: string, stock = ''): Edition {
  const c = edition.caracteristiques.find((x) => x.cle === cle);
  const propre = valeur.trim();
  if (!c || !propre || c.valeurs.some((v) => v.toLowerCase() === propre.toLowerCase())) return edition;
  const caracteristiques = edition.caracteristiques.map((x) => (x.cle === cle ? { ...x, valeurs: [...x.valeurs, propre] } : x));

  // Première valeur d'une caractéristique ajoutée après coup : les modèles existants la prennent.
  if (c.valeurs.length === 0 && edition.modeles.length > 0) {
    return { caracteristiques, modeles: edition.modeles.map((m) => ({ ...m, valeurs: { ...m.valeurs, [cle]: propre } })) };
  }
  const autres = edition.caracteristiques.filter((x) => x.cle !== cle);
  const nouveaux = combinaisons(autres).map((valeurs, i) => ({
    id: nouvelId(),
    valeurs: { ...valeurs, [cle]: propre },
    stock: edition.modeles.length === 0 && i === 0 ? stock : '',
    code: '',
  }));
  return { caracteristiques, modeles: [...edition.modeles, ...nouveaux] };
}

/** Modèles qui disparaîtraient avec cette valeur (aucun si c'est la seule : elle est juste effacée). */
export const modelesPerdus = (edition: Edition, cle: string, valeur: string): Modele[] => {
  const c = edition.caracteristiques.find((x) => x.cle === cle);
  const derniere = c?.valeurs.length === 1;
  const seule = edition.caracteristiques.filter((x) => x.valeurs.length > 0).length === 1;
  return derniere && !seule ? [] : edition.modeles.filter((m) => m.valeurs[cle] === valeur);
};

export function retirerValeur(edition: Edition, cle: string, valeur: string): Edition {
  const perdus = new Set(modelesPerdus(edition, cle, valeur).map((m) => m.id));
  return {
    caracteristiques: edition.caracteristiques.map((c) => (c.cle === cle ? { ...c, valeurs: c.valeurs.filter((v) => v !== valeur) } : c)),
    modeles: edition.modeles
      .filter((m) => !perdus.has(m.id))
      .map((m) => (m.valeurs[cle] === valeur ? { ...m, valeurs: { ...m.valeurs, [cle]: '' } } : m)),
  };
}

/** Champs attendus par l'API. */
export function versApi({ caracteristiques, modeles }: Edition, coutAchat: number | null) {
  const utiles = caracteristiques.filter((c) => c.valeurs.length > 0);
  return {
    attributs: utiles.map((c) => ({ nom: c.nom.trim(), valeurs: c.valeurs })),
    variantes_detaillees: modeles.map((m) => ({
      id: m.id,
      attributs: Object.fromEntries(utiles.map((c) => [c.nom.trim(), m.valeurs[c.cle]]).filter(([, v]) => v)),
      stock: m.enBase?.stock ?? (parseQuantite(m.stock) || 0),
      code_barres: m.code.trim() || undefined,
      cout_achat_unitaire: m.enBase?.cout_achat_unitaire ?? coutAchat ?? undefined,
      image_url: m.enBase?.image_url,
    })),
  };
}
