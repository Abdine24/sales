import React from 'react';
import type { Produit } from '../../db/db';
import { Champ, CHAMP } from '../../components/ui/Champ';
import { nomVariante } from '../../utils/produits';
import { formatQuantite } from '../../utils/unites';

/** Modèle concerné par un mouvement de stock. */
export const ChoixModele: React.FC<{ produit: Produit; valeur: string; onChange: (id: string) => void }> = ({ produit, valeur, onChange }) => (
  <Champ label="Modèle">
    {(id) => (
      <select id={id} value={valeur} onChange={(e) => onChange(e.target.value)} className={CHAMP}>
        {produit.variantes_detaillees!.map((v) => (
          <option key={v.id} value={v.id}>{nomVariante(v) || 'Modèle sans nom'} ({formatQuantite(v.stock, produit.unite)})</option>
        ))}
      </select>
    )}
  </Champ>
);
