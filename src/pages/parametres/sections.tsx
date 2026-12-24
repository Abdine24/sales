import React, { useRef, useState } from 'react';
import type { AppSettings } from '../../db/db';
import { apiDelete, apiPost, apiPut, ApiError } from '../../services/api';
import { ChoixUnites } from '../../components/ChoixUnites';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ, Choix } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { Interrupteur } from '../../components/ui/Interrupteur';
import { playScanBeep } from '../../utils/barcode';
import { fileToLogoDataUrl } from '../../utils/logoImage';
import type { UniteId } from '../../utils/unites';

export interface ModeleFacture {
  id: string;
  nom: string;
  description: string;
}

export interface SectionProps {
  settings: AppSettings;
  /** Réglages renvoyés par le serveur après enregistrement. */
  onEnregistre: (settings: AppSettings) => void;
}

/** Formulaire d'une section : n'envoie que ses propres champs, le serveur garde les autres. */
const Formulaire: React.FC<{
  donnees: () => Partial<AppSettings>;
  onEnregistre: (settings: AppSettings) => void;
  invalide?: boolean;
  children: React.ReactNode;
}> = ({ donnees, onEnregistre, invalide, children }) => {
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setErreur('');
        setEnvoi(true);
        try {
          onEnregistre(await apiPut<AppSettings>('/settings', donnees()));
        } catch (err) {
          setErreur(err instanceof ApiError ? err.message : "Les réglages n'ont pas pu être enregistrés.");
        } finally {
          setEnvoi(false);
        }
      }}
      className="space-y-5"
    >
      {children}
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi} disabled={invalide}>Enregistrer</Button>
    </form>
  );
};

export const SectionBoutique: React.FC<SectionProps & { onLogo: (logo: string) => void }> = ({ settings, onEnregistre, onLogo }) => {
  const [v, setV] = useState({
    nom_site: settings.nom_site || '',
    telephone: settings.telephone || '',
    localite: settings.localite || '',
    slogan: settings.slogan || '',
    email: settings.email || '',
    ifu: settings.ifu || '',
    rrcm: settings.rrcm || '',
  });
  const champ = (nom: keyof typeof v, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Champ label={label} facultatif={!props.required}>
      {(id) => <input id={id} type="text" autoComplete="off" {...props} value={v[nom]} onChange={(e) => setV({ ...v, [nom]: e.target.value })} className={CHAMP} />}
    </Champ>
  );
  return (
    <div className="space-y-6">
      <Logo url={settings.logo_url} onLogo={onLogo} />
      <Formulaire
        donnees={() => Object.fromEntries(Object.entries(v).map(([cle, valeur]) => [cle, valeur.trim()]))}
        onEnregistre={onEnregistre}
        invalide={!v.nom_site.trim()}
      >
        {champ('nom_site', 'Nom de la boutique', { required: true })}
        {champ('telephone', 'Téléphone', { type: 'tel' })}
        {champ('localite', 'Adresse')}
        {champ('slogan', 'Slogan')}
        {champ('email', 'Adresse e-mail', { type: 'email', autoCapitalize: 'none' })}
        {champ('ifu', 'Numéro IFU')}
        {champ('rrcm', 'Numéro RCCM')}
        <p className="text-sm text-ink-muted">Ces informations sont imprimées sur les reçus et les factures.</p>
      </Formulaire>
    </div>
  );
};

const Logo: React.FC<{ url?: string; onLogo: (logo: string) => void }> = ({ url, onLogo }) => {
  const { toast } = useDialog();
  const fichier = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);

  const executer = async (action: () => Promise<string>) => {
    setEnvoi(true);
    try {
      onLogo(await action());
    } catch (err) {
      toast(err instanceof Error ? err.message : "Le logo n'a pas pu être enregistré.", 'error');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-white text-xs text-neutral-500">
        {url ? <img src={url} alt="Logo de la boutique" className="h-full w-full object-contain p-1" /> : 'Logo'}
      </div>
      <input
        ref={fichier}
        type="file"
        accept="image/*"
        aria-label="Image du logo"
        className="hidden"
        onChange={(e) => {
          const image = e.target.files?.[0];
          e.target.value = '';
          if (image) executer(async () => (await apiPost<{ logo_url: string }>('/settings/logo', { dataUrl: await fileToLogoDataUrl(image) })).logo_url);
        }}
      />
      <Button type="button" variant="secondary" loading={envoi} onClick={() => fichier.current?.click()}>{url ? 'Changer le logo' : 'Ajouter un logo'}</Button>
      {url && !envoi && (
        <Button type="button" variant="ghost" className="!px-2 !text-danger" onClick={() => executer(async () => { await apiDelete('/settings/logo'); return ''; })}>Retirer</Button>
      )}
    </div>
  );
};

export const SectionUnites: React.FC<SectionProps> = ({ settings, onEnregistre }) => {
  const [unites, setUnites] = useState<UniteId[]>(settings.unites ?? ['piece']);
  return (
    <Formulaire donnees={() => ({ unites })} onEnregistre={onEnregistre} invalide={unites.length === 0}>
      <p className="text-base text-ink-muted">Coche tout ce qui correspond à ta boutique. Tu choisiras ensuite l'unité de chaque produit.</p>
      <ChoixUnites valeur={unites} onChange={setUnites} />
      <p className="text-sm text-ink-muted">Décocher une unité ne change rien aux produits qui l'utilisent déjà.</p>
    </Formulaire>
  );
};

export const SectionCaisse: React.FC<SectionProps> = ({ settings, onEnregistre }) => {
  const [remise, setRemise] = useState(settings.afficher_remise !== false);
  const [son, setSon] = useState(settings.sound_enabled !== false);
  return (
    <Formulaire donnees={() => ({ afficher_remise: remise, sound_enabled: son })} onEnregistre={onEnregistre}>
      <div className="divide-y divide-line">
        <Interrupteur label="Remise" aide="Propose un champ « Remise » au moment d'encaisser." actif={remise} onChange={setRemise} />
        <Interrupteur
          label="Bip du scanner"
          aide="Un son confirme chaque code-barres lu."
          actif={son}
          onChange={(actif) => {
            setSon(actif);
            try {
              localStorage.setItem('app_sound_enabled', String(actif));
            } catch {
              // Sans stockage, le réglage du serveur s'applique au prochain chargement.
            }
            if (actif) playScanBeep(true);
          }}
        />
      </div>
    </Formulaire>
  );
};

export const SectionRecus: React.FC<SectionProps & { modeles: ModeleFacture[] }> = ({ settings, onEnregistre, modeles }) => {
  const { alert } = useDialog();
  const [format, setFormat] = useState(settings.print_format_default ?? 'thermique');
  const [v, setV] = useState({
    ticket_show_logo: settings.ticket_show_logo !== false,
    ticket_show_vendeur: settings.ticket_show_vendeur !== false,
    ticket_show_adresse: settings.ticket_show_adresse !== false,
    ticket_show_ifu: settings.ticket_show_ifu !== false,
    ticket_show_qrcode: settings.ticket_show_qrcode !== false,
  });
  const [message, setMessage] = useState(settings.ticket_footer_message ?? 'Merci de votre visite !');
  const [modele, setModele] = useState(settings.receipt_template_id ?? '');
  const [apercu, setApercu] = useState(false);

  const telechargerApercu = async () => {
    setApercu(true);
    try {
      const { apiGetBlob } = await import('../../services/api');
      const url = URL.createObjectURL(await apiGetBlob(`/factures/apercu.pdf?template_id=${encodeURIComponent(modele)}`));
      const lien = document.createElement('a');
      lien.href = url;
      lien.download = 'Exemple de facture.pdf';
      lien.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      await alert("L'exemple n'a pas pu être préparé.");
    } finally {
      setApercu(false);
    }
  };

  const ligne = (nom: keyof typeof v, label: string) => <Interrupteur label={label} actif={v[nom]} onChange={(actif) => setV({ ...v, [nom]: actif })} />;
  return (
    <Formulaire
      donnees={() => ({ ...v, print_format_default: modeles.length ? format : 'thermique', ticket_footer_message: message.trim(), receipt_template_id: modele || null })}
      onEnregistre={onEnregistre}
    >
      {modeles.length > 0 && (
        <>
          <div>
            <p className="mb-1.5 text-sm font-medium text-ink">Format proposé en premier</p>
            <Choix label="Format proposé en premier" valeur={format} onChange={setFormat} options={[{ valeur: 'thermique', libelle: 'Ticket' }, { valeur: 'a4', libelle: 'Facture A4' }]} />
          </div>
          <Champ label="Modèle de facture A4" aide={modeles.find((m) => m.id === modele)?.description}>
            {(id) => (
              <select id={id} value={modele} onChange={(e) => setModele(e.target.value)} className={CHAMP}>
                <option value="">Aucun, tickets seulement</option>
                {modeles.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
              </select>
            )}
          </Champ>
          {modele && <Button type="button" variant="secondary" loading={apercu} onClick={telechargerApercu}>{apercu ? 'Préparation…' : 'Voir un exemple'}</Button>}
        </>
      )}
      <div>
        <p className="text-sm font-medium text-ink">Sur le ticket</p>
        <div className="divide-y divide-line">
          {ligne('ticket_show_logo', 'Logo')}
          {ligne('ticket_show_adresse', 'Adresse et téléphone')}
          {ligne('ticket_show_ifu', 'Numéros IFU et RCCM')}
          {ligne('ticket_show_vendeur', 'Nom du vendeur')}
          {ligne('ticket_show_qrcode', 'Référence complète de la vente')}
        </div>
      </div>
      <Champ label="Message en bas du reçu" facultatif>
        {(id) => <input id={id} type="text" value={message} onChange={(e) => setMessage(e.target.value)} className={CHAMP} />}
      </Champ>
    </Formulaire>
  );
};

const BALISES: [string, string][] = [
  ['{client}', 'Nom du client'],
  ['{produit}', 'Articles'],
  ['{total}', 'Total'],
  ['{reste}', 'Reste à payer'],
  ['{boutique}', 'Boutique'],
  ['{date}', 'Date'],
];
const MESSAGE_WHATSAPP = 'Bonjour {client}, merci pour votre achat chez {boutique}.';

export const SectionWhatsapp: React.FC<SectionProps> = ({ settings, onEnregistre }) => {
  const [actif, setActif] = useState(Boolean(settings.whatsapp_enabled));
  const [auto, setAuto] = useState(Boolean(settings.whatsapp_auto_open));
  const [message, setMessage] = useState(settings.whatsapp_custom_message || MESSAGE_WHATSAPP);
  const zone = useRef<HTMLTextAreaElement>(null);

  // Place la balise là où se trouve le curseur, pas toujours à la fin.
  const inserer = (balise: string) => {
    const champ = zone.current;
    const debut = champ?.selectionStart ?? message.length;
    const fin = champ?.selectionEnd ?? message.length;
    setMessage(message.slice(0, debut) + balise + message.slice(fin));
    window.setTimeout(() => {
      champ?.focus();
      champ?.setSelectionRange(debut + balise.length, debut + balise.length);
    }, 0);
  };

  return (
    <Formulaire donnees={() => ({ whatsapp_enabled: actif, whatsapp_auto_open: actif && auto, whatsapp_custom_message: message.trim() })} onEnregistre={onEnregistre}>
      <div className="divide-y divide-line">
        <Interrupteur label="Message personnalisé" aide="Ton texte accompagne le reçu envoyé au client." actif={actif} onChange={setActif} />
        {actif && <Interrupteur label="Ouvrir WhatsApp après chaque vente" aide="Seulement si le client a un numéro." actif={auto} onChange={setAuto} />}
      </div>
      {actif && (
        <div>
          <Champ label="Message">
            {(id) => <textarea id={id} ref={zone} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} className="champ-saisie w-full rounded-lg px-3.5 py-3 text-base md:text-sm" />}
          </Champ>
          <p className="mt-3 text-sm text-ink-muted">Ajouter dans le message :</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {BALISES.map(([balise, nom]) => (
              <button key={balise} type="button" onClick={() => inserer(balise)} className="min-h-11 rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-ink active:bg-surface-muted md:min-h-9">
                {nom}
              </button>
            ))}
          </div>
        </div>
      )}
    </Formulaire>
  );
};
