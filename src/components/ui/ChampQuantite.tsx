import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { arrondiQuantite, formatQuantite, parseQuantite, quantiteEnTexte, raccourcis as raccourcisDe, seFractionne, symbole } from '../../utils/unites';

interface ChampQuantiteProps {
  id?: string;
  unite?: string | null;
  /** Texte saisi (et non un nombre) : « 1, » doit pouvoir s'écrire en route vers « 1,5 ». */
  valeur: string;
  onChange: (valeur: string) => void;
  /** Quantité maximale : les boutons ne la dépassent pas. */
  max?: number;
  autoFocus?: boolean;
  /** Affiche les quantités courantes (250 g, 1 kg…). */
  raccourcis?: boolean;
}

/** Quantité : boutons − et + autour d'un champ, unité affichée dans le champ. */
export const ChampQuantite: React.FC<ChampQuantiteProps> = ({ id, unite, valeur, onChange, max = Infinity, autoFocus, raccourcis = true }) => {
  const nom = symbole(unite);
  // « sac de 50 kg » ne tient pas à côté du nombre : il passe dessous.
  const dessous = nom.length > 5;
  const propositions = raccourcis ? raccourcisDe(unite) : [];
  const actuelle = parseQuantite(valeur);
  const changer = (delta: number) => {
    const base = Number.isNaN(actuelle) ? 0 : actuelle;
    onChange(quantiteEnTexte(Math.min(max, Math.max(0, arrondiQuantite(base + delta)))));
  };
  const bouton = 'flex h-full w-12 shrink-0 items-center justify-center text-ink active:bg-surface-muted disabled:opacity-35';

  return (
    <div>
      <div className={`champ-saisie flex ${dessous ? 'h-16' : 'h-12'} items-stretch overflow-hidden rounded-lg !p-0 focus-within:border-accent`}>
        <button type="button" onClick={() => changer(-1)} disabled={!(actuelle > 0)} aria-label="Diminuer" className={`${bouton} border-r border-line`}>
          <Minus className="h-5 w-5" />
        </button>
        <span className="relative flex min-w-0 flex-1 flex-col items-center justify-center">
          <input
            id={id}
            type="text"
            inputMode={seFractionne(unite) ? 'decimal' : 'numeric'}
            autoComplete="off"
            data-focus-initial={autoFocus || undefined}
            value={valeur}
            onChange={(e) => onChange(e.target.value)}
            onFocus={(e) => e.target.select()}
            aria-label={id ? undefined : 'Quantité'}
            className={`w-full bg-transparent text-center text-lg font-semibold text-ink outline-none ${dessous ? 'h-9 px-2 pt-1' : `h-full ${nom ? 'px-14' : 'px-2'}`}`}
          />
          {nom && (
            <span className={`pointer-events-none text-ink-muted ${dessous ? 'max-w-full truncate px-2 pb-1.5 text-sm' : 'absolute right-3 top-1/2 -translate-y-1/2 text-base'}`}>{nom}</span>
          )}
        </span>
        <button type="button" onClick={() => changer(1)} disabled={actuelle >= max} aria-label="Augmenter" className={`${bouton} border-l border-line`}>
          <Plus className="h-5 w-5" />
        </button>
      </div>
      {propositions.length > 0 && (
        <div className="mt-2 grid grid-cols-4 gap-2">
          {propositions.map((r) => (
            <button
              key={r.valeur}
              type="button"
              disabled={r.valeur > max}
              onClick={() => onChange(quantiteEnTexte(r.valeur))}
              aria-label={formatQuantite(r.valeur, unite)}
              className={`h-11 rounded-lg border text-sm font-medium disabled:opacity-35 md:h-9 ${
                actuelle === r.valeur ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line-strong bg-surface text-ink active:bg-surface-muted'
              }`}
            >
              {r.libelle}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
