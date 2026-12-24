import React, { useEffect, useState } from 'react';
import { isOnlineRequired } from '../utils/electron';

/**
 * Sans connexion, rien ne peut être enregistré. On prévient par un bandeau, sans démonter la page :
 * une coupure de quelques secondes ne doit pas effacer le panier ni un formulaire en cours.
 */
export const OnlineRequiredGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [enLigne, setEnLigne] = useState(navigator.onLine);

  useEffect(() => {
    const suivre = () => setEnLigne(navigator.onLine);
    window.addEventListener('online', suivre);
    window.addEventListener('offline', suivre);
    return () => {
      window.removeEventListener('online', suivre);
      window.removeEventListener('offline', suivre);
    };
  }, []);

  return (
    <>
      {isOnlineRequired() && !enLigne && (
        <div role="alert" className="fixed inset-x-0 top-0 z-[70] bg-ink px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] text-center text-sm font-medium text-surface">
          Pas de connexion internet. Les ventes reprendront dès son retour.
        </div>
      )}
      {children}
    </>
  );
};
