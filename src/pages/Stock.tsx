import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, ScanBarcode } from 'lucide-react';
import type { AchatStock, AjustementStock, AppSettings, Categorie, Fournisseur, Produit, Zone } from '../db/db';
import { apiGet, ApiError } from '../services/api';
import { lireReglages } from '../services/reglages';
import { useDernier } from '../hooks/useDernier';
import { useGlobalBarcodeScanner } from '../hooks/useGlobalBarcodeScanner';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { Button } from '../components/ui/Button';
import { CHAMP } from '../components/ui/Champ';
import { useDialog } from '../components/ui/DialogProvider';
import { EtatVide } from '../components/ui/EtatVide';
import { Filtres, Ligne, Liste, Onglets, Recherche, useSuite } from '../components/ui/Liste';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';
import { formatCfa } from '../utils/currency';
import { aDesVariantes, correspond, etatStock, type EtatStock } from '../utils/produits';
import { formatQuantite } from '../utils/unites';
import { FeuilleCorrection } from './stock/FeuilleCorrection';
import { FeuilleEntree } from './stock/FeuilleEntree';
import { FeuilleEtiquettes } from './stock/FeuilleEtiquettes';
import { FicheProduit } from './stock/FicheProduit';
import { FormulaireProduit } from './stock/FormulaireProduit';
import { HistoriqueCorrections, HistoriqueEntrees } from './stock/Historique';

type Vue = 'produits' | 'entrees' | 'corrections';
type Fenetre = { type: 'fiche' | 'formulaire' | 'entree' | 'correction' | 'etiquettes'; id: number | null };

const TOUTES = '';

export const Stock: React.FC<{ activeZoneId: number | null; admin: boolean }> = ({ activeZoneId, admin }) => {
  const { alert, toast } = useDialog();
  const [produits, setProduits] = useState<Produit[]>([]);
  const [fournisseurs, setFournisseurs] = useState<Fournisseur[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [categories, setCategories] = useState<Categorie[]>([]);
  const [achats, setAchats] = useState<AchatStock[]>([]);
  const [ajustements, setAjustements] = useState<AjustementStock[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const [vue, setVue] = useState<Vue>('produits');
  const [recherche, setRecherche] = useState('');
  const [etat, setEtat] = useState<EtatStock | 'tous'>('tous');
  const [categorie, setCategorie] = useState(TOUTES);
  const [scanner, setScanner] = useState(false);
  const [fenetre, setFenetre] = useState<Fenetre | null>(null);
  const affichee = useDernier(fenetre);

  const reload = useCallback(async () => {
    try {
      const [p, f, z, c, a, j, s] = await Promise.all([
        apiGet<Produit[]>('/produits'),
        apiGet<Fournisseur[]>('/fournisseurs'),
        apiGet<Zone[]>('/zones'),
        apiGet<Categorie[]>('/categories'),
        apiGet<AchatStock[]>('/achats-stock'),
        apiGet<AjustementStock[]>('/ajustements-stock'),
        lireReglages(),
      ]);
      setProduits(p);
      setFournisseurs([...f].sort((x, y) => x.nom.localeCompare(y.nom, 'fr')));
      setZones(z);
      setCategories(c);
      setAchats(a);
      setAjustements(j);
      setSettings(s);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : 'Impossible de charger le stock.');
    } finally {
      setLoading(false);
    }
  }, [alert]);

  useEffect(() => {
    reload();
  }, [reload]);

  const duMagasin = useMemo(() => {
    const visible = (e: { zone_id?: number | null }) => activeZoneId === null || !e.zone_id || e.zone_id === activeZoneId;
    return { produits: produits.filter(visible), achats: achats.filter(visible), ajustements: ajustements.filter(visible) };
  }, [produits, achats, ajustements, activeZoneId]);

  const nomsCategories = useMemo(
    () => [...new Set(duMagasin.produits.map((p) => p.categorie).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')),
    [duMagasin]
  );
  const compte = (e: EtatStock) => duMagasin.produits.filter((p) => etatStock(p) === e).length;
  const bas = compte('bas');
  const epuises = compte('epuise');
  const valeurAchat = duMagasin.produits.reduce((somme, p) => {
    const lots = aDesVariantes(p) ? p.variantes_detaillees! : [p];
    return somme + lots.reduce((s, l) => s + (l.stock || 0) * (Number(l.cout_achat_unitaire ?? p.cout_achat_unitaire) || 0), 0);
  }, 0);

  const visibles = useMemo(
    () => duMagasin.produits.filter((p) => correspond(p, recherche) && (etat === 'tous' || etatStock(p) === etat) && (!categorie || p.categorie === categorie)),
    [duMagasin, recherche, etat, categorie]
  );
  const { affiches, suite } = useSuite(visibles, `${recherche}|${etat}|${categorie}|${activeZoneId}`);

  const produit = produits.find((p) => p.id === affichee?.id) ?? null;
  const fermer = () => setFenetre(null);
  const enregistre = async (message: string) => {
    fermer();
    toast(message);
    await reload();
  };
  const nouveau = () => setFenetre({ type: 'formulaire', id: null });

  const lireCode = (code: string) => {
    const trouve = duMagasin.produits.find((p) => p.code_barres === code || p.variantes_detaillees?.some((v) => v.code_barres === code));
    if (trouve) setFenetre({ type: 'fiche', id: trouve.id! });
    else toast(`Aucun produit avec le code ${code}.`, 'error');
  };
  useGlobalBarcodeScanner({ enabled: vue === 'produits' && !fenetre && !scanner, onScan: lireCode });

  if (loading) return <PageSkeleton variant="list" />;

  return (
    <>
      <PageHeader titre="Stock" action={{ label: 'Nouveau produit', icon: Plus, onClick: nouveau }} />
      <Onglets
        label="Stock"
        valeur={vue}
        onChange={setVue}
        options={[{ valeur: 'produits', libelle: 'Produits' }, { valeur: 'entrees', libelle: 'Entrées' }, { valeur: 'corrections', libelle: 'Corrections' }]}
      />

      {vue === 'entrees' && <HistoriqueEntrees achats={duMagasin.achats} />}
      {vue === 'corrections' && <HistoriqueCorrections ajustements={duMagasin.ajustements} />}

      {vue === 'produits' &&
        (duMagasin.produits.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface">
            <EtatVide titre="Aucun produit" action={<Button onClick={nouveau}>Ajouter un produit</Button>}>
              Donne son nom et la quantité que tu as. Le prix de vente se saisit à la caisse, au moment de vendre.
            </EtatVide>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <div className="flex gap-2">
                <Recherche valeur={recherche} onChange={setRecherche} label="Chercher un produit" className="min-w-0 flex-1 md:max-w-sm" />
                <Button variant="secondary" className="!min-h-12 !min-w-12 md:!min-h-10 md:!min-w-10" aria-label="Scanner un code-barres" icon={<ScanBarcode className="h-5 w-5" />} onClick={() => setScanner(true)} />
                {nomsCategories.length > 1 && (
                  <select value={categorie} onChange={(e) => setCategorie(e.target.value)} aria-label="Catégorie" className={`${CHAMP} hidden !h-10 !w-56 md:block`}>
                    <option value={TOUTES}>Toutes les catégories</option>
                    {nomsCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
              </div>
              {nomsCategories.length > 1 && (
                <select value={categorie} onChange={(e) => setCategorie(e.target.value)} aria-label="Catégorie" className={`${CHAMP} md:hidden`}>
                  <option value={TOUTES}>Toutes les catégories</option>
                  {nomsCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
              {bas + epuises > 0 && (
                <Filtres
                  label="État du stock"
                  valeur={etat}
                  onChange={setEtat}
                  options={[
                    { valeur: 'tous', libelle: 'Tous' },
                    ...(bas > 0 || etat === 'bas' ? [{ valeur: 'bas' as const, libelle: `Stock bas (${bas})` }] : []),
                    ...(epuises > 0 || etat === 'epuise' ? [{ valeur: 'epuise' as const, libelle: `Épuisés (${epuises})` }] : []),
                  ]}
                />
              )}
            </div>
            <p className="text-sm text-ink-muted">
              {visibles.length} {visibles.length > 1 ? 'produits' : 'produit'}
              {valeurAchat > 0 && visibles.length === duMagasin.produits.length && `, ${formatCfa(valeurAchat)} au prix d'achat`}
            </p>
            {visibles.length === 0 ? (
              <EtatVide titre="Aucun résultat" action={<Button variant="secondary" onClick={() => { setRecherche(''); setEtat('tous'); setCategorie(TOUTES); }}>Tout afficher</Button>} />
            ) : (
              <Liste>
                {affiches.map((p) => {
                  const e = etatStock(p);
                  return (
                    <Ligne
                      key={p.id}
                      avant={p.image_url && <img src={p.image_url} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg border border-line bg-white object-contain" />}
                      titre={p.nom}
                      detail={[p.categorie, aDesVariantes(p) && `${p.variantes_detaillees!.length} modèles`].filter(Boolean).join(' · ')}
                      valeur={formatQuantite(p.stock, p.unite)}
                      sousValeur={e !== 'ok' && <span className={e === 'epuise' ? 'text-danger' : 'text-warning'}>{e === 'epuise' ? 'Épuisé' : 'Stock bas'}</span>}
                      onClick={() => setFenetre({ type: 'fiche', id: p.id! })}
                    />
                  );
                })}
              </Liste>
            )}
            {suite}
          </>
        ))}

      <FicheProduit isOpen={fenetre?.type === 'fiche'} produit={produit} zones={zones} onClose={fermer} onAction={(type) => setFenetre({ type, id: produit!.id! })} />
      <FormulaireProduit
        isOpen={fenetre?.type === 'formulaire'}
        produit={produit}
        produits={produits}
        categories={categories}
        zones={zones}
        unites={settings?.unites ?? []}
        admin={admin}
        activeZoneId={activeZoneId}
        onClose={fermer}
        onEnregistre={enregistre}
      />
      <FeuilleEntree isOpen={fenetre?.type === 'entree'} produit={produit} fournisseurs={fournisseurs} activeZoneId={activeZoneId} onClose={fermer} onEnregistre={enregistre} />
      <FeuilleCorrection isOpen={fenetre?.type === 'correction'} produit={produit} activeZoneId={activeZoneId} onClose={fermer} onEnregistre={enregistre} />
      <FeuilleEtiquettes isOpen={fenetre?.type === 'etiquettes'} produit={produit} settings={settings} onClose={fermer} onCodeCree={reload} />
      <BarcodeScannerModal isOpen={scanner} onClose={() => setScanner(false)} onScan={lireCode} title="Scanner un produit" />
    </>
  );
};
