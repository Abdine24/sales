// Installation de l'application sur le téléphone ou l'ordinateur (PWA).
//
// Chrome, Edge et Samsung Internet envoient `beforeinstallprompt`, souvent avant le premier
// rendu React : ce module est importé en tout premier par main.tsx pour ne pas le manquer. Safari
// (iPhone, iPad) n'a pas d'équivalent : l'ajout se fait à la main depuis le menu Partager.
import { useSyncExternalStore } from 'react';
import { isElectron } from './electron';

interface EvenementInstallation extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** direct : bouton d'installation du navigateur ; ios / menu : marche à suivre ; ouvrir : lien
 *  ouvert dans WhatsApp, Facebook… où l'installation est impossible ; null : rien à proposer. */
export type ModeInstallation = 'direct' | 'ios' | 'menu' | 'ouvrir' | null;

// L'espace propriétaire s'installe à part : son icône ouvre /proprietaire, pas une boutique.
if (window.location.pathname === '/proprietaire') {
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/proprietaire.webmanifest');
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', 'iVente Admin');
}

let evenement: EvenementInstallation | null = null;
let installee = false;
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  evenement = e as EvenementInstallation;
  prevenir();
});
window.addEventListener('appinstalled', () => {
  installee = true;
  evenement = null;
  prevenir();
});

const estOuverteCommeApplication = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

function calculerMode(): ModeInstallation {
  if (isElectron() || installee || estOuverteCommeApplication()) return null;
  if (evenement) return 'direct';
  const ua = navigator.userAgent;
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  if ((iOS || android) && /FBAN|FBAV|Instagram|WhatsApp|; wv\)|Line\//.test(ua)) return 'ouvrir';
  if (iOS) return 'ios';
  if (android) return 'menu';
  return null; // ordinateur sans prise en charge (Firefox) : rien à proposer
}

export const useModeInstallation = () =>
  useSyncExternalStore((f) => {
    abonnes.add(f);
    return () => abonnes.delete(f);
  }, calculerMode);

/** Ouvre la fenêtre d'installation du navigateur. Vrai si la personne a accepté. */
export async function installer(): Promise<boolean> {
  if (!evenement) return false;
  const demande = evenement;
  evenement = null; // l'événement ne peut servir qu'une fois
  await demande.prompt();
  const { outcome } = await demande.userChoice;
  if (outcome === 'accepted') installee = true;
  prevenir();
  return outcome === 'accepted';
}

const CLE = 'installation-reportee';
const DELAI = 3 * 24 * 60 * 60 * 1000;

/** « Plus tard » : la proposition revient d'elle-même trois jours après. */
export const reporter = () => {
  try {
    localStorage.setItem(CLE, String(Date.now()));
  } catch {
    // Non mémorisé : la proposition reviendra à la prochaine visite.
  }
};

export const estReportee = () => {
  try {
    return Date.now() - Number(localStorage.getItem(CLE) || 0) < DELAI;
  } catch {
    return false;
  }
};
