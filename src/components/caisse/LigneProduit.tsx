import React from 'react';
import type { Produit } from '../../db/db';
import { aDesVariantes, etatStock } from '../../utils/produits';
import { formatQuantite } from '../../utils/unites';

interface LigneProduitProps {
  produit: Produit;
  /** Quantité déjà au panier, 0 sinon. */
  auPanier: number;
  onChoisir: (produit: Produit) => void;
}

/** Un produit à la caisse : ligne pleine largeur au téléphone, tuile à l'ordinateur. */
export const LigneProduit: React.FC<LigneProduitProps> = React.memo(({ produit, auPanier, onChoisir }) => {
  const etat = etatStock(produit);
  const epuise = etat === 'epuise';
  const stock = epuise ? 'Épuisé' : `${etat === 'bas' ? 'Reste ' : ''}${formatQuantite(produit.stock, produit.unite)}${etat === 'bas' ? '' : ' en stock'}`;
  return (
    <button
      type="button"
      disabled={epuise}
      onClick={() => onChoisir(produit)}
      className={`flex min-h-16 w-full items-center gap-3 bg-surface px-4 py-2.5 text-left transition-colors duration-150 enabled:active:bg-surface-muted md:min-h-[92px] md:items-start md:rounded-xl md:border md:p-3.5 ${
        auPanier > 0 ? 'md:border-accent' : 'md:border-line md:enabled:hover:border-line-strong'
      } ${epuise ? 'cursor-not-allowed' : ''}`}
    >
      {produit.image_url && <img src={produit.image_url} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg border border-line bg-white object-contain" />}
      <span className="min-w-0 flex-1">
        <span className={`line-clamp-2 break-words text-base font-medium leading-snug md:text-sm ${epuise ? 'text-ink-muted' : 'text-ink'}`}>{produit.nom}</span>
        <span className={`mt-0.5 block text-sm md:text-xs ${epuise ? 'text-danger' : etat === 'bas' ? 'text-warning' : 'text-ink-muted'}`}>
          {stock}
          {aDesVariantes(produit) && <span className="text-ink-muted"> · {produit.variantes_detaillees!.length} modèles</span>}
        </span>
      </span>
      {auPanier > 0 && (
        <span className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-sm font-semibold text-white md:text-xs" aria-label={`${formatQuantite(auPanier, produit.unite)} au panier`}>
          {formatQuantite(auPanier, produit.unite)}
        </span>
      )}
    </button>
  );
});
LigneProduit.displayName = 'LigneProduit';
