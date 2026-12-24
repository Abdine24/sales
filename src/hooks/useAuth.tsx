import React, { createContext, useContext, useState, useEffect } from 'react';
import { Personnel } from '../db/db';
import { ApiError, apiGet } from '../services/api';
import { getSupabase, isSupabaseConfigured } from '../services/supabase';
import { signOutSupabase } from '../services/supabaseAuth';
import { Button } from '../components/ui/Button';
import { EtatVide } from '../components/ui/EtatVide';

interface AuthContextType {
  personnel: Personnel | null;
  setPersonnel: (personnel: Personnel | null) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Une session gardée sur l'appareil : la personne était connectée à la dernière utilisation. */
const sessionGardee = () => {
  try {
    return Object.keys(localStorage).some((cle) => /^sb-.+-auth-token$/.test(cle));
  } catch {
    return false;
  }
};

type Etat = 'chargement' | 'pret' | 'injoignable';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [personnel, setPersonnel] = useState<Personnel | null>(null);
  const [etat, setEtat] = useState<Etat>('chargement');
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let annule = false;
    const restaurer = async (): Promise<Etat> => {
      // Un lien "réinitialiser mon mot de passe" ouvre lui aussi une session Supabase (de
      // récupération) — on ne doit surtout pas la traiter comme une connexion normale ici,
      // sinon l'utilisateur atterrit directement dans l'app au lieu de choisir un nouveau mot
      // de passe. AuthGate détecte ce cas via l'URL et affiche le bon écran.
      const isPasswordRecoveryLink =
        window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery');
      if (!isSupabaseConfigured() || isPasswordRecoveryLink) return 'pret';

      // Sans réseau, ou si le serveur ne répond pas, la personne reste connectée : on attend le
      // retour de la connexion au lieu de lui redemander son mot de passe.
      if (!navigator.onLine && sessionGardee()) return 'injoignable';
      try {
        const supabase = await getSupabase();
        const { data } = await supabase.auth.getSession();
        // Jeton expiré et renouvellement impossible faute de réseau : Supabase garde la session.
        if (!data.session) return sessionGardee() ? 'injoignable' : 'pret';
        // Une session active ne veut pas dire qu'un profil existe encore pour ce compte (accès
        // retiré entre-temps par l'administrateur) : /personnel/me tranche.
        const profil = await apiGet<Personnel>('/personnel/me');
        if (!annule && profil?.actif) setPersonnel(profil);
        return 'pret';
      } catch (err) {
        const refuse = err instanceof ApiError && err.status !== undefined && err.status < 500;
        return !refuse && sessionGardee() ? 'injoignable' : 'pret';
      }
    };
    restaurer().then((resultat) => {
      if (!annule) setEtat(resultat);
    });
    return () => {
      annule = true;
    };
  }, [essai]);

  // Nouvel essai dès que le réseau revient, et toutes les 10 secondes s'il est là mais trop faible.
  useEffect(() => {
    if (etat !== 'injoignable') return;
    const reessayer = () => setEssai((n) => n + 1);
    window.addEventListener('online', reessayer);
    const minuterie = window.setInterval(reessayer, 10_000);
    return () => {
      window.removeEventListener('online', reessayer);
      window.clearInterval(minuterie);
    };
  }, [etat]);

  const logout = () => {
    signOutSupabase();
    setPersonnel(null);
  };

  if (etat === 'chargement') {
    return <div className="flex min-h-[100dvh] items-center justify-center bg-canvas text-base text-ink-muted">Chargement…</div>;
  }
  if (etat === 'injoignable') {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-5">
        <EtatVide titre="Pas de connexion" action={<Button onClick={() => { setEtat('chargement'); setEssai((n) => n + 1); }}>Réessayer</Button>}>
          Ton compte reste ouvert. L'application reviendra dès que le réseau sera de retour.
        </EtatVide>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ personnel, setPersonnel, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth doit être utilisé à l\'intérieur d\'un AuthProvider');
  }
  return context;
};
