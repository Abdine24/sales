import React, { useState } from 'react';
import { ExternalLink, KeyRound, Mail, MessageCircle, Phone } from 'lucide-react';
import { ownerPut } from '../../services/ownerApi';
import { ApiError } from '../../services/api';
import { useDernier } from '../../hooks/useDernier';
import { Avatar } from '../../components/layout/Compte';
import { Button } from '../../components/ui/Button';
import { useDialog } from '../../components/ui/DialogProvider';
import { EtatVide } from '../../components/ui/EtatVide';
import { Exporter, Filtres, Ligne, Liste, Recherche, useSuite } from '../../components/ui/Liste';
import { PageHeader } from '../../components/ui/PageHeader';
import { SousPage } from '../../components/ui/SousPage';
import { telechargerCsv } from '../../utils/csv';
import { formatCfa } from '../../utils/currency';
import { dateLongue } from '../../utils/dates';
import { evaluateLicenceStatus } from '../../utils/license';
import { ETATS_BOUTIQUE, EtatBoutique, Infos, TitreGroupe, abonnement, dansFiltre, lienWhatsApp, type FiltreBoutiques } from './commun';
import { adresse, type Boutique } from './types';

const FILTRES: { valeur: FiltreBoutiques; nom: string }[] = [
  { valeur: 'toutes', nom: 'Toutes' },
  { valeur: 'actives', nom: 'Actives' },
  { valeur: 'bientot', nom: 'À renouveler' },
  { valeur: 'fini', nom: 'Sans abonnement' },
  { valeur: 'suspendues', nom: 'Suspendues' },
];

interface BoutiquesProps {
  boutiques: Boutique[];
  filtre: FiltreBoutiques;
  onFiltre: (filtre: FiltreBoutiques) => void;
  onBoutique: (id: string) => void;
}

export const Boutiques: React.FC<BoutiquesProps> = ({ boutiques, filtre, onFiltre, onBoutique }) => {
  const [recherche, setRecherche] = useState('');
  const q = recherche.trim().toLowerCase();
  const visibles = boutiques.filter(
    (b) => dansFiltre(b, filtre) && (!q || [b.nom, b.slug, b.telephone, b.admin_principal?.nom, b.admin_principal?.email].some((x) => x?.toLowerCase().includes(q)))
  );
  const { affiches, suite } = useSuite(visibles, `${filtre}|${q}`);

  const exporter = () =>
    telechargerCsv(
      'Boutiques iVente',
      ['Boutique', 'Adresse', 'État', 'Administrateur', 'Identifiant', 'E-mail', 'Téléphone', 'Clé', 'Durée (jours)', 'Jours restants', 'Créée le'],
      visibles.map((b) => [
        b.nom, adresse(b.slug), ETATS_BOUTIQUE[b.status].nom, b.admin_principal?.nom, b.admin_principal?.username, b.admin_principal?.email, b.telephone,
        b.licence?.cle, b.licence?.duree_jours, evaluateLicenceStatus(b.licence).daysRemaining, new Date(b.created_at).toLocaleDateString('fr-FR'),
      ])
    );

  return (
    <>
      <PageHeader titre="Boutiques" />
      {boutiques.length === 0 ? (
        <EtatVide titre="Aucune boutique">Les boutiques créées sur le site apparaîtront ici.</EtatVide>
      ) : (
        <>
          <div className="space-y-3">
            <Recherche valeur={recherche} onChange={setRecherche} label="Chercher une boutique" className="md:max-w-sm" />
            <Filtres
              label="Filtrer les boutiques"
              valeur={filtre}
              onChange={onFiltre}
              options={FILTRES.map((f) => ({ valeur: f.valeur, libelle: `${f.nom} (${boutiques.filter((b) => dansFiltre(b, f.valeur)).length})` }))}
            />
          </div>
          {visibles.length === 0 ? (
            <EtatVide titre="Aucune boutique ici">Change la recherche ou le filtre.</EtatVide>
          ) : (
            <Liste>
              {affiches.map((b) => {
                const a = abonnement(b);
                return (
                  <Ligne
                    key={b.id}
                    avant={<Avatar nom={b.nom} className="h-10 w-10 text-sm" />}
                    titre={b.nom}
                    detail={b.status !== 'active' || a.etat === 'ok' ? a.texte : <span className={a.etat === 'fini' ? 'text-danger' : 'text-warning'}>{a.texte}</span>}
                    valeur={b.status !== 'active' ? <EtatBoutique boutique={b} /> : undefined}
                    onClick={() => onBoutique(b.id)}
                  />
                );
              })}
            </Liste>
          )}
          {suite}
          {visibles.length > 0 && <Exporter onClick={exporter}>Exporter vers Excel</Exporter>}
        </>
      )}
    </>
  );
};

const Action: React.FC<{ icone: React.ComponentType<{ className?: string }>; nom: string; lien: string | null; externe?: boolean }> = ({ icone: Icone, nom, lien, externe }) => {
  const classe = 'flex min-h-[4.25rem] flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium';
  const contenu = <><Icone className="h-6 w-6 stroke-[1.75]" />{nom}</>;
  if (!lien) return <span aria-disabled="true" className={`${classe} text-ink-muted opacity-45`}>{contenu}</span>;
  return (
    <a href={lien} {...(externe ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={`${classe} text-accent-ink transition-colors duration-150 hover:bg-surface-muted active:bg-accent-soft`}>
      {contenu}
    </a>
  );
};

interface FicheBoutiqueProps {
  boutique: Boutique | null;
  onClose: () => void;
  onChange: (boutique: Boutique) => void;
  onCle: (boutique: Boutique) => void;
}

export const FicheBoutique: React.FC<FicheBoutiqueProps> = ({ boutique, onClose, onChange, onCle }) => {
  const { confirm, alert, toast } = useDialog();
  const [envoi, setEnvoi] = useState(false);
  const b = useDernier(boutique);

  const basculer = async () => {
    if (!b) return;
    const status = b.status === 'active' ? 'suspended' : 'active';
    if (status === 'suspended' && !(await confirm({
      title: `Suspendre ${b.nom} ?`,
      message: "Toute l'équipe, administrateur compris, perd l'accès immédiatement. Les données sont gardées et tu peux réactiver la boutique à tout moment.",
      confirmLabel: 'Suspendre',
      danger: true,
    }))) return;
    setEnvoi(true);
    try {
      await ownerPut(`/plateforme/boutiques/${b.id}/statut`, { status });
      onChange({ ...b, status });
      toast(status === 'active' ? `${b.nom} est réactivée.` : `${b.nom} est suspendue.`);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "La boutique n'a pas pu être modifiée.");
    } finally {
      setEnvoi(false);
    }
  };

  const nombre = (n: number | null) => (n === null ? 'Inconnu' : n.toLocaleString('fr-FR'));
  const a = b && abonnement(b);
  const email = b?.admin_principal?.email;

  return (
    <SousPage isOpen={boutique !== null} onClose={onClose} title={b?.nom ?? ''} maxWidth="lg">
      {b && a && (
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <Avatar nom={b.nom} className="h-14 w-14 text-lg" />
            <div className="min-w-0">
              <p className="break-all text-base font-medium text-ink">{adresse(b.slug)}</p>
              <p className="mt-1"><EtatBoutique boutique={b} /></p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <Action icone={Phone} nom="Appeler" lien={b.telephone && `tel:${b.telephone.replace(/\s/g, '')}`} />
            <Action icone={MessageCircle} nom="WhatsApp" lien={b.telephone && lienWhatsApp(b.telephone)} externe />
            <Action icone={Mail} nom="E-mail" lien={email ? `mailto:${email}` : null} />
            <Action icone={ExternalLink} nom="Ouvrir" lien={`https://${adresse(b.slug)}`} externe />
          </div>

          <section className="space-y-2">
            <TitreGroupe>Abonnement</TitreGroupe>
            <Infos
              infos={[
                ['Situation', <span className={{ ok: '', bientot: 'text-warning', fini: 'text-danger' }[a.etat]}>{a.texte}</span>],
                ['Clé utilisée', b.licence?.cle ?? 'Aucune'],
              ]}
            />
            <Button size="lg" className="mt-1 w-full" icon={<KeyRound className="h-5 w-5" />} onClick={() => onCle(b)}>Créer une clé pour cette boutique</Button>
          </section>

          <section className="space-y-2">
            <TitreGroupe>Administrateur</TitreGroupe>
            <Infos
              infos={[
                ['Nom', b.admin_principal?.nom ?? 'Inconnu'],
                ['Identifiant', b.admin_principal?.username ?? 'Inconnu'],
                ['E-mail', email ?? 'Non renseigné'],
                ['Téléphone', b.telephone ?? 'Non renseigné'],
              ]}
            />
          </section>

          <section className="space-y-2">
            <TitreGroupe>Activité</TitreGroupe>
            <Infos
              infos={[
                ['Total vendu', b.chiffre_affaires === null ? 'Inconnu' : formatCfa(b.chiffre_affaires)],
                ['Produits', nombre(b.produits_count)],
                ['Équipe', nombre(b.personnel_count)],
                ['Magasins', nombre(b.zones_actives)],
                ['Créée le', dateLongue(b.created_at)],
              ]}
            />
          </section>

          {(b.status === 'active' || b.status === 'suspended') && (
            <Button size="lg" variant={b.status === 'active' ? 'secondary' : 'primary'} className={`w-full ${b.status === 'active' ? '!text-danger' : ''}`} loading={envoi} onClick={basculer}>
              {b.status === 'active' ? 'Suspendre la boutique' : 'Réactiver la boutique'}
            </Button>
          )}
        </div>
      )}
    </SousPage>
  );
};
