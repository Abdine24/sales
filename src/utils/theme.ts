export type ThemeMode = 'light' | 'dark';

const CLE = 'app-theme-mode';

/** Thème choisi sur cet appareil, sinon celui du système. Les anciens thèmes « contraste » et
 *  « émeraude », retirés, retombent sur clair et sombre. */
export function lireTheme(): ThemeMode {
  let choix: string | null = null;
  try {
    choix = localStorage.getItem(CLE);
  } catch {
    // Stockage indisponible (navigation privée) : thème du système.
  }
  if (choix === 'light' || choix === 'contrast') return 'light';
  if (choix === 'dark' || choix === 'emerald') return 'dark';
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function appliquerTheme(theme: ThemeMode, memoriser = false) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  // La barre d'état du téléphone prend la couleur de la barre du haut (--surface).
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#171a20' : '#ffffff');
  if (!memoriser) return;
  try {
    localStorage.setItem(CLE, theme);
  } catch {
    // Préférence non mémorisée, sans conséquence.
  }
}
