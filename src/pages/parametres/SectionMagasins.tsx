import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Personnel, Produit, Zone } from '../../db/db';
import { apiDelete, apiGet, apiPost, apiPut, ApiError } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { Ligne, Liste } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { useDernier } from '../../hooks/useDernier';
import { sansAccents } from '../../utils/produits';

// Le serveur attend un code court et unique : il se déduit du nom, l'utilisateur ne le voit pas.
const codePour = (nom: string, zones: Zone[]) => {
  const base = sansAccents(nom).replace(/[^a-z0-9]/g, '').slice(0, 8).toUpperCase() || 'MAG';
  let code = base;
  for (let i = 2; zones.some((z) => z.code === code); i += 1) code = `${base}${i}`;
  return code;
};

export const SectionMagasins: React.FC<{ zones: Zone[]; onChange: () => Promise<void> }> = ({ zones, onChange }) => {
  const { confirm } = useDialog();
  const [edition, setEdition] = useState<{ zone: Zone | null; nom: string } | null>(null);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const executer = async (action: () => Promise<unknown>) => {
    setErreur('');
    setEnvoi(true);
    try {
      await action();
      await onChange();
      setEdition(null);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le magasin n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  const enregistrer = (event: React.FormEvent) => {
    event.preventDefault();
    const nom = edition!.nom.trim();
    if (zones.some((z) => z.id !== edition!.zone?.id && sansAccents(z.nom) === sansAccents(nom))) return setErreur('Un magasin porte déjà ce nom.');
    const { zone } = edition!;
    executer(() => (zone ? apiPut(`/zones/${zone.id}`, { nom, code: zone.code, actif: zone.actif }) : apiPost('/zones', { nom, code: codePour(nom, zones), actif: true })));
  };

  const supprimer = async (zone: Zone) => {
    if (!(await confirm({ title: `Supprimer ${zone.nom} ?`, message: 'Les ventes déjà faites sont conservées.', danger: true, confirmLabel: 'Supprimer' }))) return;
    executer(async () => {
      const [produits, personnel] = await Promise.all([apiGet<Produit[]>('/produits'), apiGet<Personnel[]>('/personnel')]);
      const nb = produits.filter((p) => p.zone_id === zone.id).length;
      const equipe = personnel.filter((p) => p.zone_id === zone.id).map((p) => p.nom);
      if (nb > 0) throw new ApiError(`${nb} ${nb > 1 ? 'produits sont rangés' : 'produit est rangé'} dans ce magasin. Change d'abord leur magasin dans Stock.`, 409);
      if (equipe.length > 0) throw new ApiError(`${equipe.join(', ')} ${equipe.length > 1 ? 'travaillent' : 'travaille'} dans ce magasin. Change d'abord leur magasin dans Personnel.`, 409);
      await apiDelete(`/zones/${zone.id}`);
    });
  };

  const affichee = useDernier(edition);
  return (
    <div className="space-y-6">
      <p className="text-base text-ink-muted md:text-sm">
        {zones.length > 1 ? 'Chaque magasin a ses produits, son équipe et ses ventes.' : "Tu as un seul magasin ? Il n'y a rien à faire ici. Sinon, ajoute-les pour séparer les stocks et les ventes."}
      </p>
      <Liste>
        {zones.map((z) => <Ligne key={z.id} titre={z.nom} onClick={() => setEdition({ zone: z, nom: z.nom })} />)}
        <li>
          <button type="button" onClick={() => setEdition({ zone: null, nom: '' })} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-base font-medium text-accent-ink active:bg-surface-muted md:text-sm">
            <Plus className="h-5 w-5" /> Ajouter un magasin
          </button>
        </li>
      </Liste>

      <Modal isOpen={edition !== null} onClose={() => { setErreur(''); setEdition(null); }} title={affichee?.zone ? 'Modifier le magasin' : 'Nouveau magasin'} maxWidth="sm">
        {affichee && (
          <form onSubmit={enregistrer} className="space-y-5">
            <Champ label="Nom du magasin" erreur={erreur || null}>
              {(id) => <input id={id} required data-focus-initial={!affichee.zone || undefined} autoComplete="off" value={affichee.nom} onChange={(e) => setEdition({ ...affichee, nom: e.target.value })} className={CHAMP} />}
            </Champ>
            <Button type="submit" size="lg" className="w-full" loading={envoi}>Enregistrer</Button>
            {affichee.zone && <Button type="button" variant="secondary" className="w-full !text-danger" disabled={envoi} onClick={() => supprimer(affichee.zone!)}>Supprimer ce magasin</Button>}
          </form>
        )}
      </Modal>
    </div>
  );
};
