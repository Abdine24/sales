import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppSettings, Client, LigneVente, Retour, Vente } from '../db/db';
import { apiGet, ApiError } from '../services/api';
import { lireReglages } from '../services/reglages';
import { DateRangePicker } from '../components/ui/DateRangePicker';
import { useDialog } from '../components/ui/DialogProvider';
import { EtatVide } from '../components/ui/EtatVide';
import { Exporter, Filtres, Ligne, Liste, Onglets, Recherche, useSuite } from '../components/ui/Liste';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';
import { telechargerCsv } from '../utils/csv';
import { formatCfa } from '../utils/currency';
import { PERIODES, dateHeure, heure, nomJour, versYMD } from '../utils/dates';
import { nomMode } from '../utils/paiements';
import { sansAccents } from '../utils/produits';
import { formatQuantite } from '../utils/unites';
import { FeuilleRetour, MOTIFS_RETOUR } from './ventes/FeuilleRetour';
import { FicheVente } from './ventes/FicheVente';
import { ParProduit } from './ventes/ParProduit';

type Vue = 'ventes' | 'produits' | 'retours';
type Statut = 'toutes' | 'payees' | 'credit';

const jourDe = (e: { date: string }) => versYMD(new Date(e.date));

export const Ventes: React.FC<{ activeZoneId: number | null }> = ({ activeZoneId }) => {
  const { alert, toast } = useDialog();
  const [ventes, setVentes] = useState<Vente[]>([]);
  const [lignes, setLignes] = useState<LigneVente[]>([]);
  const [retours, setRetours] = useState<Retour[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const [vue, setVue] = useState<Vue>('ventes');
  const [periode, setPeriode] = useState(() => PERIODES.find((p) => p.id === '30j')!.calcul());
  const [recherche, setRecherche] = useState('');
  const [statut, setStatut] = useState<Statut>('toutes');
  const [fenetre, setFenetre] = useState<{ type: 'fiche' | 'retour'; id: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      const [v, l, r, c, s] = await Promise.all([
        apiGet<Vente[]>('/ventes'),
        apiGet<LigneVente[]>('/ventes/lignes/all'),
        apiGet<Retour[]>('/retours'),
        apiGet<Client[]>('/clients'),
        lireReglages(),
      ]);
      setVentes(v);
      setLignes(l);
      setRetours(r);
      setClients(c);
      setSettings(s);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : 'Impossible de charger les ventes.');
    } finally {
      setLoading(false);
    }
  }, [alert]);

  useEffect(() => {
    reload();
  }, [reload]);

  const lignesParVente = useMemo(() => {
    const m = new Map<string, LigneVente[]>();
    lignes.forEach((l) => m.set(l.vente_id, [...(m.get(l.vente_id) ?? []), l]));
    return m;
  }, [lignes]);
  const rembourseParVente = useMemo(() => {
    const m = new Map<string, number>();
    retours.forEach((r) => m.set(r.vente_id, (m.get(r.vente_id) ?? 0) + r.montant_total));
    return m;
  }, [retours]);

  const dansPeriode = useCallback(
    (e: { date: string; zone_id?: number | null }) => jourDe(e) >= periode.debut && jourDe(e) <= periode.fin && (activeZoneId === null || e.zone_id === activeZoneId),
    [periode, activeZoneId]
  );
  const ventesPeriode = useMemo(() => ventes.filter(dansPeriode), [ventes, dansPeriode]);

  const q = sansAccents(recherche);
  const ventesVisibles = useMemo(
    () =>
      ventesPeriode.filter((v) => {
        if (statut !== 'toutes' && (statut === 'credit') !== v.reste_a_payer > 0) return false;
        if (!q) return true;
        const articles = (lignesParVente.get(v.id) ?? []).map((l) => `${l.produit_nom} ${l.variante ?? ''}`).join(' ');
        return sansAccents(`${v.client_nom ?? ''} ${v.vendeur_nom ?? ''} ${articles}`).includes(q) || v.id.startsWith(q);
      }),
    [ventesPeriode, statut, q, lignesParVente]
  );
  const retoursVisibles = useMemo(
    () =>
      retours
        .filter(dansPeriode)
        .filter((r) => !q || sansAccents(`${r.client_nom ?? ''} ${r.vendeur_nom ?? ''} ${(r.lignes ?? []).map((l) => l.produit_nom).join(' ')}`).includes(q)),
    [retours, dansPeriode, q]
  );

  const cle = `${vue}|${recherche}|${statut}|${periode.debut}|${periode.fin}|${activeZoneId}`;
  const suiteVentes = useSuite(ventesVisibles, cle);
  const suiteRetours = useSuite(retoursVisibles, cle);

  // Retours déduits, comme dans le tableau de bord.
  const rendus = ventesVisibles.reduce((s, v) => s + (rembourseParVente.get(v.id) ?? 0), 0);
  const total = ventesVisibles.reduce((s, v) => s + v.total, 0) - rendus;
  const plusieursVendeurs = new Set(ventesPeriode.map((v) => v.vendeur_id ?? v.vendeur_nom)).size > 1;

  const vente = ventes.find((v) => v.id === fenetre?.id) ?? null;
  const client = clients.find((c) => c.id === vente?.client_id);

  if (loading) return <PageSkeleton variant="list" />;

  const choixPeriode = <DateRangePicker startDate={periode.debut} endDate={periode.fin} onChange={(debut, fin) => setPeriode({ debut, fin })} />;
  const barre = (
    <div className="flex flex-col gap-3 md:flex-row">
      <Recherche valeur={recherche} onChange={setRecherche} label="Client, article ou vendeur" className="md:w-80" />
      {choixPeriode}
    </div>
  );

  const exporter = () =>
    telechargerCsv(
      'Ventes',
      ['Date', 'Référence', 'Client', 'Vendeur', 'Articles', 'Remise', 'Total', 'Payé', 'À crédit', 'Retours', 'Paiement'],
      ventesVisibles.map((v) => [
        new Date(v.date).toLocaleString('fr-FR'),
        v.id.slice(0, 8).toUpperCase(),
        v.client_nom,
        v.vendeur_nom,
        (lignesParVente.get(v.id) ?? []).map((l) => `${l.produit_nom}${l.variante ? ` (${l.variante})` : ''} : ${formatQuantite(l.quantite, l.unite)}`).join(', '),
        Number(v.remise) || 0,
        v.total,
        v.montant_paye,
        v.reste_a_payer,
        rembourseParVente.get(v.id) ?? 0,
        nomMode(v.methode_paiement),
      ])
    );

  // Ventes affichées, regroupées par jour.
  const jours: { jour: string; ventes: Vente[] }[] = [];
  suiteVentes.affiches.forEach((v) => {
    const jour = jourDe(v);
    if (jours[jours.length - 1]?.jour !== jour) jours.push({ jour, ventes: [] });
    jours[jours.length - 1].ventes.push(v);
  });

  return (
    <>
      <PageHeader titre="Ventes" />
      <Onglets
        label="Ventes"
        valeur={vue}
        onChange={(v) => {
          setVue(v);
          setRecherche('');
        }}
        options={[{ valeur: 'ventes', libelle: 'Ventes' }, { valeur: 'produits', libelle: 'Par produit' }, { valeur: 'retours', libelle: 'Retours' }]}
      />

      {vue === 'produits' && <ParProduit ventes={ventesPeriode} lignes={lignes} periode={choixPeriode} />}

      {vue === 'ventes' && (
        <>
          <div className="space-y-3">
            {barre}
            {ventesPeriode.some((v) => v.reste_a_payer > 0) && (
              <Filtres
                label="Paiement"
                valeur={statut}
                onChange={setStatut}
                options={[{ valeur: 'toutes', libelle: 'Toutes' }, { valeur: 'payees', libelle: 'Payées' }, { valeur: 'credit', libelle: 'À crédit' }]}
              />
            )}
          </div>
          {ventesVisibles.length === 0 ? (
            <EtatVide titre={ventesPeriode.length === 0 ? 'Aucune vente sur cette période' : 'Aucun résultat'} />
          ) : (
            <>
              <p className="text-sm text-ink-muted">
                {ventesVisibles.length} {ventesVisibles.length > 1 ? 'ventes' : 'vente'}, <span className="font-semibold text-ink">{formatCfa(total)}</span>{rendus > 0 && ', retours déduits'}
              </p>
              {jours.map((j) => (
                <section key={j.jour} className="space-y-2">
                  <h2 className="text-sm font-semibold text-ink">{nomJour(j.jour)}</h2>
                  <Liste>
                    {j.ventes.map((v) => {
                      const articles = lignesParVente.get(v.id) ?? [];
                      const rendu = rembourseParVente.get(v.id) ?? 0;
                      const noms = articles.slice(0, 2).map((l) => l.produit_nom).join(', ');
                      return (
                        <Ligne
                          key={v.id}
                          titre={articles.length > 2 ? `${noms} et ${articles.length - 2} de plus` : noms || 'Vente'}
                          detail={[heure(v.date), v.client_nom, plusieursVendeurs && v.vendeur_nom].filter(Boolean).join(' · ')}
                          valeur={formatCfa(v.total)}
                          sousValeur={
                            rendu > 0 ? (
                              <span className="text-danger">{rendu >= v.total ? 'Rendue' : `− ${formatCfa(rendu)} rendus`}</span>
                            ) : (
                              v.reste_a_payer > 0 && <span className="text-warning">{formatCfa(v.reste_a_payer)} à crédit</span>
                            )
                          }
                          onClick={() => setFenetre({ type: 'fiche', id: v.id })}
                        />
                      );
                    })}
                  </Liste>
                </section>
              ))}
              {suiteVentes.suite}
              <Exporter onClick={exporter}>Exporter ces ventes vers Excel</Exporter>
            </>
          )}
        </>
      )}

      {vue === 'retours' && (
        <>
          {barre}
          {retoursVisibles.length === 0 ? (
            <EtatVide titre="Aucun retour sur cette période">Quand un client rapporte un article, ouvre la vente puis touche « Le client rapporte un article ».</EtatVide>
          ) : (
            <>
              <p className="text-sm text-ink-muted">
                {retoursVisibles.length} {retoursVisibles.length > 1 ? 'retours' : 'retour'}, <span className="font-semibold text-ink">{formatCfa(retoursVisibles.reduce((s, r) => s + r.montant_total, 0))}</span>
              </p>
              <Liste>
                {suiteRetours.affiches.map((r) => (
                  <Ligne
                    key={r.id}
                    titre={(r.lignes ?? []).map((l) => `${l.produit_nom}${l.variante ? ` (${l.variante})` : ''}`).join(', ')}
                    detail={
                      <>
                        {[dateHeure(r.date), MOTIFS_RETOUR[r.motif], r.client_nom, r.vendeur_nom].filter(Boolean).join(' · ')}
                        {r.commentaire && <span className="block">{r.commentaire}</span>}
                      </>
                    }
                    valeur={formatCfa(r.montant_total)}
                    sousValeur={r.lignes?.length === 1 ? formatQuantite(r.lignes[0].quantite, r.lignes[0].unite) : undefined}
                    onClick={ventes.some((v) => v.id === r.vente_id) ? () => setFenetre({ type: 'fiche', id: r.vente_id }) : undefined}
                  />
                ))}
              </Liste>
              {suiteRetours.suite}
            </>
          )}
        </>
      )}

      <FicheVente
        vente={fenetre?.type === 'fiche' ? vente : null}
        lignes={lignes}
        retours={retours}
        client={client}
        settings={settings}
        onClose={() => setFenetre(null)}
        onRetour={() => setFenetre((f) => f && { ...f, type: 'retour' })}
      />
      <FeuilleRetour
        vente={fenetre?.type === 'retour' ? vente : null}
        lignes={lignes}
        retours={retours}
        client={client}
        activeZoneId={activeZoneId}
        onClose={() => setFenetre(null)}
        onEnregistre={async (message) => {
          setFenetre(null);
          toast(message);
          await reload();
        }}
      />
    </>
  );
};
