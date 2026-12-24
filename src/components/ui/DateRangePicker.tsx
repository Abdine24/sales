import React, { useState } from 'react';
import { Calendar, Check, ChevronDown } from 'lucide-react';
import { PERIODES, aujourdhui, nomPeriode } from '../../utils/dates';
import { Button } from './Button';
import { CHAMP, Champ } from './Champ';
import { Modal } from './Modal';

export interface DateRangePickerProps {
  startDate: string; // AAAA-MM-JJ
  endDate: string; // AAAA-MM-JJ
  onChange: (startDate: string, endDate: string) => void;
  align?: 'left' | 'right';
  className?: string;
  placeholder?: string;
}

/** Choix d'une période : périodes courantes en un geste, ou deux dates avec le calendrier du téléphone. */
export const DateRangePicker: React.FC<DateRangePickerProps> = ({ startDate, endDate, onChange, className = '' }) => {
  const [ouvert, setOuvert] = useState(false);
  const [debut, setDebut] = useState(startDate);
  const [fin, setFin] = useState(endDate);

  const ouvrir = () => {
    setDebut(startDate);
    setFin(endDate);
    setOuvert(true);
  };
  const choisir = (d: string, f: string) => {
    onChange(d <= f ? d : f, d <= f ? f : d);
    setOuvert(false);
  };

  return (
    <div className={className}>
      <button
        type="button"
        onClick={ouvrir}
        aria-haspopup="dialog"
        className="champ-saisie inline-flex h-11 w-full items-center gap-2 rounded-lg px-3.5 text-sm font-medium text-ink active:bg-surface-muted md:h-10"
      >
        <Calendar className="h-4 w-4 shrink-0 text-ink-muted" />
        <span className="flex-1 whitespace-nowrap text-left">{nomPeriode(startDate, endDate)}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
      </button>

      <Modal isOpen={ouvert} onClose={() => setOuvert(false)} title="Période" maxWidth="sm">
        <ul className="-mx-4 divide-y divide-line border-y border-line sm:mx-0">
          {PERIODES.map((p) => {
            const c = p.calcul();
            const actif = c.debut === startDate && c.fin === endDate;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => choisir(c.debut, c.fin)}
                  className={`flex min-h-12 w-full items-center justify-between px-4 text-left text-base active:bg-surface-muted md:min-h-11 md:text-sm ${
                    actif ? 'font-semibold text-accent-ink' : 'text-ink'
                  }`}
                >
                  {p.libelle}
                  {actif && <Check className="h-5 w-5" />}
                </button>
              </li>
            );
          })}
        </ul>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (debut && fin) choisir(debut, fin);
          }}
          className="space-y-4 pt-5"
        >
          <div className="grid grid-cols-2 gap-3">
            <Champ label="Du">
              {(id) => <input id={id} type="date" required max={aujourdhui()} value={debut} onChange={(e) => setDebut(e.target.value)} className={CHAMP} />}
            </Champ>
            <Champ label="Au">
              {(id) => <input id={id} type="date" required max={aujourdhui()} value={fin} onChange={(e) => setFin(e.target.value)} className={CHAMP} />}
            </Champ>
          </div>
          <Button type="submit" size="lg" variant="secondary" className="w-full">Afficher ces dates</Button>
        </form>
      </Modal>
    </div>
  );
};
