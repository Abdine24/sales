import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import { ownerDelete, ownerPost } from '../../services/ownerApi';
import { ApiError } from '../../services/api';
import { useDernier } from '../../hooks/useDernier';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { EtatVide } from '../../components/ui/EtatVide';
import { Filtres, Ligne, Liste, Recherche, useSuite } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { dateLongue } from '../../utils/dates';
import { adresse, type Cle } from './types';

const ETATS = {
  unused: { teinte: 'blue', nom: 'Disponible' },
  active: { teinte: 'green', nom: 'Utilisée' },
  expired: { teinte: 'gray', nom: 'Expirée' },
  revoked: { teinte: 'red', nom: 'Annulée' },
} as const;

const DUREES = [
  ['essai', '7 jours (essai)', 7],
  ['mois', '1 mois', 30],
  ['trimestre', '3 mois', 90],
  ['semestre', '6 mois', 180],
  ['an', '1 an', 365],
] as const;

const duree = (cle: Cle) => DUREES.find(([, , jours]) => jours === cle.duree_jours)?.[1] ?? `${cle.duree_jours} jours`;

type Filtre = 'toutes' | Cle['status'];

interface ClesProps {
  cles: Cle[];
  onChange: (cles: Cle[]) => void;
  creation: boolean;
  onCreation: (ouverte: boolean) => void;
}

export const Cles: React.FC<ClesProps> = ({ cles, onChange, creation, onCreation }) => {
  const { alert, confirm, toast } = useDialog();
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<Filtre>('toutes');
  const [ouverte, setOuverte] = useState<Cle | null>(null);
  const [preset, setPreset] = useState<(typeof DUREES)[number][0]>('mois');
  const [client, setClient] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const affichee = useDernier(ouverte);

  const q = recherche.trim().toLowerCase();
  const visibles = cles.filter(
    (c) => (filtre === 'toutes' || c.status === filtre) && (!q || [c.cle, c.client_cible, c.boutique_nom, c.boutique_slug].some((x) => x?.toLowerCase().includes(q)))
  );
  const { affiches, suite } = useSuite(visibles, `${filtre}|${q}`);

  const copier = async (cle: string) => {
    try {
      await navigator.clipboard.writeText(cle);
      toast('Clé copiée.');
    } catch {
      toast('Copie impossible : sélectionne la clé à la main.', 'error');
    }
  };

  const creer = async (event: React.FormEvent) => {
    event.preventDefault();
    setEnvoi(true);
    try {
      const nouvelle = await ownerPost<Cle>('/plateforme/licences/generer', { preset, client_cible: client.trim() || undefined });
      onChange([nouvelle, ...cles]);
      setClient('');
      onCreation(false);
      setOuverte(nouvelle);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "La clé n'a pas pu être créée.");
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async (cle: Cle) => {
    if (!(await confirm({ title: 'Supprimer cette clé ?', message: `La clé ${cle.cle} ne pourra plus être utilisée.`, confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      await ownerDelete(`/plateforme/licences/${encodeURIComponent(cle.cle)}`);
      onChange(cles.filter((c) => c.cle !== cle.cle));
      setOuverte(null);
      toast('Clé supprimée.');
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "La clé n'a pas pu être supprimée.");
    }
  };

  const infos = (c: Cle): [string, React.ReactNode][] => [
    ['État', <Badge variant={ETATS[c.status].teinte}>{ETATS[c.status].nom}</Badge>],
    ['Durée', duree(c)],
    ['Pour', c.client_cible || 'Non précisé'],
    ['Créée le', dateLongue(c.created_at)],
    ...(c.boutique_nom ? [['Boutique', <>{c.boutique_nom}{c.boutique_slug && <span className="block text-sm text-ink-muted">{adresse(c.boutique_slug)}</span>}</>] as [string, React.ReactNode]] : []),
    ...(c.activated_at ? [['Utilisée le', dateLongue(c.activated_at)] as [string, React.ReactNode]] : []),
  ];

  return (
    <>
      {cles.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EtatVide titre="Aucune clé" action={<Button onClick={() => onCreation(true)}>Créer une clé</Button>}>Une clé prolonge l'abonnement de la boutique qui l'utilise.</EtatVide>
        </div>
      ) : (
        <>
          <Recherche valeur={recherche} onChange={setRecherche} label="Clé, client ou boutique" />
          <Filtres
            label="Filtrer les clés"
            valeur={filtre}
            onChange={setFiltre}
            options={[
              { valeur: 'toutes', libelle: 'Toutes' },
              { valeur: 'unused', libelle: `Disponibles (${cles.filter((c) => c.status === 'unused').length})` },
              { valeur: 'active', libelle: 'Utilisées' },
              { valeur: 'expired', libelle: 'Expirées' },
            ]}
          />
          {visibles.length === 0 ? (
            <EtatVide titre="Aucune clé trouvée">Change la recherche ou le filtre.</EtatVide>
          ) : (
            <Liste>
              {affiches.map((c) => (
                <Ligne
                  key={c.cle}
                  titre={c.cle}
                  detail={[duree(c), c.boutique_nom || c.client_cible].filter(Boolean).join(' · ')}
                  valeur={<Badge variant={ETATS[c.status].teinte}>{ETATS[c.status].nom}</Badge>}
                  onClick={() => setOuverte(c)}
                />
              ))}
            </Liste>
          )}
          {suite}
        </>
      )}

      <Modal isOpen={creation} onClose={() => onCreation(false)} title="Nouvelle clé" maxWidth="sm">
        <form onSubmit={creer} className="space-y-5">
          <Champ label="Durée de l'abonnement">
            {(id) => (
              <select id={id} value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)} className={CHAMP}>
                {DUREES.map(([valeur, libelle]) => <option key={valeur} value={valeur}>{libelle}</option>)}
              </select>
            )}
          </Champ>
          <Champ label="Pour qui" facultatif>
            {(id) => <input id={id} type="text" autoComplete="off" value={client} onChange={(e) => setClient(e.target.value)} placeholder="Client ou boutique" className={CHAMP} />}
          </Champ>
          <Button type="submit" size="lg" className="w-full" loading={envoi}>Créer la clé</Button>
        </form>
      </Modal>

      <Modal isOpen={ouverte !== null} onClose={() => setOuverte(null)} title="Clé d'abonnement" maxWidth="sm">
        {affichee && (
          <div className="space-y-5">
            <p className="select-all break-all rounded-lg bg-surface-muted px-4 py-3 text-center text-lg font-semibold text-ink">{affichee.cle}</p>
            <dl className="divide-y divide-line border-y border-line text-base md:text-sm">
              {infos(affichee).map(([nom, valeur]) => (
                <div key={nom} className="flex justify-between gap-4 py-2.5">
                  <dt className="shrink-0 text-ink-muted">{nom}</dt>
                  <dd className="min-w-0 break-words text-right text-ink">{valeur}</dd>
                </div>
              ))}
            </dl>
            <div className="space-y-2">
              <Button size="lg" className="w-full" icon={<Copy className="h-5 w-5" />} onClick={() => copier(affichee.cle)}>Copier la clé</Button>
              {affichee.status === 'unused' && <Button size="lg" variant="ghost" className="w-full !text-danger" onClick={() => supprimer(affichee)}>Supprimer</Button>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};
