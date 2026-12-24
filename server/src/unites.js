// Unités de vente. Une boutique vend à la pièce, au poids, au litre ou au mètre — souvent un
// mélange : l'unité est donc portée par chaque PRODUIT (produits.unite), et recopiée sur chaque
// ligne de vente, d'achat et d'ajustement pour que l'historique reste juste même si le produit
// change d'unité plus tard. settings.unites ne garde que les unités proposées par la boutique
// dans ses formulaires.
//
// Copie côté client : src/utils/unites.ts (garder les deux listes identiques).
export const UNITES = {
  piece: { symbole: '', decimales: 0 },
  kg: { symbole: 'kg', decimales: 3 },
  litre: { symbole: 'L', decimales: 3 },
  metre: { symbole: 'm', decimales: 2 },
};

export const UNITE_PAR_DEFAUT = 'piece';

const QUANTITE_MAX = 99_999_999; // colonnes numeric(14,3)

export const estUnite = (unite) => typeof unite === 'string' && Object.hasOwn(UNITES, unite);

// Toute quantité calculée (stock restant, cumul, écart) repasse ici : 0,1 + 0,2 donne
// 0,30000000000000004 en JavaScript, ce qui bloquerait la vente des derniers 0,3 kg.
export const arrondiQuantite = (quantite) => Math.round(Number(quantite) * 1000) / 1000;

// Vrai si `quantite` est un nombre acceptable pour l'unité : entier à la pièce, au plus 3
// décimales en kg et en litre, 2 en mètre. `zero` autorise 0 (un stock, jamais une vente).
export function quantiteValide(quantite, unite, { zero = false } = {}) {
  if (typeof quantite !== 'number' || !Number.isFinite(quantite)) return false;
  if (quantite < 0 || quantite > QUANTITE_MAX || (quantite === 0 && !zero)) return false;
  const facteur = 10 ** UNITES[unite].decimales;
  return Math.abs(quantite * facteur - Math.round(quantite * facteur)) < 1e-6;
}

export const messageQuantite = (unite) =>
  UNITES[unite].decimales === 0
    ? 'la quantité doit être un nombre entier supérieur à 0.'
    : `la quantité doit être un nombre supérieur à 0, avec ${UNITES[unite].decimales} chiffres après la virgule au maximum.`;

// « 1,5 kg », « 3 » : la pièce s'écrit sans symbole.
export function formatQuantite(quantite, unite) {
  const { symbole } = UNITES[unite] || UNITES[UNITE_PAR_DEFAUT];
  const nombre = arrondiQuantite(quantite || 0).toLocaleString('fr-FR', { maximumFractionDigits: 3 });
  return symbole ? `${nombre} ${symbole}` : nombre;
}

// Montant d'une ligne, arrondi au franc : le franc CFA n'a pas de centimes. Sans cet arrondi,
// 1,25 kg à 333 F donnerait 416,25 F : le client paie 416 F et garde une dette de 0,25 F.
export const montantLigne = (quantite, prixUnitaire) =>
  Math.round((Math.round(quantite * 1000) * Math.round(prixUnitaire * 100)) / 100_000);
