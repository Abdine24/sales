import React, { useEffect, useState } from 'react';
import { MoreVertical, Share, SquarePlus } from 'lucide-react';
import { installer, reporter, estReportee, useModeInstallation } from '../utils/installation';
import { isPlatformLandingHost } from '../services/tenant';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';

const Etape: React.FC<{ numero: number; children: React.ReactNode }> = ({ numero, children }) => (
  <li className="flex items-start gap-3 text-base text-ink">
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-sm font-semibold">{numero}</span>
    <span className="pt-0.5">{children}</span>
  </li>
);

const Icone: React.FC<{ icon: React.ElementType }> = ({ icon: I }) => (
  <I className="mx-0.5 inline h-5 w-5 align-text-bottom text-accent-ink" />
);

/**
 * Proposition d'installer l'application. Le navigateur sait le faire d'un toucher (Android,
 * ordinateur) ; sur iPhone, où c'est impossible, on montre les deux gestes à faire.
 */
export const MarcheInstallation: React.FC<{ isOpen: boolean; onClose: () => void; texte?: string }> = ({
  isOpen, onClose, texte = 'Ouvre ta boutique depuis une icône sur ton écran, en plein écran, sans retaper le lien.',
}) => {
  const mode = useModeInstallation();
  const [copie, setCopie] = useState(false);

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  };

  return (
    <Modal isOpen={isOpen && mode !== null} onClose={onClose} title="Installer l'application" maxWidth="sm">
      <div className="space-y-5">
        <div className="flex items-center gap-4">
          <img src="pwa-192x192.png" alt="" className="h-14 w-14 shrink-0 rounded-xl" />
          <p className="text-base text-ink-muted">{texte}</p>
        </div>

        {mode === 'ios' && (
          <ol className="space-y-3">
            <Etape numero={1}>Touche <Icone icon={Share} /> <strong>Partager</strong> dans la barre du navigateur.</Etape>
            <Etape numero={2}>Choisis <Icone icon={SquarePlus} /> <strong>Sur l'écran d'accueil</strong>, puis <strong>Ajouter</strong>.</Etape>
          </ol>
        )}
        {mode === 'menu' && (
          <ol className="space-y-3">
            <Etape numero={1}>Touche le menu <Icone icon={MoreVertical} /> du navigateur.</Etape>
            <Etape numero={2}>Choisis <strong>Installer l'application</strong> ou <strong>Ajouter à l'écran d'accueil</strong>.</Etape>
          </ol>
        )}
        {mode === 'ouvrir' && (
          <p className="text-base text-ink">
            Cette page est ouverte dans une autre application. Copie le lien, puis ouvre-le dans Chrome ou Safari pour l'installer.
          </p>
        )}

        <div className="flex gap-3 [&>button]:flex-1">
          <Button variant="secondary" size="lg" onClick={onClose}>{mode === 'direct' ? 'Plus tard' : 'Fermer'}</Button>
          {mode === 'direct' && (
            <Button size="lg" onClick={async () => { if (!(await installer())) reporter(); onClose(); }}>Installer</Button>
          )}
          {mode === 'ouvrir' && <Button size="lg" onClick={copier}>{copie ? 'Lien copié' : 'Copier le lien'}</Button>}
        </div>
      </div>
    </Modal>
  );
};

/** Proposition affichée d'elle-même peu après l'arrivée sur le site, y compris avant connexion. */
export const InstallPrompt: React.FC = () => {
  const mode = useModeInstallation();
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    // Sur app.azanga.tech (création de boutique), il n'y a pas encore de boutique à installer.
    if (!mode || estReportee() || isPlatformLandingHost()) return;
    // Un lien reçu par e-mail (nouveau mot de passe) passe avant.
    if (/type=recovery/.test(window.location.hash + window.location.search)) return;
    const minuteur = window.setTimeout(() => {
      // Ne coupe pas une saisie ni une fenêtre déjà ouverte.
      const occupe = document.querySelector('[role="dialog"]') || document.activeElement?.matches('input, textarea, select');
      if (!occupe) setOuvert(true);
    }, 1500);
    return () => window.clearTimeout(minuteur);
  }, [mode]);

  return (
    <MarcheInstallation
      isOpen={ouvert}
      onClose={() => {
        reporter();
        setOuvert(false);
      }}
    />
  );
};
