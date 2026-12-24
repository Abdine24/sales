import React from 'react';
import type { AppSettings, Vente } from '../../db/db';
import { formatCfa } from '../../utils/currency';
import type { InvoiceItem } from '../../utils/pdfInvoice';
import { useDernier } from '../../hooks/useDernier';
import { ActionsRecu } from '../ActionsRecu';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface VenteTerminee {
  vente: Vente;
  numeroFacture?: string;
  lignes: InvoiceItem[];
  monnaie: number;
  clientNom?: string;
  clientTelephone?: string;
}

/** Fin de vente : le montant, la monnaie à rendre, et le reçu si le client en veut un. */
export const FeuilleRecu: React.FC<{ terminee: VenteTerminee | null; settings: AppSettings | null; onClose: () => void }> = ({
  terminee, settings, onClose,
}) => {
  const affichee = useDernier(terminee);
  return (
    <Modal isOpen={terminee !== null} onClose={onClose} title="Vente enregistrée" maxWidth="sm">
      {affichee && (
        <div className="space-y-5">
          <dl className="space-y-2 text-base">
            <div className="flex items-baseline justify-between">
              <dt className="text-ink-muted">Total</dt>
              <dd className="text-2xl font-semibold text-ink">{formatCfa(affichee.vente.total)}</dd>
            </div>
            {affichee.monnaie > 0 && (
              <div className="flex items-baseline justify-between rounded-lg bg-success-soft px-4 py-3 text-success">
                <dt>Monnaie à rendre</dt>
                <dd className="text-2xl font-semibold">{formatCfa(affichee.monnaie)}</dd>
              </div>
            )}
            {affichee.vente.reste_a_payer > 0 && (
              <div className="flex items-baseline justify-between rounded-lg bg-warning-soft px-4 py-3 text-warning">
                <dt>{affichee.vente.client_nom} doit</dt>
                <dd className="text-xl font-semibold">{formatCfa(affichee.vente.reste_a_payer)}</dd>
              </div>
            )}
            {affichee.numeroFacture && (
              <div className="flex justify-between text-sm">
                <dt className="text-ink-muted">Facture</dt>
                <dd className="text-ink">{affichee.numeroFacture}</dd>
              </div>
            )}
          </dl>
          {terminee && (
            <ActionsRecu
              key={affichee.vente.id}
              vente={affichee.vente}
              lignes={affichee.lignes}
              clientNom={affichee.clientNom}
              clientTelephone={affichee.clientTelephone}
              settings={settings}
            />
          )}
          <Button size="lg" className="w-full" onClick={onClose}>Nouvelle vente</Button>
        </div>
      )}
    </Modal>
  );
};
