import React, { useState } from 'react';
import { ChevronDown, ScanBarcode } from 'lucide-react';
import type { Categorie, Produit, Zone } from '../../db/db';
import { apiDelete, apiPost, apiPut, ApiError } from '../../services/api';
import { BarcodeScannerModal } from '../../components/BarcodeScannerModal';
import { FormulaireUnite } from '../../components/FormulaireUnite';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { ChampMontant } from '../../components/ui/ChampMontant';
import { ChampQuantite } from '../../components/ui/ChampQuantite';
import { useDialog } from '../../components/ui/DialogProvider';
import { Interrupteur } from '../../components/ui/Interrupteur';
import { Modal } from '../../components/ui/Modal';
import { parseAmount } from '../../utils/currency';
import { aDesVariantes, sansAccents } from '../../utils/produits';
import { PIECE, erreurQuantite, libellePrix, memoriserUnites, parseQuantite, quantiteEnTexte, symbole, type UniteVente } from '../../utils/unites';
import { EditeurModeles } from './EditeurModeles';
import { depuisProduit, nomModele, nouvelleCaracteristique, versApi, type Edition } from './modeles';

interface FormulaireProduitProps {
  isOpen: boolean;
  /** null : nouveau produit. */
  produit: Produit | null;
  produits: Produit[];
  categories: Categorie[];
  zones: Zone[];
  unites: UniteVente[];
  /** Seul l'administrateur crée une unité. */
  admin: boolean;
  activeZoneId: number | null;
  onClose: () => void;
  onEnregistre: (message: string) => Promise<void> | void;
}

const NOUVELLE = '\u0000nouvelle';
const quantiteOuZero = (texte: string) => (texte.trim() ? parseQuantite(texte) : 0);

export const FormulaireProduit: React.FC<FormulaireProduitProps> = ({ isOpen, ...props }) => (
  <Modal isOpen={isOpen} onClose={props.onClose} title={props.produit ? 'Modifier le produit' : 'Nouveau produit'} maxWidth="md">
    <Formulaire {...props} />
  </Modal>
);

const Formulaire: React.FC<Omit<FormulaireProduitProps, 'isOpen'>> = ({
  produit, produits, categories, zones, unites, admin, activeZoneId, onEnregistre,
}) => {
  const { confirm } = useDialog();
  const dejaVariable = Boolean(produit && aDesVariantes(produit));

  const [unite, setUnite] = useState(produit?.unite ?? PIECE);
  const [listeUnites, setListeUnites] = useState(unites);
  const [creationUnite, setCreationUnite] = useState(false);

  const [nom, setNom] = useState(produit?.nom ?? '');
  const [stock, setStock] = useState('');
  const [categorie, setCategorie] = useState(produit?.categorie ?? '');
  const [nouvelleCategorie, setNouvelleCategorie] = useState('');
  const [code, setCode] = useState(produit?.code_barres ?? '');
  const [cout, setCout] = useState(produit?.cout_achat_unitaire ? String(produit.cout_achat_unitaire) : '');
  const [alerte, setAlerte] = useState(quantiteEnTexte(produit?.min_stock ?? 5));
  const [zone, setZone] = useState<number | null>(produit ? produit.zone_id ?? null : activeZoneId);
  const [variable, setVariable] = useState(dejaVariable);
  const [edition, setEdition] = useState<Edition>(() => {
    const e = depuisProduit(produit);
    return e.caracteristiques.length ? e : { caracteristiques: [nouvelleCaracteristique()], modeles: [] };
  });

  const [options, setOptions] = useState(dejaVariable);
  const [scanner, setScanner] = useState(false);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const nomsCategories = [...new Set([...categories.map((c) => c.nom), ...produits.map((p) => p.categorie).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'fr'));

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    const quantite = quantiteOuZero(stock);
    const seuil = quantiteOuZero(alerte);
    const codePropre = code.trim();

    const probleme = (() => {
      if (!nom.trim()) return 'Écris le nom du produit.';
      if (!produit && !variable) {
        const e = erreurQuantite(quantite, unite, { zero: true });
        if (e) return `Quantité en stock : ${e}`;
      }
      const e = erreurQuantite(seuil, unite, { zero: true });
      if (e) return `Alerte de stock bas : ${e}`;
      const autre = codePropre && produits.find((p) => p.id !== produit?.id && (p.code_barres === codePropre || p.variantes_detaillees?.some((v) => v.code_barres === codePropre)));
      if (autre) return `Le code-barres ${codePropre} est déjà celui de « ${autre.nom} ».`;
      if (!variable) return null;
      if (edition.modeles.length === 0) return 'Ajoute au moins une valeur, par exemple une couleur.';
      const utiles = edition.caracteristiques.filter((c) => c.valeurs.length > 0);
      if (utiles.some((c) => !c.nom.trim())) return 'Donne un nom à chaque caractéristique (Couleur, Taille…).';
      if (new Set(utiles.map((c) => sansAccents(c.nom))).size < utiles.length) return 'Deux caractéristiques portent le même nom.';
      for (const m of edition.modeles) {
        const faute = m.enBase ? null : erreurQuantite(quantiteOuZero(m.stock), unite, { zero: true });
        if (faute) return `${nomModele(m, edition.caracteristiques)} : ${faute}`;
      }
      return null;
    })();
    setErreur(probleme ?? '');
    if (probleme) return;

    setEnvoi(true);
    try {
      let nomCategorie = categorie;
      if (categorie === NOUVELLE) {
        nomCategorie = nouvelleCategorie.trim();
        const existante = nomsCategories.find((c) => sansAccents(c) === sansAccents(nomCategorie));
        if (existante) nomCategorie = existante;
        else if (nomCategorie) await apiPost('/categories', { nom: nomCategorie });
      }
      const coutAchat = cout.trim() ? parseAmount(cout) : null;
      const donnees = {
        nom: nom.trim(),
        unite,
        categorie: nomCategorie || null,
        code_barres: codePropre || null,
        cout_achat_unitaire: coutAchat,
        min_stock: seuil,
        zone_id: zone,
        is_variable: variable,
        ...(variable ? versApi(edition, coutAchat) : {}),
      };
      if (produit) await apiPut(`/produits/${produit.id}`, donnees);
      else await apiPost('/produits', { ...donnees, stock: quantite });
      await onEnregistre(produit ? 'Produit modifié.' : `${nom.trim()} ajouté au stock.`);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le produit n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async () => {
    if (!produit) return;
    if (!(await confirm({ title: `Supprimer ${produit.nom} ?`, message: 'Il disparaît du stock et de la caisse. Les ventes déjà faites sont conservées.', danger: true, confirmLabel: 'Supprimer' }))) return;
    try {
      await apiDelete(`/produits/${produit.id}`);
      await onEnregistre(`${produit.nom} supprimé.`);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le produit n'a pas pu être supprimé.");
    }
  };

  return (
    <form onSubmit={enregistrer} noValidate className="space-y-5">
      <Champ label="Nom">
        {(id) => <input id={id} type="text" autoComplete="off" data-focus-initial={!produit || undefined} value={nom} onChange={(e) => setNom(e.target.value)} className={CHAMP} />}
      </Champ>

      {(admin || listeUnites.length > 0) && (
        <Champ label="Unité de mesure">
          {(id) => (
            <select id={id} value={unite} onChange={(e) => (e.target.value === NOUVELLE ? setCreationUnite(true) : setUnite(e.target.value))} className={CHAMP}>
              <option value={PIECE}>Pièce</option>
              {listeUnites.map((u) => <option key={u.id} value={u.nom}>{u.nom}</option>)}
              {admin && <option value={NOUVELLE}>Nouvelle unité…</option>}
            </select>
          )}
        </Champ>
      )}

      {!produit && !variable && (
        <Champ label="Quantité en stock">
          {(id) => <ChampQuantite id={id} unite={unite} valeur={stock} onChange={setStock} raccourcis={false} />}
        </Champ>
      )}

      <Champ label="Catégorie" facultatif>
        {(id) => (
          <>
            <select id={id} value={categorie} onChange={(e) => setCategorie(e.target.value)} className={CHAMP}>
              <option value="">Sans catégorie</option>
              {nomsCategories.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value={NOUVELLE}>Nouvelle catégorie…</option>
            </select>
            {categorie === NOUVELLE && (
              <input type="text" autoFocus autoComplete="off" value={nouvelleCategorie} onChange={(e) => setNouvelleCategorie(e.target.value)} placeholder="Nom de la catégorie" aria-label="Nom de la nouvelle catégorie" className={`${CHAMP} mt-2`} />
            )}
          </>
        )}
      </Champ>

      <button
        type="button"
        aria-expanded={options}
        onClick={() => setOptions((o) => !o)}
        className="flex min-h-11 w-full items-center justify-between border-t border-line pt-3 text-base font-medium text-ink md:text-sm"
      >
        Plus d'options
        <ChevronDown className={`h-5 w-5 text-ink-muted transition-transform duration-150 ${options ? 'rotate-180' : ''}`} />
      </button>

      {options && (
        <div className="space-y-5">
          <Champ label={symbole(unite) ? libellePrix(unite).replace('Prix', "Prix d'achat") : "Prix d'achat"} facultatif aide="Pour calculer ton bénéfice. Le caissier ne le voit pas.">
            {(id) => <ChampMontant id={id} valeur={cout} onChange={setCout} />}
          </Champ>
          <Champ label="Me prévenir quand il reste">
            {(id) => <ChampQuantite id={id} unite={unite} valeur={alerte} onChange={setAlerte} raccourcis={false} />}
          </Champ>
          {!variable && (
            <Champ label="Code-barres" facultatif>
              {(id) => (
                <span className="flex gap-2">
                  <input id={id} type="text" inputMode="numeric" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} className={CHAMP} />
                  <Button type="button" variant="secondary" className="!min-h-12 !min-w-12 md:!min-h-11 md:!min-w-11" aria-label="Scanner le code-barres" icon={<ScanBarcode className="h-5 w-5" />} onClick={() => setScanner(true)} />
                </span>
              )}
            </Champ>
          )}
          {zones.length > 1 && (
            <Champ label="Magasin">
              {(id) => (
                <select id={id} value={zone ?? ''} onChange={(e) => setZone(e.target.value ? Number(e.target.value) : null)} className={CHAMP}>
                  <option value="">Tous les magasins</option>
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.nom}</option>)}
                </select>
              )}
            </Champ>
          )}
          {!dejaVariable && (
            <Interrupteur label="Plusieurs modèles" aide="Couleurs, tailles, capacités : un stock pour chacun." actif={variable} onChange={setVariable} />
          )}
          {variable && (
            <EditeurModeles edition={edition} onChange={setEdition} unite={unite} stockDepart={produit ? quantiteEnTexte(produit.stock) : stock} />
          )}
        </div>
      )}

      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi}>Enregistrer</Button>
      {produit && <Button type="button" variant="secondary" className="w-full !text-danger" onClick={supprimer}>Supprimer le produit</Button>}

      <Modal isOpen={creationUnite} onClose={() => setCreationUnite(false)} title="Nouvelle unité" maxWidth="sm">
        <FormulaireUnite
          unite={null}
          onEnregistree={(nouvelle) => {
            const liste = [...listeUnites, nouvelle];
            memoriserUnites(liste);
            setListeUnites(liste);
            setUnite(nouvelle.nom);
            setCreationUnite(false);
          }}
        />
      </Modal>
      <BarcodeScannerModal isOpen={scanner} onClose={() => setScanner(false)} onScan={setCode} />
    </form>
  );
};
