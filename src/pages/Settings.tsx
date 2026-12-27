import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Calculator, Download, MessageCircle, ReceiptText, Ruler, Store, Warehouse } from 'lucide-react';
import type { AppSettings, Zone } from '../db/db';
import { apiGet, apiGetPublic, ApiError } from '../services/api';
import { lireReglages } from '../services/reglages';
import { useDernier } from '../hooks/useDernier';
import { useIsMobile } from '../hooks/useIsMobile';
import { LicenceSection } from '../components/LicenceSection';
import { MarcheInstallation } from '../components/InstallPrompt';
import { useDialog } from '../components/ui/DialogProvider';
import { Ligne, Liste } from '../components/ui/Liste';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';
import { Bloc, SousPage } from '../components/ui/SousPage';
import { useModeInstallation } from '../utils/installation';
import { SectionMagasins } from './parametres/SectionMagasins';
import { SectionUnites } from './parametres/SectionUnites';
import { SectionBoutique, SectionCaisse, SectionRecus, SectionWhatsapp, type ModeleFacture } from './parametres/sections';

type Section = 'boutique' | 'unites' | 'caisse' | 'recus' | 'whatsapp' | 'magasins' | 'abonnement' | 'installer';

const SECTIONS: Record<Section, { titre: string; icone: React.ComponentType<{ className?: string }> }> = {
  boutique: { titre: 'Ma boutique', icone: Store },
  unites: { titre: 'Unités de mesure', icone: Ruler },
  magasins: { titre: 'Magasins', icone: Warehouse },
  caisse: { titre: 'Caisse', icone: Calculator },
  recus: { titre: 'Reçus et factures', icone: ReceiptText },
  whatsapp: { titre: 'WhatsApp', icone: MessageCircle },
  abonnement: { titre: 'Abonnement', icone: CalendarClock },
  installer: { titre: "Installer l'application", icone: Download },
};

export const Settings: React.FC = () => {
  const { alert, toast } = useDialog();
  const mobile = useIsMobile(767);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [modeles, setModeles] = useState<ModeleFacture[]>([]);
  const [section, setSection] = useState<Section | null>(null);
  const [installer, setInstaller] = useState(false);
  const affichee = useDernier(section);
  const installation = useModeInstallation();

  const reload = useCallback(async () => {
    try {
      const [s, z] = await Promise.all([lireReglages(), apiGet<Zone[]>('/zones')]);
      setSettings(s);
      setZones(z);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : 'Impossible de charger les réglages.');
    }
  }, [alert]);

  useEffect(() => {
    reload();
    // Sans modèle de facture, tout le reste des réglages doit marcher quand même.
    apiGetPublic<ModeleFacture[]>('/plateforme/templates/public').then((m) => setModeles(m || [])).catch(() => {});
  }, [reload]);

  if (!settings) return <PageSkeleton variant="form" />;

  const appliquer = (nouveaux: AppSettings) => {
    setSettings(nouveaux);
    window.dispatchEvent(new Event('app-settings-updated'));
  };
  const enregistre = (nouveaux: AppSettings) => {
    appliquer(nouveaux);
    if (mobile) setSection(null);
    toast('Réglages enregistrés.');
  };

  const unites = settings.unites ?? [];
  const resume: Partial<Record<Section, string>> = {
    unites: ['Pièce', ...unites.map((u) => u.nom)].join(', '),
    caisse: `Remise ${settings.afficher_remise === false ? 'masquée' : 'proposée'}, bip ${settings.sound_enabled === false ? 'coupé' : 'activé'}`,
    recus: settings.print_format_default === 'a4' ? 'Facture A4' : 'Ticket',
    whatsapp: settings.whatsapp_enabled ? 'Message personnalisé' : 'Message habituel',
    magasins: zones.length > 1 ? `${zones.length} magasins` : zones[0]?.nom ?? 'Un seul magasin',
  };
  const groupes: { titre: string; sections: Section[] }[] = [
    { titre: 'Stock et vente', sections: ['unites', 'magasins', 'caisse'] },
    { titre: 'Documents', sections: ['recus', 'whatsapp'] },
    { titre: 'Application', sections: installation ? ['abonnement', 'installer'] : ['abonnement'] },
  ];
  const ouvrir = (s: Section) => (s === 'installer' ? setInstaller(true) : setSection(s));

  const contenu = (s: Section) => {
    const props = { settings, onEnregistre: enregistre };
    switch (s) {
      case 'boutique':
        return <SectionBoutique {...props} onLogo={(logo_url) => appliquer({ ...settings, logo_url: logo_url || undefined })} />;
      case 'unites':
        return <SectionUnites unites={unites} onChange={reload} />;
      case 'caisse':
        return <SectionCaisse {...props} />;
      case 'recus':
        return <SectionRecus {...props} modeles={modeles} />;
      case 'whatsapp':
        return <SectionWhatsapp {...props} />;
      case 'magasins':
        return (
          <SectionMagasins
            zones={zones}
            onChange={async () => {
              setZones(await apiGet<Zone[]>('/zones'));
              window.dispatchEvent(new Event('app-settings-updated'));
            }}
          />
        );
      default:
        return <Bloc><LicenceSection /></Bloc>;
    }
  };

  // À l'ordinateur, une rubrique est toujours ouverte à côté de la liste.
  const active = mobile ? null : section ?? 'boutique';
  const adresse = [settings.localite, settings.telephone].filter(Boolean).join(' · ');

  return (
    <>
      <PageHeader titre="Paramètres" />
      <div className="md:grid md:grid-cols-[19rem_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="space-y-6">
          <Liste>
            <Ligne
              avant={
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-white">
                  <img src={settings.logo_url || 'pwa-192x192.png'} alt="" className="h-full w-full object-contain" />
                </span>
              }
              titre={<span className="text-lg font-semibold md:text-base">{settings.nom_site || 'Ma boutique'}</span>}
              detail={adresse || 'Nom, logo, téléphone, adresse'}
              actif={active === 'boutique'}
              onClick={() => ouvrir('boutique')}
            />
          </Liste>
          {groupes.map((groupe) => (
            <section key={groupe.titre} aria-label={groupe.titre} className="space-y-2">
              <h2 className="text-sm font-medium text-ink-muted">{groupe.titre}</h2>
              <Liste>
                {groupe.sections.map((s) => {
                  const { titre, icone: Icone } = SECTIONS[s];
                  return (
                    <Ligne
                      key={s}
                      avant={<Icone className="h-6 w-6 shrink-0 stroke-[1.75] text-ink-muted md:h-5 md:w-5" />}
                      titre={titre}
                      detail={resume[s]}
                      actif={active === s}
                      onClick={() => ouvrir(s)}
                    />
                  );
                })}
              </Liste>
            </section>
          ))}
        </div>

        {active && (
          <section aria-label={SECTIONS[active].titre} className="rounded-xl border border-line bg-surface p-6">
            <div className="max-w-xl">
              <h2 className="mb-5 text-lg font-semibold text-ink">{SECTIONS[active].titre}</h2>
              <React.Fragment key={active}>{contenu(active)}</React.Fragment>
            </div>
          </section>
        )}
      </div>

      {mobile && (
        <SousPage isOpen={section !== null} onClose={() => setSection(null)} title={affichee ? SECTIONS[affichee].titre : ''}>
          {affichee && contenu(affichee)}
        </SousPage>
      )}
      <MarcheInstallation isOpen={installer} onClose={() => setInstaller(false)} />
    </>
  );
};
