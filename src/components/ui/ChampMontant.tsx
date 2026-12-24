import React from 'react';

interface ChampMontantProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  valeur: string;
  onChange: (valeur: string) => void;
}

/** Montant en francs CFA : clavier numérique et « F » dans le champ. */
export const ChampMontant: React.FC<ChampMontantProps> = ({ valeur, onChange, className = '', ...props }) => (
  <span className="relative block">
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => e.target.select()}
      className={`champ-saisie h-12 w-full rounded-lg pl-3.5 pr-9 text-base md:h-11 md:text-sm ${className}`}
      {...props}
    />
    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted">F</span>
  </span>
);
