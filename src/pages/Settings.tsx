import React, { useCallback, useEffect, useState } from 'react';
import type { AppSettings, Zone } from '../db/db';
import { apiGet, apiGetPublic, ApiError } from '../services/api';
import { useDernier } from '../hooks/useDernier';
import { LicenceSection } from '../components/LicenceSection';
import { MarcheInstallation } from '../components/InstallPrompt';
import { useDialog } from '../components/ui/DialogProvider';
import { Ligne, Liste } from '../components/ui/Liste';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';
import { useModeInstallation } from '../utils/installation';
import { unitesActives } from '../utils/unites';
import { SectionMagasins } from './parametres/SectionMagasins';
import { SectionBoutique, SectionCaisse, SectionRecus, SectionUnites, SectionWhatsapp, type ModeleFacture } from './parametres/sections';

type Section = 'boutique' | 'unites' | 'caisse' | 'recus' | 'whatsapp' | 'magasins' | 'abonnement' | 'installer';

const TITRES: Record<Section, string> = {
  boutique: 'Ma boutique',
  unites: 'Unités de vente',
  caisse: 'Caisse',
  recus: 'Reçus et factures',
  whatsapp: 'WhatsApp',
  magasins: 'Magasins',
  abonnement: 'Abonnement',
  installer: "Installer l'application",
};

export const Settings: React.FC = () => {
  const { alert, toast } = useDialog();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [modeles, setModeles] = useState<ModeleFacture[]>([]);
  const [section, setSection] = useState<Section | null>(null);
  const affichee = useDernier(section);
  const installation = useModeInstallation();

  const reload = useCallback(async () => {
    try {
      const [s, z] = await Promise.all([apiGet<AppSettings>('/settings'), apiGet<Zone[]>('/zones')]);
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
    setSection(null);
    toast('Réglages enregistrés.');
  };

  const resume: Partial<Record<Section, string>> = {
    boutique: settings.nom_site,
    unites: unitesActives(settings.unites).map((u) => u.nom.toLowerCase()).join(', ').replace(/^./, (c) => c.toUpperCase()),
    caisse: `Remise ${settings.afficher_remise === false ? 'masquée' : 'proposée'}, bip ${settings.sound_enabled === false ? 'coupé' : 'activé'}`,
    recus: settings.print_format_default === 'a4' ? 'Facture A4' : 'Ticket',
    whatsapp: settings.whatsapp_enabled ? 'Message personnalisé' : 'Message habituel',
    magasins: zones.length > 1 ? `${zones.length} magasins` : zones[0]?.nom ?? 'Un seul magasin',
  };
  const groupes: Section[][] = [['boutique', 'unites', 'magasins'], ['caisse', 'recus', 'whatsapp'], installation ? ['abonnement', 'installer'] : ['abonnement']];
  const props = { settings, onEnregistre: enregistre };

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader titre="Paramètres" />
      {groupes.map((groupe) => (
        <Liste key={groupe[0]}>
          {groupe.map((s) => <Ligne key={s} titre={TITRES[s]} detail={resume[s]} onClick={() => setSection(s)} />)}
        </Liste>
      ))}

      <Modal isOpen={section !== null && section !== 'installer'} onClose={() => setSection(null)} title={affichee ? TITRES[affichee] : ''} maxWidth="md">
        {affichee === 'boutique' && (
          <SectionBoutique {...props} onLogo={(logo_url) => appliquer({ ...settings, logo_url: logo_url || undefined })} />
        )}
        {affichee === 'unites' && <SectionUnites {...props} />}
        {affichee === 'caisse' && <SectionCaisse {...props} />}
        {affichee === 'recus' && <SectionRecus {...props} modeles={modeles} />}
        {affichee === 'whatsapp' && <SectionWhatsapp {...props} />}
        {affichee === 'magasins' && (
          <SectionMagasins
            zones={zones}
            onChange={async () => {
              setZones(await apiGet<Zone[]>('/zones'));
              window.dispatchEvent(new Event('app-settings-updated'));
            }}
          />
        )}
        {affichee === 'abonnement' && <LicenceSection />}
      </Modal>
      <MarcheInstallation isOpen={section === 'installer'} onClose={() => setSection(null)} />
    </div>
  );
};
