import React, { useState } from 'react';
import type { Client } from '../../db/db';
import { apiDelete, apiPost, apiPut, ApiError } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { Modal } from '../../components/ui/Modal';

interface FormulaireClientProps {
  isOpen: boolean;
  client: Client | null;
  onClose: () => void;
  onEnregistre: (message: string) => Promise<void> | void;
}

export const FormulaireClient: React.FC<FormulaireClientProps> = ({ isOpen, client, onClose, onEnregistre }) => (
  <Modal isOpen={isOpen} onClose={onClose} title={client ? 'Modifier le client' : 'Nouveau client'} maxWidth="sm">
    <Formulaire client={client} onEnregistre={onEnregistre} />
  </Modal>
);

const Formulaire: React.FC<Pick<FormulaireClientProps, 'client' | 'onEnregistre'>> = ({ client, onEnregistre }) => {
  const { confirm } = useDialog();
  const [nom, setNom] = useState(client?.nom ?? '');
  const [telephone, setTelephone] = useState(client?.telephone ?? '');
  const [email, setEmail] = useState(client?.email ?? '');
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const executer = async (action: () => Promise<unknown>, message: string, echec: string) => {
    setErreur('');
    setEnvoi(true);
    try {
      await action();
      await onEnregistre(message);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : echec);
    } finally {
      setEnvoi(false);
    }
  };

  const enregistrer = (event: React.FormEvent) => {
    event.preventDefault();
    const donnees = { nom: nom.trim(), telephone: telephone.trim(), email: email.trim() };
    executer(
      () => (client ? apiPut(`/clients/${client.id}`, donnees) : apiPost('/clients', donnees)),
      client ? 'Client modifié.' : `${donnees.nom} ajouté.`,
      "Le client n'a pas pu être enregistré."
    );
  };

  const supprimer = async () => {
    if (!client) return;
    if (!(await confirm({ title: `Supprimer ${client.nom} ?`, message: "Ses règlements disparaissent de l'historique. Ses achats sont conservés.", danger: true, confirmLabel: 'Supprimer' }))) return;
    executer(() => apiDelete(`/clients/${client.id}`), `${client.nom} supprimé.`, "Le client n'a pas pu être supprimé.");
  };

  return (
    <form onSubmit={enregistrer} className="space-y-5">
      <Champ label="Nom">
        {(id) => <input id={id} required autoComplete="off" autoCapitalize="words" data-focus-initial={!client || undefined} value={nom} onChange={(e) => setNom(e.target.value)} className={CHAMP} />}
      </Champ>
      <Champ label="Téléphone">
        {(id) => <input id={id} type="tel" required autoComplete="off" value={telephone} onChange={(e) => setTelephone(e.target.value)} placeholder="70 00 00 00" className={CHAMP} />}
      </Champ>
      <Champ label="Adresse e-mail" facultatif>
        {(id) => <input id={id} type="email" autoComplete="off" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} className={CHAMP} />}
      </Champ>
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi}>Enregistrer</Button>
      {client && <Button type="button" variant="secondary" className="w-full !text-danger" disabled={envoi} onClick={supprimer}>Supprimer le client</Button>}
    </form>
  );
};
