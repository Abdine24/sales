import React, { useState } from 'react';
import type { MotifAjustement, Produit } from '../../db/db';
import { apiPost, ApiError } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { ChampQuantite } from '../../components/ui/ChampQuantite';
import { Modal } from '../../components/ui/Modal';
import { aDesVariantes, nomVariante } from '../../utils/produits';
import { arrondiQuantite, erreurQuantite, formatQuantite, parseQuantite, quantiteEnTexte } from '../../utils/unites';
import { ChoixModele } from './ChoixModele';

export const MOTIFS_CORRECTION: Record<MotifAjustement, string> = {
  inventaire: 'Comptage',
  casse: 'Abîmé ou périmé',
  perte_vol: 'Perte ou vol',
  don_promo: 'Don ou cadeau',
  autre: 'Autre',
};

interface FeuilleCorrectionProps {
  isOpen: boolean;
  produit: Produit | null;
  activeZoneId: number | null;
  onClose: () => void;
  onEnregistre: (message: string) => Promise<void> | void;
}

/** Remet le stock affiché en accord avec ce qu'il y a vraiment en magasin. */
export const FeuilleCorrection: React.FC<FeuilleCorrectionProps> = ({ isOpen, produit, ...props }) => (
  <Modal isOpen={isOpen} onClose={props.onClose} title="Corriger le stock" maxWidth="sm">
    {produit && <Formulaire produit={produit} {...props} />}
  </Modal>
);

const Formulaire: React.FC<Omit<FeuilleCorrectionProps, 'isOpen' | 'produit'> & { produit: Produit }> = ({ produit, activeZoneId, onEnregistre }) => {
  const variantes = aDesVariantes(produit) ? produit.variantes_detaillees! : null;
  const [modele, setModele] = useState(variantes?.[0]?.id ?? '');
  const variante = variantes?.find((v) => v.id === modele);
  const stock = variante?.stock ?? produit.stock;

  const [reel, setReel] = useState(quantiteEnTexte(stock));
  const [motif, setMotif] = useState<MotifAjustement>('inventaire');
  const [commentaire, setCommentaire] = useState('');
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const q = parseQuantite(reel);
  const erreurQ = erreurQuantite(q, produit.unite, { zero: true });
  const ecart = erreurQ ? 0 : arrondiQuantite(q - stock);

  const changerModele = (id: string) => {
    setModele(id);
    setReel(quantiteEnTexte(variantes!.find((v) => v.id === id)?.stock ?? 0));
  };

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    setErreur('');
    if (erreurQ || ecart === 0) return;
    setEnvoi(true);
    try {
      await apiPost('/ajustements-stock', {
        produit_id: produit.id,
        variant_id: variante?.id ?? null,
        variante: variante ? nomVariante(variante) : null,
        nouveau_stock: q,
        motif,
        commentaire: commentaire.trim() || null,
        zone_id: produit.zone_id ?? activeZoneId,
      });
      await onEnregistre(`Stock de ${produit.nom} corrigé : ${formatQuantite(q, produit.unite)}.`);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le stock n'a pas pu être corrigé.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={enregistrer} noValidate className="space-y-5">
      <p className="text-base font-medium text-ink">{produit.nom}</p>
      {variantes && <ChoixModele produit={produit} valeur={modele} onChange={changerModele} />}
      <Champ
        label="Quantité réelle en magasin"
        erreur={erreurQ}
        aide={ecart === 0 ? `L'application affiche ${formatQuantite(stock, produit.unite)}.` : `${ecart > 0 ? 'Ajoute' : 'Retire'} ${formatQuantite(Math.abs(ecart), produit.unite)} (${formatQuantite(stock, produit.unite)} affiché).`}
      >
        {(id) => <ChampQuantite id={id} unite={produit.unite} valeur={reel} onChange={setReel} autoFocus raccourcis={false} />}
      </Champ>
      <Champ label="Raison">
        {(id) => (
          <select id={id} value={motif} onChange={(e) => setMotif(e.target.value as MotifAjustement)} className={CHAMP}>
            {(Object.keys(MOTIFS_CORRECTION) as MotifAjustement[]).map((m) => <option key={m} value={m}>{MOTIFS_CORRECTION[m]}</option>)}
          </select>
        )}
      </Champ>
      <Champ label="Note" facultatif>
        {(id) => <input id={id} type="text" value={commentaire} onChange={(e) => setCommentaire(e.target.value)} className={CHAMP} />}
      </Champ>
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi} disabled={Boolean(erreurQ) || ecart === 0}>Corriger le stock</Button>
    </form>
  );
};
