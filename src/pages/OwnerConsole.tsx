import React, { useCallback, useEffect, useRef, useState } from 'react';
import { House, KeyRound, Megaphone, RefreshCw, Settings, Store } from 'lucide-react';
import { getOwnerToken, ownerGet, ownerLogin, ownerLogout } from '../services/ownerApi';
import { ApiError } from '../services/api';
import { BarreOnglets, OngletBas } from '../components/layout/BarreOnglets';
import { Button } from '../components/ui/Button';
import { CHAMP, Champ } from '../components/ui/Champ';
import { EtatVide } from '../components/ui/EtatVide';
import { ActionsPageContext } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';
import { allerPage, ecouterPage, pageInitiale } from '../utils/retour';
import { appliquerTheme, lireTheme, type ThemeMode } from '../utils/theme';
import { Accueil } from './proprietaire/Accueil';
import { Annonces, NouvelleAnnonce } from './proprietaire/Annonces';
import { Boutiques, FicheBoutique } from './proprietaire/Boutiques';
import { Cles, FicheCle, NouvelleCle } from './proprietaire/Cles';
import { Reglages } from './proprietaire/Reglages';
import type { FiltreBoutiques } from './proprietaire/commun';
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
        <div className="space-y-4">
          <img src="pwa-192x192.png" alt="" className="h-14 w-14 rounded-2xl" />
          <h1 className="text-2xl font-semibold text-ink">Espace propriétaire</h1>
        </div>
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

type Onglet = 'accueil' | 'boutiques' | 'cles' | 'annonces' | 'reglages';

const ONGLETS: { id: Onglet; nom: string; titre?: string; icone: React.ComponentType<{ className?: string }> }[] = [
  { id: 'accueil', nom: 'Accueil', icone: House },
  { id: 'boutiques', nom: 'Boutiques', icone: Store },
  { id: 'cles', nom: 'Clés', titre: "Clés d'abonnement", icone: KeyRound },
  { id: 'annonces', nom: 'Annonces', icone: Megaphone },
  { id: 'reglages', nom: 'Réglages', icone: Settings },
];
const lireOnglet = (page: string | null) => ONGLETS.find((o) => o.id === page)?.id;

// Au retour dans l'application après ce délai, les chiffres se remettent à jour tout seuls.
const PERIME = 2 * 60 * 1000;

/** Espace du propriétaire de la plateforme : boutiques, clés d'abonnement, annonces, réglages. */
export const OwnerConsole: React.FC = () => {
  const [connecte, setConnecte] = useState(() => !!getOwnerToken());
  return connecte ? <Console onDeconnexion={() => setConnecte(false)} /> : <Connexion onConnecte={() => setConnecte(true)} />;
};

const Console: React.FC<{ onDeconnexion: () => void }> = ({ onDeconnexion }) => {
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState('');
  const [onglet, setOnglet] = useState<Onglet>(() => lireOnglet(pageInitiale()) ?? 'accueil');
  const [filtre, setFiltre] = useState<FiltreBoutiques>('toutes');
  const [theme, setTheme] = useState<ThemeMode>(lireTheme);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [boutique, setBoutique] = useState<string | null>(null);
  const [nouvelleCle, setNouvelleCle] = useState<{ boutique?: Boutique } | null>(null);
  const [cle, setCle] = useState<Cle | null>(null);
  const [annonce, setAnnonce] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const premier = useRef(onglet);
  const chargeLe = useRef(0);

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
      chargeLe.current = Date.now();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onDeconnexion();
      else setErreur(err instanceof ApiError ? err.message : 'Impossible de charger les données.');
    } finally {
      setChargement(false);
    }
  }, [onDeconnexion]);

  useEffect(() => {
    charger();
    const auRetour = () => document.visibilityState === 'visible' && Date.now() - chargeLe.current > PERIME && charger();
    document.addEventListener('visibilitychange', auRetour);
    return () => document.removeEventListener('visibilitychange', auRetour);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Le bouton retour du téléphone revient à l'onglet précédent.
  useEffect(() => {
    allerPage(premier.current, true);
    return ecouterPage((page) => setOnglet(lireOnglet(page) ?? 'accueil'));
  }, []);

  const aller = (cible: Onglet) => {
    mainRef.current?.scrollTo({ top: 0 });
    allerPage(cible);
    setOnglet(cible);
  };
  const changer = (nouvelles: Partial<Donnees>) => setDonnees((d) => d && { ...d, ...nouvelles });
  const deconnecter = () => {
    ownerLogout();
    onDeconnexion();
  };
  const { nom, titre } = ONGLETS.find((o) => o.id === onglet)!;

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-canvas pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-ink">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-surface p-3 md:flex">
        <div className="mb-3 flex h-10 items-center gap-2.5 px-1.5">
          <img src="pwa-192x192.png" alt="" className="h-9 w-9 rounded-lg" />
          <p className="text-sm font-semibold leading-tight">iVente Pro<span className="block text-xs font-normal text-ink-muted">Propriétaire</span></p>
        </div>
        <nav aria-label="Navigation principale" className="space-y-0.5">
          {ONGLETS.map(({ id, nom: libelle, icone: Icone }) => (
            <button
              key={id}
              type="button"
              onClick={() => aller(id)}
              aria-current={onglet === id ? 'page' : undefined}
              className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 ${
                onglet === id ? 'bg-accent-soft font-semibold text-accent-ink' : 'font-medium text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`}
            >
              <Icone className="h-5 w-5 shrink-0" /> {libelle}
            </button>
          ))}
        </nav>
        <button type="button" onClick={charger} disabled={chargement} className="mt-auto flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink">
          <RefreshCw className={`h-5 w-5 ${chargement ? 'animate-spin' : ''}`} /> Actualiser
        </button>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="safe-top shrink-0 border-b border-line bg-surface md:hidden">
          <div className="flex h-14 items-center justify-between gap-2 pl-4 pr-1">
            <h1 className="min-w-0 truncate text-xl font-semibold">{titre ?? nom}</h1>
            <div className="flex shrink-0 items-center">
              <button type="button" onClick={charger} disabled={chargement} aria-label="Actualiser" className="touch-target flex items-center justify-center rounded-lg text-ink-muted active:bg-surface-muted">
                <RefreshCw className={`h-5 w-5 ${chargement ? 'animate-spin' : ''}`} />
              </button>
              <span ref={setActions} className="contents" />
            </div>
          </div>
        </header>

        <main ref={mainRef} className="scroll-area min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4 pb-bottom-nav md:p-6">
          <ActionsPageContext.Provider value={actions}>
            <div className="mx-auto max-w-4xl space-y-6">
              {erreur && !donnees && <EtatVide titre="Chargement impossible" action={<Button onClick={charger}>Réessayer</Button>}>{erreur}</EtatVide>}
              {erreur && donnees && <p role="alert" className="text-sm text-danger">{erreur}</p>}
              {!erreur && !donnees && <PageSkeleton variant="list" />}
              {donnees && onglet === 'accueil' && (
                <Accueil
                  boutiques={donnees.boutiques}
                  onFiltre={(f) => { setFiltre(f); aller('boutiques'); }}
                  onBoutique={setBoutique}
                  onCle={() => setNouvelleCle({})}
                  onAnnonce={() => setAnnonce(true)}
                />
              )}
              {donnees && onglet === 'boutiques' && <Boutiques boutiques={donnees.boutiques} filtre={filtre} onFiltre={setFiltre} onBoutique={setBoutique} />}
              {donnees && onglet === 'cles' && <Cles cles={donnees.cles} onCreer={() => setNouvelleCle({})} onCle={setCle} />}
              {donnees && onglet === 'annonces' && <Annonces annonces={donnees.annonces} boutiques={donnees.boutiques} onEcrire={() => setAnnonce(true)} />}
              {donnees && onglet === 'reglages' && (
                <Reglages
                  contact={donnees.contact}
                  onContact={(contact) => changer({ contact })}
                  modeles={donnees.modeles}
                  onModeles={(modeles) => changer({ modeles })}
                  theme={theme}
                  onTheme={(choisi) => { appliquerTheme(choisi, true); setTheme(choisi); }}
                  onDeconnexion={deconnecter}
                />
              )}
            </div>
          </ActionsPageContext.Provider>
        </main>
      </div>

      <BarreOnglets>
        {ONGLETS.map(({ id, nom: libelle, icone }) => (
          <OngletBas key={id} icone={icone} libelle={libelle} actif={onglet === id} aria-current={onglet === id ? 'page' : undefined} onClick={() => aller(id)} />
        ))}
      </BarreOnglets>

      {donnees && (
        <>
          <FicheBoutique
            boutique={donnees.boutiques.find((b) => b.id === boutique) ?? null}
            onClose={() => setBoutique(null)}
            onChange={(b) => changer({ boutiques: donnees.boutiques.map((x) => (x.id === b.id ? b : x)) })}
            onCle={(b) => setNouvelleCle({ boutique: b })}
          />
          <NouvelleCle
            pour={nouvelleCle}
            boutiques={donnees.boutiques}
            onClose={() => setNouvelleCle(null)}
            onCreee={(creee) => {
              changer({ cles: [creee, ...donnees.cles] });
              setNouvelleCle(null);
              setCle(creee);
            }}
          />
          <FicheCle
            cle={cle}
            boutiques={donnees.boutiques}
            onClose={() => setCle(null)}
            onSupprimee={(supprimee) => {
              changer({ cles: donnees.cles.filter((c) => c.cle !== supprimee) });
              setCle(null);
            }}
          />
          <NouvelleAnnonce
            isOpen={annonce}
            boutiques={donnees.boutiques}
            onClose={() => setAnnonce(false)}
            onEnvoyee={async () => {
              setAnnonce(false);
              changer({ annonces: await ownerGet<Annonce[]>('/plateforme/annonces').catch(() => donnees.annonces) });
            }}
          />
        </>
      )}
    </div>
  );
};
