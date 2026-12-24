import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { ownerPut } from '../../services/ownerApi';
import { ApiError } from '../../services/api';
import { useDernier } from '../../hooks/useDernier';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { useDialog } from '../../components/ui/DialogProvider';
import { EtatVide } from '../../components/ui/EtatVide';
import { Exporter, Filtres, Ligne, Liste, Recherche, useSuite } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { telechargerCsv } from '../../utils/csv';
import { formatCfa } from '../../utils/currency';
import { dateLongue } from '../../utils/dates';
import { evaluateLicenceStatus } from '../../utils/license';
import { adresse, type Boutique } from './types';

const ETATS = {
  active: { teinte: 'green', nom: 'Active' },
  provisioning: { teinte: 'amber', nom: 'En création' },
  suspended: { teinte: 'gray', nom: 'Suspendue' },
  failed: { teinte: 'red', nom: 'Création échouée' },
} as const;

// Zone de toucher de 44 px sans écarter les lignes de la fiche.
const LIEN = '-my-2.5 inline-flex min-h-11 items-center break-all text-accent-ink underline underline-offset-2';

type Filtre = 'toutes' | 'actives' | 'bientot' | 'suspendues';

const abonnement = (b: Boutique) => {
  const { state, daysRemaining } = evaluateLicenceStatus(b.licence);
  if (state === 'absente') return { nom: 'Abonnement', reste: 'Aucun', texte: 'Sans abonnement', urgent: true };
  if (state === 'expiree') return { nom: 'Abonnement', reste: 'Expiré', texte: 'Abonnement expiré', urgent: true };
  const nom = b.licence?.duree_jours === 7 ? 'Essai' : 'Abonnement';
  const reste = `${daysRemaining} ${daysRemaining > 1 ? 'jours restants' : 'jour restant'}`;
  return { nom, reste, texte: `${nom} : ${reste}`, urgent: daysRemaining <= 15 };
};

export const Boutiques: React.FC<{ boutiques: Boutique[]; onChange: (boutique: Boutique) => void }> = ({ boutiques, onChange }) => {
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<Filtre>('toutes');
  const [ouverte, setOuverte] = useState<string | null>(null);

  const q = recherche.trim().toLowerCase();
  const visibles = boutiques.filter((b) => {
    if (filtre === 'actives' && b.status !== 'active') return false;
    if (filtre === 'suspendues' && b.status !== 'suspended') return false;
    if (filtre === 'bientot' && !(b.status === 'active' && abonnement(b).urgent)) return false;
    return !q || [b.nom, b.slug, b.telephone, b.admin_principal?.nom, b.admin_principal?.email].some((x) => x?.toLowerCase().includes(q));
  });
  const { affiches, suite } = useSuite(visibles, `${filtre}|${q}`);

  const exporter = () =>
    telechargerCsv(
      'Boutiques iVente',
      ['Boutique', 'Adresse', 'État', 'Administrateur', 'Identifiant', 'E-mail', 'Téléphone', 'Clé', 'Durée (jours)', 'Jours restants', 'Créée le'],
      visibles.map((b) => [
        b.nom, adresse(b.slug), ETATS[b.status].nom, b.admin_principal?.nom, b.admin_principal?.username, b.admin_principal?.email, b.telephone,
        b.licence?.cle, b.licence?.duree_jours, evaluateLicenceStatus(b.licence).daysRemaining, new Date(b.created_at).toLocaleDateString('fr-FR'),
      ])
    );

  if (boutiques.length === 0) {
    return <div className="rounded-xl border border-line bg-surface"><EtatVide titre="Aucune boutique">Les boutiques créées sur le site apparaîtront ici.</EtatVide></div>;
  }
  return (
    <>
      <Recherche valeur={recherche} onChange={setRecherche} label="Chercher une boutique" />
      <Filtres
        label="Filtrer les boutiques"
        valeur={filtre}
        onChange={setFiltre}
        options={[
          { valeur: 'toutes', libelle: `Toutes (${boutiques.length})` },
          { valeur: 'actives', libelle: 'Actives' },
          { valeur: 'bientot', libelle: 'À renouveler' },
          { valeur: 'suspendues', libelle: 'Suspendues' },
        ]}
      />
      {visibles.length === 0 ? (
        <EtatVide titre="Aucune boutique trouvée">Change la recherche ou le filtre.</EtatVide>
      ) : (
        <Liste>
          {affiches.map((b) => {
            const a = abonnement(b);
            return (
              <Ligne
                key={b.id}
                titre={b.nom}
                detail={<>{adresse(b.slug)}<br /><span className={a.urgent && b.status === 'active' ? 'text-warning' : ''}>{a.texte}</span></>}
                valeur={b.status !== 'active' ? <Badge variant={ETATS[b.status].teinte}>{ETATS[b.status].nom}</Badge> : undefined}
                onClick={() => setOuverte(b.id)}
              />
            );
          })}
        </Liste>
      )}
      {suite}
      {visibles.length > 0 && <Exporter onClick={exporter}>Exporter vers Excel</Exporter>}
      <FicheBoutique boutique={boutiques.find((b) => b.id === ouverte) ?? null} onClose={() => setOuverte(null)} onChange={onChange} />
    </>
  );
};

const FicheBoutique: React.FC<{ boutique: Boutique | null; onClose: () => void; onChange: (b: Boutique) => void }> = ({ boutique, onClose, onChange }) => {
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
  const infos: [string, React.ReactNode][] = b
    ? [
        ['État', <Badge variant={ETATS[b.status].teinte}>{ETATS[b.status].nom}</Badge>],
        [abonnement(b).nom, abonnement(b).reste],
        ['Clé utilisée', b.licence?.cle ?? 'Aucune'],
        ['Administrateur', b.admin_principal ? `${b.admin_principal.nom} (${b.admin_principal.username})` : 'Inconnu'],
        ['E-mail', b.admin_principal?.email ? <a href={`mailto:${b.admin_principal.email}`} className={LIEN}>{b.admin_principal.email}</a> : 'Non renseigné'],
        ['Téléphone', b.telephone ? <a href={`tel:${b.telephone.replace(/\s/g, '')}`} className={LIEN}>{b.telephone}</a> : 'Non renseigné'],
        ['Total vendu', b.chiffre_affaires === null ? 'Inconnu' : formatCfa(b.chiffre_affaires)],
        ['Équipe', nombre(b.personnel_count)],
        ['Produits', nombre(b.produits_count)],
        ['Magasins', nombre(b.zones_actives)],
        ['Créée le', dateLongue(b.created_at)],
      ]
    : [];

  return (
    <Modal isOpen={boutique !== null} onClose={onClose} title={b?.nom ?? ''} maxWidth="md">
      {b && (
        <div className="space-y-5">
          <a href={`https://${adresse(b.slug)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-base font-medium text-accent-ink md:text-sm">
            <span className="break-all">{adresse(b.slug)}</span> <ExternalLink className="h-4 w-4 shrink-0" />
          </a>
          <dl className="divide-y divide-line border-y border-line text-base md:text-sm">
            {infos.map(([nom, valeur]) => (
              <div key={nom} className="flex justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-ink-muted">{nom}</dt>
                <dd className="min-w-0 break-words text-right text-ink">{valeur}</dd>
              </div>
            ))}
          </dl>
          {(b.status === 'active' || b.status === 'suspended') && (
            <Button size="lg" variant={b.status === 'active' ? 'secondary' : 'primary'} className={`w-full ${b.status === 'active' ? 'text-danger' : ''}`} loading={envoi} onClick={basculer}>
              {b.status === 'active' ? 'Suspendre la boutique' : 'Réactiver la boutique'}
            </Button>
          )}
        </div>
      )}
    </Modal>
  );
};
