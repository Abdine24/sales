import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Sidebar, NavPage } from './Sidebar';
import { BottomNav } from './BottomNav';
import { Topbar } from './Topbar';
import { titrePage } from './navItems';
import { canAccess, firstAllowedPage } from '../../services/localAuth';
import { signOutSupabase } from '../../services/supabaseAuth';
import type { Personnel, AppSettings, Zone } from '../../db/db';
import { apiGet } from '../../services/api';
import { appliquerTheme, lireTheme, type ThemeMode } from '../../utils/theme';
import { allerPage, ecouterPage, pageInitiale } from '../../utils/retour';
import { ActionsPageContext } from '../ui/PageHeader';
import { ChoixActivite } from '../ChoixActivite';

interface AppLayoutProps {
  personnel: Personnel;
  children: (props: {
    currentPage: NavPage;
    setCurrentPage: (page: NavPage) => void;
    activeZoneId: number | null;
  }) => React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children, personnel }) => {
  // Après un rechargement, on revient sur la même page (gardée dans l'historique du navigateur).
  const [currentPage, setPage] = useState<NavPage>(() => {
    const precedente = pageInitiale();
    return (precedente && canAccess(personnel, precedente) ? precedente : firstAllowedPage(personnel)) as NavPage;
  });
  const [zones, setZones] = useState<Zone[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activeZoneId, setActiveZoneId] = useState<number | null>(personnel.role === 'admin' ? null : personnel.zone_id || null);
  const [theme, setTheme] = useState<ThemeMode>(lireTheme);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const premierePage = useRef(currentPage);

  const setCurrentPage = useCallback((page: NavPage) => {
    if (!canAccess(personnel, page)) return;
    // Toucher l'onglet déjà ouvert remonte en haut de la page, comme dans une application native.
    mainRef.current?.scrollTo({ top: 0 });
    allerPage(page);
    setPage(page);
  }, [personnel]);

  useEffect(() => {
    allerPage(premierePage.current, true);
    return ecouterPage((page) => {
      if (page && canAccess(personnel, page)) setPage(page as NavPage);
    });
  }, [personnel]);

  const handleLogout = async () => {
    await signOutSupabase();
    window.location.reload();
  };

  const reloadSettings = useCallback(() => {
    apiGet<AppSettings>('/settings')
      .then((s) => {
        setSettings(s);
        // Lu par le bip du scanner (utils/barcode.ts), hors de React.
        localStorage.setItem('app_sound_enabled', String(s.sound_enabled !== false));
      })
      .catch(() => {});
    apiGet<Zone[]>('/zones').then(setZones).catch(() => {});
  }, []);

  useEffect(() => {
    reloadSettings();
    window.addEventListener('app-settings-updated', reloadSettings);
    return () => window.removeEventListener('app-settings-updated', reloadSettings);
  }, [reloadSettings]);

  useEffect(() => {
    document.title = settings?.nom_site ? `${titrePage(currentPage)} · ${settings.nom_site}` : 'iVente Pro';
  }, [settings?.nom_site, currentPage]);

  const changerTheme = (nouveau: ThemeMode) => {
    appliquerTheme(nouveau, true);
    setTheme(nouveau);
  };

  // Première ouverture par l'administrateur : on lui demande ce qu'il vend (pièce, kilo, litre,
  // mètre). Modifiable ensuite à tout moment dans Paramètres.
  if (settings && !settings.unites && personnel.role === 'admin') {
    return <ChoixActivite boutique={settings.nom_site === 'iVente Pro' ? undefined : settings.nom_site} onTermine={setSettings} />;
  }

  return (
    // 100dvh et non 100vh : la hauteur suit la barre d'adresse rétractable du navigateur.
    // Les encoches latérales (paysage) sont absorbées ici, une fois pour toute l'application.
    <div className="flex h-[100dvh] overflow-hidden bg-canvas pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] font-sans text-ink">
      <div className="hidden md:flex">
        <Sidebar currentPage={currentPage} onNavigate={setCurrentPage} role={personnel.role} settings={settings} />
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar
          titre={titrePage(currentPage)}
          onActionsRef={setActions}
          personnel={personnel}
          theme={theme}
          onTheme={changerTheme}
          onLogout={handleLogout}
          zones={zones}
          activeZoneId={activeZoneId}
          onZoneChange={(zoneId) => personnel.role === 'admin' && setActiveZoneId(zoneId)}
        />
        <main ref={mainRef} className="scroll-area min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-4 pb-bottom-nav md:space-y-6 md:p-6">
          <ActionsPageContext.Provider value={actions}>
            {children({ currentPage, setCurrentPage, activeZoneId })}
          </ActionsPageContext.Provider>
        </main>
      </div>

      <BottomNav currentPage={currentPage} onNavigate={setCurrentPage} role={personnel.role} />
    </div>
  );
};
