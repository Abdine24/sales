import React from 'react';

interface EtatVideProps {
  titre: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}

/** Liste vide : dit pourquoi et quoi faire ensuite. */
export const EtatVide: React.FC<EtatVideProps> = ({ titre, children, action }) => (
  <div className="px-6 py-12 text-center">
    <p className="text-base font-semibold text-ink">{titre}</p>
    {children && <p className="mx-auto mt-1 max-w-sm text-sm text-ink-muted">{children}</p>}
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);
