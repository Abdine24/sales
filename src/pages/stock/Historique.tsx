import React, { useMemo, useState } from 'react';
import type { AchatStock, AjustementStock } from '../../db/db';
import { DateRangePicker } from '../../components/ui/DateRangePicker';
import { EtatVide } from '../../components/ui/EtatVide';
import { Ligne, Liste, Recherche, useSuite } from '../../components/ui/Liste';
import { formatCfa } from '../../utils/currency';
import { PERIODES, dateHeure, versYMD } from '../../utils/dates';
import { sansAccents } from '../../utils/produits';
import { formatQuantite } from '../../utils/unites';
import { MOTIFS_CORRECTION } from './FeuilleCorrection';

const TRENTE_JOURS = PERIODES.find((p) => p.id === '30j')!;

function useFiltre<T extends { date: string }>(elements: T[], texte: (e: T) => string) {
  const [periode, setPeriode] = useState(() => TRENTE_JOURS.calcul());
  const [recherche, setRecherche] = useState('');
  const filtres = useMemo(() => {
    const q = sansAccents(recherche);
    return elements.filter((e) => {
      const jour = versYMD(new Date(e.date));
      return jour >= periode.debut && jour <= periode.fin && (!q || sansAccents(texte(e)).includes(q));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elements, periode, recherche]);
  const barre = (
    <div className="flex flex-col gap-3 md:flex-row">
      <Recherche valeur={recherche} onChange={setRecherche} label="Chercher un produit" className="md:w-80" />
      <DateRangePicker startDate={periode.debut} endDate={periode.fin} onChange={(debut, fin) => setPeriode({ debut, fin })} />
    </div>
  );
  return { filtres, barre, cle: `${recherche}|${periode.debut}|${periode.fin}` };
}

const nomComplet = (e: { produit_nom?: string; variante?: string | null }) => `${e.produit_nom ?? 'Produit supprimé'}${e.variante ? ` (${e.variante})` : ''}`;

export const HistoriqueEntrees: React.FC<{ achats: AchatStock[] }> = ({ achats }) => {
  const { filtres, barre, cle } = useFiltre(achats, (a) => `${nomComplet(a)} ${a.fournisseur_nom ?? ''}`);
  const { affiches, suite } = useSuite(filtres, cle);
  const total = filtres.reduce((s, a) => s + (Number(a.cout_total) || 0), 0);
  return (
    <>
      {barre}
      {filtres.length === 0 ? (
        <EtatVide titre="Aucune entrée de stock">Pour en ajouter une, ouvre un produit puis touche « Ajouter du stock ».</EtatVide>
      ) : (
        <>
          <p className="text-sm text-ink-muted">
            {filtres.length} {filtres.length > 1 ? 'entrées' : 'entrée'}{total > 0 && <>, <span className="font-semibold text-ink">{formatCfa(total)}</span> d'achats</>}
          </p>
          <Liste>
            {affiches.map((a) => (
              <Ligne
                key={a.id}
                titre={nomComplet(a)}
                detail={`${dateHeure(a.date)}${a.fournisseur_nom ? ` · ${a.fournisseur_nom}` : ''}`}
                valeur={`+${formatQuantite(a.quantite, a.unite)}`}
                sousValeur={Number(a.cout_total) > 0 ? formatCfa(a.cout_total) : undefined}
              />
            ))}
          </Liste>
          {suite}
        </>
      )}
    </>
  );
};

export const HistoriqueCorrections: React.FC<{ ajustements: AjustementStock[] }> = ({ ajustements }) => {
  const { filtres, barre, cle } = useFiltre(ajustements, (a) => `${nomComplet(a)} ${a.auteur ?? ''} ${a.commentaire ?? ''}`);
  const { affiches, suite } = useSuite(filtres, cle);
  return (
    <>
      {barre}
      {filtres.length === 0 ? (
        <EtatVide titre="Aucune correction">Les corrections de stock (comptage, casse, perte) apparaissent ici, avec leur auteur.</EtatVide>
      ) : (
        <>
          <Liste>
            {affiches.map((a) => (
              <Ligne
                key={a.id}
                titre={nomComplet(a)}
                detail={
                  <>
                    {MOTIFS_CORRECTION[a.motif] ?? 'Autre'} · {dateHeure(a.date)}{a.auteur ? ` · ${a.auteur}` : ''}
                    {a.commentaire && <span className="block">{a.commentaire}</span>}
                  </>
                }
                valeur={<span className={a.delta < 0 ? 'text-danger' : 'text-success'}>{a.delta > 0 ? '+' : '−'}{formatQuantite(Math.abs(a.delta), a.unite)}</span>}
                sousValeur={`Reste ${formatQuantite(a.nouveau_stock, a.unite)}`}
              />
            ))}
          </Liste>
          {suite}
        </>
      )}
    </>
  );
};
