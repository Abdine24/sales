import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Produit, PanierLigne, VarianteProduit } from '../../db/db';
import { formatCfa, parseAmount } from '../../utils/currency';
import { aDesVariantes, nomVariante } from '../../utils/produits';
import { erreurQuantite, formatQuantite, montantLigne, parseQuantite, quantiteEnTexte, seFractionne, libellePrix } from '../../utils/unites';
import { Button } from '../ui/Button';
import { Champ } from '../ui/Champ';
import { ChampQuantite } from '../ui/ChampQuantite';
import { Modal } from '../ui/Modal';

interface FeuilleArticleProps {
  produit: Produit | null;
  /** Modèle déjà choisi (code-barres scanné ou ligne du panier). */
  variantId?: string;
  panier: PanierLigne[];
  onValider: (ligne: PanierLigne) => void;
  onRetirer: (produitId: number, variantId?: string) => void;
  onClose: () => void;
}

/** Quantité et prix d'un article : le prix se saisit ici, à chaque vente. */
export const FeuilleArticle: React.FC<FeuilleArticleProps> = ({ produit, onClose, ...reste }) => {
  // Garde le dernier produit pendant l'animation de fermeture.
  const [affiche, setAffiche] = useState<Produit | null>(null);
  if (produit && produit !== affiche) setAffiche(produit);
  return (
    <Modal isOpen={produit !== null} onClose={onClose} title={affiche?.nom ?? ''} maxWidth="sm">
      {affiche && <Formulaire key={`${affiche.id}-${reste.variantId ?? ''}`} produit={affiche} onClose={onClose} {...reste} />}
    </Modal>
  );
};

const Formulaire: React.FC<Omit<FeuilleArticleProps, 'produit'> & { produit: Produit }> = ({
  produit, variantId, panier, onValider, onRetirer,
}) => {
  const fraction = seFractionne(produit.unite);
  const variantes = aDesVariantes(produit) ? produit.variantes_detaillees! : null;
  const attributs = (variantes && produit.attributs?.filter((a) => a.valeurs?.length)) || [];

  const [choix, setChoix] = useState<Record<string, string>>(() => {
    const depart = variantes?.find((v) => v.id === variantId) ?? variantes?.find((v) => v.stock > 0) ?? variantes?.[0];
    return depart?.attributs ?? {};
  });
  const [idDirect, setIdDirect] = useState(variantId ?? variantes?.find((v) => v.stock > 0)?.id);

  // Une combinaison qui n'existe pas donne null : on ne vend jamais un autre modèle à la place.
  const variante = useMemo<VarianteProduit | null>(() => {
    if (!variantes) return null;
    if (attributs.length === 0) return variantes.find((v) => v.id === idDirect) ?? null;
    return variantes.find((v) => attributs.every((a) => v.attributs?.[a.nom] === choix[a.nom])) ?? null;
  }, [variantes, attributs, choix, idDirect]);

  const existante = panier.find((l) => l.produit.id === produit.id && (l.variant_id ?? undefined) === variante?.id);
  const [quantite, setQuantite] = useState(() => (existante ? quantiteEnTexte(existante.quantite) : fraction ? '' : '1'));
  const [prix, setPrix] = useState(() => (existante?.prix_unitaire ? String(existante.prix_unitaire) : ''));
  const [tente, setTente] = useState(false);

  const stock = variantes ? variante?.stock ?? 0 : produit.stock ?? 0;
  const dernierPrix = Number(variante?.prix ?? produit.prix) || 0;
  const q = parseQuantite(quantite);
  const p = parseAmount(prix);
  const erreurQ = erreurQuantite(q, produit.unite) ?? (q > stock ? `Il reste ${formatQuantite(stock, produit.unite)}.` : null);
  const erreurP = p > 0 ? null : 'Écris le prix de vente.';
  const indisponible = Boolean(variantes) && !variante;

  const valider = (event: React.FormEvent) => {
    event.preventDefault();
    setTente(true);
    if (erreurQ || erreurP || indisponible) return;
    onValider({
      produit,
      quantite: q,
      prix_unitaire: p,
      ...(variante ? { variant_id: variante.id, variante: nomVariante(variante) } : {}),
    });
  };

  const puce = (actif: boolean, possible: boolean) =>
    `min-h-11 rounded-lg border px-3.5 text-sm font-medium ${
      actif ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line-strong bg-surface text-ink active:bg-surface-muted'
    } ${possible ? '' : 'opacity-45'}`;

  return (
    <form onSubmit={valider} noValidate className="space-y-5">
      {attributs.map((attribut) => (
        <fieldset key={attribut.nom}>
          <legend className="mb-1.5 text-sm font-medium text-ink">{attribut.nom}</legend>
          <div className="flex flex-wrap gap-2">
            {attribut.valeurs.map((valeur) => {
              const possible = variantes!.some(
                (v) => v.stock > 0 && attributs.every((a) => v.attributs?.[a.nom] === (a.nom === attribut.nom ? valeur : choix[a.nom]))
              );
              return (
                <button
                  key={valeur}
                  type="button"
                  aria-pressed={choix[attribut.nom] === valeur}
                  onClick={() => setChoix((c) => ({ ...c, [attribut.nom]: valeur }))}
                  className={puce(choix[attribut.nom] === valeur, possible)}
                >
                  {valeur}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      {variantes && attributs.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {variantes.map((v) => (
            <button key={v.id} type="button" aria-pressed={idDirect === v.id} onClick={() => setIdDirect(v.id)} className={puce(idDirect === v.id, v.stock > 0)}>
              {nomVariante(v) || v.id}
            </button>
          ))}
        </div>
      )}
      {indisponible && <p role="alert" className="text-sm text-danger">Ce modèle n'existe pas dans le stock.</p>}

      <Champ label="Quantité" aide={`${formatQuantite(stock, produit.unite)} en stock`} erreur={tente || q > stock ? erreurQ : null}>
        {(id) => <ChampQuantite id={id} unite={produit.unite} valeur={quantite} onChange={setQuantite} max={stock} autoFocus={fraction && !existante} />}
      </Champ>

      <Champ label={libellePrix(produit.unite)} erreur={tente ? erreurP : null}>
        {(id) => (
          <>
            <span className="relative block">
              <input
                id={id}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="done"
                data-focus-initial={!fraction || Boolean(existante) || undefined}
                value={prix}
                onChange={(e) => setPrix(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="champ-saisie h-14 w-full rounded-lg pl-4 pr-10 !text-2xl font-semibold"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-lg text-ink-muted">F</span>
            </span>
            {dernierPrix > 0 && dernierPrix !== p && (
              <button
                type="button"
                onClick={() => setPrix(String(dernierPrix))}
                className="mt-2 min-h-11 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink active:bg-surface-muted md:min-h-9"
              >
                Dernier prix : {formatCfa(dernierPrix)}
              </button>
            )}
          </>
        )}
      </Champ>

      <div className="flex gap-3">
        {existante && (
          <Button type="button" variant="secondary" size="lg" aria-label="Retirer du panier" icon={<Trash2 className="h-5 w-5 text-danger" />} onClick={() => onRetirer(produit.id!, variante?.id)} />
        )}
        <Button type="submit" size="lg" className="flex-1" disabled={indisponible}>
          {existante ? 'Mettre à jour' : 'Ajouter'}
          {!erreurQ && !erreurP && <span>· {formatCfa(montantLigne(q, p))}</span>}
        </Button>
      </div>
    </form>
  );
};
