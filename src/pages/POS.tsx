import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScanBarcode, Search, X } from 'lucide-react';
import type { AppSettings, Client, PanierEnAttente, PanierLigne, Personnel, Produit, VarianteProduit, Vente } from '../db/db';
import { apiDelete, apiGet, apiPost, ApiError } from '../services/api';
import { lireReglages } from '../services/reglages';
import { getTenantHost } from '../services/tenant';
import { useGlobalBarcodeScanner } from '../hooks/useGlobalBarcodeScanner';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { FeuilleArticle } from '../components/caisse/FeuilleArticle';
import { FeuilleEncaissement, type Encaissement } from '../components/caisse/FeuilleEncaissement';
import { FeuilleRecu, type VenteTerminee } from '../components/caisse/FeuilleRecu';
import { LigneProduit } from '../components/caisse/LigneProduit';
import { ListePanier, PiedPanier, montantPanier, nombreArticles, stockLigne } from '../components/caisse/Panier';
import { Button } from '../components/ui/Button';
import { CHAMP, Champ } from '../components/ui/Champ';
import { useDialog } from '../components/ui/DialogProvider';
import { EtatVide } from '../components/ui/EtatVide';
import { Modal } from '../components/ui/Modal';
import { PageSkeleton } from '../components/ui/Skeleton';
import { formatCfa } from '../utils/currency';
import { aDesVariantes, correspond, sansAccents } from '../utils/produits';
import { arrondiQuantite, quantiteValide, seFractionne } from '../utils/unites';
import { openWhatsAppReceipt } from '../utils/whatsapp';

interface POSProps {
  activeZoneId: number | null;
  vendeur: Personnel;
  /** Ouvre le stock pour ajouter un premier produit (absent si le rôle ne le permet pas). */
  onAjouterProduit?: () => void;
}

const TOUS = 'Tous';
const SANS_CATEGORIE = 'Sans catégorie';
const memeLigne = (l: PanierLigne, produitId?: number, variantId?: string) =>
  l.produit.id === produitId && (l.variant_id ?? undefined) === (variantId ?? undefined);

/** Remet à jour les produits d'un panier gardé de côté : articles supprimés retirés, quantités
 *  ramenées au stock restant. */
const rafraichir = (lignes: PanierLigne[], produits: Produit[]) =>
  lignes.flatMap((ligne) => {
    const produit = produits.find((p) => p.id === ligne.produit.id);
    if (!produit) return [];
    const nouvelle = { ...ligne, produit };
    const quantite = Math.min(ligne.quantite, stockLigne(nouvelle));
    return quantiteValide(quantite, produit.unite) ? [{ ...nouvelle, quantite }] : [];
  });

export const POS: React.FC<POSProps> = ({ activeZoneId, vendeur, onAjouterProduit }) => {
  const { confirm, alert, toast } = useDialog();
  const [produits, setProduits] = useState<Produit[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [enAttente, setEnAttente] = useState<PanierEnAttente[]>([]);
  const [loading, setLoading] = useState(true);

  const [recherche, setRecherche] = useState('');
  const [categorie, setCategorie] = useState(TOUS);
  const [panier, setPanier] = useState<PanierLigne[]>([]);
  const [article, setArticle] = useState<{ produit: Produit; variantId?: string } | null>(null);
  const [panierOuvert, setPanierOuvert] = useState(false);
  const [encaissement, setEncaissement] = useState(false);
  const [terminee, setTerminee] = useState<VenteTerminee | null>(null);
  const [scanner, setScanner] = useState(false);
  const [attenteOuverte, setAttenteOuverte] = useState(false);
  const [miseEnAttente, setMiseEnAttente] = useState(false);
  const [reference, setReference] = useState('');
  // Identifiant de la vente en cours d'encaissement : le même si on réessaie après une coupure.
  const idVente = useRef<string | undefined>(undefined);

  // Le panier survit à un rechargement ou à une fermeture de l'application.
  const cle = `panier:${getTenantHost() ?? ''}:${vendeur.id ?? ''}`;
  const restaure = useRef(false);

  const reload = useCallback(async () => {
    try {
      const [p, c, s, a] = await Promise.all([
        apiGet<Produit[]>('/produits'),
        apiGet<Client[]>('/clients'),
        lireReglages(),
        apiGet<PanierEnAttente[]>('/paniers-en-attente'),
      ]);
      setProduits(p);
      setClients(c);
      setSettings(s);
      setEnAttente(a);
      setPanier((actuel) => {
        if (restaure.current) return rafraichir(actuel, p);
        restaure.current = true;
        try {
          return rafraichir(JSON.parse(localStorage.getItem(cle) || '[]'), p);
        } catch {
          return [];
        }
      });
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : 'Impossible de charger la caisse.');
    } finally {
      setLoading(false);
    }
  }, [alert, cle]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!restaure.current) return;
    try {
      // Sans les images : elles rempliraient l'espace de stockage du téléphone.
      const lignes = panier.map((l) => ({ ...l, produit: { id: l.produit.id } }));
      if (lignes.length) localStorage.setItem(cle, JSON.stringify(lignes));
      else localStorage.removeItem(cle);
    } catch {
      // Panier non mémorisé, sans conséquence sur la vente en cours.
    }
  }, [panier, cle]);

  const paniers = useMemo(
    () => enAttente.filter((p) => !vendeur.id || p.vendeur_id === vendeur.id || p.vendeur_id === null),
    [enAttente, vendeur.id]
  );
  const duMagasin = useMemo(
    () => produits.filter((p) => activeZoneId === null || !p.zone_id || p.zone_id === activeZoneId),
    [produits, activeZoneId]
  );
  const categories = useMemo(
    () => [TOUS, ...[...new Set(duMagasin.map((p) => p.categorie || SANS_CATEGORIE))].sort((a, b) => a.localeCompare(b, 'fr'))],
    [duMagasin]
  );
  const visibles = useMemo(
    () => duMagasin.filter((p) => correspond(p, recherche) && (categorie === TOUS || (p.categorie || SANS_CATEGORIE) === categorie)),
    [duMagasin, recherche, categorie]
  );
  const total = montantPanier(panier);
  const quantites = useMemo(() => {
    const parProduit = new Map<number, number>();
    panier.forEach((l) => parProduit.set(l.produit.id!, arrondiQuantite((parProduit.get(l.produit.id!) ?? 0) + l.quantite)));
    return parProduit;
  }, [panier]);

  const choisir = useCallback((produit: Produit) => setArticle({ produit }), []);

  const enregistrerLigne = (ligne: PanierLigne) => {
    setPanier((lignes) =>
      lignes.some((l) => memeLigne(l, ligne.produit.id, ligne.variant_id))
        ? lignes.map((l) => (memeLigne(l, ligne.produit.id, ligne.variant_id) ? ligne : l))
        : [...lignes, ligne]
    );
    setArticle(null);
    setRecherche('');
  };
  const retirer = (produitId: number, variantId?: string) => {
    setPanier((lignes) => lignes.filter((l) => !memeLigne(l, produitId, variantId)));
    setArticle(null);
  };
  const changerQuantite = (ligne: PanierLigne, quantite: number) => {
    if (quantite <= 0) return retirer(ligne.produit.id!, ligne.variant_id);
    if (quantite > stockLigne(ligne)) return;
    setPanier((lignes) => lignes.map((l) => (memeLigne(l, ligne.produit.id, ligne.variant_id) ? { ...l, quantite } : l)));
  };

  // Code-barres (douchette ou caméra). Un article à la pièce déjà au panier gagne une unité sans
  // redemander son prix ; tout autre article ouvre la saisie.
  const scanner1 = (code: string) => {
    const lu = code.trim();
    if (!lu) return;
    let trouve: { produit: Produit; variante?: VarianteProduit } | null = null;
    for (const produit of duMagasin) {
      const variante = aDesVariantes(produit) ? produit.variantes_detaillees!.find((v) => v.code_barres === lu) : undefined;
      if (variante || produit.code_barres === lu) {
        trouve = { produit, variante };
        break;
      }
    }
    if (!trouve) {
      setRecherche(lu);
      toast(`Aucun produit avec le code ${lu}.`, 'error');
      return;
    }
    setScanner(false);
    const { produit, variante } = trouve;
    if ((variante ?? produit).stock <= 0) {
      toast(`${produit.nom} est épuisé.`, 'error');
      return;
    }
    const existante = panier.find((l) => memeLigne(l, produit.id, variante?.id));
    if (existante && !seFractionne(produit.unite) && existante.quantite < stockLigne(existante)) {
      changerQuantite(existante, existante.quantite + 1);
      toast(`${produit.nom} : ${existante.quantite + 1}`);
      return;
    }
    setArticle({ produit, variantId: variante?.id });
  };
  useGlobalBarcodeScanner({
    enabled: !article && !encaissement && !terminee && !scanner && !attenteOuverte && !miseEnAttente,
    onScan: scanner1,
  });

  const ouvrirEncaissement = () => {
    idVente.current = window.crypto?.randomUUID?.();
    setPanierOuvert(false);
    setEncaissement(true);
  };

  const vendre = async ({ methode, remise, recu, client }: Encaissement) => {
    // Le serveur recalcule tout (montants, stock, dette) dans une seule transaction.
    const { vente, numero_facture } = await apiPost<{ vente: Vente; numero_facture: string }>('/ventes', {
      id: idVente.current,
      client_id: client?.id ?? null,
      client_nom: client?.nom ?? 'Client de passage',
      remise,
      montant_paye: recu,
      methode_paiement: methode,
      zone_id: activeZoneId,
      lignes: panier.map((l) => ({
        produit_id: l.produit.id,
        variant_id: l.variant_id ?? null,
        produit_nom: l.produit.nom,
        variante: l.variante ?? null,
        quantite: l.quantite,
        prix_unitaire: l.prix_unitaire,
      })),
    });
    const lignes = panier.map((l) => ({
      nom: l.produit.nom,
      variante: l.variante,
      quantite: l.quantite,
      unite: l.produit.unite,
      prix_unitaire: l.prix_unitaire ?? 0,
    }));
    setEncaissement(false);
    setPanier([]);
    setTerminee({
      vente,
      numeroFacture: numero_facture,
      lignes,
      monnaie: Math.max(0, recu - vente.total),
      clientNom: client?.nom,
      clientTelephone: client?.telephone,
    });
    if (settings?.whatsapp_enabled && settings.whatsapp_auto_open && client?.telephone) {
      openWhatsAppReceipt({ vente, lignes, clientTelephone: client.telephone, clientNom: client.nom, settings, downloadPdf: Boolean(settings.receipt_template_id) });
    }
    reload(); // stock et dettes ont changé
  };

  const mettreEnAttente = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reference.trim() || panier.length === 0) return;
    try {
      await apiPost('/paniers-en-attente', { nom_reference: reference.trim(), lignes: panier, total, vendeur_id: vendeur.id ?? null });
      setPanier([]);
      setReference('');
      setMiseEnAttente(false);
      setPanierOuvert(false);
      toast('Panier mis en attente.');
      await reload();
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "Le panier n'a pas pu être mis en attente.");
    }
  };
  const reprendre = async (attente: PanierEnAttente) => {
    if (panier.length > 0 && !(await confirm({ title: 'Remplacer le panier ?', message: 'Le panier en cours sera effacé.', confirmLabel: 'Remplacer' }))) return;
    setPanier(rafraichir(attente.lignes, produits));
    setAttenteOuverte(false);
    try {
      await apiDelete(`/paniers-en-attente/${attente.id}`);
      await reload();
    } catch {
      // Le panier est repris ; il restera seulement visible dans la liste d'attente.
    }
  };
  const supprimerAttente = async (attente: PanierEnAttente) => {
    if (!(await confirm({ title: 'Supprimer ce panier ?', message: attente.nom_reference, danger: true, confirmLabel: 'Supprimer' }))) return;
    try {
      await apiDelete(`/paniers-en-attente/${attente.id}`);
      await reload();
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "Le panier n'a pas pu être supprimé.");
    }
  };
  const vider = async () => {
    if (await confirm({ title: 'Vider le panier ?', message: 'Tous les articles seront retirés.', danger: true, confirmLabel: 'Vider' })) {
      setPanier([]);
      setPanierOuvert(false);
    }
  };

  if (loading) return <PageSkeleton variant="pos" />;

  const lien = 'min-h-11 px-2 text-sm font-medium text-accent-ink active:opacity-60 md:min-h-9';
  const actionsPanier = panier.length > 0 && (
    <div className="-mx-2 flex">
      <button type="button" onClick={() => setMiseEnAttente(true)} className={lien}>Mettre en attente</button>
      <button type="button" onClick={vider} className={`${lien} !text-danger`}>Vider</button>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-col gap-4 lg:h-[calc(100dvh-6.5rem)] lg:flex-row lg:gap-6">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Recherche et catégories restent en haut de l'écran pendant le défilement. */}
        <div className="sticky -top-4 z-20 -mx-4 -mt-4 space-y-3 bg-canvas px-4 pb-3 pt-4 md:static md:m-0 md:p-0 md:pb-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !recherche.trim()) return;
                // Une douchette tape le code puis « Entrée ».
                const code = recherche.trim();
                if (duMagasin.some((p) => p.code_barres === code || p.variantes_detaillees?.some((v) => v.code_barres === code))) scanner1(code);
                else if (visibles.length === 1 && visibles[0].stock > 0) choisir(visibles[0]);
              }}
              placeholder="Chercher un produit"
              aria-label="Chercher un produit"
              className="champ-saisie h-12 w-full rounded-xl pl-11 pr-24 [&::-webkit-search-cancel-button]:hidden"
            />
            <div className="absolute inset-y-0 right-0.5 flex items-center">
              {recherche && (
                <button type="button" onClick={() => setRecherche('')} aria-label="Effacer la recherche" className="touch-target flex items-center justify-center text-ink-muted">
                  <X className="h-5 w-5" />
                </button>
              )}
              <button type="button" onClick={() => setScanner(true)} aria-label="Scanner un code-barres" className="touch-target flex items-center justify-center text-accent-ink active:opacity-60">
                <ScanBarcode className="h-6 w-6" />
              </button>
            </div>
          </div>

          {categories.length > 2 && (
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={categorie === c}
                  onClick={() => setCategorie(c)}
                  className={`h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors duration-150 md:h-9 ${
                    categorie === c ? 'border-ink bg-ink text-surface' : 'border-line-strong bg-surface text-ink active:bg-surface-muted'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>

        {duMagasin.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface">
            <EtatVide titre="Aucun produit" action={onAjouterProduit && <Button onClick={onAjouterProduit}>Ajouter un produit</Button>}>
              {onAjouterProduit ? 'Ajoute tes produits et leur quantité en stock pour commencer à vendre.' : "Demande à l'administrateur d'ajouter les produits."}
            </EtatVide>
          </div>
        ) : visibles.length === 0 ? (
          <EtatVide titre="Aucun résultat">Aucun produit ne correspond à « {sansAccents(recherche) ? recherche.trim() : categorie} ».</EtatVide>
        ) : (
          <div
            className={`-mx-4 divide-y divide-line border-y border-line md:mx-0 md:grid md:auto-rows-max md:grid-cols-2 md:gap-3 md:divide-y-0 md:border-0 xl:grid-cols-3 2xl:grid-cols-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 ${
              panier.length > 0 ? 'mb-16 lg:mb-0' : ''
            }`}
          >
            {visibles.map((p) => (
              <LigneProduit key={p.id} produit={p} auPanier={quantites.get(p.id!) ?? 0} onChoisir={choisir} />
            ))}
          </div>
        )}
      </div>

      {/* Ordinateur : panier toujours visible. */}
      <aside aria-label="Panier" className="hidden w-[360px] shrink-0 flex-col rounded-xl border border-line bg-surface p-5 lg:flex">
        <div className="flex min-h-9 items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">Panier</h2>
          {actionsPanier}
        </div>
        {paniers.length > 0 && (
          <button type="button" onClick={() => setAttenteOuverte(true)} className="mt-2 h-10 rounded-lg bg-surface-muted px-3 text-left text-sm font-medium text-ink hover:bg-line/60">
            {paniers.length} {paniers.length > 1 ? 'paniers' : 'panier'} en attente
          </button>
        )}
        <div className="scroll-area my-3 min-h-0 flex-1 overflow-y-auto">
          <ListePanier lignes={panier} onModifier={(l) => setArticle({ produit: l.produit, variantId: l.variant_id })} onQuantite={changerQuantite} />
        </div>
        <PiedPanier total={total} vide={panier.length === 0} onEncaisser={ouvrirEncaissement} />
      </aside>

      {/* Téléphone : barre du panier au-dessus des onglets, qui ouvre la feuille. */}
      {(panier.length > 0 || paniers.length > 0) && (
        <div className="fixed inset-x-0 bottom-[var(--bottom-nav-h)] z-30 bg-canvas px-4 pb-3 pt-1 md:left-[68px] md:bottom-0 lg:hidden">
          {panier.length > 0 ? (
            <button type="button" onClick={() => setPanierOuvert(true)} className="flex h-14 w-full items-center justify-between gap-3 rounded-xl bg-accent px-4 text-white active:bg-accent-hover">
              <span className="text-base font-medium">Panier · {nombreArticles(panier.length)}</span>
              <span className="text-lg font-semibold">{formatCfa(total)}</span>
            </button>
          ) : (
            <button type="button" onClick={() => setAttenteOuverte(true)} className="h-12 w-full rounded-xl border border-line-strong bg-surface text-base font-medium text-ink active:bg-surface-muted">
              {paniers.length} {paniers.length > 1 ? 'paniers' : 'panier'} en attente
            </button>
          )}
        </div>
      )}
      <Modal
        isOpen={panierOuvert}
        onClose={() => setPanierOuvert(false)}
        title="Panier"
        maxWidth="md"
        footer={<PiedPanier total={total} vide={panier.length === 0} onEncaisser={ouvrirEncaissement} />}
      >
        {actionsPanier}
        <ListePanier lignes={panier} onModifier={(l) => setArticle({ produit: l.produit, variantId: l.variant_id })} onQuantite={changerQuantite} />
      </Modal>

      <FeuilleArticle
        produit={article?.produit ?? null}
        variantId={article?.variantId}
        panier={panier}
        onValider={enregistrerLigne}
        onRetirer={retirer}
        onClose={() => setArticle(null)}
      />
      <FeuilleEncaissement
        isOpen={encaissement}
        total={total}
        clients={clients}
        remiseActive={settings?.afficher_remise !== false}
        onClose={() => setEncaissement(false)}
        onClientCree={(client) => setClients((liste) => [...liste, client])}
        onValider={vendre}
      />
      <FeuilleRecu terminee={terminee} settings={settings} onClose={() => setTerminee(null)} />
      <BarcodeScannerModal isOpen={scanner} onClose={() => setScanner(false)} onScan={scanner1} title="Scanner un produit" />

      <Modal isOpen={miseEnAttente} onClose={() => setMiseEnAttente(false)} title="Mettre en attente" maxWidth="sm">
        <form onSubmit={mettreEnAttente} className="space-y-5">
          <Champ label="Nom du client ou repère" aide="Pour retrouver ce panier plus tard.">
            {(id) => <input id={id} required data-focus-initial value={reference} onChange={(e) => setReference(e.target.value)} className={CHAMP} />}
          </Champ>
          <Button type="submit" size="lg" className="w-full">Mettre en attente</Button>
        </form>
      </Modal>
      <Modal isOpen={attenteOuverte} onClose={() => setAttenteOuverte(false)} title="Paniers en attente" maxWidth="sm">
        <ul className="divide-y divide-line">
          {paniers.map((p) => (
            <li key={p.id} className="flex items-center gap-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-medium text-ink">{p.nom_reference}</p>
                <p className="text-sm text-ink-muted">
                  {formatCfa(p.total)} · {new Date(p.date).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              <Button variant="ghost" className="!text-danger" onClick={() => supprimerAttente(p)}>Supprimer</Button>
              <Button variant="secondary" onClick={() => reprendre(p)}>Reprendre</Button>
            </li>
          ))}
          {paniers.length === 0 && <EtatVide titre="Aucun panier en attente" />}
        </ul>
      </Modal>
    </div>
  );
};
