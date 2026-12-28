import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { ThemeMode } from '../../utils/theme';
import { NotificationBell } from '../NotificationBell';
import { BoutonTheme } from './BoutonTheme';
import { Avatar, ChoixMagasin, Compte, type CompteProps } from './Compte';

interface TopbarProps extends CompteProps {
  theme: ThemeMode;
  onTheme: (theme: ThemeMode) => void;
  /** Titre de la page courante, affiché dans la barre au téléphone. */
  titre: string;
  /** Emplacement où la page place son action principale (voir PageHeader). */
  onActionsRef: (element: HTMLElement | null) => void;
}

export const Topbar: React.FC<TopbarProps> = ({ titre, onActionsRef, theme, onTheme, ...compte }) => {
  const [feuilleOuverte, setFeuilleOuverte] = useState(false);
  const [menuOuvert, setMenuOuvert] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Menu du compte (ordinateur) : se ferme au clic extérieur et à Échap.
  useEffect(() => {
    if (!menuOuvert) return;
    const auClic = (e: PointerEvent) => {
      // La fenêtre d'installation s'ouvre par-dessus le menu, hors de celui-ci.
      const cible = e.target as HTMLElement;
      if (!menuRef.current?.contains(cible) && !cible.closest('[role="dialog"]')) setMenuOuvert(false);
    };
    const auClavier = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOuvert(false);
    document.addEventListener('pointerdown', auClic);
    document.addEventListener('keydown', auClavier);
    return () => {
      document.removeEventListener('pointerdown', auClic);
      document.removeEventListener('keydown', auClavier);
    };
  }, [menuOuvert]);

  return (
    <>
      <Modal isOpen={feuilleOuverte} onClose={() => setFeuilleOuverte(false)} title="Mon compte" maxWidth="sm">
        <Compte {...compte} />
      </Modal>

      <header className="sticky top-0 z-30 border-b border-line bg-surface safe-top">
        <div className="flex h-14 items-center justify-between gap-2 pl-4 pr-1 md:hidden">
          <h1 className="min-w-0 truncate text-xl font-semibold text-ink max-[359px]:text-lg">{titre}</h1>
          <div className="flex shrink-0 items-center">
            <span ref={onActionsRef} className="contents" />
            <BoutonTheme theme={theme} onTheme={onTheme} />
            <NotificationBell />
            <button
              type="button"
              onClick={() => setFeuilleOuverte(true)}
              aria-label="Mon compte"
              className="touch-target flex items-center justify-center rounded-full active:opacity-70"
            >
              <Avatar nom={compte.personnel.nom} />
            </button>
          </div>
        </div>

        <div className="hidden h-14 items-center justify-between gap-4 px-6 md:flex">
          <div>{compte.zones.length > 1 && <ChoixMagasin {...compte} className="h-9 max-w-64 text-sm" />}</div>
          <div className="flex items-center gap-1">
            <BoutonTheme theme={theme} onTheme={onTheme} />
            <NotificationBell />
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOuvert((ouvert) => !ouvert)}
                aria-haspopup="dialog"
                aria-expanded={menuOuvert}
                className="flex h-10 max-w-64 items-center gap-2 rounded-lg px-2 transition-colors hover:bg-surface-muted"
              >
                <Avatar nom={compte.personnel.nom} className="h-7 w-7 text-xs" />
                <span className="truncate text-sm font-medium text-ink">{compte.personnel.nom}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
              </button>
              {menuOuvert && (
                <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-xl border border-line bg-surface p-4 shadow-lg">
                  <Compte {...compte} />
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
    </>
  );
};
