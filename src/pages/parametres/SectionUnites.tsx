import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Produit } from '../../db/db';
import { apiDelete, apiGet, apiPost, apiPut, ApiError } from '../../services/api';
import { useDernier } from '../../hooks/useDernier';
import { FormulaireUnite } from '../../components/FormulaireUnite';
import { Button } from '../../components/ui/Button';
import { useDialog } from '../../components/ui/DialogProvider';
import { EtatVide } from '../../components/ui/EtatVide';
import { Ligne, Liste, Recherche, useSuite } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { PiedPage, SousPage } from '../../components/ui/SousPage';
import { correspond } from '../../utils/produits';
import { estMesure, symbole, type UniteVente } from '../../utils/unites';

// Une unité déjà saisie sous un autre nom courant (« L » pour litre) n'est pas reproposée.
const SUGGESTIONS = [['kg', 'kilo'], ['litre', 'l'], ['mètre', 'm'], ['m²', 'm2'], ['carton'], ['sac'], ['boîte', 'boite'], ['paquet']];
const nombreProduits = (n: number) => (n === 0 ? 'Aucun produit' : `${n} ${n > 1 ? 'produits' : 'produit'}`);

/** Unités de mesure de la boutique : l'administrateur les saisit, puis choisit leurs produits. */
export const SectionUnites: React.FC<{ unites: UniteVente[]; onChange: () => Promise<void> }> = ({ unites, onChange }) => {
  const { confirm, toast } = useDialog();
  const [ajout, setAjout] = useState(false);
  const [ouverte, setOuverte] = useState<number | null>(null);
  const [produits, setProduits] = useState(false);
  const [envoi, setEnvoi] = useState<string | null>(null);
  const affichee = useDernier(unites.find((u) => u.id === ouverte) ?? null);

  const existe = (nom: string) => unites.some((u) => u.nom.toLowerCase() === nom.toLowerCase());
  const suggestions = SUGGESTIONS.filter((noms) => !noms.some(existe)).map(([nom]) => nom);

  const ajouter = async (nom: string) => {
    setEnvoi(nom);
    try {
      await apiPost('/unites', { nom, fractionnable: estMesure(nom) });
      await onChange();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "L'unité n'a pas pu être ajoutée.", 'error');
    } finally {
      setEnvoi(null);
    }
  };

  const supprimer = async (u: UniteVente) => {
    if (!(await confirm({ title: `Supprimer « ${u.nom} » ?`, message: 'Les ventes déjà faites avec cette unité sont conservées.', danger: true, confirmLabel: 'Supprimer' }))) return;
    try {
      await apiDelete(`/unites/${u.id}`);
      setOuverte(null);
      await onChange();
      toast(`« ${u.nom} » supprimée.`);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "L'unité n'a pas pu être supprimée.", 'error');
    }
  };

  return (
    <div className="space-y-6">
      <p className="text-base text-ink-muted md:text-sm">Ajoute les unités que tu utilises, puis touche une unité pour choisir ses produits.</p>

      <Liste>
        <Ligne titre="Pièce" detail="Pour tout ce qui se compte un par un. Toujours disponible." />
        {unites.map((u) => (
          <Ligne
            key={u.id}
            titre={u.nom}
            detail={u.produits > 0 ? nombreProduits(u.produits) : <span className="text-accent-ink">Choisir les produits</span>}
            onClick={() => setOuverte(u.id)}
          />
        ))}
        <li>
          <button type="button" onClick={() => setAjout(true)} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-base font-medium text-accent-ink active:bg-surface-muted md:text-sm">
            <Plus className="h-5 w-5" /> Ajouter une unité
          </button>
        </li>
      </Liste>

      {suggestions.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-ink">Les plus courantes</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((nom) => (
              <button
                key={nom}
                type="button"
                disabled={envoi !== null}
                onClick={() => ajouter(nom)}
                aria-label={`Ajouter ${nom}`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line-strong bg-surface pl-3 pr-4 text-sm font-medium text-ink active:bg-surface-muted disabled:opacity-45 md:min-h-9"
              >
                <Plus className="h-4 w-4 text-ink-muted" /> {nom}
              </button>
            ))}
          </div>
        </div>
      )}

      <Modal isOpen={ajout} onClose={() => setAjout(false)} title="Nouvelle unité" maxWidth="sm">
        <FormulaireUnite
          unite={null}
          onEnregistree={async (u) => {
            await onChange();
            setAjout(false);
            toast(`« ${u.nom} » ajoutée.`);
          }}
        />
      </Modal>

      <Modal isOpen={ouverte !== null && !produits} onClose={() => setOuverte(null)} title={affichee?.nom ?? ''} maxWidth="sm">
        {affichee && (
          <div className="space-y-5">
            <div className="md:rounded-xl md:border md:border-line">
              <Liste className="md:!border-0"><Ligne titre="Produits" detail="Ceux qui se vendent avec cette unité" valeur={String(affichee.produits)} onClick={() => setProduits(true)} /></Liste>
            </div>
            <FormulaireUnite
              key={affichee.id}
              unite={affichee}
              onEnregistree={async (u) => {
                await onChange();
                setOuverte(null);
                toast(`« ${u.nom} » enregistrée.`);
              }}
            />
            {affichee.produits > 0 ? (
              <p className="text-sm text-ink-muted">Pour la supprimer, retire d'abord ses produits.</p>
            ) : (
              <Button type="button" variant="secondary" className="w-full !text-danger" onClick={() => supprimer(affichee)}>Supprimer l'unité</Button>
            )}
          </div>
        )}
      </Modal>

      <SousPage isOpen={produits} onClose={() => setProduits(false)} title={`Produits : ${affichee?.nom ?? ''}`} maxWidth="md">
        {affichee && (
          <ChoixProduits
            unite={affichee}
            onEnregistre={async () => {
              await onChange();
              setProduits(false);
              setOuverte(null);
              toast(`Produits de « ${affichee.nom} » enregistrés.`);
            }}
          />
        )}
      </SousPage>
    </div>
  );
};

const ChoixProduits: React.FC<{ unite: UniteVente; onEnregistre: () => Promise<void> }> = ({ unite, onEnregistre }) => {
  const [produits, setProduits] = useState<Produit[] | null>(null);
  const [choisis, setChoisis] = useState<Set<number>>(new Set());
  const [recherche, setRecherche] = useState('');
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    apiGet<Produit[]>('/produits')
      .then((liste) => {
        setProduits(liste);
        setChoisis(new Set(liste.filter((p) => p.unite === unite.nom).map((p) => p.id!)));
      })
      .catch((err) => setErreur(err instanceof ApiError ? err.message : 'Impossible de charger les produits.'));
  }, [unite.nom]);

  const { affiches, suite } = useSuite((produits ?? []).filter((p) => correspond(p, recherche)), recherche);

  if (!produits) return erreur ? <p role="alert" className="text-sm text-danger">{erreur}</p> : <Skeleton className="h-64 w-full" />;
  if (produits.length === 0) return <EtatVide titre="Aucun produit">Ajoute d'abord tes produits dans Stock. Tu pourras aussi y choisir leur unité.</EtatVide>;

  const ajouter = produits.filter((p) => choisis.has(p.id!) && p.unite !== unite.nom).map((p) => p.id!);
  const retirer = produits.filter((p) => !choisis.has(p.id!) && p.unite === unite.nom).map((p) => p.id!);

  const enregistrer = async () => {
    setErreur('');
    setEnvoi(true);
    try {
      await apiPut(`/unites/${unite.id}/produits`, { ajouter, retirer });
      await onEnregistre();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Les produits n'ont pas pu être enregistrés.");
      setEnvoi(false);
    }
  };

  const basculer = (id: number) =>
    setChoisis((actuels) => {
      const suivants = new Set(actuels);
      if (!suivants.delete(id)) suivants.add(id);
      return suivants;
    });

  return (
    <div className="space-y-4">
      <Recherche valeur={recherche} onChange={setRecherche} label="Chercher un produit" />
      {affiches.length === 0 ? (
        <EtatVide titre="Aucun résultat" />
      ) : (
        <Liste>
          {affiches.map((p) => {
            // Un produit qui a déjà une autre unité la perdra : on le dit sur sa ligne.
            const autre = p.unite !== unite.nom && symbole(p.unite);
            return (
              <li key={p.id}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2.5 active:bg-surface-muted">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-base font-medium leading-snug text-ink md:text-sm">{p.nom}</span>
                    {autre && <span className="block text-sm text-ink-muted">Se vend en {autre} pour l'instant</span>}
                  </span>
                  <input type="checkbox" checked={choisis.has(p.id!)} onChange={() => basculer(p.id!)} className="h-6 w-6 shrink-0 accent-[rgb(var(--accent))] md:h-5 md:w-5" />
                </label>
              </li>
            );
          })}
        </Liste>
      )}
      {suite}
      <PiedPage>
        {erreur && <p role="alert" className="mb-3 text-sm text-danger">{erreur}</p>}
        <Button size="lg" className="w-full" loading={envoi} disabled={ajouter.length + retirer.length === 0} onClick={enregistrer}>
          Enregistrer{choisis.size > 0 && ` (${choisis.size})`}
        </Button>
      </PiedPage>
    </div>
  );
};
