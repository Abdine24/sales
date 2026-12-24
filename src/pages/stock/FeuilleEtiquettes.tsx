import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import type { AppSettings, Produit } from '../../db/db';
import { apiPut, ApiError } from '../../services/api';
import { BarcodeRenderer } from '../../components/BarcodeRenderer';
import { Button } from '../../components/ui/Button';
import { Champ, CHAMP, Choix } from '../../components/ui/Champ';
import { ChampQuantite } from '../../components/ui/ChampQuantite';
import { Interrupteur } from '../../components/ui/Interrupteur';
import { Modal } from '../../components/ui/Modal';
import { generateRandomBarcode, printBarcodeLabelsDirect } from '../../utils/barcode';
import { aDesVariantes, nomVariante } from '../../utils/produits';
import { parseQuantite } from '../../utils/unites';

interface FeuilleEtiquettesProps {
  isOpen: boolean;
  produit: Produit | null;
  settings: AppSettings | null;
  onClose: () => void;
  /** Recharge les produits après la création d'un code. */
  onCodeCree: () => Promise<void>;
}

export const FeuilleEtiquettes: React.FC<FeuilleEtiquettesProps> = ({ isOpen, produit, ...props }) => (
  <Modal isOpen={isOpen} onClose={props.onClose} title="Étiquettes" maxWidth="sm">
    {produit && <Contenu produit={produit} {...props} />}
  </Modal>
);

const TOUS = 'tous';

const Contenu: React.FC<Omit<FeuilleEtiquettesProps, 'isOpen' | 'produit' | 'onClose'> & { produit: Produit }> = ({ produit, settings, onCodeCree }) => {
  const variantes = aDesVariantes(produit) ? produit.variantes_detaillees! : null;
  const [modele, setModele] = useState(TOUS);
  const [nombre, setNombre] = useState('8');
  const [format, setFormat] = useState<'a4' | 'thermal'>('a4');
  const [boutique, setBoutique] = useState(true);
  const [prix, setPrix] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');

  const articles = variantes
    ? variantes.filter((v) => modele === TOUS || v.id === modele).map((v) => ({ nom: produit.nom, code_barres: v.code_barres ?? '', prix: Number(v.prix) || 0, varianteLabel: nomVariante(v) }))
    : [{ nom: produit.nom, code_barres: produit.code_barres ?? '', prix: Number(produit.prix) || 0 }];
  const sansCode = variantes ? variantes.some((v) => !v.code_barres) : !produit.code_barres;
  const copies = Math.min(200, Math.max(0, Math.round(parseQuantite(nombre) || 0)));
  const total = copies * articles.length;
  const prixConnu = articles.some((a) => a.prix > 0);

  const creerCodes = async () => {
    setEnvoi(true);
    setErreur('');
    try {
      await apiPut(
        `/produits/${produit.id}`,
        variantes
          ? { is_variable: true, variantes_detaillees: variantes.map((v) => ({ ...v, code_barres: v.code_barres || generateRandomBarcode() })) }
          : { code_barres: generateRandomBarcode() }
      );
      await onCodeCree();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le code-barres n'a pas pu être créé.");
    } finally {
      setEnvoi(false);
    }
  };

  if (sansCode) {
    return (
      <div className="space-y-5">
        <p className="text-base text-ink-muted">
          {variantes ? `Certains modèles de ${produit.nom} n'ont pas encore de code-barres.` : `${produit.nom} n'a pas encore de code-barres.`} Crée-en un pour imprimer des étiquettes et vendre avec une douchette.
        </p>
        {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
        <Button size="lg" className="w-full" loading={envoi} onClick={creerCodes}>{variantes ? 'Créer les codes-barres' : 'Créer un code-barres'}</Button>
      </div>
    );
  }

  const imprimer = () =>
    printBarcodeLabelsDirect({
      labels: articles.flatMap((a) => Array.from({ length: copies }, () => a)),
      format,
      storeName: settings?.nom_site,
      showStoreName: boutique,
      showPrice: prix,
    });

  return (
    <div className="space-y-5">
      <BarcodeRenderer value={articles[0].code_barres} className="border border-line" />
      {variantes && (
        <Champ label="Modèle">
          {(id) => (
            <select id={id} value={modele} onChange={(e) => setModele(e.target.value)} className={CHAMP}>
              <option value={TOUS}>Tous les modèles</option>
              {variantes.map((v) => <option key={v.id} value={v.id}>{nomVariante(v)}</option>)}
            </select>
          )}
        </Champ>
      )}
      <Champ label={variantes && modele === TOUS ? "Nombre d'étiquettes par modèle" : "Nombre d'étiquettes"}>
        {(id) => <ChampQuantite id={id} valeur={nombre} onChange={setNombre} max={200} />}
      </Champ>
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink">Papier</p>
        <Choix label="Papier" valeur={format} onChange={setFormat} options={[{ valeur: 'a4', libelle: 'Feuille A4' }, { valeur: 'thermal', libelle: 'Rouleau 50 × 30' }]} />
      </div>
      <div className="divide-y divide-line">
        <Interrupteur label="Nom de la boutique" actif={boutique} onChange={setBoutique} />
        {prixConnu && <Interrupteur label="Dernier prix de vente" actif={prix} onChange={setPrix} />}
      </div>
      <Button size="lg" className="w-full" disabled={total === 0} icon={<Printer className="h-5 w-5" />} onClick={imprimer}>
        Imprimer {total} {total > 1 ? 'étiquettes' : 'étiquette'}
      </Button>
    </div>
  );
};
