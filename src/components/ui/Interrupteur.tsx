import React from 'react';

interface InterrupteurProps {
  label: string;
  aide?: React.ReactNode;
  actif: boolean;
  onChange: (actif: boolean) => void;
}

/** Réglage oui / non : toute la ligne se touche. */
export const Interrupteur: React.FC<InterrupteurProps> = ({ label, aide, actif, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={actif}
    onClick={() => onChange(!actif)}
    className="flex min-h-14 w-full items-center gap-4 py-2.5 text-left md:min-h-12"
  >
    <span className="min-w-0 flex-1">
      <span className="block text-base text-ink md:text-sm md:font-medium">{label}</span>
      {aide && <span className="mt-0.5 block text-sm text-ink-muted">{aide}</span>}
    </span>
    <span aria-hidden className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 ${actif ? 'bg-accent' : 'bg-line-strong'}`}>
      <span className={`h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-150 ease-out ${actif ? 'translate-x-5' : ''}`} />
    </span>
  </button>
);
