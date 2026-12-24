import React, { useMemo, useState } from 'react';
import type { LigneVente, Vente } from '../../db/db';
import { useDernier } from '../../hooks/useDernier';
import { EtatVide } from '../../components/ui/EtatVide';
import { Ligne, Liste, Recherche, useSuite } from '../../components/ui/Liste';
import { Modal } from '../../components/ui/Modal';
import { formatCfa } from '../../utils/currency';
import { dateHeure } from '../../utils/dates';
import { sansAccents } from '../../utils/produits';
import { arrondiQuantite, formatQuantite, montantLigne } from '../../utils/unites';

interface VenteDuProduit {
  ligne: LigneVente;
  vente: Vente;
}
interface ProduitVendu {
  id: number;
  nom: string;
  unite?: string | null;
  quantite: number;
  montant: number;
  ventes: VenteDuProduit[];
}

/** Produits vendus sur la période, du plus gros montant au plus petit. */
export const ParProduit: React.FC<{ ventes: Vente[]; lignes: LigneVente[]; periode: React.ReactNode }> = ({ ventes, lignes, periode }) => {
  const [recherche, setRecherche] = useState('');
  const [choisi, setChoisi] = useState<ProduitVendu | null>(null);
  const affiche = useDernier(choisi);

  const produits = useMemo(() => {
    const parVente = new Map(ventes.map((v) => [v.id, v]));
    const parProduit = new Map<number, ProduitVendu>();
    for (const ligne of lignes) {
      const vente = parVente.get(ligne.vente_id);
      if (!vente) continue;
      const p = parProduit.get(ligne.produit_id) ?? { id: ligne.produit_id, nom: '', quantite: 0, montant: 0, ventes: [] };
      // Les lignes arrivent de la plus ancienne à la plus récente : on garde le dernier nom connu.
      p.nom = ligne.produit_nom;
      p.unite = ligne.unite;
      p.quantite = arrondiQuantite(p.quantite + ligne.quantite);
      p.montant += montantLigne(ligne.quantite, ligne.prix_unitaire);
      p.ventes.push({ ligne, vente });
      parProduit.set(p.id, p);
    }
    parProduit.forEach((p) => p.ventes.sort((a, b) => b.vente.date.localeCompare(a.vente.date)));
    return [...parProduit.values()].sort((a, b) => b.montant - a.montant);
  }, [ventes, lignes]);

  const visibles = produits.filter((p) => sansAccents(p.nom).includes(sansAccents(recherche)));
  const { affiches, suite } = useSuite(visibles, `${recherche}|${produits.length}`);

  return (
    <>
      <div className="flex flex-col gap-3 md:flex-row">
        <Recherche valeur={recherche} onChange={setRecherche} label="Chercher un produit" className="md:w-80" />
        {periode}
      </div>
      {visibles.length === 0 ? (
        <EtatVide titre={produits.length === 0 ? 'Aucune vente sur cette période' : 'Aucun résultat'} />
      ) : (
        <>
          <Liste>
            {affiches.map((p) => (
              <Ligne
                key={p.id}
                titre={p.nom}
                detail={`${p.ventes.length} ${p.ventes.length > 1 ? 'ventes' : 'vente'}`}
                valeur={formatCfa(p.montant)}
                sousValeur={formatQuantite(p.quantite, p.unite)}
                onClick={() => setChoisi(p)}
              />
            ))}
          </Liste>
          {suite}
        </>
      )}
      <Modal isOpen={choisi !== null} onClose={() => setChoisi(null)} title={affiche?.nom ?? ''} maxWidth="md">
        {affiche && <DetailProduit key={affiche.id} produit={affiche} />}
      </Modal>
    </>
  );
};

const DetailProduit: React.FC<{ produit: ProduitVendu }> = ({ produit }) => {
  const { affiches, suite } = useSuite(produit.ventes, String(produit.id), 30);
  const vendeurs = new Map<string, { quantite: number; montant: number }>();
  for (const { ligne, vente } of produit.ventes) {
    const nom = vente.vendeur_nom || 'Vendeur inconnu';
    const v = vendeurs.get(nom) ?? { quantite: 0, montant: 0 };
    vendeurs.set(nom, { quantite: arrondiQuantite(v.quantite + ligne.quantite), montant: v.montant + montantLigne(ligne.quantite, ligne.prix_unitaire) });
  }
  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-2xl font-semibold text-ink">{formatCfa(produit.montant)}</p>
        <p className="text-base text-ink-muted">{formatQuantite(produit.quantite, produit.unite)} {produit.quantite > 1 ? 'vendus' : 'vendu'}</p>
      </div>
      {vendeurs.size > 1 && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-ink">Par vendeur</h3>
          <ul className="divide-y divide-line border-y border-line">
            {[...vendeurs].sort((a, b) => b[1].montant - a[1].montant).map(([nom, v]) => (
              <li key={nom} className="flex justify-between gap-3 py-3 text-base md:text-sm">
                <span className="min-w-0 break-words text-ink">{nom}</span>
                <span className="shrink-0 text-ink-muted">{formatQuantite(v.quantite, produit.unite)} · <span className="font-medium text-ink">{formatCfa(v.montant)}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="mb-1 text-sm font-semibold text-ink">Ventes</h3>
        <ul className="divide-y divide-line border-y border-line">
          {affiches.map(({ ligne, vente }, i) => (
            <li key={ligne.id ?? i} className="flex justify-between gap-3 py-3 text-base md:text-sm">
              <span className="min-w-0">
                <span className="block text-ink">{dateHeure(vente.date)}</span>
                <span className="block break-words text-sm text-ink-muted">{[ligne.variante, vente.client_nom, vente.vendeur_nom].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-medium text-ink">{formatCfa(montantLigne(ligne.quantite, ligne.prix_unitaire))}</span>
                <span className="block text-sm text-ink-muted">{formatQuantite(ligne.quantite, ligne.unite)} × {formatCfa(ligne.prix_unitaire)}</span>
              </span>
            </li>
          ))}
        </ul>
        {suite}
      </section>
    </div>
  );
};
