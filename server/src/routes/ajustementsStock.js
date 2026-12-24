import { Router } from 'express';
import { arrondiQuantite, quantiteValide, UNITES } from '../unites.js';

export const ajustementsStockRouter = Router();

ajustementsStockRouter.get('/', async (req, res) => {
  const { rows } = await req.tenantPool.query('select * from ajustements_stock order by date desc');
  res.json(rows);
});

const httpError = (status, message) => Object.assign(new Error(message), { status });

// Enregistre un ajustement d'inventaire (casse, perte, comptage...) et fixe le nouveau stock
// du produit, atomiquement. Pour les produits à variantes, ajuste la variante ciblée puis
// recalcule le stock agrégé. L'auteur est toujours le compte connecté.
ajustementsStockRouter.post('/', async (req, res) => {
  const body = req.body || {};
  if (!Number.isInteger(body.produit_id) || body.nouveau_stock === undefined || !body.motif) {
    throw httpError(400, 'produit_id, nouveau_stock et motif sont requis.');
  }

  const ajustement = await req.withTenantTransaction(async (client) => {
    const { rows: produitRows } = await client.query('select * from produits where id=$1 for update', [body.produit_id]);
    const produit = produitRows[0];
    if (!produit) throw httpError(404, 'Produit introuvable.');
    if (!quantiteValide(body.nouveau_stock, produit.unite, { zero: true })) {
      const { decimales } = UNITES[produit.unite];
      throw httpError(400, decimales === 0
        ? 'Le nouveau stock doit être un nombre entier, positif ou nul.'
        : `Le nouveau stock doit être positif ou nul, avec ${decimales} chiffres après la virgule au maximum.`);
    }
    const nouveauStock = arrondiQuantite(body.nouveau_stock);

    const variantId = produit.variantes_detaillees?.length ? body.variant_id : null;
    let ancienStock;
    if (variantId) {
      const variante = produit.variantes_detaillees.find((v) => v.id === variantId);
      if (!variante) throw httpError(404, 'Variante introuvable.');
      ancienStock = arrondiQuantite(variante.stock || 0);
      const variantes = produit.variantes_detaillees.map((v) => (v.id === variantId ? { ...v, stock: nouveauStock } : v));
      await client.query('update produits set variantes_detaillees=$1, stock=$2 where id=$3', [
        JSON.stringify(variantes), arrondiQuantite(variantes.reduce((sum, v) => sum + v.stock, 0)), produit.id,
      ]);
    } else {
      if (produit.variantes_detaillees?.length) throw httpError(400, `Choisis la variante de « ${produit.nom} » à ajuster.`);
      ancienStock = produit.stock;
      await client.query('update produits set stock=$1 where id=$2', [nouveauStock, produit.id]);
    }

    const { rows } = await client.query(
      `insert into ajustements_stock
        (date, produit_id, produit_nom, variant_id, variante, unite, ancien_stock, nouveau_stock,
         delta, motif, commentaire, zone_id, auteur)
       values (now(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       returning *`,
      [
        produit.id, produit.nom, variantId ?? null, body.variante ?? null, produit.unite,
        ancienStock, nouveauStock, arrondiQuantite(nouveauStock - ancienStock), body.motif,
        body.commentaire ?? null, body.zone_id ?? null, req.callerPersonnel?.nom ?? null,
      ]
    );
    return rows[0];
  });
  res.status(201).json(ajustement);
});
