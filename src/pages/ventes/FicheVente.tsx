import React from 'react';
import type { AppSettings, Client, LigneVente, Retour, Vente } from '../../db/db';
import { useDernier } from '../../hooks/useDernier';
import { ActionsRecu } from '../../components/ActionsRecu';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { formatCfa } from '../../utils/currency';
import { dateHeure } from '../../utils/dates';
import { nomMode } from '../../utils/paiements';
import { lignesRendables } from '../../utils/retours';
import { formatQuantite, montantLigne } from '../../utils/unites';

interface FicheVenteProps {
  vente: Vente | null;
  lignes: LigneVente[];
  retours: Retour[];
  client?: Client;
  settings: AppSettings | null;
  onClose: () => void;
  /** Absent : la vente se consulte seulement. */
  onRetour?: () => void;
}

export const FicheVente: React.FC<FicheVenteProps> = ({ vente, onClose, ...props }) => {
  const affichee = useDernier(vente);
  return (
    <Modal isOpen={vente !== null} onClose={onClose} title="Vente" maxWidth="sm">
      {affichee && <Contenu key={affichee.id} vente={affichee} ouverte={vente !== null} {...props} />}
    </Modal>
  );
};

const Contenu: React.FC<Omit<FicheVenteProps, 'vente' | 'onClose'> & { vente: Vente; ouverte: boolean }> = ({
  vente, ouverte, lignes: toutes, retours: tousRetours, client, settings, onRetour,
}) => {
  const lignes = toutes.filter((l) => l.vente_id === vente.id);
  const retours = tousRetours.filter((r) => r.vente_id === vente.id);
  const rembourse = retours.reduce((s, r) => s + r.montant_total, 0);
  const rendables = lignesRendables(lignes, retours);

  const infos: [string, React.ReactNode][] = [
    ['Date', dateHeure(vente.date)],
    ['Client', vente.client_nom || client?.nom || 'De passage'],
    ['Vendeur', vente.vendeur_nom],
    ['Paiement', nomMode(vente.methode_paiement)],
    ['Référence', <span className="selectable">{vente.id.slice(0, 8).toUpperCase()}</span>],
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-2xl font-semibold text-ink">{formatCfa(vente.total)}</p>
        {vente.reste_a_payer > 0 ? <Badge variant="amber">À crédit</Badge> : <Badge variant="green">Payée</Badge>}
      </div>

      <ul className="divide-y divide-line border-y border-line">
        {lignes.map((l, i) => {
          const rendu = rendables.find((r) => r.ligne === l)?.dejaRendu ?? 0;
          return (
            <li key={l.id ?? i} className="flex items-start justify-between gap-3 py-3 text-base md:text-sm">
              <span className="min-w-0">
                <span className="block break-words font-medium text-ink">
                  {l.produit_nom}
                  {l.variante && <span className="font-normal text-ink-muted"> · {l.variante}</span>}
                </span>
                <span className="block text-sm text-ink-muted">{formatQuantite(l.quantite, l.unite)} × {formatCfa(l.prix_unitaire)}</span>
                {rendu > 0 && <span className="block text-sm text-danger">{formatQuantite(rendu, l.unite)} {rendu > 1 ? 'rendus' : 'rendu'}</span>}
              </span>
              <span className="shrink-0 font-medium text-ink">{formatCfa(montantLigne(l.quantite, l.prix_unitaire))}</span>
            </li>
          );
        })}
      </ul>

      <dl className="space-y-2 text-base md:text-sm">
        {Number(vente.remise) > 0 && <Info libelle="Remise">− {formatCfa(Number(vente.remise))}</Info>}
        {vente.reste_a_payer > 0 && (
          <>
            <Info libelle="Payé">{formatCfa(vente.montant_paye)}</Info>
            <Info libelle="Laissé à crédit"><span className="font-semibold text-warning">{formatCfa(vente.reste_a_payer)}</span></Info>
          </>
        )}
        {rembourse > 0 && <Info libelle="Retours"><span className="text-danger">− {formatCfa(rembourse)}</span></Info>}
        {infos.map(([libelle, valeur]) => valeur && <Info key={libelle} libelle={libelle}>{valeur}</Info>)}
      </dl>

      {ouverte && (
        <ActionsRecu
          vente={vente}
          lignes={lignes.map((l) => ({ nom: l.produit_nom, variante: l.variante, quantite: l.quantite, unite: l.unite, prix_unitaire: l.prix_unitaire }))}
          clientNom={vente.client_nom || client?.nom}
          clientTelephone={client?.telephone}
          settings={settings}
          duplicata
        />
      )}
      {onRetour && rendables.some((r) => r.restant > 0) && (
        <Button variant="secondary" className="w-full" onClick={onRetour}>Le client rapporte un article</Button>
      )}
    </div>
  );
};

const Info: React.FC<{ libelle: string; children: React.ReactNode }> = ({ libelle, children }) => (
  <div className="flex justify-between gap-4">
    <dt className="shrink-0 text-ink-muted">{libelle}</dt>
    <dd className="min-w-0 break-words text-right text-ink">{children}</dd>
  </div>
);
