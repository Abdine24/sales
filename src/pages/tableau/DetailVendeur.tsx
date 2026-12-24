import React from 'react';
import type { LigneVente } from '../../db/db';
import { useDernier } from '../../hooks/useDernier';
import { Exporter, useSuite } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { telechargerCsv } from '../../utils/csv';
import { formatCfa } from '../../utils/currency';
import { dateHeure } from '../../utils/dates';
import { nomMode } from '../../utils/paiements';
import type { Rang, VenteNette } from '../../utils/statistiques';

interface DetailVendeurProps {
  vendeur: Rang | null;
  ventes: VenteNette[];
  lignes: LigneVente[];
  onClose: () => void;
}

/** Ventes d'un vendeur sur la période affichée. */
export const DetailVendeur: React.FC<DetailVendeurProps> = ({ vendeur, onClose, ...props }) => {
  const affiche = useDernier(vendeur);
  return (
    <Modal isOpen={vendeur !== null} onClose={onClose} title={affiche?.nom ?? ''} maxWidth="md">
      {affiche && <Contenu key={affiche.cle} vendeur={affiche} {...props} />}
    </Modal>
  );
};

const Contenu: React.FC<{ vendeur: Rang; ventes: VenteNette[]; lignes: LigneVente[] }> = ({ vendeur, ventes: toutes, lignes }) => {
  const ventes = toutes.filter((v) => String(v.vendeur_id ?? v.vendeur_nom ?? '') === vendeur.cle);
  const { affiches, suite } = useSuite(ventes, vendeur.cle, 30);
  const articles = (id: string) => lignes.filter((l) => l.vente_id === id).map((l) => l.produit_nom).join(', ');
  const parMode = [...ventes.reduce((m, v) => m.set(v.methode_paiement, (m.get(v.methode_paiement) ?? 0) + v.montant_paye), new Map<string, number>())].filter(([, m]) => m > 0);
  return (
    <div className="space-y-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-2xl font-semibold text-ink">{formatCfa(vendeur.montant)}</p>
        <p className="text-base text-ink-muted">{vendeur.nombre} {vendeur.nombre > 1 ? 'ventes' : 'vente'}</p>
      </div>
      {parMode.length > 0 && (
        <dl className="space-y-1.5 text-base md:text-sm">
          {parMode.map(([mode, montant]) => (
            <div key={mode} className="flex justify-between gap-4">
              <dt className="text-ink-muted">Encaissé en {nomMode(mode).toLowerCase()}</dt>
              <dd className="text-ink">{formatCfa(montant)}</dd>
            </div>
          ))}
        </dl>
      )}
      <ul className="divide-y divide-line border-y border-line">
        {affiches.map((v) => (
          <li key={v.id} className="flex justify-between gap-3 py-3 text-base md:text-sm">
            <span className="min-w-0">
              <span className="line-clamp-2 text-ink">{articles(v.id) || 'Vente'}</span>
              <span className="block text-sm text-ink-muted">{[dateHeure(v.date), v.client_nom].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-medium text-ink">{formatCfa(v.net)}</span>
              {v.reste_a_payer > 0 && <span className="block text-sm text-warning">{formatCfa(v.reste_a_payer)} à crédit</span>}
            </span>
          </li>
        ))}
      </ul>
      {suite}
      <Exporter
        onClick={() =>
          telechargerCsv(
            `Ventes ${vendeur.nom}`,
            ['Date', 'Référence', 'Client', 'Articles', 'Total', 'Payé', 'À crédit', 'Retours', 'Paiement'],
            ventes.map((v) => [new Date(v.date).toLocaleString('fr-FR'), v.id.slice(0, 8).toUpperCase(), v.client_nom, articles(v.id), v.total, v.montant_paye, v.reste_a_payer, v.total - v.net, nomMode(v.methode_paiement)])
          )
        }
      >
        Exporter vers Excel
      </Exporter>
    </div>
  );
};
