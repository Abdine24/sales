import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { formatCfa } from '../../utils/currency';
import { formatQuantite } from '../../utils/unites';
import type { Rang } from '../../utils/statistiques';

/** Cinq premiers d'une liste, avec une barre proportionnelle au montant. */
export const Classement: React.FC<{ titre: string; rangs: Rang[]; onOuvrir?: (rang: Rang) => void }> = ({ titre, rangs, onOuvrir }) => {
  const [tout, setTout] = useState(false);
  const max = rangs[0]?.montant || 1;
  return (
    <section className="-mx-4 border-y border-line bg-surface px-4 py-4 md:mx-0 md:rounded-xl md:border md:px-5">
      <h2 className="text-base font-semibold text-ink">{titre}</h2>
      <ul className="mt-1">
        {rangs.slice(0, tout ? 30 : 5).map((r) => {
          const contenu = (
            <>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3 text-base md:text-sm">
                  <span className="min-w-0 break-words text-ink">{r.nom}</span>
                  <span className="shrink-0 font-semibold text-ink">{formatCfa(r.montant)}</span>
                </span>
                <span className="mt-1.5 block h-1.5 rounded-full bg-surface-muted">
                  <span className="block h-full rounded-full bg-accent dark:bg-accent-hover" style={{ width: `${Math.max(1, (r.montant / max) * 100)}%` }} />
                </span>
                <span className="mt-1 block text-sm text-ink-muted">
                  {r.quantite != null ? `${formatQuantite(r.quantite, r.unite)} ${r.quantite > 1 ? 'vendus' : 'vendu'}` : `${r.nombre} ${r.nombre > 1 ? 'ventes' : 'vente'}`}
                </span>
              </span>
              {onOuvrir && <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" />}
            </>
          );
          return (
            <li key={r.cle}>
              {onOuvrir ? (
                <button type="button" onClick={() => onOuvrir(r)} className="flex w-full items-center gap-3 py-2.5 text-left active:opacity-60">{contenu}</button>
              ) : (
                <div className="flex items-center gap-3 py-2.5">{contenu}</div>
              )}
            </li>
          );
        })}
      </ul>
      {rangs.length > 5 && (
        <button type="button" onClick={() => setTout((t) => !t)} className="min-h-11 text-sm font-medium text-accent-ink active:opacity-60 md:min-h-9">
          {tout ? 'Réduire' : `Voir les ${Math.min(30, rangs.length)} premiers`}
        </button>
      )}
    </section>
  );
};
