import { Router } from 'express';
import { crudRouter } from '../crudRouter.js';

export const clientsRouter = Router();

// Supprimer un client efface aussi l'historique de ses règlements : refusé tant qu'il doit
// encore de l'argent, sinon la dette disparaîtrait sans laisser de trace.
clientsRouter.delete('/:id', async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();
  const { rows } = await req.tenantPool.query('select total_dette from clients where id=$1', [id]);
  if (rows[0]?.total_dette > 0) {
    return res.status(409).json({ error: "Ce client a encore une dette : enregistre d'abord son règlement." });
  }
  next();
});

// total_dette n'est pas modifiable ici : la dette ne change que par une vente, un retour ou un
// règlement. Sinon n'importe quel compte de la boutique, caissier compris, pouvait l'effacer.
clientsRouter.use(crudRouter({
  table: 'clients',
  columns: ['nom', 'telephone', 'email', 'adresse', 'vendeur_id'],
  requiredColumns: ['nom'],
  orderBy: 'nom asc',
}));
