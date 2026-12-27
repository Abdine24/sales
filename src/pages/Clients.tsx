import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import type { AppSettings, Client, LigneVente, Reglement, Retour, Vente } from '../db/db';
import { apiGet, ApiError } from '../services/api';
import { lireReglages } from '../services/reglages';
import { useDernier } from '../hooks/useDernier';
import { Button } from '../components/ui/Button';
import { DateRangePicker } from '../components/ui/DateRangePicker';
import { useDialog } from '../components/ui/DialogProvider';
import { EtatVide } from '../components/ui/EtatVide';
import { Exporter, Filtres, Ligne, Liste, Onglets, Recherche, useSuite } from '../components/ui/Liste';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';
import { telechargerCsv } from '../utils/csv';
import { formatCfa } from '../utils/currency';
import { PERIODES, dateHeure, versYMD } from '../utils/dates';
import { nomMode } from '../utils/paiements';
import { sansAccents } from '../utils/produits';
import { FicheClient } from './clients/FicheClient';
import { FormulaireClient } from './clients/FormulaireClient';
import { FeuilleReglement, FicheReglement } from './clients/reglements';
import { FicheVente } from './ventes/FicheVente';

type Fenetre =
  | { type: 'fiche' | 'formulaire' | 'encaisser'; clientId: number | null }
  | { type: 'vente'; clientId: number | null; venteId: string }
  | { type: 'reglement'; clientId: number | null; reglementId: number };

export const Clients: React.FC<{ activeZoneId: number | null }> = ({ activeZoneId }) => {
  const { alert, toast } = useDialog();
  const [clients, setClients] = useState<Client[]>([]);
  const [ventes, setVentes] = useState<Vente[]>([]);
  const [lignes, setLignes] = useState<LigneVente[]>([]);
  const [retours, setRetours] = useState<Retour[]>([]);
  const [reglements, setReglements] = useState<Reglement[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const [vue, setVue] = useState<'clients' | 'reglements'>('clients');
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<'tous' | 'dettes'>('tous');
  const [periode, setPeriode] = useState(() => PERIODES.find((p) => p.id === '30j')!.calcul());
  const [fenetre, setFenetre] = useState<Fenetre | null>(null);
  const affichee = useDernier(fenetre);

  const reload = useCallback(async () => {
    try {
      const [c, v, l, t, r, s] = await Promise.all([
        apiGet<Client[]>('/clients'),
        apiGet<Vente[]>('/ventes'),
        apiGet<LigneVente[]>('/ventes/lignes/all'),
        apiGet<Retour[]>('/retours'),
        apiGet<Reglement[]>('/reglements'),
        lireReglages(),
      ]);
      setClients([...c].sort((x, y) => x.nom.localeCompare(y.nom, 'fr')));
      setVentes(v);
      setLignes(l);
      setRetours(t);
      setReglements(r);
      setSettings(s);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : 'Impossible de charger les clients.');
    } finally {
      setLoading(false);
    }
  }, [alert]);

  useEffect(() => {
    reload();
  }, [reload]);

  const q = sansAccents(recherche);
  const chiffres = recherche.replace(/\D/g, '');
  const endettes = clients.filter((c) => c.total_dette > 0);
  const visibles = useMemo(() => {
    const liste = clients.filter(
      (c) =>
        (filtre === 'tous' || c.total_dette > 0) &&
        (!q || sansAccents(c.nom).includes(q) || (chiffres.length > 1 && (c.telephone || '').replace(/\D/g, '').includes(chiffres)))
    );
    return filtre === 'dettes' ? liste.sort((a, b) => b.total_dette - a.total_dette) : liste;
  }, [clients, filtre, q, chiffres]);
  const reglementsVisibles = useMemo(
    () =>
      reglements.filter((r) => {
        const jour = versYMD(new Date(r.date));
        return jour >= periode.debut && jour <= periode.fin && (!q || sansAccents(`${r.client_nom} ${r.vendeur_nom ?? ''} ${r.note ?? ''}`).includes(q));
      }),
    [reglements, periode, q]
  );
  const suiteClients = useSuite(visibles, `${recherche}|${filtre}`);
  const suiteReglements = useSuite(reglementsVisibles, `${recherche}|${periode.debut}|${periode.fin}`);

  if (loading) return <PageSkeleton variant="list" />;

  const client = clients.find((c) => c.id === affichee?.clientId) ?? null;
  const fermer = () => setFenetre(null);
  const nouveau = () => setFenetre({ type: 'formulaire', clientId: null });
  const totalDettes = endettes.reduce((s, c) => s + c.total_dette, 0);
  const recus = reglementsVisibles.filter((r) => r.type !== 'remboursement_retour').reduce((s, r) => s + r.montant, 0);

  return (
    <>
      <PageHeader titre="Clients" action={{ label: 'Nouveau client', icon: UserPlus, onClick: nouveau }} />
      <Onglets
        label="Clients"
        valeur={vue}
        onChange={(v) => {
          setVue(v);
          setRecherche('');
        }}
        options={[{ valeur: 'clients', libelle: 'Clients' }, { valeur: 'reglements', libelle: 'Règlements' }]}
      />

      {vue === 'clients' &&
        (clients.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface">
            <EtatVide titre="Aucun client" action={<Button onClick={nouveau}>Ajouter un client</Button>}>
              Enregistre les clients à qui tu fais crédit : tu sauras toujours qui te doit combien.
            </EtatVide>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <Recherche valeur={recherche} onChange={setRecherche} label="Nom ou téléphone" className="md:max-w-sm" />
              {endettes.length > 0 && (
                <Filtres label="Clients affichés" valeur={filtre} onChange={setFiltre} options={[{ valeur: 'tous', libelle: 'Tous' }, { valeur: 'dettes', libelle: `Me doivent (${endettes.length})` }]} />
              )}
            </div>
            <p className="text-sm text-ink-muted">
              {visibles.length} {visibles.length > 1 ? 'clients' : 'client'}
              {totalDettes > 0 && !q && <>, <span className="font-semibold text-ink">{formatCfa(totalDettes)}</span> à recevoir</>}
            </p>
            {visibles.length === 0 ? (
              <EtatVide titre="Aucun résultat" />
            ) : (
              <Liste>
                {suiteClients.affiches.map((c) => (
                  <Ligne
                    key={c.id}
                    titre={c.nom}
                    detail={c.telephone}
                    valeur={c.total_dette > 0 && <span className="text-warning">{formatCfa(c.total_dette)}</span>}
                    sousValeur={c.total_dette > 0 && 'à payer'}
                    onClick={() => setFenetre({ type: 'fiche', clientId: c.id! })}
                  />
                ))}
              </Liste>
            )}
            {suiteClients.suite}
            <Exporter
              onClick={() => telechargerCsv('Clients', ['Nom', 'Téléphone', 'E-mail', 'Dette'], visibles.map((c) => [c.nom, c.telephone, c.email, c.total_dette]))}
            >
              Exporter les clients vers Excel
            </Exporter>
          </>
        ))}

      {vue === 'reglements' && (
        <>
          <div className="flex flex-col gap-3 md:flex-row">
            <Recherche valeur={recherche} onChange={setRecherche} label="Chercher un client" className="md:w-80" />
            <DateRangePicker startDate={periode.debut} endDate={periode.fin} onChange={(debut, fin) => setPeriode({ debut, fin })} />
          </div>
          {reglementsVisibles.length === 0 ? (
            <EtatVide titre="Aucun règlement sur cette période">Quand un client rembourse sa dette, ouvre sa fiche puis touche « Encaisser un règlement ».</EtatVide>
          ) : (
            <>
              <p className="text-sm text-ink-muted">
                {reglementsVisibles.length} {reglementsVisibles.length > 1 ? 'règlements' : 'règlement'}, <span className="font-semibold text-ink">{formatCfa(recus)}</span> reçus
              </p>
              <Liste>
                {suiteReglements.affiches.map((r) => (
                  <Ligne
                    key={r.id}
                    titre={r.client_nom}
                    detail={[dateHeure(r.date), r.type === 'remboursement_retour' ? "Retour d'article" : nomMode(r.mode_paiement), r.vendeur_nom].filter(Boolean).join(' · ')}
                    valeur={formatCfa(r.montant)}
                    sousValeur={r.dette_apres != null && (r.dette_apres > 0 ? `Reste ${formatCfa(r.dette_apres)}` : 'Soldé')}
                    onClick={() => setFenetre({ type: 'reglement', clientId: r.client_id, reglementId: r.id! })}
                  />
                ))}
              </Liste>
              {suiteReglements.suite}
              <Exporter
                onClick={() =>
                  telechargerCsv(
                    'Règlements',
                    ['Date', 'Client', 'Type', 'Montant', 'Mode', 'Enregistré par', 'Reste dû', 'Note'],
                    reglementsVisibles.map((r) => [
                      new Date(r.date).toLocaleString('fr-FR'),
                      r.client_nom,
                      r.type === 'remboursement_retour' ? "Retour d'article" : 'Règlement',
                      r.montant,
                      nomMode(r.mode_paiement),
                      r.vendeur_nom,
                      r.dette_apres,
                      r.note,
                    ])
                  )
                }
              >
                Exporter les règlements vers Excel
              </Exporter>
            </>
          )}
        </>
      )}

      <FicheClient
        isOpen={fenetre?.type === 'fiche'}
        client={client}
        ventes={ventes}
        lignes={lignes}
        reglements={reglements}
        onClose={fermer}
        onEncaisser={() => setFenetre({ type: 'encaisser', clientId: client!.id! })}
        onModifier={() => setFenetre({ type: 'formulaire', clientId: client!.id! })}
        onVente={(venteId) => setFenetre({ type: 'vente', clientId: client!.id!, venteId })}
        onReglement={(reglementId) => setFenetre({ type: 'reglement', clientId: client!.id!, reglementId })}
      />
      <FormulaireClient
        isOpen={fenetre?.type === 'formulaire'}
        client={client}
        onClose={fermer}
        onEnregistre={async (message) => {
          fermer();
          toast(message);
          await reload();
        }}
      />
      <FeuilleReglement
        isOpen={fenetre?.type === 'encaisser'}
        client={client}
        activeZoneId={activeZoneId}
        onClose={fermer}
        onEnregistre={async (r) => {
          await reload();
          toast('Règlement enregistré.');
          setFenetre({ type: 'reglement', clientId: r.client_id, reglementId: r.id! });
        }}
      />
      <FicheReglement
        isOpen={fenetre?.type === 'reglement'}
        reglement={(affichee?.type === 'reglement' && reglements.find((r) => r.id === affichee.reglementId)) || null}
        client={client ?? undefined}
        settings={settings}
        onClose={fermer}
      />
      <FicheVente
        vente={(fenetre?.type === 'vente' && ventes.find((v) => v.id === fenetre.venteId)) || null}
        lignes={lignes}
        retours={retours}
        client={client ?? undefined}
        settings={settings}
        onClose={fermer}
      />
    </>
  );
};
