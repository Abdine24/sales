import React, { useState } from 'react';
import type { AppSettings } from '../db/db';
import { apiPut, ApiError } from '../services/api';
import type { UniteId } from '../utils/unites';
import { Button } from './ui/Button';
import { ChoixUnites } from './ChoixUnites';

/** Première ouverture par l'administrateur : comment la boutique vend-elle ? */
export const ChoixActivite: React.FC<{ boutique?: string; onTermine: (settings: AppSettings) => void }> = ({ boutique, onTermine }) => {
  const [unites, setUnites] = useState<UniteId[]>(['piece']);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const enregistrer = async () => {
    setErreur('');
    setEnvoi(true);
    try {
      onTermine(await apiPut<AppSettings>('/settings', { unites }));
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le choix n'a pas pu être enregistré. Réessaie.");
      setEnvoi(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-canvas px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))] sm:items-center sm:justify-center">
      <div className="flex w-full flex-1 flex-col sm:max-w-md sm:flex-none">
        <h1 className="text-2xl font-semibold text-ink">Comment vends-tu tes produits ?</h1>
        <p className="mb-6 mt-2 text-base text-ink-muted">
          Coche tout ce qui correspond à {boutique || 'ta boutique'}. Tu pourras changer quand tu veux dans Paramètres.
        </p>
        <ChoixUnites valeur={unites} onChange={setUnites} />
        {erreur && <p role="alert" className="mt-4 text-sm text-danger">{erreur}</p>}
        <div className="mt-auto pt-6">
          <Button size="lg" className="w-full" disabled={unites.length === 0} loading={envoi} onClick={enregistrer}>
            Continuer
          </Button>
        </div>
      </div>
    </div>
  );
};
