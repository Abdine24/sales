import React, { useCallback, useEffect, useState } from 'react';
import type { Licence } from '../db/db';
import { apiGet } from '../services/api';
import { evaluateLicenceStatus, APP_VERSION } from '../utils/license';
import { renewLicence } from '../services/localAuth';
import { dateLongue } from '../utils/dates';
import { Button } from './ui/Button';
import { CHAMP, Champ } from './ui/Champ';
import { useDialog } from './ui/DialogProvider';

export const LicenceSection: React.FC = () => {
  const { toast } = useDialog();
  const [licence, setLicence] = useState<Licence | null>(null);
  const [cle, setCle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // Mise à jour automatique (app installée uniquement) : le processus principal Electron
  // télécharge la nouvelle version en arrière-plan puis prévient le renderer via cet évènement
  // (voir electron/main.cjs, electron/preload.cjs) — on n'installe qu'au clic de l'utilisateur.
  const [updateReadyVersion, setUpdateReadyVersion] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    window.electronAPI?.onUpdateReady?.((info) => setUpdateReadyVersion(info.version));
  }, []);

  const installUpdate = async () => {
    setInstalling(true);
    try {
      await window.electronAPI?.installUpdate?.();
    } catch {
      setInstalling(false);
    }
  };

  const reloadLicence = useCallback(async () => {
    try {
      setLicence(await apiGet<Licence | null>('/licence'));
    } catch {
      // Statut affiché comme "absente" si l'appel échoue — le formulaire reste utilisable.
    }
  }, []);

  useEffect(() => {
    reloadLicence();
  }, [reloadLicence]);

  const status = evaluateLicenceStatus(licence);

  const submitRenewal = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await renewLicence(cle);
      setCle('');
      await reloadLicence();
      toast('Abonnement renouvelé.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cette clé est incorrecte.');
    } finally {
      setSubmitting(false);
    }
  };

  const fin = status.expireLe ? dateLongue(status.expireLe) : null;

  return (
    <div className="space-y-6">
      <div>
        <p className={`text-xl font-semibold ${status.state === 'valide' && status.daysRemaining > 15 ? 'text-ink' : 'text-danger'}`}>
          {status.state === 'absente' ? 'Aucun abonnement' : status.state === 'expiree' ? 'Abonnement terminé' : `${status.daysRemaining} ${status.daysRemaining > 1 ? 'jours restants' : 'jour restant'}`}
        </p>
        {fin && <p className="mt-0.5 text-sm text-ink-muted">{status.state === 'expiree' ? `Terminé le ${fin}` : `Valable jusqu'au ${fin}`}</p>}
        {licence?.cle && <p className="mt-0.5 break-all text-sm text-ink-muted">Clé actuelle : {licence.cle}</p>}
      </div>

      <form onSubmit={submitRenewal} className="space-y-4">
        <Champ label="Nouvelle clé de licence" erreur={error || null} aide="La nouvelle durée commence le jour où tu saisis la clé.">
          {(id) => (
            <input
              id={id}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={cle}
              onChange={(e) => setCle(e.target.value)}
              placeholder="IVTE-0365-XXXXXXXX-XXXXXXXX"
              className={`${CHAMP} uppercase`}
            />
          )}
        </Champ>
        <Button type="submit" loading={submitting} disabled={!cle.trim()}>{submitting ? 'Vérification…' : 'Renouveler'}</Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm text-ink-muted">
        <span>iVente Pro, version {APP_VERSION}</span>
        {updateReadyVersion && (
          <Button size="sm" variant="secondary" onClick={installUpdate} loading={installing}>
            {installing ? 'Redémarrage…' : `Installer la version ${updateReadyVersion}`}
          </Button>
        )}
      </div>
    </div>
  );
};
