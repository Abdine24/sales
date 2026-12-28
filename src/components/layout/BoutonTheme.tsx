import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../../utils/theme';

interface BoutonThemeProps {
  theme: ThemeMode;
  onTheme: (theme: ThemeMode) => void;
}

/** Bascule entre clair et sombre. L'icône montre le thème qu'on obtient en appuyant. */
export const BoutonTheme: React.FC<BoutonThemeProps> = ({ theme, onTheme }) => {
  const suivant: ThemeMode = theme === 'dark' ? 'light' : 'dark';
  const libelle = suivant === 'dark' ? 'Passer au thème sombre' : 'Passer au thème clair';
  const Icone = suivant === 'dark' ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={() => onTheme(suivant)}
      aria-label={libelle}
      title={libelle}
      className="touch-target flex items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink active:bg-surface-muted md:min-h-10 md:min-w-10"
    >
      <Icone className="h-6 w-6 md:h-5 md:w-5" />
    </button>
  );
};
