import React from 'react';
import { KeyRound, Megaphone } from 'lucide-react';
import { Avatar } from '../../components/layout/Compte';
import { Button } from '../../components/ui/Button';
import { EtatVide } from '../../components/ui/EtatVide';
import { Ligne, Liste } from '../../components/ui/Liste';
import { PageHeader } from '../../components/ui/PageHeader';
import { dateLongue } from '../../utils/dates';
import { TitreGroupe, abonnement, dansFiltre, type FiltreBoutiques } from './commun';
import { adresse, type Boutique } from './types';

interface AccueilProps {
  boutiques: Boutique[];
  onFiltre: (filtre: FiltreBoutiques) => void;
  onBoutique: (id: string) => void;
  onCle: () => void;
  onAnnonce: () => void;
}

const A_SUIVRE_MAX = 6;

/** Ce qui demande une action aujourd'hui, puis les derniers inscrits. */
export const Accueil: React.FC<AccueilProps> = ({ boutiques, onFiltre, onBoutique, onCle, onAnnonce }) => {
  const compte = (filtre: FiltreBoutiques) => boutiques.filter((b) => dansFiltre(b, filtre)).length;
  const chiffres: { filtre: FiltreBoutiques; nom: string; couleur?: string }[] = [
    { filtre: 'actives', nom: 'Actives' },
    { filtre: 'bientot', nom: 'À renouveler', couleur: 'text-warning' },
    { filtre: 'fini', nom: 'Sans abonnement', couleur: 'text-danger' },
    { filtre: 'suspendues', nom: 'Suspendues' },
  ];
  const aSuivre = boutiques
    .filter((b) => dansFiltre(b, 'bientot') || dansFiltre(b, 'fini'))
    .map((boutique) => ({ boutique, ...abonnement(boutique) }))
    // Ceux qui vont expirer d'abord, le plus proche en tête ; puis les expirés, du plus récent au plus ancien.
    .sort((a, b) => Number(a.etat === 'fini') - Number(b.etat === 'fini') || (a.etat === 'fini' ? b.restants - a.restants : a.restants - b.restants));
  const recentes = [...boutiques].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3);

  if (boutiques.length === 0) {
    return (
      <>
        <PageHeader titre="Accueil" />
        <EtatVide titre="Aucune boutique">Les boutiques créées sur le site apparaîtront ici.</EtatVide>
      </>
    );
  }
  return (
    <>
      <PageHeader titre="Accueil" />
      <div className="-mx-4 grid grid-cols-2 gap-px border-y border-line bg-line md:mx-0 md:grid-cols-4 md:overflow-hidden md:rounded-xl md:border">
        {chiffres.map(({ filtre, nom, couleur }) => {
          const n = compte(filtre);
          return (
            <button key={filtre} type="button" onClick={() => onFiltre(filtre)} className="bg-surface p-4 text-left transition-colors duration-150 hover:bg-surface-muted active:bg-surface-muted">
              <span className={`block text-3xl font-semibold leading-tight ${n > 0 && couleur ? couleur : 'text-ink'}`}>{n}</span>
              <span className="mt-0.5 block text-sm text-ink-muted">{nom}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3 md:flex">
        <Button size="lg" className="!px-3" icon={<KeyRound className="h-5 w-5" />} onClick={onCle}>Créer une clé</Button>
        <Button size="lg" className="!px-3" variant="secondary" icon={<Megaphone className="h-5 w-5" />} onClick={onAnnonce}>Annonce</Button>
      </div>

      <section className="space-y-2">
        <TitreGroupe>Abonnements à suivre</TitreGroupe>
        {aSuivre.length === 0 ? (
          <Liste><Ligne titre="Tout est à jour" detail="Aucun abonnement ne se termine dans les 15 prochains jours." /></Liste>
        ) : (
          <Liste>
            {aSuivre.slice(0, A_SUIVRE_MAX).map(({ boutique: b, etat, texte }) => (
              <Ligne
                key={b.id}
                avant={<Avatar nom={b.nom} className="h-10 w-10 text-sm" />}
                titre={b.nom}
                detail={<span className={etat === 'fini' ? 'text-danger' : 'text-warning'}>{texte}</span>}
                onClick={() => onBoutique(b.id)}
              />
            ))}
          </Liste>
        )}
        {aSuivre.length > A_SUIVRE_MAX && (
          <button type="button" onClick={() => onFiltre('actives')} className="min-h-11 text-sm font-semibold text-accent-ink active:opacity-60">
            Voir toutes les boutiques actives
          </button>
        )}
      </section>

      <section className="space-y-2">
        <TitreGroupe>Dernières inscrites</TitreGroupe>
        <Liste>
          {recentes.map((b) => (
            <Ligne key={b.id} avant={<Avatar nom={b.nom} className="h-10 w-10 text-sm" />} titre={b.nom} detail={`${adresse(b.slug)}, le ${dateLongue(b.created_at)}`} onClick={() => onBoutique(b.id)} />
          ))}
        </Liste>
      </section>
    </>
  );
};
