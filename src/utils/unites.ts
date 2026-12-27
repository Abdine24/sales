// Unités de vente. L'administrateur saisit les siennes dans Paramètres (« kg », « m² », « carton »…)
// et les associe à ses produits. Un produit retient le NOM de son unité. Mêmes règles que
// server/src/unites.js : le serveur revérifie tout.

export interface UniteVente {
  id: number;
  nom: string;
  /** Vrai si on peut en vendre une partie (1,5 kg), faux si c'est toujours entier (3 cartons). */
  fractionnable: boolean;
  /** Nombre de produits qui l'utilisent. */
  produits: number;
}

/** Unité par défaut : un produit compté un par un. */
export const PIECE = 'piece';

// Unités qui ne se fractionnent pas, retenues à chaque lecture des réglages (services/reglages.ts) :
// une quantité s'affiche et se vérifie partout, sans faire passer la liste de composant en composant.
let entieres = new Set<string>();
export const memoriserUnites = (unites?: UniteVente[] | null) => {
  entieres = new Set((unites ?? []).filter((u) => u?.fractionnable === false).map((u) => u.nom));
};

/** Vrai si la quantité peut avoir une virgule. Une ancienne unité, retirée depuis, reste libre. */
export const seFractionne = (unite?: string | null): boolean => Boolean(unite) && unite !== PIECE && !entieres.has(unite!);

/** Unité à afficher, vide pour un produit compté à la pièce. */
export const symbole = (unite?: string | null): string => (!unite || unite === PIECE ? '' : unite);

export const nomUnite = (unite?: string | null): string => symbole(unite) || 'Pièce';

/** « Prix par kg » ; « Prix unitaire » à la pièce. */
export const libellePrix = (unite?: string | null): string => (symbole(unite) ? `Prix par ${unite}` : 'Prix unitaire');

/** Quantités proposées d'un toucher à la vente. */
export function raccourcis(unite?: string | null): { valeur: number; libelle: string }[] {
  if (!seFractionne(unite)) return [];
  if (/^(kg|kilos?|kilogrammes?)$/i.test(unite!)) {
    return [{ valeur: 0.25, libelle: '250 g' }, { valeur: 0.5, libelle: '500 g' }, { valeur: 1, libelle: '1 kg' }, { valeur: 2, libelle: '2 kg' }];
  }
  return [0.5, 1, 2, 5].map((valeur) => ({ valeur, libelle: valeur.toLocaleString('fr-FR') }));
}

// Mesures courantes : on en vend souvent une partie. Le reste (carton, sac, boîte…) se compte.
const MESURES = /^(kg|kilos?|kilogrammes?|g|grammes?|tonnes?|t|l|litres?|cl|ml|m|m²|m2|m³|m3|cm|mètres?|metres?|mètres? (carrés?|cubes?)|yards?|ha|hectares?|heures?)$/i;
export const estMesure = (nom: string) => MESURES.test(nom.trim());

/** Toute quantité calculée repasse ici : 0,1 + 0,2 donne 0,30000000000000004 en JavaScript. */
export const arrondiQuantite = (quantite: number) => Math.round(quantite * 1000) / 1000;

// Une abréviation (sans voyelle, ou avec un chiffre) ne prend pas de s : « 5 kg », « 12 m² ».
const ABREVIATION = /^(?:[^aeiouyàâäéèêëîïôöùûü]+|.*[\d²³./].*|ha|doz|pce)$/i;
function pluriel(nom: string): string {
  const [tete, ...suite] = nom.split(/( de | d'| d’| à | en )/);
  const mots = tete.split(' ').map((mot) => {
    if (ABREVIATION.test(mot) || /[sxz]$/i.test(mot)) return mot;
    return /(?:[ey]au|eu)$/i.test(mot) ? `${mot}x` : `${mot}s`;
  });
  return mots.join(' ') + suite.join('');
}

/** « 1,5 kg », « 2 cartons », « 3 » (à la pièce, le nombre seul). */
export function formatQuantite(quantite: number, unite?: string | null): string {
  const valeur = arrondiQuantite(Number(quantite) || 0);
  const nombre = valeur.toLocaleString('fr-FR', { maximumFractionDigits: 3 });
  return symbole(unite) ? `${nombre}\u00a0${Math.abs(valeur) >= 2 ? pluriel(unite!) : unite}` : nombre;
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
  const facteur = seFractionne(unite) ? 1000 : 1;
  return Math.abs(quantite * facteur - Math.round(quantite * facteur)) < 1e-6;
}

/** Message d'erreur d'une quantité refusée, ou null si elle convient. */
export function erreurQuantite(quantite: number, unite?: string | null, options?: { zero?: boolean }): string | null {
  if (quantiteValide(quantite, unite, options)) return null;
  if (Number.isFinite(quantite) && quantite > 0) {
    return seFractionne(unite) ? '3 chiffres après la virgule au maximum.' : 'Écris un nombre entier.';
  }
  return options?.zero ? 'Écris un nombre, 0 ou plus.' : 'Écris une quantité supérieure à 0.';
}

/** Montant d'une ligne, arrondi au franc (même calcul que le serveur). */
export const montantLigne = (quantite: number, prixUnitaire: number) =>
  Math.round((Math.round(quantite * 1000) * Math.round((prixUnitaire || 0) * 100)) / 100_000);
