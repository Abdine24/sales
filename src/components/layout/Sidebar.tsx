import React, { useEffect, useMemo, useState } from 'react';
import type { PersonnelRole, AppSettings, Licence } from '../../db/db';
import { canAccess } from '../../services/localAuth';
import { apiGet } from '../../services/api';
import { evaluateLicenceStatus } from '../../utils/license';
import { SIDEBAR_ORDER, type NavPage } from './navItems';

export type { NavPage } from './navItems';

interface SidebarProps {
  currentPage: NavPage;
  onNavigate: (page: NavPage) => void;
  role: PersonnelRole;
  settings: AppSettings | null;
}

/** Menu de l'ordinateur. Entre 768 et 1023 px, il se réduit de lui-même à ses icônes. */
export const Sidebar: React.FC<SidebarProps> = ({ currentPage, onNavigate, role, settings }) => {
  const [licence, setLicence] = useState<Licence | null>(null);

  useEffect(() => {
    if (role === 'admin') apiGet<Licence | null>('/licence').then(setLicence).catch(() => {});
  }, [role]);

  const jours = useMemo(() => evaluateLicenceStatus(licence).daysRemaining, [licence]);
  const boutique = settings?.nom_site || 'iVente Pro';

  return (
    <aside className="flex h-full w-[68px] shrink-0 flex-col border-r border-line bg-surface p-3 lg:w-60">
      <div className="mb-3 flex h-10 items-center gap-2.5 lg:px-1.5">
        <img src={settings?.logo_url || 'pwa-192x192.png'} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover max-lg:mx-auto" />
        <p className="line-clamp-2 min-w-0 break-words text-sm font-semibold leading-tight text-ink max-lg:sr-only" title={boutique}>{boutique}</p>
      </div>

      <nav aria-label="Navigation principale" className="flex-1 space-y-0.5 overflow-y-auto">
        {SIDEBAR_ORDER.filter((item) => canAccess({ role }, item.id)).map((item) => {
          const Icon = item.icon;
          const actif = currentPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={actif ? 'page' : undefined}
              title={item.label}
              className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 max-lg:justify-center max-lg:px-0 ${
                actif ? 'bg-accent-soft font-semibold text-accent-ink' : 'font-medium text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="truncate max-lg:sr-only">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {licence && (
        <p className={`border-t border-line px-1.5 pt-3 text-xs max-lg:hidden ${jours <= 15 ? 'font-semibold text-danger' : 'text-ink-muted'}`}>
          Abonnement : {jours} {jours > 1 ? 'jours restants' : 'jour restant'}
        </p>
      )}
    </aside>
  );
};
