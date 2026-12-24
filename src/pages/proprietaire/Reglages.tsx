import React, { useRef, useState } from 'react';
import { ownerDelete, ownerGetBlob, ownerPost, ownerPut } from '../../services/ownerApi';
import { ApiError } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { Ligne, Liste } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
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
}

export const Reglages: React.FC<ReglagesProps> = ({ contact, onContact, modeles, onModeles }) => {
  const { alert, confirm, toast } = useDialog();
  const [form, setForm] = useState(contact);
  const [envoi, setEnvoi] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    setEnvoi(true);
    try {
      await ownerPut('/plateforme/config', form);
      onContact(form);
      toast('Contact enregistré.');
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "Le contact n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  const ajouter = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const choisi = event.target.files?.[0];
    event.target.value = '';
    if (!choisi) return;
    setOccupe('ajout');
    try {
      const nouveau = await ownerPost<Modele>('/plateforme/templates', { nom: choisi.name.replace(/\.html?$/i, ''), description: '', html: await choisi.text() });
      onModeles([nouveau, ...modeles]);
      toast(`Modèle ${nouveau.nom} ajouté.`);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "Le modèle n'a pas pu être ajouté.");
    } finally {
      setOccupe(null);
    }
  };

  const voir = async (modele: Modele) => {
    setOccupe(modele.id);
    try {
      telecharger(await ownerGetBlob(`/plateforme/templates/${modele.id}/apercu.pdf`), `Aperçu ${modele.nom}.pdf`);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "L'aperçu n'a pas pu être créé.");
    } finally {
      setOccupe(null);
    }
  };

  const supprimer = async (modele: Modele) => {
    if (!(await confirm({
      title: 'Supprimer ce modèle ?',
      message: `Les boutiques qui utilisent ${modele.nom} devront choisir un autre modèle de facture.`,
      confirmLabel: 'Supprimer',
      danger: true,
    }))) return;
    try {
      await ownerDelete(`/plateforme/templates/${modele.id}`);
      onModeles(modeles.filter((m) => m.id !== modele.id));
      toast('Modèle supprimé.');
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "Le modèle n'a pas pu être supprimé.");
    }
  };

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Contact affiché aux boutiques</h2>
        <form onSubmit={enregistrer} className="-mx-4 space-y-5 border-y border-line bg-surface p-4 md:mx-0 md:rounded-xl md:border md:p-5">
          <Champ label="Numéro WhatsApp" aide="Avec l'indicatif du pays, sans le +.">
            {(id) => <input id={id} type="tel" inputMode="numeric" value={form.whatsapp_number} onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })} placeholder="226XXXXXXXX" className={CHAMP} />}
          </Champ>
          <Champ label="Téléphone" facultatif>
            {(id) => <input id={id} type="tel" value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} placeholder="+226 XX XX XX XX" className={CHAMP} />}
          </Champ>
          <Button type="submit" size="lg" className="w-full md:w-auto" loading={envoi}>Enregistrer</Button>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Modèles de facture A4</h2>
        <p className="text-sm text-ink-muted">Chaque boutique choisit son modèle dans ses paramètres. Pars de l'exemple, modifie-le, puis ajoute le fichier.</p>
        {modeles.length > 0 && (
          <Liste>
            {modeles.map((m) => (
              <Ligne
                key={m.id}
                titre={m.nom}
                valeur={
                  <span className="flex gap-1">
                    <Button size="sm" variant="ghost" loading={occupe === m.id} onClick={() => voir(m)}>Aperçu</Button>
                    <Button size="sm" variant="ghost" className="!text-danger" onClick={() => supprimer(m)}>Supprimer</Button>
                  </span>
                }
              />
            ))}
          </Liste>
        )}
        <div className="flex flex-col gap-2 md:flex-row">
          <Button loading={occupe === 'ajout'} onClick={() => fichier.current?.click()}>Ajouter un modèle</Button>
          <Button variant="secondary" onClick={() => telecharger(new Blob([modeleExemple], { type: 'text/html;charset=utf-8' }), 'Modele-facture-iVente.html')}>Télécharger l'exemple</Button>
          <Button variant="ghost" onClick={() => setGuide(true)}>Voir les balises</Button>
          <input ref={fichier} type="file" accept=".html,.htm" onChange={ajouter} className="hidden" aria-label="Fichier du modèle" />
        </div>
      </section>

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
