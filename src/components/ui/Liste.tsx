import React, { useState } from 'react';
import { ChevronRight, Download, Search, X } from 'lucide-react';

/** Liste de lignes : pleine largeur au téléphone, encadrée à l'ordinateur. */
export const Liste: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <ul className={`-mx-4 divide-y divide-line border-y border-line bg-surface md:mx-0 md:overflow-hidden md:rounded-xl md:border ${className}`}>{children}</ul>
);

interface LigneProps {
  titre: React.ReactNode;
  detail?: React.ReactNode;
  /** À droite : montant, étiquette. */
  valeur?: React.ReactNode;
  sousValeur?: React.ReactNode;
  avant?: React.ReactNode;
  onClick?: () => void;
  /** Ligne ouverte à côté de la liste (ordinateur). */
  actif?: boolean;
  /** Masque le chevron d'une ligne cliquable. */
  sansChevron?: boolean;
}

export const Ligne: React.FC<LigneProps> = ({ titre, detail, valeur, sousValeur, avant, onClick, actif, sansChevron }) => {
  const contenu = (
    <>
      {avant}
      <span className="min-w-0 flex-1">
        <span className="block break-words text-base font-medium leading-snug text-ink md:text-sm">{titre}</span>
        {detail && <span className="mt-0.5 block break-words text-sm text-ink-muted">{detail}</span>}
      </span>
      {(valeur || sousValeur) && (
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
          {valeur && <span className="text-base font-semibold text-ink md:text-sm">{valeur}</span>}
          {sousValeur && <span className="text-sm text-ink-muted">{sousValeur}</span>}
        </span>
      )}
      {onClick && !sansChevron && <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" />}
    </>
  );
  const classe = 'flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left';
  return (
    <li>
      {onClick ? (
        <button type="button" onClick={onClick} aria-current={actif || undefined} className={`${classe} transition-colors duration-150 ${actif ? 'bg-accent-soft' : 'hover:bg-surface-muted/60 active:bg-surface-muted'}`}>{contenu}</button>
      ) : (
        <div className={classe}>{contenu}</div>
      )}
    </li>
  );
};

export const Recherche: React.FC<{ valeur: string; onChange: (valeur: string) => void; label: string; className?: string }> = ({
  valeur, onChange, label, className = '',
}) => (
  <div className={`relative ${className}`}>
    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted" />
    <input
      type="search"
      enterKeyHint="search"
      autoComplete="off"
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
      placeholder={label}
      aria-label={label}
      className="champ-saisie h-12 w-full rounded-xl pl-11 pr-12 md:h-10 md:rounded-lg md:text-sm [&::-webkit-search-cancel-button]:hidden"
    />
    {valeur && (
      <button type="button" onClick={() => onChange('')} aria-label="Effacer la recherche" className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-ink-muted">
        <X className="h-5 w-5" />
      </button>
    )}
  </div>
);

/** Onglets d'une page (trois au plus), sur toute la largeur au téléphone. */
export function Onglets<T extends string>({ options, valeur, onChange, label }: {
  options: { valeur: T; libelle: string }[];
  valeur: T;
  onChange: (valeur: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar -mx-4 flex overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0">
      {options.map((o) => (
        <button
          key={o.valeur}
          type="button"
          role="tab"
          aria-selected={o.valeur === valeur}
          onClick={() => onChange(o.valeur)}
          className={`-mb-px min-h-11 flex-1 whitespace-nowrap border-b-2 px-3 text-sm transition-colors duration-150 md:flex-none md:px-4 ${
            o.valeur === valeur ? 'border-accent font-semibold text-accent-ink' : 'border-transparent font-medium text-ink-muted hover:text-ink'
          }`}
        >
          {o.libelle}
        </button>
      ))}
    </div>
  );
}

/**
 * Affiche une longue liste par tranches : tout rendre d'un coup rame sur un petit téléphone.
 * `cle` change avec les filtres et ramène au début de la liste.
 */
export function useSuite<T>(elements: T[], cle: string, pas = 50): { affiches: T[]; suite: React.ReactNode } {
  const [etat, setEtat] = useState({ cle, nombre: pas });
  const nombre = etat.cle === cle ? etat.nombre : pas;
  const restants = elements.length - nombre;
  return {
    affiches: restants > 0 ? elements.slice(0, nombre) : elements,
    suite: restants > 0 && (
      <button
        type="button"
        onClick={() => setEtat({ cle, nombre: nombre + pas })}
        className="mx-auto flex min-h-11 items-center px-4 text-sm font-semibold text-accent-ink active:opacity-60"
      >
        Afficher la suite ({restants})
      </button>
    ),
  };
}

/** Filtres courts sur une ligne, qui défile au doigt si elle est trop longue. */
export function Filtres<T extends string>({ options, valeur, onChange, label }: {
  options: { valeur: T; libelle: string }[];
  valeur: T;
  onChange: (valeur: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
      {options.map((o) => (
        <button
          key={o.valeur}
          type="button"
          aria-pressed={o.valeur === valeur}
          onClick={() => onChange(o.valeur)}
          className={`h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors duration-150 md:h-9 ${
            o.valeur === valeur ? 'border-ink bg-ink text-surface' : 'border-line-strong bg-surface text-ink active:bg-surface-muted'
          }`}
        >
          {o.libelle}
        </button>
      ))}
    </div>
  );
}

/** Export en bas de liste : utile de temps en temps, sans encombrer le haut de l'écran. */
export const Exporter: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="mx-auto flex min-h-11 items-center gap-2 px-4 text-sm font-medium text-ink-muted hover:text-ink active:opacity-60">
    <Download className="h-4 w-4" /> {children}
  </button>
);
