import React, { useState } from 'react';
import { apiPost, apiPut, ApiError } from '../services/api';
import { estMesure, type UniteVente } from '../utils/unites';
import { Button } from './ui/Button';
import { CHAMP, Champ } from './ui/Champ';
import { Interrupteur } from './ui/Interrupteur';

interface FormulaireUniteProps {
  /** null : nouvelle unité. */
  unite: UniteVente | null;
  onEnregistree: (unite: UniteVente) => Promise<void> | void;
}

/** Nom d'une unité de mesure, et si on peut en vendre une partie. */
export const FormulaireUnite: React.FC<FormulaireUniteProps> = ({ unite, onEnregistree }) => {
  const [nom, setNom] = useState(unite?.nom ?? '');
  // Tant que l'administrateur n'a pas choisi, le nom décide : un kilo se partage, un carton non.
  const [choix, setChoix] = useState<boolean | null>(unite?.fractionnable ?? null);
  const fractionnable = choix ?? (!nom.trim() || estMesure(nom));
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    // Ce formulaire peut être ouvert depuis celui d'un produit : ne pas l'envoyer avec.
    event.stopPropagation();
    if (!nom.trim()) return setErreur("Écris le nom de l'unité.");
    setErreur('');
    setEnvoi(true);
    try {
      const donnees = { nom: nom.trim(), fractionnable };
      await onEnregistree(unite ? await apiPut<UniteVente>(`/unites/${unite.id}`, donnees) : await apiPost<UniteVente>('/unites', donnees));
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "L'unité n'a pas pu être enregistrée.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={enregistrer} noValidate className="space-y-4">
      <Champ label="Nom" erreur={erreur || null} aide="Par exemple kg, m², carton, sac de 50 kg.">
        {(id) => (
          <input
            id={id} type="text" maxLength={24} autoComplete="off" autoCapitalize="none" spellCheck={false}
            data-focus-initial={!unite || undefined} value={nom} onChange={(e) => setNom(e.target.value)} className={CHAMP}
          />
        )}
      </Champ>
      <Interrupteur
        label="On peut en vendre une partie"
        aide={fractionnable ? `Par exemple 1,5 ${nom.trim() || 'kg'}.` : 'Non : toujours un nombre entier (1, 2, 3…).'}
        actif={fractionnable}
        onChange={setChoix}
      />
      <Button type="submit" size="lg" className="w-full" loading={envoi}>{unite ? 'Enregistrer' : "Ajouter l'unité"}</Button>
    </form>
  );
};
