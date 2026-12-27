// Unités de vente. L'administrateur les saisit dans Paramètres (table unites) : « kg », « m² »,
// « carton »… et les associe à ses produits. L'unité d'un produit est le NOM de l'unité
// (produits.unite), recopié sur chaque ligne de vente, d'achat et d'ajustement : l'historique reste
// juste même si l'unité est renommée ou retirée plus tard.
//
// PIECE est l'unité par défaut, toujours disponible : un produit compté un par un, dont la
// quantité s'écrit sans rien derrière. Elle n'est pas dans la table.
//
// Copie côté client : src/utils/unites.ts.
export const PIECE = 'piece';

const DECIMALES = 3; // colonnes numeric(14,3)
const QUANTITE_MAX = 99_999_999;

export const uniteExiste = async (client, unite) =>
  unite === PIECE ||
  (typeof unite === 'string' && (await client.query('select 1 from unites where nom=$1', [unite])).rows.length > 0);

// Renvoie une fonction (unite) => vrai si on peut en vendre une partie (1,5 kg), faux si la quantité
// est toujours entière (3 cartons). Une unité renommée ou retirée depuis reste sans contrainte :
// un retour sur une ancienne vente doit toujours passer.
export async function lireFractions(client) {
  const { rows } = await client.query('select nom from unites where not fractionnable');
  const entieres = new Set([PIECE, ...rows.map((u) => u.nom)]);
  return (unite) => !entieres.has(unite);
}

// Toute quantité calculée (stock restant, cumul, écart) repasse ici : 0,1 + 0,2 donne
// 0,30000000000000004 en JavaScript, ce qui bloquerait la vente des derniers 0,3 kg.
export const arrondiQuantite = (quantite) => Math.round(Number(quantite) * 1000) / 1000;

// Vrai si `quantite` est acceptable : entière, ou au plus 3 décimales si l'unité se fractionne.
// `zero` autorise 0 (un stock, jamais une vente).
export function quantiteValide(quantite, fraction, { zero = false } = {}) {
  if (typeof quantite !== 'number' || !Number.isFinite(quantite)) return false;
  if (quantite < 0 || quantite > QUANTITE_MAX || (quantite === 0 && !zero)) return false;
  const facteur = fraction ? 10 ** DECIMALES : 1;
  return Math.abs(quantite * facteur - Math.round(quantite * facteur)) < 1e-6;
}

export const messageQuantite = (fraction) =>
  fraction
    ? `la quantité doit être un nombre supérieur à 0, avec ${DECIMALES} chiffres après la virgule au maximum.`
    : 'la quantité doit être un nombre entier supérieur à 0.';

// « 2 cartons », « 3 sacs de 50 kg », mais « 5 kg », « 12 m² » : une abréviation (sans voyelle, ou
// avec un chiffre) ne prend pas de s. Même règle dans src/utils/unites.ts.
const ABREVIATION = /^(?:[^aeiouyàâäéèêëîïôöùûü]+|.*[\d²³./].*|ha|doz|pce)$/i;
function pluriel(nom) {
  const [tete, ...suite] = nom.split(/( de | d'| d’| à | en )/);
  const mots = tete.split(' ').map((mot) => {
    if (ABREVIATION.test(mot) || /[sxz]$/i.test(mot)) return mot;
    return /(?:[ey]au|eu)$/i.test(mot) ? `${mot}x` : `${mot}s`;
  });
  return mots.join(' ') + suite.join('');
}

export function formatQuantite(quantite, unite) {
  const valeur = arrondiQuantite(quantite || 0);
  const nombre = valeur.toLocaleString('fr-FR', { maximumFractionDigits: DECIMALES });
  return !unite || unite === PIECE ? nombre : `${nombre}\u00a0${Math.abs(valeur) >= 2 ? pluriel(unite) : unite}`;
}

// Montant d'une ligne, arrondi au franc : le franc CFA n'a pas de centimes. Sans cet arrondi,
// 1,25 kg à 333 F donnerait 416,25 F : le client paie 416 F et garde une dette de 0,25 F.
export const montantLigne = (quantite, prixUnitaire) =>
  Math.round((Math.round(quantite * 1000) * Math.round(prixUnitaire * 100)) / 100_000);
