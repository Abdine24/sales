import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { formatQuantite, parseQuantite, seFractionne, symbole } from '../../utils/unites';
import { ajouterValeur, modelesPerdus, nomModele, nouvelleCaracteristique, retirerValeur, type Caracteristique, type Edition, type Modele } from './modeles';

interface EditeurModelesProps {
  edition: Edition;
  onChange: (maj: (edition: Edition) => Edition) => void;
  unite?: string | null;
  /** Stock d'un produit simple qu'on découpe en modèles : il part dans le premier. */
  stockDepart?: string;
}

const enStock = (m: Modele) => (m.enBase ? m.enBase.stock : parseQuantite(m.stock) || 0);

export const EditeurModeles: React.FC<EditeurModelesProps> = ({ edition, onChange, unite, stockDepart }) => {
  const { confirm } = useDialog();
  const { caracteristiques, modeles } = edition;
  const decimales = seFractionne(unite);

  // Un modèle déjà enregistré qui a du stock ne disparaît pas sans prévenir.
  const accepterPerte = async (perdus: Modele[]) => {
    const stock = perdus.filter((m) => m.enBase && enStock(m) > 0);
    if (stock.length === 0) return true;
    return confirm({
      title: 'Retirer du stock ?',
      message: `${stock.map((m) => `${nomModele(m, caracteristiques)} (${formatQuantite(enStock(m), unite)})`).join(', ')} ${stock.length > 1 ? 'disparaîtront' : 'disparaîtra'} du stock.`,
      danger: true,
      confirmLabel: 'Retirer',
    });
  };

  const modifierModele = (id: string, champs: Partial<Modele>) =>
    onChange((e) => ({ ...e, modeles: e.modeles.map((m) => (m.id === id ? { ...m, ...champs } : m)) }));

  return (
    <div className="space-y-5">
      {caracteristiques.map((c, i) => (
        <SaisieCaracteristique
          key={c.cle}
          caracteristique={c}
          exemple={i === 0 ? 'Couleur' : 'Taille'}
          onNom={(nom) => onChange((e) => ({ ...e, caracteristiques: e.caracteristiques.map((x) => (x.cle === c.cle ? { ...x, nom } : x)) }))}
          onAjouter={(valeur) => onChange((e) => ajouterValeur(e, c.cle, valeur, stockDepart))}
          onRetirer={async (valeur) => {
            if (await accepterPerte(modelesPerdus(edition, c.cle, valeur))) onChange((e) => retirerValeur(e, c.cle, valeur));
          }}
          onSupprimer={
            caracteristiques.length > 1 && c.valeurs.length === 0
              ? () => onChange((e) => ({ ...e, caracteristiques: e.caracteristiques.filter((x) => x.cle !== c.cle) }))
              : undefined
          }
        />
      ))}
      {caracteristiques.length < 3 && caracteristiques.every((c) => c.valeurs.length > 0) && (
        <Button type="button" variant="secondary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => onChange((e) => ({ ...e, caracteristiques: [...e.caracteristiques, nouvelleCaracteristique()] }))}>
          Autre caractéristique
        </Button>
      )}

      {modeles.length > 0 && (
        <div>
          <p className="text-sm font-medium text-ink">{modeles.length} {modeles.length > 1 ? 'modèles' : 'modèle'}</p>
          <ul className="mt-1.5 divide-y divide-line border-y border-line">
            {modeles.map((m) => {
              const nom = nomModele(m, caracteristiques);
              return (
                <li key={m.id} className="py-3">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 break-words text-base font-medium text-ink md:text-sm">{nom}</span>
                    <button
                      type="button"
                      aria-label={`Retirer ${nom}`}
                      onClick={async () => {
                        if (await accepterPerte([m])) onChange((e) => ({ ...e, modeles: e.modeles.filter((x) => x.id !== m.id) }));
                      }}
                      className="touch-target -mr-2 flex items-center justify-center rounded-lg text-ink-muted active:bg-surface-muted md:min-h-9 md:min-w-9"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="mt-1 grid grid-cols-[1fr_7rem] gap-2">
                    <input
                      type="text"
                      autoComplete="off"
                      value={m.code}
                      onChange={(e) => modifierModele(m.id, { code: e.target.value })}
                      placeholder="Code-barres"
                      aria-label={`Code-barres de ${nom}`}
                      className={CHAMP}
                    />
                    {m.enBase ? (
                      <span className="flex items-center justify-end text-sm text-ink-muted">{formatQuantite(m.enBase.stock, unite)} en stock</span>
                    ) : (
                      <input
                        type="text"
                        inputMode={decimales ? 'decimal' : 'numeric'}
                        autoComplete="off"
                        value={m.stock}
                        onChange={(e) => modifierModele(m.id, { stock: e.target.value })}
                        placeholder={symbole(unite) ? `Stock (${unite})` : 'Stock'}
                        aria-label={`Stock de ${nom}`}
                        className={CHAMP}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};

const SaisieCaracteristique: React.FC<{
  caracteristique: Caracteristique;
  exemple: string;
  onNom: (nom: string) => void;
  onAjouter: (valeur: string) => void;
  onRetirer: (valeur: string) => void;
  onSupprimer?: () => void;
}> = ({ caracteristique: c, exemple, onNom, onAjouter, onRetirer, onSupprimer }) => {
  const [valeur, setValeur] = useState('');
  const ajouter = () => {
    if (!valeur.trim()) return;
    // « S, M, L » saisi d'un coup donne trois valeurs.
    valeur.split(',').forEach((v) => onAjouter(v));
    setValeur('');
  };
  return (
    <div className="space-y-3">
      <Champ label="Caractéristique">
        {(id) => (
          <span className="flex gap-2">
            <input id={id} type="text" autoComplete="off" value={c.nom} onChange={(e) => onNom(e.target.value)} placeholder={exemple} className={CHAMP} />
            {onSupprimer && <Button type="button" variant="secondary" aria-label="Retirer cette caractéristique" icon={<X className="h-5 w-5" />} onClick={onSupprimer} />}
          </span>
        )}
      </Champ>
      {c.valeurs.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {c.valeurs.map((v) => (
            <span key={v} className="inline-flex min-h-10 items-center rounded-lg border border-line-strong bg-surface pl-3 text-sm font-medium text-ink">
              {v}
              <button type="button" onClick={() => onRetirer(v)} aria-label={`Retirer ${v}`} className="flex h-10 w-10 items-center justify-center text-ink-muted active:opacity-60">
                <X className="h-4 w-4" />
              </button>
            </span>
          ))}
        </div>
      )}
      <Champ label="Valeurs possibles" aide="Une par une, ou séparées par des virgules.">
        {(id) => (
          <span className="flex gap-2">
            <input
              id={id}
              type="text"
              autoComplete="off"
              enterKeyHint="done"
              value={valeur}
              onChange={(e) => setValeur(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                ajouter();
              }}
              onBlur={ajouter}
              placeholder={exemple === 'Couleur' ? 'Noir, Blanc' : 'S, M, L'}
              className={CHAMP}
            />
            <Button type="button" variant="secondary" className="!min-h-12 md:!min-h-11" disabled={!valeur.trim()} onClick={ajouter}>Ajouter</Button>
          </span>
        )}
      </Champ>
    </div>
  );
};
