import React, { useRef, useState } from 'react';
import { Download, FileText, LogOut, MessageCircle, Plus } from 'lucide-react';
import { ownerDelete, ownerGetBlob, ownerPost, ownerPut } from '../../services/ownerApi';
import { ApiError } from '../../services/api';
import { MarcheInstallation } from '../../components/InstallPrompt';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ, Choix } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { Ligne, Liste } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { SousPage } from '../../components/ui/SousPage';
import { useDernier } from '../../hooks/useDernier';
import { dateLongue } from '../../utils/dates';
import { useModeInstallation } from '../../utils/installation';
import type { ThemeMode } from '../../utils/theme';
import { TitreGroupe } from './commun';
import modeleExemple from './modele-facture.html?raw';
import type { Contact, Modele } from './types';

const telecharger = (blob: Blob, nom: string) => {
  const url = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  lien.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const BALISES: [string, string][] = [
  ['{boutique}, {logo}, {slogan}', 'Nom, logo et slogan de la boutique'],
  ['{adresse}, {telephone_boutique}, {email_boutique}', 'Coordonnées de la boutique'],
  ['{ifu}, {rccm}', 'Numéros légaux'],
  ['{ref}, {date}, {duplicata}', 'Numéro, date et mention DUPLICATA'],
  ['{client}, {telephone_client}', 'Client'],
  ['{vendeur_nom}, {vendeur_code}', 'Vendeur'],
  ['{sous_total}, {remise}, {total}', 'Montants de la vente'],
  ['{paye}, {reste}, {monnaie}', 'Montant payé, reste à payer, monnaie rendue'],
  ['<!--ITEMS--> … <!--/ITEMS-->', 'Obligatoire : la ligne répétée pour chaque article'],
  ['{item_index}, {item_nom}, {item_attributs}', 'Dans cette ligne : numéro, nom et variante'],
  ['{item_qte}, {item_prix_unitaire}, {item_total}', 'Dans cette ligne : quantité avec son unité, prix et total'],
  ['<!--IF_REMISE--> … <!--/IF_REMISE-->', "Affiché seulement si l'information existe (marche avec toutes les balises)"],
];

interface ReglagesProps {
  contact: Contact;
  onContact: (contact: Contact) => void;
  modeles: Modele[];
  onModeles: (modeles: Modele[]) => void;
  theme: ThemeMode;
  onTheme: (theme: ThemeMode) => void;
  onDeconnexion: () => void;
}

const ICONE = 'h-6 w-6 shrink-0 stroke-[1.75] text-ink-muted md:h-5 md:w-5';

export const Reglages: React.FC<ReglagesProps> = ({ contact, onContact, modeles, onModeles, theme, onTheme, onDeconnexion }) => {
  const { toast } = useDialog();
  const installation = useModeInstallation();
  const [ouvert, setOuvert] = useState<'contact' | 'modeles' | 'installer' | null>(null);
  const fermer = () => setOuvert(null);

  return (
    <>
      <PageHeader titre="Réglages" />
      <section className="space-y-2">
        <TitreGroupe>Pour les boutiques</TitreGroupe>
        <Liste>
          <Ligne
            avant={<MessageCircle className={ICONE} />}
            titre="Contact affiché"
            detail={contact.whatsapp_number ? `WhatsApp ${contact.whatsapp_number}` : 'Aucun numéro'}
            onClick={() => setOuvert('contact')}
          />
          <Ligne
            avant={<FileText className={ICONE} />}
            titre="Modèles de facture A4"
            detail={modeles.length === 0 ? 'Aucun modèle' : `${modeles.length} ${modeles.length > 1 ? 'modèles' : 'modèle'}`}
            onClick={() => setOuvert('modeles')}
          />
        </Liste>
      </section>

      <section className="space-y-2">
        <TitreGroupe>Cet appareil</TitreGroupe>
        <Liste>
          <li className="flex min-h-16 items-center justify-between gap-4 px-4 py-2.5">
            <span className="text-base font-medium text-ink md:text-sm">Thème</span>
            <div className="w-44">
              <Choix label="Thème" valeur={theme} onChange={onTheme} options={[{ valeur: 'light', libelle: 'Clair' }, { valeur: 'dark', libelle: 'Sombre' }]} />
            </div>
          </li>
          {installation && <Ligne avant={<Download className={ICONE} />} titre="Installer l'application" detail="Une icône sur ton écran, sans retaper le lien" onClick={() => setOuvert('installer')} />}
          <Ligne avant={<LogOut className={`${ICONE} !text-danger`} />} titre={<span className="text-danger">Se déconnecter</span>} onClick={onDeconnexion} sansChevron />
        </Liste>
      </section>

      <Modal isOpen={ouvert === 'contact'} onClose={fermer} title="Contact affiché aux boutiques" maxWidth="sm">
        <FormulaireContact
          contact={contact}
          onEnregistre={(nouveau) => {
            onContact(nouveau);
            fermer();
            toast('Contact enregistré.');
          }}
        />
      </Modal>
      <SousPage isOpen={ouvert === 'modeles'} onClose={fermer} title="Modèles de facture A4" maxWidth="md">
        <Modeles modeles={modeles} onModeles={onModeles} />
      </SousPage>
      <MarcheInstallation isOpen={ouvert === 'installer'} onClose={fermer} texte="Ouvre l'espace propriétaire depuis une icône sur ton écran, en plein écran, sans retaper le lien." />
    </>
  );
};

const FormulaireContact: React.FC<{ contact: Contact; onEnregistre: (contact: Contact) => void }> = ({ contact, onEnregistre }) => {
  const [form, setForm] = useState(contact);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    setErreur('');
    setEnvoi(true);
    try {
      await ownerPut('/plateforme/config', form);
      onEnregistre(form);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le contact n'a pas pu être enregistré.");
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={enregistrer} className="space-y-5">
      <Champ label="Numéro WhatsApp" aide="Avec l'indicatif du pays, sans le +.">
        {(id) => <input id={id} type="tel" inputMode="numeric" value={form.whatsapp_number} onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })} placeholder="226XXXXXXXX" className={CHAMP} />}
      </Champ>
      <Champ label="Téléphone" facultatif>
        {(id) => <input id={id} type="tel" value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} placeholder="+226 XX XX XX XX" className={CHAMP} />}
      </Champ>
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi}>Enregistrer</Button>
    </form>
  );
};

const Modeles: React.FC<{ modeles: Modele[]; onModeles: (modeles: Modele[]) => void }> = ({ modeles, onModeles }) => {
  const { alert, confirm, toast } = useDialog();
  const [occupe, setOccupe] = useState<'ajout' | 'apercu' | null>(null);
  const [guide, setGuide] = useState(false);
  const [ouvert, setOuvert] = useState<Modele | null>(null);
  const affiche = useDernier(ouvert);
  const fichier = useRef<HTMLInputElement>(null);

  const executer = async (etat: typeof occupe, action: () => Promise<void>, echec: string) => {
    setOccupe(etat);
    try {
      await action();
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : echec);
    } finally {
      setOccupe(null);
    }
  };

  const ajouter = (event: React.ChangeEvent<HTMLInputElement>) => {
    const choisi = event.target.files?.[0];
    event.target.value = '';
    if (!choisi) return;
    executer('ajout', async () => {
      const nouveau = await ownerPost<Modele>('/plateforme/templates', { nom: choisi.name.replace(/\.html?$/i, ''), description: '', html: await choisi.text() });
      onModeles([nouveau, ...modeles]);
      toast(`Modèle ${nouveau.nom} ajouté.`);
    }, "Le modèle n'a pas pu être ajouté.");
  };

  const voir = (modele: Modele) =>
    executer('apercu', async () => telecharger(await ownerGetBlob(`/plateforme/templates/${modele.id}/apercu.pdf`), `Aperçu ${modele.nom}.pdf`), "L'aperçu n'a pas pu être créé.");

  const supprimer = async (modele: Modele) => {
    if (!(await confirm({
      title: 'Supprimer ce modèle ?',
      message: `Les boutiques qui utilisent ${modele.nom} devront choisir un autre modèle de facture.`,
      confirmLabel: 'Supprimer',
      danger: true,
    }))) return;
    await executer(null, async () => {
      await ownerDelete(`/plateforme/templates/${modele.id}`);
      onModeles(modeles.filter((m) => m.id !== modele.id));
      setOuvert(null);
      toast('Modèle supprimé.');
    }, "Le modèle n'a pas pu être supprimé.");
  };

  return (
    <div className="space-y-6">
      <p className="text-base text-ink-muted md:text-sm">Chaque boutique choisit son modèle dans ses paramètres. Pars de l'exemple, modifie-le, puis ajoute le fichier.</p>
      <Liste>
        {modeles.map((m) => <Ligne key={m.id} titre={m.nom} detail={`Ajouté le ${dateLongue(m.created_at)}`} onClick={() => setOuvert(m)} />)}
        <li>
          <button type="button" disabled={occupe !== null} onClick={() => fichier.current?.click()} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-base font-medium text-accent-ink active:bg-surface-muted disabled:opacity-45 md:text-sm">
            <Plus className="h-5 w-5" /> {occupe === 'ajout' ? 'Ajout en cours…' : 'Ajouter un modèle'}
          </button>
          <input ref={fichier} type="file" accept=".html,.htm" onChange={ajouter} className="hidden" aria-label="Fichier du modèle" />
        </li>
      </Liste>
      <section className="space-y-2">
        <TitreGroupe>Pour en créer un</TitreGroupe>
        <Liste>
          <Ligne titre="Télécharger l'exemple" detail="Un fichier à modifier" sansChevron onClick={() => telecharger(new Blob([modeleExemple], { type: 'text/html;charset=utf-8' }), 'Modele-facture-iVente.html')} />
          <Ligne titre="Voir les balises" detail="Les mots remplacés par les informations de la vente" onClick={() => setGuide(true)} />
        </Liste>
      </section>

      <Modal isOpen={ouvert !== null} onClose={() => setOuvert(null)} title={affiche?.nom ?? ''} maxWidth="sm">
        {affiche && (
          <div className="space-y-2">
            <Button size="lg" className="w-full" loading={occupe === 'apercu'} onClick={() => voir(affiche)}>{occupe === 'apercu' ? 'Préparation…' : 'Voir un exemple en PDF'}</Button>
            <Button size="lg" variant="ghost" className="w-full !text-danger" onClick={() => supprimer(affiche)}>Supprimer le modèle</Button>
          </div>
        )}
      </Modal>
      <Modal isOpen={guide} onClose={() => setGuide(false)} title="Balises d'un modèle" maxWidth="lg">
        <dl className="divide-y divide-line border-y border-line text-sm">
          {BALISES.map(([balise, sens]) => (
            <div key={balise} className="py-2.5">
              <dt className="select-text break-words font-medium text-ink">{balise}</dt>
              <dd className="mt-0.5 text-ink-muted">{sens}</dd>
            </div>
          ))}
        </dl>
      </Modal>
    </div>
  );
};
