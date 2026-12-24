import React, { useId } from 'react';

interface ChampProps {
  label: string;
  /** Reçoit l'identifiant à poser sur le champ, pour que le libellé soit cliquable. */
  children: (id: string) => React.ReactNode;
  aide?: React.ReactNode;
  erreur?: string | null;
  facultatif?: boolean;
}

/** Libellé + champ + aide ou erreur : même présentation dans tous les formulaires. */
export const Champ: React.FC<ChampProps> = ({ label, children, aide, erreur, facultatif }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
        {facultatif && <span className="font-normal text-ink-muted"> (facultatif)</span>}
      </label>
      {children(id)}
      {erreur ? (
        <p role="alert" className="mt-1.5 text-sm text-danger">{erreur}</p>
      ) : (
        aide && <p className="mt-1.5 text-sm text-ink-muted">{aide}</p>
      )}
    </div>
  );
};

export const CHAMP = 'champ-saisie w-full h-12 md:h-11 px-3.5 rounded-lg text-base md:text-sm';

interface ChoixProps<T extends string> {
  options: { valeur: T; libelle: string }[];
  valeur: T;
  onChange: (valeur: T) => void;
  label: string;
}

/** Choix exclusif entre deux à quatre options courtes. */
export function Choix<T extends string>({ options, valeur, onChange, label }: ChoixProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-lg bg-surface-muted border border-line p-1">
      {options.map((option) => {
        const actif = option.valeur === valeur;
        return (
          <button
            key={option.valeur}
            type="button"
            role="radio"
            aria-checked={actif}
            onClick={() => onChange(option.valeur)}
            className={`flex-auto min-h-10 whitespace-nowrap px-1.5 rounded-md text-sm transition-colors duration-150 ${
              actif ? 'bg-surface text-ink font-semibold shadow-sm ring-1 ring-line-strong dark:bg-line-strong' : 'text-ink-muted font-medium hover:text-ink'
            }`}
          >
            {option.libelle}
          </button>
        );
      })}
    </div>
  );
}
