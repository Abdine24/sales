import React, { useState } from 'react';
import { Download, MessageCircle, Printer } from 'lucide-react';
import type { AppSettings, Vente } from '../db/db';
import { generateReceiptPdf, printReceiptA4, type InvoiceItem } from '../utils/pdfInvoice';
import { imprimerTicket } from '../utils/ticket';
import { openWhatsAppReceipt } from '../utils/whatsapp';
import { ReceiptPrint } from './ReceiptPrint';
import { Button } from './ui/Button';
import { CHAMP, Champ, Choix } from './ui/Champ';
import { useDialog } from './ui/DialogProvider';

interface ActionsRecuProps {
  vente: Vente;
  lignes: InvoiceItem[];
  clientNom?: string;
  clientTelephone?: string;
  settings: AppSettings | null;
  /** Reçu réédité après coup : la mention « Duplicata » est imprimée. */
  duplicata?: boolean;
}

/** Imprimer ou envoyer le reçu d'une vente. La facture A4 n'apparaît que si un modèle est choisi. */
export const ActionsRecu: React.FC<ActionsRecuProps> = ({ vente, lignes, clientNom, clientTelephone, settings, duplicata }) => {
  const { alert } = useDialog();
  const avecFacture = Boolean(settings?.receipt_template_id);
  const [format, setFormat] = useState<'thermique' | 'a4'>((avecFacture && settings?.print_format_default) || 'thermique');
  const [whatsapp, setWhatsapp] = useState(false);
  const [telephone, setTelephone] = useState(clientTelephone ?? '');
  const [envoi, setEnvoi] = useState<'impression' | 'pdf' | null>(null);

  const numero = telephone.trim();
  const document = { vente, lignes, clientNom, clientTelephone: numero || undefined, settings };

  const executer = async (action: 'impression' | 'pdf', titre: string, travail: () => Promise<unknown>) => {
    setEnvoi(action);
    try {
      await travail();
    } catch (e) {
      await alert({ title: titre, message: (e as Error).message });
    } finally {
      setEnvoi(null);
    }
  };
  const imprimer = () => (format === 'a4' ? executer('impression', 'Impression impossible', () => printReceiptA4(document)) : imprimerTicket());

  return (
    <div>
      <ReceiptPrint settings={settings} data={{ ref: vente.id, ...vente, client_nom: clientNom ?? vente.client_nom, lignes, regenere: duplicata }} />
      {avecFacture && (
        <div className="mb-2">
          <Choix label="Format du reçu" valeur={format} onChange={setFormat} options={[{ valeur: 'thermique', libelle: 'Ticket' }, { valeur: 'a4', libelle: 'Facture A4' }]} />
        </div>
      )}
      <div className="flex gap-2 [&>button]:flex-1">
        <Button variant="secondary" className="!px-2" loading={envoi === 'impression'} icon={<Printer className="h-4 w-4" />} onClick={imprimer}>Imprimer</Button>
        <Button variant="secondary" className="!px-2" icon={<MessageCircle className="h-4 w-4" />} aria-expanded={whatsapp} onClick={() => setWhatsapp((o) => !o)}>WhatsApp</Button>
        {avecFacture && (
          <Button variant="secondary" className="!px-2" loading={envoi === 'pdf'} icon={<Download className="h-4 w-4" />} onClick={() => executer('pdf', 'Téléchargement impossible', () => generateReceiptPdf(document))}>PDF</Button>
        )}
      </div>
      {whatsapp && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (numero) openWhatsAppReceipt({ ...document, clientTelephone: numero, downloadPdf: avecFacture });
          }}
          className="mt-3 flex items-end gap-2"
        >
          <div className="min-w-0 flex-1">
            <Champ label="Numéro WhatsApp du client">
              {(id) => <input id={id} type="tel" autoFocus={!numero} value={telephone} onChange={(e) => setTelephone(e.target.value)} placeholder="226 70 00 00 00" className={CHAMP} />}
            </Champ>
          </div>
          <Button type="submit" className="!min-h-12 md:!min-h-11" disabled={!numero}>Envoyer</Button>
        </form>
      )}
    </div>
  );
};
