import React from 'react';
import { createPortal } from 'react-dom';
import { AppSettings } from '../db/db';
import { formatCfa } from '../utils/currency';
import { nomMode } from '../utils/paiements';
import { formatQuantite, montantLigne } from '../utils/unites';

export interface ReceiptLine {
  nom: string;
  variante?: string;
  quantite: number;
  unite?: string | null;
  prix_unitaire: number;
}

export interface ReceiptData {
  ref: string;
  date: string;
  client_nom?: string;
  vendeur_nom?: string;
  vendeur_identifiant?: string;
  lignes: ReceiptLine[];
  remise?: number;
  total: number;
  montant_paye: number;
  reste_a_payer: number;
  methode_paiement?: string;
  regenere?: boolean;
}

interface Props {
  data: ReceiptData;
  settings?: AppSettings | null;
}

/**
 * Ticket de caisse imprimable (rouleau de 80 mm). Rendu via un portail sur <body> pour échapper à `#root`,
 * masqué à l'écran et révélé uniquement par les règles `@media print`
 * (voir `.print-receipt` dans index.css).
 */
export const ReceiptPrint: React.FC<Props> = ({ data, settings }) => {
  const sousTotal = data.lignes.reduce((sum, l) => sum + montantLigne(l.quantite, l.prix_unitaire), 0);

  const showLogo = settings?.ticket_show_logo !== false;
  const showVendeur = settings?.ticket_show_vendeur !== false;
  const showAdresse = settings?.ticket_show_adresse !== false;
  const showIfu = settings?.ticket_show_ifu !== false;
  const showQrcode = settings?.ticket_show_qrcode !== false;
  const footerMessage = settings?.ticket_footer_message || 'Merci de votre visite !';

  const content = (
    <div className="print-receipt" aria-hidden="true">
      <div className="receipt-body">
        <header className="receipt-head">
          {showLogo && settings?.logo_url ? (
            <img src={settings.logo_url} alt="" className="receipt-logo" />
          ) : null}
          <h1>{settings?.nom_site || 'Reçu de caisse'}</h1>
          {settings?.slogan ? <p className="receipt-muted">{settings.slogan}</p> : null}
          {showAdresse && settings?.localite ? <p className="receipt-muted">{settings.localite}</p> : null}
          {showAdresse && settings?.telephone ? <p className="receipt-muted">Tél. {settings.telephone}</p> : null}
          {showAdresse && settings?.email ? <p className="receipt-muted">Email : {settings.email}</p> : null}
          {showIfu && settings?.ifu ? <p className="receipt-muted">IFU : {settings.ifu}</p> : null}
          {showIfu && settings?.rrcm ? <p className="receipt-muted">RCCM : {settings.rrcm}</p> : null}
        </header>

        <div className="receipt-sep" />

        <div className="receipt-meta">
          <div><span>Reçu n°</span><span>{data.ref.substring(0, 8).toUpperCase()}</span></div>
          <div><span>Date</span><span>{new Date(data.date).toLocaleString('fr-FR')}</span></div>
          {data.client_nom ? <div><span>Client</span><span>{data.client_nom}</span></div> : null}
          {showVendeur && data.vendeur_nom ? <div><span>Vendeur</span><span>{data.vendeur_nom}</span></div> : null}
          <div><span>Paiement</span><span>{nomMode(data.methode_paiement)}</span></div>
        </div>

        <div className="receipt-sep" />

        {/* Le détail sous le nom : un prix long ne déborde jamais, même sur un rouleau étroit. */}
        <ul className="receipt-lines">
          {data.lignes.map((l, i) => (
            <li key={i}>
              {l.nom}{l.variante ? ` (${l.variante})` : ''}
              <div><span>{formatQuantite(l.quantite, l.unite)} × {formatCfa(l.prix_unitaire)}</span><span>{formatCfa(montantLigne(l.quantite, l.prix_unitaire))}</span></div>
            </li>
          ))}
        </ul>

        <div className="receipt-sep" />

        <div className="receipt-totals">
          {data.remise ? (
            <>
              <div><span>Sous-total</span><span>{formatCfa(sousTotal)}</span></div>
              <div><span>Remise</span><span>− {formatCfa(data.remise)}</span></div>
            </>
          ) : null}
          <div className="receipt-total-line"><span>Total</span><span>{formatCfa(data.total)}</span></div>
          <div><span>Payé</span><span>{formatCfa(data.montant_paye)}</span></div>
          {data.reste_a_payer > 0
            ? <div className="receipt-due"><span>Reste à payer</span><span>{formatCfa(data.reste_a_payer)}</span></div>
            : null}
        </div>

        <div className="receipt-sep" />

        <footer className="receipt-foot">
          {data.regenere ? <p className="receipt-muted">Duplicata édité le {new Date().toLocaleString('fr-FR')}</p> : null}
          <p>{footerMessage}</p>
          {showQrcode && (
            <div style={{ marginTop: '6px', fontSize: '9px', opacity: 0.7 }}>
              REF: {data.ref.toUpperCase()}
            </div>
          )}
        </footer>
      </div>
    </div>
  );

  return createPortal(content, document.body);
};
