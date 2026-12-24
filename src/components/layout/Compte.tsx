import React, { useState } from 'react';
import { ChevronRight, Download, LogOut } from 'lucide-react';
import type { Personnel, Zone } from '../../db/db';
import { roleLabel } from '../../services/localAuth';
import type { ThemeMode } from '../../utils/theme';
import { useModeInstallation } from '../../utils/installation';
import { MarcheInstallation } from '../InstallPrompt';
import { Choix } from '../ui/Champ';

export interface CompteProps {
  personnel: Personnel;
  theme: ThemeMode;
  onTheme: (theme: ThemeMode) => void;
  zones: Zone[];
  activeZoneId: number | null;
  onZoneChange: (zoneId: number | null) => void;
  onLogout: () => void;
}

export const initiales = (nom: string) =>
  nom.trim().split(/\s+/).slice(0, 2).map((mot) => mot[0]?.toUpperCase() ?? '').join('') || '?';

export const Avatar: React.FC<{ nom: string; className?: string }> = ({ nom, className = 'w-8 h-8 text-xs' }) => (
  <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent-ink ${className}`}>
    {initiales(nom)}
  </span>
);

export const ChoixMagasin: React.FC<Pick<CompteProps, 'zones' | 'activeZoneId' | 'onZoneChange' | 'personnel'> & { className?: string }> = ({
  zones, activeZoneId, onZoneChange, personnel, className = '',
}) => {
  const admin = personnel.role === 'admin';
  return (
    <select
      value={activeZoneId ?? ''}
      disabled={!admin}
      onChange={(e) => onZoneChange(e.target.value ? Number(e.target.value) : null)}
      aria-label="Magasin affiché"
      className={`champ-saisie rounded-lg px-3 ${className}`}
    >
      {admin && <option value="">Tous les magasins</option>}
      {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.nom}</option>)}
    </select>
  );
};

/** Contenu du compte : feuille au téléphone, menu à l'ordinateur. */
export const Compte: React.FC<CompteProps> = (props) => {
  const { personnel, theme, onTheme, zones, onLogout } = props;
  const mode = useModeInstallation();
  const [installation, setInstallation] = useState(false);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Avatar nom={personnel.nom} className="w-11 h-11 text-sm" />
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-ink">{personnel.nom}</p>
          <p className="truncate text-sm text-ink-muted">{roleLabel(personnel.role)}</p>
        </div>
      </div>

      {zones.length > 1 && (
        <div className="md:hidden">
          <p className="mb-1.5 text-sm font-medium text-ink">Magasin</p>
          <ChoixMagasin {...props} className="h-12 w-full" />
        </div>
      )}

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink">Thème</p>
        <Choix
          label="Thème"
          valeur={theme}
          onChange={onTheme}
          options={[{ valeur: 'light', libelle: 'Clair' }, { valeur: 'dark', libelle: 'Sombre' }]}
        />
      </div>

      <div className="-mx-1 divide-y divide-line border-t border-line">
        {mode && (
          <button
            type="button"
            onClick={() => setInstallation(true)}
            className="flex min-h-[52px] w-full items-center gap-3 px-1 text-left text-base font-medium text-ink active:bg-surface-muted md:min-h-11 md:text-sm"
          >
            <Download className="h-5 w-5 text-ink-muted" />
            <span className="flex-1">Installer l'application</span>
            <ChevronRight className="h-5 w-5 text-ink-muted" />
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="flex min-h-[52px] w-full items-center gap-3 px-1 text-left text-base font-medium text-danger active:bg-surface-muted md:min-h-11 md:text-sm"
        >
          <LogOut className="h-5 w-5" />
          Se déconnecter
        </button>
      </div>

      <MarcheInstallation isOpen={installation} onClose={() => setInstallation(false)} />
    </div>
  );
};
