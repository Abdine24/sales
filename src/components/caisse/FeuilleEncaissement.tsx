import React, { useEffect, useState } from 'react';
import type { Client, Vente } from '../../db/db';
import { apiPost, ApiError } from '../../services/api';
import { formatCfa, parseAmount } from '../../utils/currency';
import { Button } from '../ui/Button';
import { CHAMP, Champ, Choix } from '../ui/Champ';
import { Modal } from '../ui/Modal';

export type Paiement = Vente['methode_paiement'];

export interface Encaissement {
  methode: Paiement;
  remise: number;
  recu: number;
  client: Client | null;
}

interface FeuilleEncaissementProps {
  isOpen: boolean;
  total: number;
  clients: Client[];
  /** Champ « Remise » activé dans Paramètres. */
  remiseActive: boolean;
  onClose: () => void;
  onClientCree: (client: Client) => void;
  /** Enregistre la vente. Lève une erreur si elle est refusée : la fenêtre reste ouverte. */
  onValider: (encaissement: Encaissement) => Promise<void>;
}

/** Montants ronds que le client tend le plus souvent, au-dessus du total. */
const billets = (total: number) =>
  [...new Set([500, 1000, 2000, 5000, 10000].map((b) => Math.ceil(total / b) * b))].filter((m) => m > total).sort((a, b) => a - b).slice(0, 3);

export const FeuilleEncaissement: React.FC<FeuilleEncaissementProps> = ({
  isOpen, total, clients, remiseActive, onClose, onClientCree, onValider,
}) => {
  const [methode, setMethode] = useState<Paiement>('especes');
  const [remiseTexte, setRemiseTexte] = useState('');
  const [remiseOuverte, setRemiseOuverte] = useState(false);
  // null : le client paie le montant exact, tant que rien d'autre n'est saisi.
  const [recuTexte, setRecuTexte] = useState<string | null>(null);
  const [clientId, setClientId] = useState<number | 'nouveau' | null>(null);
  const [nouveau, setNouveau] = useState({ nom: '', telephone: '' });
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMethode('especes');
    setRemiseTexte('');
    setRemiseOuverte(false);
    setRecuTexte(null);
    setClientId(null);
    setNouveau({ nom: '', telephone: '' });
    setErreur('');
    setEnvoi(false);
  }, [isOpen]);

  const remise = remiseActive ? Math.min(Math.max(Math.round(parseAmount(remiseTexte)), 0), total) : 0;
  const aPayer = total - remise;
  const recu = recuTexte === null ? aPayer : Math.max(0, Math.round(parseAmount(recuTexte)));
  const reste = Math.max(0, aPayer - recu);
  const monnaie = Math.max(0, recu - aPayer);

  const valider = async (event: React.FormEvent) => {
    event.preventDefault();
    if (envoi) return;
    setErreur('');
    if (reste > 0 && clientId === null) {
      setErreur(`Il manque ${formatCfa(reste)}. Choisis le client qui devra cette somme, ou corrige le montant reçu.`);
      return;
    }
    if (clientId === 'nouveau' && (!nouveau.nom.trim() || !nouveau.telephone.trim())) {
      setErreur('Écris le nom et le téléphone du nouveau client.');
      return;
    }
    setEnvoi(true);
    try {
      let client = clients.find((c) => c.id === clientId) ?? null;
      if (clientId === 'nouveau') {
        client = await apiPost<Client>('/clients', { nom: nouveau.nom.trim(), telephone: nouveau.telephone.trim() });
        onClientCree(client);
        setClientId(client.id!); // une nouvelle tentative ne recrée pas le client
      }
      await onValider({ methode, remise, recu, client });
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "La vente n'a pas été enregistrée. Réessaie.");
      setEnvoi(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Encaisser" maxWidth="sm">
      <form onSubmit={valider} noValidate className="space-y-5">
        <div className="flex items-baseline justify-between">
          <span className="text-base text-ink-muted">À payer</span>
          <span className="text-3xl font-semibold text-ink">{formatCfa(aPayer)}</span>
        </div>

        <Choix
          label="Moyen de paiement"
          valeur={methode}
          onChange={setMethode}
          options={[
            { valeur: 'especes', libelle: 'Espèces' },
            { valeur: 'mobile_money', libelle: 'Mobile money' },
            { valeur: 'virement', libelle: 'Virement' },
          ]}
        />

        <Champ label="Montant reçu">
          {(id) => (
            <>
              <span className="relative block">
                <input
                  id={id}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={recuTexte ?? String(aPayer)}
                  onChange={(e) => setRecuTexte(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  className="champ-saisie h-14 w-full rounded-lg pl-4 pr-10 !text-2xl font-semibold"
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-lg text-ink-muted">F</span>
              </span>
              {methode === 'especes' && billets(aPayer).length > 0 && (
                <span className="mt-2 flex gap-2">
                  {billets(aPayer).map((montant) => (
                    <button
                      key={montant}
                      type="button"
                      onClick={() => setRecuTexte(String(montant))}
                      className="min-h-11 flex-1 rounded-lg border border-line-strong bg-surface text-sm font-medium text-ink active:bg-surface-muted md:min-h-9"
                    >
                      {formatCfa(montant)}
                    </button>
                  ))}
                </span>
              )}
            </>
          )}
        </Champ>

        {monnaie > 0 && (
          <p className="flex items-baseline justify-between rounded-lg bg-success-soft px-4 py-3 text-base text-success">
            Monnaie à rendre <strong className="text-xl font-semibold">{formatCfa(monnaie)}</strong>
          </p>
        )}
        {reste > 0 && (
          <p className="flex items-baseline justify-between rounded-lg bg-warning-soft px-4 py-3 text-base text-warning">
            Reste à payer <strong className="text-xl font-semibold">{formatCfa(reste)}</strong>
          </p>
        )}

        <Champ label="Client" facultatif={reste === 0}>
          {(id) => (
            <select
              id={id}
              value={clientId ?? ''}
              onChange={(e) => setClientId(e.target.value === 'nouveau' ? 'nouveau' : e.target.value ? Number(e.target.value) : null)}
              className={CHAMP}
            >
              <option value="">Client de passage</option>
              <option value="nouveau">Nouveau client…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}{c.total_dette > 0 ? ` (doit ${formatCfa(c.total_dette)})` : ''}
                </option>
              ))}
            </select>
          )}
        </Champ>
        {clientId === 'nouveau' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Champ label="Nom">
              {(id) => <input id={id} autoComplete="off" value={nouveau.nom} onChange={(e) => setNouveau((n) => ({ ...n, nom: e.target.value }))} className={CHAMP} />}
            </Champ>
            <Champ label="Téléphone">
              {(id) => <input id={id} type="tel" autoComplete="off" value={nouveau.telephone} onChange={(e) => setNouveau((n) => ({ ...n, telephone: e.target.value }))} className={CHAMP} />}
            </Champ>
          </div>
        )}

        {remiseActive &&
          (remiseOuverte ? (
            <Champ label="Remise (F)">
              {(id) => (
                <input id={id} type="text" inputMode="numeric" autoComplete="off" autoFocus value={remiseTexte} onChange={(e) => setRemiseTexte(e.target.value)} className={CHAMP} />
              )}
            </Champ>
          ) : (
            <button type="button" onClick={() => setRemiseOuverte(true)} className="min-h-11 text-base font-medium text-accent-ink md:min-h-0 md:text-sm">
              Faire une remise
            </button>
          ))}

        {erreur && <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{erreur}</p>}

        <Button type="submit" size="lg" className="w-full" loading={envoi}>
          {envoi ? 'Enregistrement…' : reste > 0 ? 'Valider la vente à crédit' : 'Valider la vente'}
        </Button>
      </form>
    </Modal>
  );
};
