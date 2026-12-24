import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Phone, Plus } from 'lucide-react';
import type { AchatStock, Fournisseur } from '../db/db';
import { apiDelete, apiGet, apiPost, apiPut, ApiError } from '../services/api';
import { formatCfa } from '../utils/currency';
import { sansAccents } from '../utils/produits';
import { Button } from '../components/ui/Button';
import { CHAMP, Champ } from '../components/ui/Champ';
import { useDialog } from '../components/ui/DialogProvider';
import { EtatVide } from '../components/ui/EtatVide';
import { Ligne, Liste, Recherche } from '../components/ui/Liste';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';

type Edition = { id: number | null; nom: string; contact: string; email: string };

export const Fournisseurs: React.FC = () => {
  const { confirm, alert } = useDialog();
  const [fournisseurs, setFournisseurs] = useState<Fournisseur[]>([]);
  const [achats, setAchats] = useState<AchatStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [recherche, setRecherche] = useState('');
  const [edition, setEdition] = useState<Edition | null>(null);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [f, a] = await Promise.all([apiGet<Fournisseur[]>('/fournisseurs'), apiGet<AchatStock[]>('/achats-stock')]);
      setFournisseurs([...f].sort((x, y) => x.nom.localeCompare(y.nom, 'fr')));
      setAchats(a);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : 'Impossible de charger les fournisseurs.');
    } finally {
      setLoading(false);
    }
  }, [alert]);

  useEffect(() => {
    reload();
  }, [reload]);

  const totaux = useMemo(() => {
    const t = new Map<number, { nombre: number; montant: number }>();
    achats.forEach((a) => {
      if (!a.fournisseur_id) return;
      const actuel = t.get(a.fournisseur_id) ?? { nombre: 0, montant: 0 };
      t.set(a.fournisseur_id, { nombre: actuel.nombre + 1, montant: actuel.montant + (a.cout_total || 0) });
    });
    return t;
  }, [achats]);
  const visibles = fournisseurs.filter((f) => sansAccents(`${f.nom} ${f.contact}`).includes(sansAccents(recherche)));

  const ouvrir = (f?: Fournisseur) => {
    setErreur('');
    setEdition({ id: f?.id ?? null, nom: f?.nom ?? '', contact: f?.contact ?? '', email: f?.email ?? '' });
  };

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!edition) return;
    setErreur('');
    setEnvoi(true);
    const donnees = { nom: edition.nom.trim(), contact: edition.contact.trim(), email: edition.email.trim() };
    try {
      if (edition.id) await apiPut(`/fournisseurs/${edition.id}`, donnees);
      else await apiPost('/fournisseurs', donnees);
      setEdition(null);
      await reload();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le fournisseur n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async () => {
    if (!edition?.id) return;
    if (!(await confirm({ title: `Supprimer ${edition.nom} ?`, message: 'Les achats déjà enregistrés sont conservés.', danger: true, confirmLabel: 'Supprimer' }))) return;
    try {
      await apiDelete(`/fournisseurs/${edition.id}`);
      setEdition(null);
      await reload();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le fournisseur n'a pas pu être supprimé.");
    }
  };

  if (loading) return <PageSkeleton variant="list" />;

  return (
    <>
      <PageHeader titre="Fournisseurs" action={{ label: 'Nouveau fournisseur', icon: Plus, onClick: () => ouvrir() }} />
      {fournisseurs.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EtatVide titre="Aucun fournisseur" action={<Button onClick={() => ouvrir()}>Ajouter un fournisseur</Button>}>
            Enregistre tes fournisseurs pour savoir à qui tu as acheté, et pour combien.
          </EtatVide>
        </div>
      ) : (
        <>
          {fournisseurs.length > 6 && <Recherche valeur={recherche} onChange={setRecherche} label="Chercher un fournisseur" className="md:max-w-sm" />}
          {visibles.length === 0 ? (
            <EtatVide titre="Aucun résultat" />
          ) : (
            <Liste>
              {visibles.map((f) => {
                const t = totaux.get(f.id!);
                return (
                  <Ligne
                    key={f.id}
                    titre={f.nom}
                    detail={f.contact}
                    valeur={t ? formatCfa(t.montant) : undefined}
                    sousValeur={t ? `${t.nombre} ${t.nombre > 1 ? 'achats' : 'achat'}` : 'Aucun achat'}
                    onClick={() => ouvrir(f)}
                  />
                );
              })}
            </Liste>
          )}
        </>
      )}

      <Modal isOpen={edition !== null} onClose={() => setEdition(null)} title={edition?.id ? 'Fournisseur' : 'Nouveau fournisseur'} maxWidth="sm">
        {edition && (
          <form onSubmit={enregistrer} className="space-y-5">
            {edition.id && edition.contact && (
              <a href={`tel:${edition.contact.replace(/[^\d+]/g, '')}`} className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line-strong text-base font-medium text-accent-ink active:bg-surface-muted">
                <Phone className="h-5 w-5" /> Appeler
              </a>
            )}
            <Champ label="Nom">
              {(id) => <input id={id} required value={edition.nom} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} className={CHAMP} />}
            </Champ>
            <Champ label="Téléphone">
              {(id) => <input id={id} type="tel" required value={edition.contact} onChange={(e) => setEdition({ ...edition, contact: e.target.value })} className={CHAMP} />}
            </Champ>
            <Champ label="Adresse e-mail" facultatif>
              {(id) => <input id={id} type="email" value={edition.email} onChange={(e) => setEdition({ ...edition, email: e.target.value })} className={CHAMP} />}
            </Champ>
            {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
            <Button type="submit" size="lg" className="w-full" loading={envoi}>Enregistrer</Button>
            {edition.id && <Button type="button" variant="secondary" className="w-full !text-danger" onClick={supprimer}>Supprimer</Button>}
          </form>
        )}
      </Modal>
    </>
  );
};
