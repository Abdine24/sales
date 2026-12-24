import React from 'react';
import { Minus, Plus } from 'lucide-react';
import type { PanierLigne } from '../../db/db';
import { formatCfa } from '../../utils/currency';
import { arrondiQuantite, formatQuantite, montantLigne, uniteDe } from '../../utils/unites';
import { Button } from '../ui/Button';
import { EtatVide } from '../ui/EtatVide';

export const montantPanier = (lignes: PanierLigne[]) =>
  lignes.reduce((somme, l) => somme + montantLigne(l.quantite, l.prix_unitaire ?? 0), 0);

/** Stock vendable pour une ligne (celui de la variante s'il y en a une). */
export const stockLigne = (l: PanierLigne) =>
  l.variant_id ? l.produit.variantes_detaillees?.find((v) => v.id === l.variant_id)?.stock ?? 0 : l.produit.stock ?? 0;

export const nombreArticles = (n: number) => `${n} article${n > 1 ? 's' : ''}`;

interface PanierProps {
  lignes: PanierLigne[];
  onModifier: (ligne: PanierLigne) => void;
  onQuantite: (ligne: PanierLigne, quantite: number) => void;
}

export const ListePanier: React.FC<PanierProps> = ({ lignes, onModifier, onQuantite }) => {
  if (lignes.length === 0) {
    return <EtatVide titre="Panier vide">Touche un produit pour l'ajouter, ou scanne son code-barres.</EtatVide>;
  }
  return (
    <ul className="divide-y divide-line">
      {lignes.map((l) => {
        const pas = uniteDe(l.produit.unite).decimales === 0;
        const bouton = 'flex h-11 w-11 items-center justify-center text-ink active:bg-surface-muted disabled:opacity-35 md:h-8 md:w-9';
        return (
          <li key={`${l.produit.id}-${l.variant_id ?? ''}`} className="flex items-center gap-3 py-2.5">
            <button type="button" onClick={() => onModifier(l)} className="min-w-0 flex-1 rounded-md py-1 text-left active:opacity-60">
              <span className="line-clamp-2 break-words text-base font-medium leading-snug text-ink md:text-sm">
                {l.produit.nom}
                {l.variante && <span className="text-ink-muted"> · {l.variante}</span>}
              </span>
              <span className="mt-0.5 block text-sm text-ink-muted">
                {formatQuantite(l.quantite, l.produit.unite)} × {formatCfa(l.prix_unitaire ?? 0)}
              </span>
            </button>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-base font-semibold text-ink md:text-sm">{formatCfa(montantLigne(l.quantite, l.prix_unitaire ?? 0))}</span>
              {pas && (
                <span className="flex items-center overflow-hidden rounded-lg border border-line-strong">
                  <button type="button" onClick={() => onQuantite(l, arrondiQuantite(l.quantite - 1))} aria-label={`Retirer un ${l.produit.nom}`} className={bouton}>
                    <Minus className="h-4 w-4" />
                  </button>
                  <button type="button" disabled={l.quantite >= stockLigne(l)} onClick={() => onQuantite(l, arrondiQuantite(l.quantite + 1))} aria-label={`Ajouter un ${l.produit.nom}`} className={`${bouton} border-l border-line-strong`}>
                    <Plus className="h-4 w-4" />
                  </button>
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
};

/** Total et bouton d'encaissement, sous la liste. */
export const PiedPanier: React.FC<{ total: number; vide: boolean; onEncaisser: () => void }> = ({ total, vide, onEncaisser }) => (
  <div className="space-y-3 border-t border-line pt-4">
    <div className="flex items-baseline justify-between">
      <span className="text-base text-ink-muted">Total</span>
      <span className="text-2xl font-semibold text-ink">{formatCfa(total)}</span>
    </div>
    <Button size="lg" className="w-full" disabled={vide} onClick={onEncaisser}>Encaisser</Button>
  </div>
);
