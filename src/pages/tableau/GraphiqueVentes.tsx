import React, { useRef, useState } from 'react';
import { formatCfa, formatCfaCompact } from '../../utils/currency';
import type { Colonne } from '../../utils/statistiques';

const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1);
const nombreVentes = (n: number) => `${n} ${n > 1 ? 'ventes' : 'vente'}`;

/** Graduations rondes : 0, 5 000, 10 000… */
function graduations(max: number): number[] {
  if (max <= 0) return [0];
  const brut = max / 3;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * puissance).find((p) => p >= brut)!;
  return Array.from({ length: Math.ceil(max / pas) + 1 }, (_, i) => i * pas);
}

/** Ventes au fil de la période. On glisse le doigt ou la souris pour lire chaque colonne. */
export const GraphiqueVentes: React.FC<{ colonnes: Colonne[] }> = ({ colonnes }) => {
  const zone = useRef<HTMLDivElement>(null);
  const [choisie, setChoisie] = useState<number | null>(null);
  const [tableau, setTableau] = useState(false);

  const ticks = graduations(Math.max(0, ...colonnes.map((c) => c.montant)));
  const haut = ticks[ticks.length - 1] || 1;
  const meilleure = colonnes.reduce((m, c, i) => (c.montant > (colonnes[m]?.montant ?? 0) ? i : m), 0);
  const lue = choisie !== null && choisie < colonnes.length ? choisie : meilleure;
  const c = colonnes[lue];
  const pasLibelle = Math.ceil(colonnes.length / 7);

  const viser = (event: React.PointerEvent) => {
    const cadre = zone.current!.getBoundingClientRect();
    const i = Math.floor(((event.clientX - cadre.left) / cadre.width) * colonnes.length);
    setChoisie(Math.min(colonnes.length - 1, Math.max(0, i)));
  };

  if (!c) return null;
  return (
    <figure>
      <figcaption className="flex min-h-10 items-start justify-between gap-3 text-sm text-ink-muted" aria-live="polite">
        <span>{majuscule(c.long)}{choisie === null && c.montant > 0 && colonnes.length > 1 && ' (le plus fort)'}</span>
        <span className="shrink-0 text-right">
          <span className="font-semibold text-ink">{formatCfa(c.montant)}</span>, {nombreVentes(c.nombre)}
        </span>
      </figcaption>

      {tableau ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-ink-muted">
              <th className="py-2 font-medium">Moment</th>
              <th className="py-2 text-right font-medium">Ventes</th>
              <th className="py-2 text-right font-medium">Montant</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line tabular-nums">
            {colonnes.map((x) => (
              <tr key={x.cle}>
                <td className="py-2 text-ink">{majuscule(x.long)}</td>
                <td className="py-2 text-right text-ink-muted">{x.nombre}</td>
                <td className="py-2 text-right text-ink">{formatCfa(x.montant)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="flex gap-2 pt-2">
          <div className="relative h-40 w-12 shrink-0 text-right text-xs tabular-nums text-ink-muted md:h-48" aria-hidden>
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(t / haut) * 100}%` }}>{formatCfaCompact(t).replace(/\s?F$/, '')}</span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div
              ref={zone}
              role="img"
              tabIndex={0}
              aria-label={`Graphique des ventes, ${colonnes.length} colonnes. Flèches gauche et droite pour lire chacune.`}
              onPointerDown={viser}
              onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && viser(e)}
              onPointerLeave={(e) => e.pointerType === 'mouse' && setChoisie(null)}
              onKeyDown={(e) => {
                const delta = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                if (!delta) return;
                e.preventDefault();
                setChoisie(Math.min(colonnes.length - 1, Math.max(0, lue + delta)));
              }}
              className="relative flex h-40 touch-pan-y select-none md:h-48"
            >
              {ticks.map((t) => (
                <span key={t} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(t / haut) * 100}%` }} />
              ))}
              {colonnes.map((x, i) => (
                <span key={x.cle} className={`relative flex h-full flex-1 items-end justify-center px-px ${i === choisie ? 'bg-surface-muted' : ''}`}>
                  <span
                    className={`w-full max-w-6 rounded-t bg-accent transition-opacity duration-150 dark:bg-accent-hover ${choisie !== null && i !== choisie ? 'opacity-45' : ''}`}
                    style={{ height: x.montant > 0 ? `max(2px, ${(x.montant / haut) * 100}%)` : 0 }}
                  />
                </span>
              ))}
            </div>
            <div className="mt-1.5 flex text-xs text-ink-muted" aria-hidden>
              {colonnes.map((x, i) => (
                <span key={x.cle} className="flex h-4 min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap">{i % pasLibelle === 0 ? x.court : ''}</span>
              ))}
            </div>
          </div>
        </div>
      )}
      <button type="button" onClick={() => setTableau((t) => !t)} className="mt-1 min-h-11 text-sm font-medium text-accent-ink active:opacity-60 md:min-h-9">
        {tableau ? 'Voir le graphique' : 'Voir les chiffres'}
      </button>
    </figure>
  );
};
