import React, { useEffect, useState } from 'react';
import { Download, MessageCircle, Printer } from 'lucide-react';
import type { AppSettings, Vente } from '../../db/db';
import { formatCfa } from '../../utils/currency';
import { openWhatsAppReceipt } from '../../utils/whatsapp';
import { generateReceiptPdf, printReceiptA4, type InvoiceItem } from '../../utils/pdfInvoice';
import { ReceiptPrint } from '../ReceiptPrint';
import { Button } from '../ui/Button';
import { CHAMP, Champ, Choix } from '../ui/Champ';
import { useDialog } from '../ui/DialogProvider';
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
  const { alert } = useDialog();
  const [format, setFormat] = useState<'thermique' | 'a4'>('thermique');
  const [telephone, setTelephone] = useState('');
  const [whatsapp, setWhatsapp] = useState(false);

  useEffect(() => {
    setFormat(settings?.print_format_default ?? 'thermique');
  }, [settings?.print_format_default]);

  useEffect(() => {
    setTelephone(terminee?.clientTelephone ?? '');
    setWhatsapp(false);
  }, [terminee]);

  if (!terminee) return null;
  const { vente, lignes } = terminee;
  const document = { vente, lignes, clientNom: terminee.clientNom, clientTelephone: telephone.trim() || terminee.clientTelephone, settings };

  const imprimer = async () => {
    if (format === 'thermique') return window.print();
    try {
      await printReceiptA4(document);
    } catch (e) {
      await alert({ title: 'Impression impossible', message: (e as Error).message });
    }
  };
  const telecharger = () =>
    generateReceiptPdf({ ...document, autoDownload: true }).catch((e) =>
      alert({ title: 'Téléchargement impossible', message: (e as Error).message })
    );

  return (
    <Modal isOpen onClose={onClose} title="Vente enregistrée" maxWidth="sm">
      <ReceiptPrint
        format={format}
        settings={settings}
        data={{ ref: vente.id, ...vente, client_nom: vente.client_nom, lignes }}
      />
      <div className="space-y-5">
        <dl className="space-y-2 text-base">
          <div className="flex items-baseline justify-between">
            <dt className="text-ink-muted">Total</dt>
            <dd className="text-2xl font-semibold text-ink">{formatCfa(vente.total)}</dd>
          </div>
          {terminee.monnaie > 0 && (
            <div className="flex items-baseline justify-between rounded-lg bg-success-soft px-4 py-3 text-success">
              <dt>Monnaie à rendre</dt>
              <dd className="text-2xl font-semibold">{formatCfa(terminee.monnaie)}</dd>
            </div>
          )}
          {vente.reste_a_payer > 0 && (
            <div className="flex items-baseline justify-between rounded-lg bg-warning-soft px-4 py-3 text-warning">
              <dt>{vente.client_nom} doit</dt>
              <dd className="text-xl font-semibold">{formatCfa(vente.reste_a_payer)}</dd>
            </div>
          )}
          {terminee.numeroFacture && (
            <div className="flex justify-between text-sm">
              <dt className="text-ink-muted">Facture</dt>
              <dd className="text-ink">{terminee.numeroFacture}</dd>
            </div>
          )}
        </dl>

        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Reçu</p>
          <Choix
            label="Format du reçu"
            valeur={format}
            onChange={setFormat}
            options={[{ valeur: 'thermique', libelle: 'Ticket' }, { valeur: 'a4', libelle: 'Facture A4' }]}
          />
          <div className="mt-2 grid grid-cols-3 gap-2">
            <Button variant="secondary" className="!px-2" icon={<Printer className="h-4 w-4" />} onClick={imprimer}>Imprimer</Button>
            <Button variant="secondary" className="!px-2" icon={<MessageCircle className="h-4 w-4" />} onClick={() => setWhatsapp((o) => !o)} aria-expanded={whatsapp}>WhatsApp</Button>
            <Button variant="secondary" className="!px-2" icon={<Download className="h-4 w-4" />} onClick={telecharger}>PDF</Button>
          </div>
        </div>

        {whatsapp && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (telephone.trim()) openWhatsAppReceipt({ ...document, clientTelephone: telephone.trim(), downloadPdf: Boolean(settings?.receipt_template_id) });
            }}
            className="flex items-end gap-2"
          >
            <div className="flex-1">
              <Champ label="Numéro WhatsApp du client">
                {(id) => <input id={id} type="tel" autoFocus value={telephone} onChange={(e) => setTelephone(e.target.value)} placeholder="226 70 00 00 00" className={CHAMP} />}
              </Champ>
            </div>
            <Button type="submit" size="lg" className="!min-h-12 md:!min-h-11" disabled={!telephone.trim()}>Envoyer</Button>
          </form>
        )}

        <Button size="lg" className="w-full" onClick={onClose}>Nouvelle vente</Button>
      </div>
    </Modal>
  );
};
