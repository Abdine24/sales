import React from 'react';
import { Pencil, Tag } from 'lucide-react';
import type { Produit, Zone } from '../../db/db';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { formatCfa } from '../../utils/currency';
import { aDesVariantes, etatStock, nomVariante } from '../../utils/produits';
import { formatQuantite, nomUnite, symbole } from '../../utils/unites';

interface FicheProduitProps {
  isOpen: boolean;
  produit: Produit | null;
  zones: Zone[];
  onClose: () => void;
  onAction: (action: 'entree' | 'correction' | 'etiquettes' | 'formulaire') => void;
}

export const FicheProduit: React.FC<FicheProduitProps> = ({ isOpen, produit, zones, onClose, onAction }) => {
  const etat = produit ? etatStock(produit) : 'ok';
  const parUnite = symbole(produit?.unite) && ` / ${produit!.unite}`;
  const magasin = zones.length > 1 && (produit?.zone_id ? zones.find((z) => z.id === produit.zone_id)?.nom : 'Tous');
  const details: [string, React.ReactNode][] = produit
    ? ([
        ['Dernier prix de vente', produit.prix > 0 && !aDesVariantes(produit) && `${formatCfa(produit.prix)}${parUnite}`],
        ["Prix d'achat", produit.cout_achat_unitaire && `${formatCfa(produit.cout_achat_unitaire)}${parUnite}`],
        ['Unité de mesure', symbole(produit.unite) && nomUnite(produit.unite)],
        ['Catégorie', produit.categorie],
        ['Alerte de stock bas', produit.min_stock > 0 && formatQuantite(produit.min_stock, produit.unite)],
        ['Code-barres', !aDesVariantes(produit) && produit.code_barres],
        ['Magasin', magasin],
      ] as [string, React.ReactNode][]).filter(([, valeur]) => valeur)
    : [];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={produit?.nom ?? ''} maxWidth="sm">
      {produit && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-2xl font-semibold text-ink">
              {formatQuantite(produit.stock, produit.unite)} <span className="text-base font-normal text-ink-muted">en stock</span>
            </p>
            {etat !== 'ok' && <Badge variant={etat === 'epuise' ? 'red' : 'amber'}>{etat === 'epuise' ? 'Épuisé' : 'Stock bas'}</Badge>}
          </div>

          {aDesVariantes(produit) && (
            <ul className="divide-y divide-line border-y border-line">
              {produit.variantes_detaillees!.map((v) => (
                <li key={v.id} className="flex min-h-11 items-center justify-between gap-3 py-2 text-base md:text-sm">
                  <span className="min-w-0 break-words text-ink">{nomVariante(v) || 'Modèle sans nom'}</span>
                  <span className={`shrink-0 font-semibold ${v.stock > 0 ? 'text-ink' : 'text-danger'}`}>{v.stock > 0 ? formatQuantite(v.stock, produit.unite) : 'Épuisé'}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" className="!px-2" onClick={() => onAction('entree')}>Ajouter du stock</Button>
            <Button size="lg" className="!px-2" variant="secondary" onClick={() => onAction('correction')}>Corriger le stock</Button>
          </div>

          {details.length > 0 && (
            <dl className="divide-y divide-line border-y border-line">
              {details.map(([libelle, valeur]) => (
                <div key={libelle} className="flex justify-between gap-4 py-3 text-base md:text-sm">
                  <dt className="shrink-0 text-ink-muted">{libelle}</dt>
                  <dd className="min-w-0 break-words text-right text-ink">{valeur}</dd>
                </div>
              ))}
            </dl>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => onAction('formulaire')}>Modifier</Button>
            <Button variant="secondary" icon={<Tag className="h-4 w-4" />} onClick={() => onAction('etiquettes')}>Étiquettes</Button>
          </div>
        </div>
      )}
    </Modal>
  );
};
