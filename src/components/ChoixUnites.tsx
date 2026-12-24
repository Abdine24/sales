import React from 'react';
import { Check } from 'lucide-react';
import { LISTE_UNITES, type UniteId } from '../utils/unites';

/** Cases à cocher des unités de vente de la boutique (accueil et Paramètres). */
export const ChoixUnites: React.FC<{ valeur: UniteId[]; onChange: (unites: UniteId[]) => void }> = ({ valeur, onChange }) => (
  <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
    {LISTE_UNITES.map((unite) => {
      const coche = valeur.includes(unite.id);
      return (
        <button
          key={unite.id}
          type="button"
          role="checkbox"
          aria-checked={coche}
          onClick={() => onChange(coche ? valeur.filter((u) => u !== unite.id) : [...valeur, unite.id])}
          className="flex min-h-[68px] w-full items-center gap-4 px-4 py-3 text-left active:bg-surface-muted"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-ink">{unite.nom}</span>
            <span className="block text-sm text-ink-muted">{unite.exemple}</span>
          </span>
          <span
            aria-hidden
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
              coche ? 'border-accent bg-accent text-white' : 'border-line-strong bg-surface'
            }`}
          >
            {coche && <Check className="h-4 w-4 stroke-[3]" />}
          </span>
        </button>
      );
    })}
  </div>
);
