import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { ownerPost } from '../../services/ownerApi';
import { ApiError } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { EtatVide } from '../../components/ui/EtatVide';
import { Ligne, Liste } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { dateHeure } from '../../utils/dates';
import type { Annonce, Boutique } from './types';

export const Annonces: React.FC<{ annonces: Annonce[]; boutiques: Boutique[]; onEcrire: () => void }> = ({ annonces, boutiques, onEcrire }) => {
  // Les anciennes annonces à une seule boutique ont gardé son identifiant au lieu de son nom.
  const cible = (a: Annonce) => boutiques.find((b) => b.id === a.target_label)?.nom ?? a.target_label;
  return (
    <>
      <PageHeader titre="Annonces" action={{ label: 'Nouvelle annonce', icon: Plus, onClick: onEcrire }} />
      {annonces.length === 0 ? (
        <EtatVide titre="Aucune annonce envoyée" action={<Button onClick={onEcrire}>Écrire une annonce</Button>}>Les administrateurs des boutiques la reçoivent dans leurs notifications.</EtatVide>
      ) : (
        <Liste>
          {annonces.map((a) => (
            <Ligne
              key={a.id}
              titre={<span className="select-text whitespace-pre-line font-normal">{a.message}</span>}
              detail={`${dateHeure(a.created_at)} · ${cible(a)}${a.failed_count ? ` · ${a.failed_count} en échec` : ''}`}
            />
          ))}
        </Liste>
      )}
    </>
  );
};

interface NouvelleAnnonceProps {
  isOpen: boolean;
  boutiques: Boutique[];
  onClose: () => void;
  onEnvoyee: () => Promise<void> | void;
}

export const NouvelleAnnonce: React.FC<NouvelleAnnonceProps> = ({ isOpen, onClose, ...props }) => (
  <Modal isOpen={isOpen} onClose={onClose} title="Nouvelle annonce" maxWidth="md">
    <FormulaireAnnonce {...props} />
  </Modal>
);

const FormulaireAnnonce: React.FC<Pick<NouvelleAnnonceProps, 'boutiques' | 'onEnvoyee'>> = ({ boutiques, onEnvoyee }) => {
  const { confirm, toast } = useDialog();
  const [cible, setCible] = useState('all');
  const [message, setMessage] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const actives = boutiques.filter((b) => b.status === 'active');

  const envoyer = async (event: React.FormEvent) => {
    event.preventDefault();
    setErreur('');
    const nom = actives.find((b) => b.id === cible)?.nom;
    if (!(await confirm({
      title: 'Envoyer cette annonce ?',
      message: nom ? `Elle sera visible par l'administrateur de ${nom}.` : `Elle sera visible par les administrateurs de ${actives.length} ${actives.length > 1 ? 'boutiques' : 'boutique'}.`,
      confirmLabel: 'Envoyer',
    }))) return;
    setEnvoi(true);
    try {
      const { sent, failed } = await ownerPost<{ sent: number; failed: number }>('/plateforme/annonce', { target: cible, message: message.trim() });
      toast(`Annonce envoyée à ${sent} ${sent > 1 ? 'boutiques' : 'boutique'}${failed ? `, ${failed} en échec` : ''}.`, failed ? 'error' : 'success');
      await onEnvoyee();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "L'annonce n'a pas pu être envoyée.");
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={envoyer} className="space-y-5">
      <Champ label="Destinataires">
        {(id) => (
          <select id={id} value={cible} onChange={(e) => setCible(e.target.value)} className={CHAMP}>
            <option value="all">Toutes les boutiques actives ({actives.length})</option>
            {actives.map((b) => <option key={b.id} value={b.id}>{b.nom}</option>)}
          </select>
        )}
      </Champ>
      <Champ label="Message" aide="Les administrateurs le reçoivent dans leurs notifications.">
        {(id) => <textarea id={id} rows={5} data-focus-initial value={message} onChange={(e) => setMessage(e.target.value)} className={`${CHAMP} !h-auto py-3`} />}
      </Champ>
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi} disabled={!message.trim() || actives.length === 0}>Envoyer l'annonce</Button>
    </form>
  );
};
