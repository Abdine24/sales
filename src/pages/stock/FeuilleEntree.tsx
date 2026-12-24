import React, { useState } from 'react';
import type { Fournisseur, Produit } from '../../db/db';
import { apiPost, ApiError } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { ChampMontant } from '../../components/ui/ChampMontant';
import { ChampQuantite } from '../../components/ui/ChampQuantite';
import { Modal } from '../../components/ui/Modal';
import { parseAmount } from '../../utils/currency';
import { aDesVariantes, nomVariante } from '../../utils/produits';
import { arrondiQuantite, erreurQuantite, formatQuantite, montantLigne, parseQuantite } from '../../utils/unites';
import { ChoixModele } from './ChoixModele';

interface FeuilleEntreeProps {
  isOpen: boolean;
  produit: Produit | null;
  fournisseurs: Fournisseur[];
  activeZoneId: number | null;
  onClose: () => void;
  onEnregistre: (message: string) => Promise<void> | void;
}

/** Marchandise reçue : la quantité s'ajoute au stock ; le prix d'achat est facultatif. */
export const FeuilleEntree: React.FC<FeuilleEntreeProps> = ({ isOpen, produit, ...props }) => (
  <Modal isOpen={isOpen} onClose={props.onClose} title="Ajouter du stock" maxWidth="sm">
    {produit && <Formulaire produit={produit} {...props} />}
  </Modal>
);

const Formulaire: React.FC<Omit<FeuilleEntreeProps, 'isOpen' | 'produit'> & { produit: Produit }> = ({ produit, fournisseurs, activeZoneId, onEnregistre }) => {
  const variantes = aDesVariantes(produit) ? produit.variantes_detaillees! : null;
  const [modele, setModele] = useState(variantes?.[0]?.id ?? '');
  const variante = variantes?.find((v) => v.id === modele);
  const dernierCout = variante?.cout_achat_unitaire ?? produit.cout_achat_unitaire;

  const [quantite, setQuantite] = useState('');
  const [unitaire, setUnitaire] = useState(dernierCout ? String(Math.round(dernierCout)) : '');
  const [total, setTotal] = useState('');
  const [fournisseur, setFournisseur] = useState('');
  const [erreur, setErreur] = useState('');
  const [tente, setTente] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  const q = parseQuantite(quantite);
  const erreurQ = erreurQuantite(q, produit.unite);
  const stock = variante?.stock ?? produit.stock;

  // Les deux prix se suivent : on remplit celui qu'on connaît.
  const majQuantite = (texte: string) => {
    setQuantite(texte);
    const n = parseQuantite(texte);
    if (n > 0 && parseAmount(unitaire) > 0) setTotal(String(montantLigne(n, parseAmount(unitaire))));
  };
  const majUnitaire = (texte: string) => {
    setUnitaire(texte);
    setTotal(q > 0 && parseAmount(texte) > 0 ? String(montantLigne(q, parseAmount(texte))) : '');
  };
  const majTotal = (texte: string) => {
    setTotal(texte);
    setUnitaire(q > 0 && parseAmount(texte) > 0 ? String(Math.round(parseAmount(texte) / q)) : '');
  };

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    setTente(true);
    setErreur('');
    if (erreurQ) return;
    setEnvoi(true);
    const coutTotal = parseAmount(total);
    try {
      await apiPost('/achats-stock', {
        produit_id: produit.id,
        variant_id: variante?.id ?? null,
        variante: variante ? nomVariante(variante) : null,
        quantite: q,
        cout_total: coutTotal || null,
        cout_unitaire: coutTotal ? Math.round((coutTotal / q) * 100) / 100 : null,
        fournisseur_id: fournisseur ? Number(fournisseur) : null,
        fournisseur_nom: fournisseurs.find((f) => f.id === Number(fournisseur))?.nom ?? null,
        zone_id: produit.zone_id ?? activeZoneId,
      });
      await onEnregistre(`${formatQuantite(q, produit.unite)} ${q > 1 ? 'ajoutés' : 'ajouté'} à ${produit.nom}.`);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "L'entrée n'a pas pu être enregistrée.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={enregistrer} noValidate className="space-y-5">
      <p className="text-base font-medium text-ink">{produit.nom}</p>
      {variantes && <ChoixModele produit={produit} valeur={modele} onChange={setModele} />}
      <Champ
        label="Quantité reçue"
        erreur={tente ? erreurQ : null}
        aide={q > 0 ? `Nouveau stock : ${formatQuantite(arrondiQuantite(stock + q), produit.unite)}` : `${formatQuantite(stock, produit.unite)} en stock`}
      >
        {(id) => <ChampQuantite id={id} unite={produit.unite} valeur={quantite} onChange={majQuantite} autoFocus raccourcis={false} />}
      </Champ>
      <div className="grid grid-cols-2 gap-3">
        <Champ label={{ piece: "Prix d'achat", kg: 'Achat du kilo', litre: 'Achat du litre', metre: 'Achat du mètre' }[produit.unite ?? 'piece']}>
          {(id) => <ChampMontant id={id} valeur={unitaire} onChange={majUnitaire} />}
        </Champ>
        <Champ label="Total payé">
          {(id) => <ChampMontant id={id} valeur={total} onChange={majTotal} />}
        </Champ>
      </div>
      {fournisseurs.length > 0 && (
        <Champ label="Fournisseur" facultatif>
          {(id) => (
            <select id={id} value={fournisseur} onChange={(e) => setFournisseur(e.target.value)} className={CHAMP}>
              <option value="">Non précisé</option>
              {fournisseurs.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
            </select>
          )}
        </Champ>
      )}
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi}>Ajouter au stock</Button>
    </form>
  );
};
