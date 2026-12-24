import React, { useEffect, useState } from 'react';
import { ChevronRight, Menu } from 'lucide-react';
import type { PersonnelRole } from '../../db/db';
import { canAccess } from '../../services/localAuth';
import { Modal } from '../ui/Modal';
import { BOTTOM_NAV_ORDER, type NavPage } from './navItems';

/** Nombre d'onglets visibles avant de basculer le reste dans la feuille « Plus ». */
const MAX_TABS = 4;

interface BottomNavProps {
  currentPage: NavPage;
  onNavigate: (page: NavPage) => void;
  role: PersonnelRole;
}

/**
 * Barre d'onglets du téléphone : cinq cibles au plus, à portée du pouce, dans l'ordre d'usage
 * (la caisse d'abord). Le reste est dans « Plus ».
 */
export const BottomNav: React.FC<BottomNavProps> = ({ currentPage, onNavigate, role }) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const allowed = BOTTOM_NAV_ORDER.filter((item) => canAccess({ role }, item.id));
  const needsMore = allowed.length > MAX_TABS + 1;
  const tabs = needsMore ? allowed.slice(0, MAX_TABS) : allowed;
  const overflow = needsMore ? allowed.slice(MAX_TABS) : [];
  // Une page de « Plus » allume cet onglet : on sait toujours où l'on est.
  const currentInOverflow = overflow.some((item) => item.id === currentPage);

  useEffect(() => {
    setMoreOpen(false);
  }, [currentPage]);

  const onglet = (actif: boolean) =>
    `flex flex-1 min-w-0 h-14 flex-col items-center justify-center gap-0.5 active:opacity-60 ${actif ? 'text-accent-ink' : 'text-ink-muted'}`;
  const libelle = (actif: boolean) => `max-w-full truncate text-[11px] leading-4 ${actif ? 'font-semibold' : 'font-medium'}`;

  return (
    <>
      <Modal isOpen={moreOpen} onClose={() => setMoreOpen(false)} title="Plus" maxWidth="sm">
        <div className="-mx-4 divide-y divide-line border-y border-line">
          {overflow.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onNavigate(item.id);
                }}
                aria-current={currentPage === item.id ? 'page' : undefined}
                className={`flex min-h-14 w-full items-center gap-4 px-4 text-left text-base font-medium active:bg-surface-muted ${
                  currentPage === item.id ? 'text-accent-ink' : 'text-ink'
                }`}
              >
                <Icon className="h-6 w-6 shrink-0" />
                <span className="flex-1">{item.label}</span>
                <ChevronRight className="h-5 w-5 text-ink-muted" />
              </button>
            );
          })}
        </div>
      </Modal>

      <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface safe-bottom md:hidden">
        <div className="flex">
          {tabs.map((item) => {
            const Icon = item.icon;
            const actif = currentPage === item.id;
            return (
              <button key={item.id} type="button" onClick={() => onNavigate(item.id)} aria-current={actif ? 'page' : undefined} className={onglet(actif)}>
                <Icon className={`h-6 w-6 ${actif ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span className={libelle(actif)}>{item.short}</span>
              </button>
            );
          })}
          {needsMore && (
            <button type="button" onClick={() => setMoreOpen(true)} aria-expanded={moreOpen} className={onglet(currentInOverflow)}>
              <Menu className={`h-6 w-6 ${currentInOverflow ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
              <span className={libelle(currentInOverflow)}>Plus</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
};
