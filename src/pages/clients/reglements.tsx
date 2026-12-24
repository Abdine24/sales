import React, { useState } from 'react';
import { Download, MessageCircle, Printer } from 'lucide-react';
import type { AppSettings, Client, Reglement } from '../../db/db';
import { apiPost, ApiError } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ, Choix } from '../../components/ui/Champ';
import { ChampMontant } from '../../components/ui/ChampMontant';
import { useDialog } from '../../components/ui/DialogProvider';
import { Modal } from '../../components/ui/Modal';
import { formatCfa, parseAmount } from '../../utils/currency';
import { dateHeure } from '../../utils/dates';
import { OPTIONS_PAIEMENT, nomMode, type ModePaiement } from '../../utils/paiements';
import { imprimerRecuReglement, telechargerRecuReglement } from '../../utils/pdfInvoice';
import { envoyerRecuReglement } from '../../utils/whatsapp';

interface FeuilleReglementProps {
  isOpen: boolean;
  client: Client | null;
  activeZoneId: number | null;
  onClose: () => void;
  onEnregistre: (reglement: Reglement) => Promise<void> | void;
}

/** Un client rembourse tout ou partie de sa dette. */
export const FeuilleReglement: React.FC<FeuilleReglementProps> = ({ isOpen, client, onClose, ...props }) => (
  <Modal isOpen={isOpen} onClose={onClose} title="Encaisser un règlement" maxWidth="sm">
    {client && <Formulaire client={client} {...props} />}
  </Modal>
);

const Formulaire: React.FC<Omit<FeuilleReglementProps, 'isOpen' | 'client' | 'onClose'> & { client: Client }> = ({ client, activeZoneId, onEnregistre }) => {
  const dette = Math.round(client.total_dette);
  const [montant, setMontant] = useState(String(dette));
  const [mode, setMode] = useState<ModePaiement>('especes');
  const [note, setNote] = useState('');
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const verse = Math.round(parseAmount(montant));
  const trop = verse > dette ? `${client.nom} ne doit que ${formatCfa(dette)}.` : null;

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (verse <= 0 || trop) return;
    setErreur('');
    setEnvoi(true);
    try {
      const reglement = await apiPost<Reglement>('/reglements', {
        client_id: client.id,
        // La dette d'anciennes ventes peut compter des centimes : tout régler la remet bien à zéro.
        montant: verse === dette ? client.total_dette : verse,
        mode_paiement: mode,
        zone_id: activeZoneId,
        type: 'paiement_dette',
        note: note.trim() || undefined,
      });
      await onEnregistre(reglement);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le règlement n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={enregistrer} noValidate className="space-y-5">
      <p className="text-base text-ink">
        <span className="font-medium">{client.nom}</span> doit <span className="font-semibold">{formatCfa(dette)}</span>.
      </p>
      <Champ label="Montant reçu" erreur={trop} aide={verse > 0 && verse < dette ? `Il restera ${formatCfa(dette - verse)} à payer.` : verse === dette ? 'La dette sera soldée.' : undefined}>
        {(id) => <ChampMontant id={id} valeur={montant} onChange={setMontant} data-focus-initial />}
      </Champ>
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink">Payé en</p>
        <Choix label="Mode de paiement" valeur={mode} onChange={setMode} options={OPTIONS_PAIEMENT} />
      </div>
      <Champ label="Note" facultatif>
        {(id) => <input id={id} type="text" value={note} onChange={(e) => setNote(e.target.value)} className={CHAMP} />}
      </Champ>
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi} disabled={verse <= 0 || Boolean(trop)}>
        {verse > 0 && !trop ? `Encaisser ${formatCfa(verse)}` : 'Encaisser'}
      </Button>
    </form>
  );
};

interface FicheReglementProps {
  isOpen: boolean;
  reglement: Reglement | null;
  client?: Client;
  settings: AppSettings | null;
  onClose: () => void;
}

export const FicheReglement: React.FC<FicheReglementProps> = ({ isOpen, reglement: r, client, settings, onClose }) => {
  const { alert } = useDialog();
  const [envoi, setEnvoi] = useState<string | null>(null);
  if (!r) return null;

  const executer = async (action: string, travail: (params: Parameters<typeof imprimerRecuReglement>[0]) => Promise<unknown>) => {
    setEnvoi(action);
    try {
      await travail({ reglement: r, clientTelephone: client?.telephone, settings });
    } catch {
      await alert("Le reçu n'a pas pu être préparé. Vérifie ta connexion puis réessaie.");
    } finally {
      setEnvoi(null);
    }
  };
  const retour = r.type === 'remboursement_retour';
  const details: [string, React.ReactNode][] = [
    ['Client', r.client_nom],
    ['Date', dateHeure(r.date)],
    ['Payé en', !retour && nomMode(r.mode_paiement)],
    ['Dette avant', r.dette_avant != null && formatCfa(r.dette_avant)],
    ['Reste dû', r.dette_apres != null && <span className="font-semibold">{formatCfa(r.dette_apres)}</span>],
    ['Enregistré par', r.vendeur_nom],
    ['Note', r.note],
  ];
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={retour ? 'Déduit après un retour' : 'Règlement'} maxWidth="sm">
      <div className="space-y-5">
        <p className="text-2xl font-semibold text-ink">{formatCfa(r.montant)}</p>
        <dl className="divide-y divide-line border-y border-line">
          {details.filter(([, valeur]) => valeur).map(([libelle, valeur]) => (
            <div key={libelle} className="flex justify-between gap-4 py-3 text-base md:text-sm">
              <dt className="shrink-0 text-ink-muted">{libelle}</dt>
              <dd className="min-w-0 break-words text-right text-ink">{valeur}</dd>
            </div>
          ))}
        </dl>
        <div className="grid grid-cols-3 gap-2">
          <Button variant="secondary" className="!px-2" loading={envoi === 'impression'} icon={<Printer className="h-4 w-4" />} onClick={() => executer('impression', imprimerRecuReglement)}>Imprimer</Button>
          <Button variant="secondary" className="!px-2" loading={envoi === 'whatsapp'} icon={<MessageCircle className="h-4 w-4" />} onClick={() => executer('whatsapp', envoyerRecuReglement)}>WhatsApp</Button>
          <Button variant="secondary" className="!px-2" loading={envoi === 'pdf'} icon={<Download className="h-4 w-4" />} onClick={() => executer('pdf', telechargerRecuReglement)}>PDF</Button>
        </div>
      </div>
    </Modal>
  );
};
