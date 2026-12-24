import React, { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Licence } from '../db/db';
import { apiGet } from '../services/api';
import { evaluateLicenceStatus } from '../utils/license';
import { renewLicence } from '../services/localAuth';
import { useAuth } from '../hooks/useAuth';
import { getPlatformConfig, buildWhatsappUrl } from '../services/platformConfig';
import { dateLongue } from '../utils/dates';
import { EcranMessage } from './EcranMessage';
import { Button } from './ui/Button';
import { CHAMP, Champ } from './ui/Champ';

// Bloque l'accès à l'app si la licence de la boutique est absente ou expirée. Rendu à
// l'intérieur d'AuthGate : arriver jusqu'ici suppose déjà une session valide, donc pas besoin
// de re-vérifier si le compte admin existe (AuthGate s'en est déjà chargé).
export const LicenceGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { personnel } = useAuth();
  const [licence, setLicence] = useState<Licence | null | undefined>(undefined);
  const [cle, setCle] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [contact, setContact] = useState<string | null>(null);
  useEffect(() => {
    getPlatformConfig().then((c) => {
      if (c.whatsapp_number) setContact(buildWhatsappUrl(c.whatsapp_number, 'Bonjour, je voudrais renouveler mon abonnement iVente Pro.'));
    });
  }, []);
  // Bannière d'expiration imminente masquée pour le reste de la session une fois fermée —
  // pas besoin de la re-proposer à chaque clic dans l'app, juste à chaque nouvelle ouverture.
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const reloadLicence = useCallback(async () => {
    try {
      setLicence(await apiGet<Licence | null>('/licence'));
    } catch {
      setLicence(null);
    }
  }, []);

  useEffect(() => {
    reloadLicence();
  }, [reloadLicence]);

  // Chargement initial : affichage du loader au lieu d'un écran blanc
  if (licence === undefined) {
    return (
      <div role="status" aria-label="Chargement" className="flex min-h-[100dvh] items-center justify-center bg-canvas">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
      </div>
    );
  }

  const status = evaluateLicenceStatus(licence);

  if (status.state === 'valide') {
    // Même seuil que la carte détaillée de Réglages (voir LicenceSection.tsx) — averti
    // uniquement l'admin (seul rôle habilité à renouveler, voir Personnel.tsx) pour ne pas
    // alarmer un caissier qui ne peut rien y faire. Un essai gratuit dure 7 jours pile, donc
    // il serait TOUJOURS dans la fenêtre des 15 jours — la bannière n'a de sens que pour un
    // abonnement payant, l'admin sait déjà que son essai est limité.
    const isTrial = licence?.duree_jours === 7;
    const showBanner = personnel?.role === 'admin' && !isTrial && status.daysRemaining <= 15 && !bannerDismissed;
    return (
      <>
        {showBanner && (
          <div className="flex items-center justify-center gap-2 bg-warning-soft py-1 pl-4 pr-1 text-sm text-warning safe-top">
            <span className="flex-1 sm:flex-none">
              Ton abonnement se termine {status.expireLe ? `le ${dateLongue(status.expireLe)}` : 'bientôt'}. Renouvelle-le dans Paramètres.
            </span>
            <button type="button" onClick={() => setBannerDismissed(true)} aria-label="Masquer" className="touch-target flex items-center justify-center">
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        {children}
      </>
    );
  }

  if (status.state !== 'expiree') return <>{children}</>;

  const submitRenewal = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await renewLicence(cle);
      setCle('');
      await reloadLicence();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cette clé est incorrecte.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <EcranMessage titre="L'abonnement est terminé">
      <p>
        Il s'est arrêté{status.expireLe ? ` le ${dateLongue(status.expireLe)}` : ''}. Toutes les données de la boutique sont conservées.
      </p>
      {personnel?.role !== 'admin' ? (
        <p className="mt-4">Préviens l'administrateur : lui seul peut saisir une nouvelle clé.</p>
      ) : (
        <form onSubmit={submitRenewal} className="mt-6 space-y-5">
          <Champ label="Nouvelle clé de licence" erreur={error || null}>
            {(id) => (
              <input
                id={id}
                required
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={cle}
                onChange={(e) => setCle(e.target.value)}
                placeholder="IVTE-0030-XXXXXXXX-XXXXXXXX"
                className={`${CHAMP} uppercase`}
              />
            )}
          </Champ>
          <Button type="submit" size="lg" className="w-full" loading={submitting}>{submitting ? 'Vérification…' : 'Réactiver la boutique'}</Button>
          {contact && (
            <a href={contact} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center text-base font-medium text-accent-ink">
              Demander une clé sur WhatsApp
            </a>
          )}
        </form>
      )}
    </EcranMessage>
  );
};
