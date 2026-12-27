import React, { useId, useState } from 'react';
import { Copy, MessageCircle, Plus } from 'lucide-react';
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
import { PageHeader } from '../../components/ui/PageHeader';
import { dateLongue } from '../../utils/dates';
import { DUREES, Infos, dureeCle, lienWhatsApp, type Info, type Preset } from './commun';
import { adresse, type Boutique, type Cle } from './types';

const ETATS = {
  unused: { teinte: 'blue', nom: 'Disponible' },
  active: { teinte: 'green', nom: 'Utilisée' },
  expired: { teinte: 'gray', nom: 'Expirée' },
  revoked: { teinte: 'red', nom: 'Annulée' },
} as const;

type Filtre = 'toutes' | Cle['status'];

interface ClesProps {
  cles: Cle[];
  onCreer: () => void;
  onCle: (cle: Cle) => void;
}

export const Cles: React.FC<ClesProps> = ({ cles, onCreer, onCle }) => {
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<Filtre>('toutes');
  const q = recherche.trim().toLowerCase();
  const visibles = cles.filter(
    (c) => (filtre === 'toutes' || c.status === filtre) && (!q || [c.cle, c.client_cible, c.boutique_nom, c.boutique_slug].some((x) => x?.toLowerCase().includes(q)))
  );
  const { affiches, suite } = useSuite(visibles, `${filtre}|${q}`);

  return (
    <>
      <PageHeader titre="Clés d'abonnement" action={{ label: 'Créer une clé', icon: Plus, onClick: onCreer }} />
      {cles.length === 0 ? (
        <EtatVide titre="Aucune clé" action={<Button onClick={onCreer}>Créer une clé</Button>}>Une clé prolonge l'abonnement de la boutique qui l'utilise.</EtatVide>
      ) : (
        <>
          <div className="space-y-3">
            <Recherche valeur={recherche} onChange={setRecherche} label="Clé, client ou boutique" className="md:max-w-sm" />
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
          </div>
          {visibles.length === 0 ? (
            <EtatVide titre="Aucune clé ici">Change la recherche ou le filtre.</EtatVide>
          ) : (
            <Liste>
              {affiches.map((c) => (
                <Ligne
                  key={c.cle}
                  titre={c.boutique_nom || c.client_cible || 'Sans destinataire'}
                  detail={<>{dureeCle(c)}<span className="block truncate text-xs leading-5">{c.cle}</span></>}
                  valeur={<Badge variant={ETATS[c.status].teinte}>{ETATS[c.status].nom}</Badge>}
                  onClick={() => onCle(c)}
                />
              ))}
            </Liste>
          )}
          {suite}
        </>
      )}
    </>
  );
};

interface NouvelleCleProps {
  /** null : fermée. `boutique` absente : la clé est pour un nouveau client. */
  pour: { boutique?: Boutique } | null;
  boutiques: Boutique[];
  onClose: () => void;
  onCreee: (cle: Cle) => void;
}

export const NouvelleCle: React.FC<NouvelleCleProps> = ({ pour, ...props }) => {
  const affichee = useDernier(pour);
  return (
    <Modal isOpen={pour !== null} onClose={props.onClose} title="Nouvelle clé" maxWidth="sm">
      {affichee && <FormulaireCle boutique={affichee.boutique} {...props} />}
    </Modal>
  );
};

const FormulaireCle: React.FC<Omit<NouvelleCleProps, 'pour'> & { boutique?: Boutique }> = ({ boutique, boutiques, onCreee }) => {
  const [preset, setPreset] = useState<Preset>('mois');
  const [client, setClient] = useState(boutique?.nom ?? '');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const liste = useId();

  const creer = async (event: React.FormEvent) => {
    event.preventDefault();
    setErreur('');
    setEnvoi(true);
    try {
      onCreee(await ownerPost<Cle>('/plateforme/licences/generer', { preset, client_cible: client.trim() || undefined }));
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "La clé n'a pas pu être créée.");
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={creer} className="space-y-5">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Durée</legend>
        <div className="grid grid-cols-2 gap-2">
          {DUREES.map(([valeur, libelle]) => (
            <button
              key={valeur}
              type="button"
              aria-pressed={preset === valeur}
              onClick={() => setPreset(valeur)}
              className={`min-h-12 rounded-lg border px-3 text-base font-medium last:col-span-2 md:min-h-10 md:text-sm ${
                preset === valeur ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line-strong bg-surface text-ink active:bg-surface-muted'
              }`}
            >
              {libelle}
            </button>
          ))}
        </div>
      </fieldset>
      {boutique ? (
        <p className="text-base text-ink md:text-sm">Pour <strong className="font-semibold">{boutique.nom}</strong></p>
      ) : (
        <Champ label="Pour qui" facultatif>
          {(id) => (
            <>
              <input id={id} type="text" list={liste} autoComplete="off" value={client} onChange={(e) => setClient(e.target.value)} placeholder="Client ou boutique" className={CHAMP} />
              <datalist id={liste}>{boutiques.map((b) => <option key={b.id} value={b.nom} />)}</datalist>
            </>
          )}
        </Champ>
      )}
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi}>Créer la clé</Button>
    </form>
  );
};

interface FicheCleProps {
  cle: Cle | null;
  boutiques: Boutique[];
  onClose: () => void;
  onSupprimee: (cle: string) => void;
}

export const FicheCle: React.FC<FicheCleProps> = ({ cle, boutiques, onClose, onSupprimee }) => {
  const { alert, confirm, toast } = useDialog();
  const c = useDernier(cle);
  const boutique = c && boutiques.find((b) => (c.boutique_slug ? b.slug === c.boutique_slug : b.nom === c.client_cible));

  const copier = async (texte: string) => {
    try {
      await navigator.clipboard.writeText(texte);
      toast('Clé copiée.');
    } catch {
      toast('Copie impossible : sélectionne la clé à la main.', 'error');
    }
  };

  const supprimer = async (cible: Cle) => {
    if (!(await confirm({ title: 'Supprimer cette clé ?', message: `La clé ${cible.cle} ne pourra plus être utilisée.`, confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      await ownerDelete(`/plateforme/licences/${encodeURIComponent(cible.cle)}`);
      onSupprimee(cible.cle);
      toast('Clé supprimée.');
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "La clé n'a pas pu être supprimée.");
    }
  };

  const infos = (x: Cle): Info[] => [
    ['État', <Badge variant={ETATS[x.status].teinte}>{ETATS[x.status].nom}</Badge>],
    ['Durée', dureeCle(x)],
    ['Pour', x.client_cible || 'Non précisé'],
    ['Créée le', dateLongue(x.created_at)],
    ...(x.boutique_nom ? [['Boutique', <>{x.boutique_nom}{x.boutique_slug && <span className="block text-sm text-ink-muted">{adresse(x.boutique_slug)}</span>}</>] as Info] : []),
    ...(x.activated_at ? [['Utilisée le', dateLongue(x.activated_at)] as Info] : []),
  ];
  const message = (x: Cle) =>
    `Bonjour, voici votre clé d'abonnement iVente Pro (${dureeCle(x)})${boutique ? ` pour ${boutique.nom}` : ''} :\n\n${x.cle}\n\nDans iVente Pro, ouvrez Paramètres, puis Abonnement, et saisissez cette clé.`;

  return (
    <Modal isOpen={cle !== null} onClose={onClose} title="Clé d'abonnement" maxWidth="sm">
      {c && (
        <div className="space-y-5">
          <p className="select-all break-all rounded-lg bg-surface-muted px-2 py-4 text-center text-base font-semibold text-ink">{c.cle}</p>
          <Infos infos={infos(c)} />
          <div className="space-y-2">
            {c.status === 'unused' && (
              <a
                href={lienWhatsApp(boutique?.telephone, message(c))}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 text-base font-semibold text-white transition-colors duration-150 hover:bg-accent-hover active:bg-accent-hover md:min-h-12"
              >
                <MessageCircle className="h-5 w-5" /> Envoyer par WhatsApp
              </a>
            )}
            <Button size="lg" variant="secondary" className="w-full" icon={<Copy className="h-5 w-5" />} onClick={() => copier(c.cle)}>Copier la clé</Button>
            {c.status === 'unused' && <Button size="lg" variant="ghost" className="w-full !text-danger" onClick={() => supprimer(c)}>Supprimer</Button>}
          </div>
        </div>
      )}
    </Modal>
  );
};
