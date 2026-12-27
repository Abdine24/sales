import { Router } from 'express';
import { arrondiQuantite, lireFractions, messageQuantite, quantiteValide } from '../unites.js';

export const achatsStockRouter = Router();

achatsStockRouter.get('/', async (req, res) => {
  const { rows } = await req.tenantPool.query('select * from achats_stock order by date desc');
  res.json(rows);
});

const httpError = (status, message) => Object.assign(new Error(message), { status });
const estMontant = (value) => value == null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);

// Enregistre un achat fournisseur, incrémente le stock du produit concerné, et met à jour son
// coût d'achat — atomiquement. Le prix de vente n'est pas touché : il se saisit à la vente.
achatsStockRouter.post('/', async (req, res) => {
  const body = req.body || {};
  if (!Number.isInteger(body.produit_id)) throw httpError(400, 'Produit invalide.');
  if (!estMontant(body.cout_total) || !estMontant(body.cout_unitaire)) throw httpError(400, "Prix d'achat invalide.");

  const achat = await req.withTenantTransaction(async (client) => {
    const { rows: produitRows } = await client.query('select * from produits where id=$1 for update', [body.produit_id]);
    const produit = produitRows[0];
    if (!produit) throw httpError(404, 'Produit introuvable.');
    const fraction = (await lireFractions(client))(produit.unite);
    if (!quantiteValide(body.quantite, fraction)) {
      throw httpError(400, `« ${produit.nom} » : ${messageQuantite(fraction)}`);
    }
    const quantite = arrondiQuantite(body.quantite);
    const coutUnitaire = body.cout_unitaire ?? (body.cout_total ? body.cout_total / quantite : null);

    const variantId = produit.variantes_detaillees?.length ? body.variant_id : null;
    if (variantId) {
      if (!produit.variantes_detaillees.some((v) => v.id === variantId)) throw httpError(404, 'Variante introuvable.');
      const variantes = produit.variantes_detaillees.map((v) =>
        v.id === variantId
          ? { ...v, stock: arrondiQuantite(v.stock + quantite), cout_achat_unitaire: coutUnitaire ?? v.cout_achat_unitaire }
          : v
      );
      await client.query(
        'update produits set variantes_detaillees=$1, stock=$2, cout_achat_unitaire=coalesce($3, cout_achat_unitaire) where id=$4',
        [JSON.stringify(variantes), arrondiQuantite(variantes.reduce((sum, v) => sum + v.stock, 0)), coutUnitaire, produit.id]
      );
    } else {
      if (produit.variantes_detaillees?.length) throw httpError(400, `Choisis la variante de « ${produit.nom} » à approvisionner.`);
      await client.query(
        'update produits set stock=stock+$1, cout_achat_unitaire=coalesce($2, cout_achat_unitaire) where id=$3',
        [quantite, coutUnitaire, produit.id]
      );
    }

    const { rows } = await client.query(
      `insert into achats_stock
        (date, fournisseur_id, fournisseur_nom, produit_id, produit_nom, variant_id, variante,
         quantite, unite, cout_total, cout_unitaire, zone_id)
       values (now(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       returning *`,
      [
        body.fournisseur_id ?? null, body.fournisseur_nom ?? null, produit.id, produit.nom,
        variantId ?? null, body.variante ?? null, quantite, produit.unite,
        body.cout_total ?? 0, coutUnitaire, body.zone_id ?? null,
      ]
    );
    return rows[0];
  });
  res.status(201).json(achat);
});
