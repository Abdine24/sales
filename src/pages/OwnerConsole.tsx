import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, Moon, Plus, RefreshCw, Sun } from 'lucide-react';
import { getOwnerToken, ownerGet, ownerLogin, ownerLogout } from '../services/ownerApi';
import { ApiError } from '../services/api';
import { Button } from '../components/ui/Button';
import { CHAMP, Champ } from '../components/ui/Champ';
import { EtatVide } from '../components/ui/EtatVide';
import { Onglets } from '../components/ui/Liste';
import { PageSkeleton } from '../components/ui/Skeleton';
import { appliquerTheme, lireTheme } from '../utils/theme';
import { Annonces } from './proprietaire/Annonces';
import { Boutiques } from './proprietaire/Boutiques';
import { Cles } from './proprietaire/Cles';
import { Reglages } from './proprietaire/Reglages';
import type { Annonce, Boutique, Cle, Contact, Modele } from './proprietaire/types';

interface Donnees {
  boutiques: Boutique[];
  cles: Cle[];
  annonces: Annonce[];
  modeles: Modele[];
  contact: Contact;
}

const Connexion: React.FC<{ onConnecte: () => void }> = ({ onConnecte }) => {
  const [motDePasse, setMotDePasse] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  return (
    <div className="flex min-h-[100dvh] flex-col justify-center bg-surface px-5 py-[calc(2rem+env(safe-area-inset-top))] sm:items-center sm:bg-canvas">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setErreur('');
          setEnvoi(true);
          try {
            await ownerLogin(motDePasse);
            onConnecte();
          } catch (err) {
            setErreur(err instanceof ApiError ? err.message : 'Connexion impossible. Vérifie ta connexion internet.');
            setEnvoi(false);
          }
        }}
        className="w-full space-y-5 sm:max-w-[420px] sm:rounded-2xl sm:border sm:border-line sm:bg-surface sm:p-8"
      >
        <h1 className="text-2xl font-semibold text-ink">Espace propriétaire</h1>
        <Champ label="Mot de passe" erreur={erreur}>
          {(id) => (
            <input id={id} type="password" autoComplete="current-password" autoFocus required value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} className={CHAMP} />
          )}
        </Champ>
        <Button type="submit" size="lg" className="w-full" loading={envoi} disabled={!motDePasse}>{envoi ? 'Connexion…' : 'Se connecter'}</Button>
      </form>
    </div>
  );
};

type Onglet = 'boutiques' | 'cles' | 'annonces' | 'reglages';

/** Espace du propriétaire de la plateforme : boutiques, clés d'abonnement, annonces, réglages. */
export const OwnerConsole: React.FC = () => {
  const [connecte, setConnecte] = useState(() => !!getOwnerToken());
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState('');
  const [onglet, setOnglet] = useState<Onglet>('boutiques');
  const [creation, setCreation] = useState(false);
  const [theme, setTheme] = useState(lireTheme);

  const charger = useCallback(async () => {
    setChargement(true);
    setErreur('');
    try {
      const [boutiques, contact, annonces, modeles, cles] = await Promise.all([
        ownerGet<Boutique[]>('/plateforme/boutiques'),
        ownerGet<Partial<Contact>>('/plateforme/config'),
        ownerGet<Annonce[]>('/plateforme/annonces'),
        ownerGet<Modele[]>('/plateforme/templates'),
        ownerGet<Cle[]>('/plateforme/licences'),
      ]);
      setDonnees({ boutiques, annonces, modeles, cles, contact: { whatsapp_number: contact.whatsapp_number || '', contact_phone: contact.contact_phone || '' } });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setConnecte(false);
      else setErreur(err instanceof ApiError ? err.message : 'Impossible de charger les données.');
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    if (connecte) charger();
  }, [connecte, charger]);

  if (!connecte) return <Connexion onConnecte={() => setConnecte(true)} />;

  const changer = (nouvelles: Partial<Donnees>) => setDonnees((d) => d && { ...d, ...nouvelles });
  const basculerTheme = () => {
    const suivant = theme === 'dark' ? 'light' : 'dark';
    appliquerTheme(suivant, true);
    setTheme(suivant);
  };
  const Icone = theme === 'dark' ? Sun : Moon;
  const outil = 'touch-target flex items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-muted active:bg-surface-muted disabled:opacity-45';

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-surface safe-top">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 pl-4 pr-1 md:px-6">
          <h1 className="min-w-0 truncate text-xl font-semibold text-ink">Espace propriétaire</h1>
          <div className="flex shrink-0 items-center">
            {onglet === 'cles' && (
              <button type="button" onClick={() => setCreation(true)} aria-label="Créer une clé" className={`${outil} !text-accent-ink`}><Plus className="h-6 w-6" /></button>
            )}
            <button type="button" onClick={charger} disabled={chargement} aria-label="Actualiser" className={outil}><RefreshCw className={`h-5 w-5 ${chargement ? 'animate-spin' : ''}`} /></button>
            <button type="button" onClick={basculerTheme} aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'} className={outil}><Icone className="h-5 w-5" /></button>
            <button type="button" onClick={() => { ownerLogout(); setDonnees(null); setConnecte(false); }} aria-label="Se déconnecter" className={outil}><LogOut className="h-5 w-5" /></button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-2 md:px-6 md:pt-4">
        <Onglets
          label="Rubriques"
          valeur={onglet}
          onChange={setOnglet}
          options={[
            { valeur: 'boutiques', libelle: 'Boutiques' },
            { valeur: 'cles', libelle: 'Clés' },
            { valeur: 'annonces', libelle: 'Annonces' },
            { valeur: 'reglages', libelle: 'Réglages' },
          ]}
        />
        {erreur && !donnees && <EtatVide titre="Chargement impossible" action={<Button onClick={charger}>Réessayer</Button>}>{erreur}</EtatVide>}
        {erreur && donnees && <p role="alert" className="text-sm text-danger">{erreur}</p>}
        {!erreur && !donnees && <PageSkeleton variant="list" />}
        {donnees && onglet === 'boutiques' && (
          <Boutiques boutiques={donnees.boutiques} onChange={(b) => changer({ boutiques: donnees.boutiques.map((x) => (x.id === b.id ? b : x)) })} />
        )}
        {donnees && onglet === 'cles' && <Cles cles={donnees.cles} onChange={(cles) => changer({ cles })} creation={creation} onCreation={setCreation} />}
        {donnees && onglet === 'annonces' && <Annonces annonces={donnees.annonces} boutiques={donnees.boutiques} onChange={(annonces) => changer({ annonces })} />}
        {donnees && onglet === 'reglages' && (
          <Reglages contact={donnees.contact} onContact={(contact) => changer({ contact })} modeles={donnees.modeles} onModeles={(modeles) => changer({ modeles })} />
        )}
      </main>
    </div>
  );
};
