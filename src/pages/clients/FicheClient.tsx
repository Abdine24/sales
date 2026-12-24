import React, { useState } from 'react';
import { MessageCircle, Pencil, Phone } from 'lucide-react';
import type { Client, LigneVente, Reglement, Vente } from '../../db/db';
import { Button } from '../../components/ui/Button';
import { EtatVide } from '../../components/ui/EtatVide';
import { Onglets, useSuite } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { formatCfa } from '../../utils/currency';
import { dateHeure } from '../../utils/dates';
import { nomMode } from '../../utils/paiements';
import { cleanPhoneNumber } from '../../utils/whatsapp';

interface FicheClientProps {
  isOpen: boolean;
  client: Client | null;
  ventes: Vente[];
  lignes: LigneVente[];
  reglements: Reglement[];
  onClose: () => void;
  onEncaisser: () => void;
  onModifier: () => void;
  onVente: (id: string) => void;
  onReglement: (id: number) => void;
}

export const FicheClient: React.FC<FicheClientProps> = ({ isOpen, client, ...props }) => (
  <Modal isOpen={isOpen} onClose={props.onClose} title={client?.nom ?? ''} maxWidth="md">
    {client && <Contenu key={client.id} client={client} {...props} />}
  </Modal>
);

const LIEN = 'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink active:bg-surface-muted md:min-h-10';

const Contenu: React.FC<Omit<FicheClientProps, 'isOpen' | 'client' | 'onClose'> & { client: Client }> = ({
  client, ventes: toutes, lignes, reglements: tous, onEncaisser, onModifier, onVente, onReglement,
}) => {
  const [vue, setVue] = useState<'achats' | 'reglements'>('achats');
  const ventes = toutes.filter((v) => v.client_id === client.id);
  const reglements = tous.filter((r) => r.client_id === client.id);
  const suiteVentes = useSuite(ventes, 'ventes', 20);
  const suiteReglements = useSuite(reglements, 'reglements', 20);
  const numero = cleanPhoneNumber(client.telephone || '');
  const ligne = 'flex min-h-14 w-full items-center justify-between gap-3 py-2.5 text-left active:opacity-60';

  return (
    <div className="space-y-5">
      {client.total_dette > 0 ? (
        <div className="space-y-3 rounded-xl bg-warning-soft p-4">
          <p className="flex items-baseline justify-between gap-3 text-warning">
            <span className="text-base">Doit</span>
            <span className="text-2xl font-semibold">{formatCfa(client.total_dette)}</span>
          </p>
          <Button size="lg" className="w-full" onClick={onEncaisser}>Encaisser un règlement</Button>
        </div>
      ) : (
        <p className="text-base text-ink-muted">Aucune dette.</p>
      )}

      <div className="flex gap-2">
        {client.telephone && (
          <>
            <a href={`tel:${client.telephone.replace(/[^\d+]/g, '')}`} className={LIEN}><Phone className="h-4 w-4" /> Appeler</a>
            <a href={`https://wa.me/${numero}`} target="_blank" rel="noopener noreferrer" className={LIEN}><MessageCircle className="h-4 w-4" /> WhatsApp</a>
          </>
        )}
        <Button variant="secondary" className="flex-1 !px-2" icon={<Pencil className="h-4 w-4" />} onClick={onModifier}>Modifier</Button>
      </div>

      <div>
        <Onglets
          label="Historique du client"
          valeur={vue}
          onChange={setVue}
          options={[{ valeur: 'achats', libelle: `Achats (${ventes.length})` }, { valeur: 'reglements', libelle: `Règlements (${reglements.length})` }]}
        />
        {vue === 'achats' &&
          (ventes.length === 0 ? (
            <EtatVide titre="Aucun achat" />
          ) : (
            <>
              <ul className="divide-y divide-line">
                {suiteVentes.affiches.map((v) => (
                  <li key={v.id}>
                    <button type="button" onClick={() => onVente(v.id)} className={ligne}>
                      <span className="min-w-0">
                        <span className="line-clamp-1 text-base font-medium text-ink md:text-sm">{lignes.filter((l) => l.vente_id === v.id).map((l) => l.produit_nom).join(', ') || 'Vente'}</span>
                        <span className="block text-sm text-ink-muted">{dateHeure(v.date)}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-base font-semibold text-ink md:text-sm">{formatCfa(v.total)}</span>
                        {v.reste_a_payer > 0 && <span className="block text-sm text-warning">{formatCfa(v.reste_a_payer)} à crédit</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {suiteVentes.suite}
            </>
          ))}
        {vue === 'reglements' &&
          (reglements.length === 0 ? (
            <EtatVide titre="Aucun règlement" />
          ) : (
            <>
              <ul className="divide-y divide-line">
                {suiteReglements.affiches.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => onReglement(r.id!)} className={ligne}>
                      <span className="min-w-0">
                        <span className="block text-base font-medium text-ink md:text-sm">{r.type === 'remboursement_retour' ? "Retour d'article" : nomMode(r.mode_paiement)}</span>
                        <span className="block text-sm text-ink-muted">{dateHeure(r.date)}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-base font-semibold text-ink md:text-sm">{formatCfa(r.montant)}</span>
                        {r.dette_apres != null && <span className="block text-sm text-ink-muted">Reste {formatCfa(r.dette_apres)}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {suiteReglements.suite}
            </>
          ))}
      </div>
    </div>
  );
};
