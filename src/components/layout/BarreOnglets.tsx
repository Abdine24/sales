import React from 'react';

/** Barre d'onglets du téléphone : cinq cibles au plus, à portée du pouce. */
export const BarreOnglets: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface safe-bottom md:hidden">
    <div className="flex">{children}</div>
  </nav>
);

interface OngletBasProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icone: React.ComponentType<{ className?: string }>;
  libelle: string;
  actif: boolean;
}

export const OngletBas: React.FC<OngletBasProps> = ({ icone: Icone, libelle, actif, ...props }) => (
  <button
    type="button"
    {...props}
    className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 active:opacity-60 ${actif ? 'text-accent-ink' : 'text-ink-muted'}`}
  >
    <Icone className={`h-6 w-6 ${actif ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
    <span className={`max-w-full truncate text-[11px] leading-4 ${actif ? 'font-semibold' : 'font-medium'}`}>{libelle}</span>
  </button>
);
