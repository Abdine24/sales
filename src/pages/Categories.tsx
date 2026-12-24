import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Categorie, Produit } from '../db/db';
import { apiDelete, apiGet, apiPost, apiPut, ApiError } from '../services/api';
import { sansAccents } from '../utils/produits';
import { Button } from '../components/ui/Button';
import { CHAMP, Champ } from '../components/ui/Champ';
import { useDialog } from '../components/ui/DialogProvider';
import { EtatVide } from '../components/ui/EtatVide';
import { Ligne, Liste } from '../components/ui/Liste';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';

export const Categories: React.FC = () => {
  const { confirm, alert } = useDialog();
  const [categories, setCategories] = useState<Categorie[]>([]);
  const [produits, setProduits] = useState<Produit[]>([]);
  const [loading, setLoading] = useState(true);
  const [edition, setEdition] = useState<{ categorie: Categorie | null; nom: string } | null>(null);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([apiGet<Categorie[]>('/categories'), apiGet<Produit[]>('/produits')]);
      setCategories([...c].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));
      setProduits(p);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : 'Impossible de charger les catégories.');
    } finally {
      setLoading(false);
    }
  }, [alert]);

  useEffect(() => {
    reload();
  }, [reload]);

  const nombre = (c: Categorie) => produits.filter((p) => p.categorie === c.nom).length;
  const ouvrir = (categorie: Categorie | null) => {
    setErreur('');
    setEdition({ categorie, nom: categorie?.nom ?? '' });
  };

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!edition) return;
    const nom = edition.nom.trim();
    if (!nom) return;
    if (categories.some((c) => c.id !== edition.categorie?.id && sansAccents(c.nom) === sansAccents(nom))) {
      setErreur('Cette catégorie existe déjà.');
      return;
    }
    setErreur('');
    setEnvoi(true);
    try {
      if (edition.categorie?.id) {
        await apiPut(`/categories/${edition.categorie.id}`, { nom, description: edition.categorie.description });
        // Les produits gardent le nom de leur catégorie : on le met à jour sur chacun d'eux.
        await Promise.all(
          produits.filter((p) => p.categorie === edition.categorie!.nom).map((p) => apiPut(`/produits/${p.id}`, { categorie: nom }))
        );
      } else {
        await apiPost('/categories', { nom });
      }
      setEdition(null);
      await reload();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "La catégorie n'a pas pu être enregistrée.");
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async () => {
    const categorie = edition?.categorie;
    if (!categorie?.id) return;
    if (!(await confirm({ title: `Supprimer « ${categorie.nom} » ?`, message: 'Aucun produit ne sera supprimé.', danger: true, confirmLabel: 'Supprimer' }))) return;
    try {
      await apiDelete(`/categories/${categorie.id}`);
      setEdition(null);
      await reload();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "La catégorie n'a pas pu être supprimée.");
    }
  };

  if (loading) return <PageSkeleton variant="list" />;

  const utilisee = edition?.categorie ? nombre(edition.categorie) : 0;

  return (
    <>
      <PageHeader titre="Catégories" action={{ label: 'Nouvelle catégorie', icon: Plus, onClick: () => ouvrir(null) }} />
      {categories.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EtatVide titre="Aucune catégorie" action={<Button onClick={() => ouvrir(null)}>Créer une catégorie</Button>}>
            Les catégories servent à retrouver vite un produit à la caisse.
          </EtatVide>
        </div>
      ) : (
        <Liste>
          {categories.map((c) => (
            <Ligne key={c.id} titre={c.nom} detail={`${nombre(c)} ${nombre(c) > 1 ? 'produits' : 'produit'}`} onClick={() => ouvrir(c)} />
          ))}
        </Liste>
      )}

      <Modal isOpen={edition !== null} onClose={() => setEdition(null)} title={edition?.categorie ? 'Modifier la catégorie' : 'Nouvelle catégorie'} maxWidth="sm">
        {edition && (
          <form onSubmit={enregistrer} className="space-y-5">
            <Champ label="Nom" erreur={erreur || null}>
              {(id) => <input id={id} required data-focus-initial value={edition.nom} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} className={CHAMP} />}
            </Champ>
            <Button type="submit" size="lg" className="w-full" loading={envoi}>Enregistrer</Button>
            {edition.categorie &&
              (utilisee > 0 ? (
                <p className="text-sm text-ink-muted">Pour la supprimer, change d'abord la catégorie de ses {utilisee} {utilisee > 1 ? 'produits' : 'produit'}.</p>
              ) : (
                <Button type="button" variant="secondary" className="w-full !text-danger" onClick={supprimer}>Supprimer</Button>
              ))}
          </form>
        )}
      </Modal>
    </>
  );
};
