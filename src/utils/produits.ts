import type { Produit, VarianteProduit } from '../db/db';

export const aDesVariantes = (p: Produit) => Boolean(p.is_variable && p.variantes_detaillees?.length);

/** « Noir · M ». */
export const nomVariante = (v: Pick<VarianteProduit, 'attributs'>) => Object.values(v.attributs || {}).filter(Boolean).join(' · ');

export const stockTotal = (p: Produit) => p.stock ?? 0;

export type EtatStock = 'epuise' | 'bas' | 'ok';

export const etatStock = (p: Produit): EtatStock =>
  stockTotal(p) <= 0 ? 'epuise' : stockTotal(p) <= (p.min_stock ?? 0) ? 'bas' : 'ok';

/** Recherche sans tenir compte des majuscules ni des accents : « the » trouve « Thé ». */
export const sansAccents = (texte: string) =>
  texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const correspond = (p: Produit, recherche: string) => {
  const q = sansAccents(recherche);
  if (!q) return true;
  return (
    sansAccents(p.nom || '').includes(q) ||
    (p.code_barres || '').toLowerCase().includes(q) ||
    Boolean(p.variantes_detaillees?.some((v) => (v.code_barres || '').toLowerCase().includes(q) || sansAccents(nomVariante(v)).includes(q)))
  );
};
