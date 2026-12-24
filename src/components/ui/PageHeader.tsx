import React, { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

/** Emplacement des actions de la page dans la barre du haut (téléphone), fourni par AppLayout. */
export const ActionsPageContext = createContext<HTMLElement | null>(null);

interface ActionPrincipale {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
}

interface PageHeaderProps {
  titre: string;
  description?: string;
  /** Action principale : bouton plein à l'ordinateur, icône dans la barre du haut au téléphone. */
  action?: ActionPrincipale;
  /** Actions secondaires, visibles seulement à l'ordinateur. */
  children?: React.ReactNode;
}

// Titre d'une page. Au téléphone, le titre est déjà dans la barre du haut : cet en-tête ne garde
// que l'action principale, à côté du titre, comme dans une application native.
export const PageHeader: React.FC<PageHeaderProps> = ({ titre, description, action, children }) => {
  const barre = useContext(ActionsPageContext);
  const Icone = action?.icon;
  return (
    <>
      {action && Icone && barre &&
        createPortal(
          <button
            type="button"
            onClick={action.onClick}
            aria-label={action.label}
            className="md:hidden touch-target flex items-center justify-center rounded-lg text-accent-ink active:bg-accent-soft"
          >
            <Icone className="h-6 w-6" />
          </button>,
          barre
        )}
      <div className="entete-page hidden items-center justify-between gap-4 md:flex">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-ink">{titre}</h1>
          {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {children}
          {action && Icone && (
            <button
              type="button"
              onClick={action.onClick}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
            >
              <Icone className="h-4 w-4" />
              {action.label}
            </button>
          )}
        </div>
      </div>
    </>
  );
};
