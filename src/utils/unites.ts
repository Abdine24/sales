// Unités de vente : à la pièce, au poids, au litre ou au mètre. Copie côté navigateur de
// server/src/unites.js (garder les deux listes identiques) : le serveur revérifie tout.
export type UniteId = 'piece' | 'kg' | 'litre' | 'metre';

interface Unite {
  id: UniteId;
  /** Libellé du choix : « Se vend… ». */
  nom: string;
  exemple: string;
  symbole: string;
  decimales: number;
  /** Libellé du champ prix à la vente. */
  prix: string;
  /** Quantités proposées d'un toucher à la vente. */
  raccourcis: { valeur: number; libelle: string }[];
}

export const UNITES: Record<UniteId, Unite> = {
  piece: { id: 'piece', nom: 'À la pièce', exemple: 'Savon, téléphone, cahier', symbole: '', decimales: 0, prix: 'Prix unitaire', raccourcis: [] },
  kg: {
    id: 'kg', nom: 'Au kilo', exemple: 'Riz, viande, clous', symbole: 'kg', decimales: 3, prix: 'Prix du kilo',
    raccourcis: [{ valeur: 0.25, libelle: '250 g' }, { valeur: 0.5, libelle: '500 g' }, { valeur: 1, libelle: '1 kg' }, { valeur: 2, libelle: '2 kg' }],
  },
  litre: {
    id: 'litre', nom: 'Au litre', exemple: 'Huile, carburant, peinture', symbole: 'L', decimales: 3, prix: 'Prix du litre',
    raccourcis: [{ valeur: 0.5, libelle: '½ L' }, { valeur: 1, libelle: '1 L' }, { valeur: 5, libelle: '5 L' }, { valeur: 20, libelle: '20 L' }],
  },
  metre: {
    id: 'metre', nom: 'Au mètre', exemple: 'Tissu, câble, tuyau', symbole: 'm', decimales: 2, prix: 'Prix du mètre',
    raccourcis: [{ valeur: 0.5, libelle: '0,5 m' }, { valeur: 1, libelle: '1 m' }, { valeur: 2, libelle: '2 m' }, { valeur: 5, libelle: '5 m' }],
  },
};

export const LISTE_UNITES = Object.values(UNITES);

export const uniteDe = (unite?: string | null): Unite => UNITES[unite as UniteId] ?? UNITES.piece;

/** Unités proposées dans les formulaires de la boutique, dans l'ordre habituel. */
export const unitesActives = (unites?: UniteId[] | null): Unite[] => {
  const actives = LISTE_UNITES.filter((u) => unites?.includes(u.id));
  return actives.length > 0 ? actives : [UNITES.piece];
};

/** Toute quantité calculée repasse ici : 0,1 + 0,2 donne 0,30000000000000004 en JavaScript. */
export const arrondiQuantite = (quantite: number) => Math.round(quantite * 1000) / 1000;

/** « 1,5 kg », « 3 » (la pièce s'écrit sans symbole). */
export function formatQuantite(quantite: number, unite?: string | null): string {
  const nombre = arrondiQuantite(Number(quantite) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 3 });
  const { symbole } = uniteDe(unite);
  return symbole ? `${nombre}\u00a0${symbole}` : nombre;
}

/** Quantité saisie au clavier (virgule ou point). NaN si le texte n'est pas un nombre. */
export function parseQuantite(texte: string): number {
  const normalise = texte.replace(/\s/g, '').replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(normalise) ? Number(normalise) : NaN;
}

/** Valeur à remettre dans un champ de saisie : « 1,5 ». */
export const quantiteEnTexte = (quantite: number) => String(arrondiQuantite(quantite)).replace('.', ',');

export function quantiteValide(quantite: number, unite?: string | null, { zero = false } = {}): boolean {
  if (!Number.isFinite(quantite) || quantite < 0 || (quantite === 0 && !zero)) return false;
  const facteur = 10 ** uniteDe(unite).decimales;
  return Math.abs(quantite * facteur - Math.round(quantite * facteur)) < 1e-6;
}

/** Message d'erreur d'une quantité refusée, ou null si elle convient. */
export function erreurQuantite(quantite: number, unite?: string | null, options?: { zero?: boolean }): string | null {
  if (quantiteValide(quantite, unite, options)) return null;
  const { decimales } = uniteDe(unite);
  if (decimales === 0 && Number.isFinite(quantite) && quantite > 0) return 'Ce produit se vend à la pièce : écris un nombre entier.';
  if (Number.isFinite(quantite) && quantite > 0) return `${decimales} chiffres après la virgule au maximum.`;
  return options?.zero ? 'Écris un nombre, 0 ou plus.' : 'Écris une quantité supérieure à 0.';
}

/** Montant d'une ligne, arrondi au franc (même calcul que le serveur). */
export const montantLigne = (quantite: number, prixUnitaire: number) =>
  Math.round((Math.round(quantite * 1000) * Math.round((prixUnitaire || 0) * 100)) / 100_000);
