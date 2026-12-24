import React, { useEffect, useMemo, useState } from 'react';
import type { AchatStock, Client, LigneVente, Produit, Retour, Vente, Zone } from '../db/db';
import { apiGet, ApiError } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import type { NavPage } from '../components/layout/Sidebar';
import { Button } from '../components/ui/Button';
import { DateRangePicker } from '../components/ui/DateRangePicker';
import { EtatVide } from '../components/ui/EtatVide';
import { Ligne, Liste } from '../components/ui/Liste';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';
import { formatCfa } from '../utils/currency';
import { PERIODES } from '../utils/dates';
import { etatStock } from '../utils/produits';
import { calculer, colonnes, joursEntre, periodePrecedente, type Donnees, type Rang } from '../utils/statistiques';
import { Classement } from './tableau/Classement';
import { DetailVendeur } from './tableau/DetailVendeur';
import { GraphiqueVentes } from './tableau/GraphiqueVentes';

interface DashboardProps {
  onNavigate: (page: NavPage) => void;
  activeZoneId: number | null;
}

type Tout = Donnees & { produits: Produit[]; clients: Client[] };

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate, activeZoneId }) => {
  const { personnel } = useAuth();
  const admin = personnel?.role === 'admin';
  const [tout, setTout] = useState<Tout | null>(null);
  const [erreur, setErreur] = useState('');
  const [essai, setEssai] = useState(0);
  const [periode, setPeriode] = useState(() => PERIODES.find((p) => p.id === '7j')!.calcul());
  const [vendeur, setVendeur] = useState<Rang | null>(null);

  useEffect(() => {
    let annule = false;
    setErreur('');
    Promise.all([
      apiGet<Vente[]>('/ventes'),
      apiGet<LigneVente[]>('/ventes/lignes/all'),
      apiGet<Retour[]>('/retours'),
      apiGet<AchatStock[]>('/achats-stock'),
      apiGet<Zone[]>('/zones'),
      apiGet<Produit[]>('/produits'),
      apiGet<Client[]>('/clients'),
    ])
      .then(([ventes, lignes, retours, achats, zones, produits, clients]) => {
        if (!annule) setTout({ ventes, lignes, retours, achats, zones, produits, clients });
      })
      .catch((err) => {
        if (!annule) setErreur(err instanceof ApiError ? err.message : 'Impossible de charger le tableau de bord.');
      });
    return () => {
      annule = true;
    };
  }, [essai]);

  // Un gérant suit ses propres ventes ; l'administrateur, celles de toute la boutique.
  const donnees = useMemo<Donnees | null>(
    () =>
      tout && {
        ...tout,
        ventes: tout.ventes.filter((v) => (activeZoneId === null || v.zone_id === activeZoneId) && (admin || v.vendeur_id === personnel?.id)),
      },
    [tout, activeZoneId, admin, personnel?.id]
  );
  const chiffres = useMemo(() => donnees && calculer(donnees, periode), [donnees, periode]);
  const avant = useMemo(() => donnees && calculer(donnees, periodePrecedente(periode)).total, [donnees, periode]);
  const cols = useMemo(() => (chiffres ? colonnes(chiffres.ventes, periode) : []), [chiffres, periode]);

  if (erreur) {
    return (
      <EtatVide titre="Tableau de bord indisponible" action={<Button onClick={() => setEssai((n) => n + 1)}>Réessayer</Button>}>{erreur}</EtatVide>
    );
  }
  if (!tout || !donnees || !chiffres) return <PageSkeleton variant="dashboard" />;

  if (donnees.ventes.length === 0) {
    return (
      <>
        <PageHeader titre="Tableau de bord" />
        <div className="rounded-xl border border-line bg-surface">
          <EtatVide titre={admin ? "Aucune vente pour l'instant" : "Tu n'as pas encore vendu"} action={<Button onClick={() => onNavigate('pos')}>Ouvrir la caisse</Button>}>
            Tes ventes, tes bénéfices et tes meilleurs produits s'afficheront ici dès la première vente.
          </EtatVide>
        </div>
      </>
    );
  }

  const jours = joursEntre(periode);
  const variation = avant ? Math.round(((chiffres.total - avant) / avant) * 100) : null;
  const comparaison = jours === 1 ? 'la veille' : `les ${jours} jours d'avant`;

  const visibles = tout.produits.filter((p) => activeZoneId === null || !p.zone_id || p.zone_id === activeZoneId);
  const epuises = visibles.filter((p) => etatStock(p) === 'epuise');
  const bas = visibles.filter((p) => etatStock(p) === 'bas');
  const endettes = tout.clients.filter((c) => c.total_dette > 0);
  const noms = (liste: { nom: string }[]) => `${liste.slice(0, 3).map((x) => x.nom).join(', ')}${liste.length > 3 ? '…' : ''}`;

  const tuiles: [string, string, string?][] = [
    chiffres.coutConnu
      ? ['Bénéfice', formatCfa(chiffres.benefice), chiffres.sansCout > 0 ? "Certains prix d'achat manquent" : undefined]
      : ['Bénéfice', 'Inconnu', "Renseigne tes prix d'achat dans Stock"],
    ['Nombre de ventes', chiffres.nombre.toLocaleString('fr-FR')],
    ['Vente moyenne', formatCfa(chiffres.moyenne)],
    ['Retours', formatCfa(chiffres.rendu), chiffres.rendu > 0 ? 'Déjà déduits des ventes' : undefined],
  ];

  return (
    <>
      <PageHeader titre="Tableau de bord" />
      <DateRangePicker className="md:w-64" startDate={periode.debut} endDate={periode.fin} onChange={(debut, fin) => setPeriode({ debut, fin })} />

      <section className="-mx-4 border-y border-line bg-surface md:mx-0 md:rounded-xl md:border">
        <div className="p-4 md:p-5">
          <h2 className="text-sm font-medium text-ink-muted">{admin ? 'Ventes' : 'Tes ventes'}</h2>
          <p className="mt-0.5 break-words text-4xl font-semibold text-ink md:text-5xl">{formatCfa(chiffres.total)}</p>
          {variation !== null && variation <= 999 && (
            <p className="mt-1 text-sm text-ink-muted">
              <span className={`font-semibold ${variation > 0 ? 'text-success' : variation < 0 ? 'text-danger' : 'text-ink'}`}>
                {variation > 0 ? '+' : variation < 0 ? '−' : ''}{Math.abs(variation)} %
              </span>{' '}
              par rapport à {comparaison}
            </p>
          )}
          {chiffres.nombre > 0 ? (
            <div className="mt-5"><GraphiqueVentes key={`${periode.debut}|${periode.fin}`} colonnes={cols} /></div>
          ) : (
            <p className="py-8 text-center text-base text-ink-muted">Aucune vente sur cette période.</p>
          )}
        </div>
        {chiffres.nombre > 0 && (
          <dl className="grid grid-cols-2 border-t border-line md:grid-cols-4">
            {tuiles.map(([libelle, valeur, note], i) => (
              <div key={libelle} className={`p-4 md:px-5 ${i % 2 ? 'border-l border-line' : ''} ${i > 1 ? 'border-t border-line md:border-t-0' : ''} ${i === 2 ? 'md:border-l' : ''}`}>
                <dt className="text-sm text-ink-muted">{libelle}</dt>
                <dd className="mt-0.5 break-words text-xl font-semibold text-ink">{valeur}</dd>
                {note && <dd className="mt-0.5 text-sm text-ink-muted">{note}</dd>}
              </div>
            ))}
          </dl>
        )}
      </section>

      {(epuises.length > 0 || bas.length > 0 || endettes.length > 0) && (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-ink">À surveiller</h2>
          <Liste>
            {epuises.length > 0 && <Ligne titre={epuises.length > 1 ? 'Produits épuisés' : 'Produit épuisé'} detail={noms(epuises)} valeur={<span className="text-danger">{epuises.length}</span>} onClick={() => onNavigate('stock')} />}
            {bas.length > 0 && <Ligne titre={bas.length > 1 ? 'Produits bientôt épuisés' : 'Produit bientôt épuisé'} detail={noms(bas)} valeur={<span className="text-warning">{bas.length}</span>} onClick={() => onNavigate('stock')} />}
            {endettes.length > 0 && (
              <Ligne titre="Dettes des clients" detail={noms([...endettes].sort((a, b) => b.total_dette - a.total_dette))} valeur={formatCfa(endettes.reduce((s, c) => s + c.total_dette, 0))} onClick={() => onNavigate('clients')} />
            )}
          </Liste>
        </section>
      )}

      {chiffres.nombre > 0 && (
        <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-2">
          {chiffres.produits.length > 0 && <Classement titre="Produits les plus vendus" rangs={chiffres.produits} />}
          {admin && chiffres.vendeurs.length > 0 && <Classement titre="Vendeurs" rangs={chiffres.vendeurs} onOuvrir={setVendeur} />}
          {chiffres.clients.length > 0 && <Classement titre="Meilleurs clients" rangs={chiffres.clients} />}
          {activeZoneId === null && chiffres.magasins.length > 1 && <Classement titre="Magasins" rangs={chiffres.magasins} />}
        </div>
      )}

      <DetailVendeur vendeur={vendeur} ventes={chiffres.ventes} lignes={tout.lignes} onClose={() => setVendeur(null)} />
    </>
  );
};
