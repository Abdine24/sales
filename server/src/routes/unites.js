import { Router } from 'express';
import { PIECE } from '../unites.js';

// Unités de vente de la boutique, saisies par l'administrateur (voir ../unites.js).
export const unitesRouter = Router();

const erreur = (status, message) => Object.assign(new Error(message), { status });

export const listeUnites = async (client) =>
  (await client.query(
    `select u.id, u.nom, u.fractionnable, (select count(*)::int from produits p where p.unite = u.nom) as produits
     from unites u order by lower(u.nom)`
  )).rows;

function lireNom(valeur) {
  const nom = typeof valeur === 'string' ? valeur.replace(/\s+/g, ' ').trim() : '';
  if (!nom) throw erreur(400, "Écris le nom de l'unité.");
  if (nom.length > 24) throw erreur(400, "Le nom de l'unité est trop long (24 caractères au maximum).");
  if (['piece', 'pièce', 'pieces', 'pièces'].includes(nom.toLowerCase())) {
    throw erreur(409, "La pièce existe déjà : c'est l'unité des produits comptés un par un.");
  }
  return nom;
}

async function refuserDoublon(client, nom, id = 0) {
  const { rows } = await client.query('select nom from unites where lower(nom)=lower($1) and id<>$2', [nom, id]);
  if (rows[0]) throw erreur(409, `L'unité « ${rows[0].nom} » existe déjà.`);
}

const lireId = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw erreur(400, 'Identifiant invalide.');
  return id;
};

// Un produit qui a 2,5 en stock ne peut pas passer à une unité entière : son dernier demi ne se
// vendrait plus jamais. `condition` porte sur la table produits.
async function refuserVirgules(client, condition, params) {
  const { rows } = await client.query(
    `select nom from produits
     where ${condition} and (stock % 1 <> 0 or min_stock % 1 <> 0 or exists (
       select 1 from jsonb_array_elements(case when jsonb_typeof(variantes_detaillees)='array' then variantes_detaillees else '[]' end) v
       where coalesce((v->>'stock')::numeric, 0) % 1 <> 0))
     order by nom limit 1`,
    params
  );
  if (rows[0]) throw erreur(409, `« ${rows[0].nom} » a un stock ou une alerte à virgule. Corrige-le d'abord à un nombre entier.`);
}

async function verrouiller(client, id) {
  const { rows } = await client.query('select * from unites where id=$1 for update', [id]);
  if (!rows[0]) throw erreur(404, 'Unité introuvable.');
  return rows[0];
}

unitesRouter.get('/', async (req, res) => res.json(await listeUnites(req.tenantPool)));

unitesRouter.post('/', async (req, res) => {
  const nom = lireNom(req.body?.nom);
  await refuserDoublon(req.tenantPool, nom);
  const { rows } = await req.tenantPool.query('insert into unites (nom, fractionnable) values ($1,$2) returning id, nom, fractionnable', [
    nom, req.body.fractionnable !== false,
  ]);
  res.status(201).json({ ...rows[0], produits: 0 });
});

unitesRouter.put('/:id', async (req, res) => {
  const id = lireId(req);
  const unite = await req.withTenantTransaction(async (client) => {
    const actuelle = await verrouiller(client, id);
    const nom = req.body?.nom === undefined ? actuelle.nom : lireNom(req.body.nom);
    const fractionnable = req.body?.fractionnable === undefined ? actuelle.fractionnable : req.body.fractionnable !== false;
    if (nom !== actuelle.nom) await refuserDoublon(client, nom, id);
    if (actuelle.fractionnable && !fractionnable) await refuserVirgules(client, 'unite=$1', [actuelle.nom]);
    await client.query('update unites set nom=$1, fractionnable=$2 where id=$3', [nom, fractionnable, id]);
    if (nom !== actuelle.nom) await client.query('update produits set unite=$1 where unite=$2', [nom, actuelle.nom]);
    return (await listeUnites(client)).find((u) => u.id === id);
  });
  res.json(unite);
});

const listeIds = (valeur) => {
  if (valeur === undefined) return [];
  if (!Array.isArray(valeur) || !valeur.every(Number.isInteger)) throw erreur(400, 'Liste de produits invalide.');
  return valeur;
};

// Associe des produits à l'unité, en une fois. Un produit retiré redevient compté à la pièce. On ne
// reçoit que les changements : un produit créé entre-temps par quelqu'un d'autre n'est pas touché.
unitesRouter.put('/:id/produits', async (req, res) => {
  const id = lireId(req);
  const ajouter = listeIds(req.body?.ajouter);
  const retirer = listeIds(req.body?.retirer);
  const unite = await req.withTenantTransaction(async (client) => {
    const { nom, fractionnable } = await verrouiller(client, id);
    if (!fractionnable) await refuserVirgules(client, 'id = any($1::bigint[])', [ajouter]);
    await refuserVirgules(client, 'id = any($1::bigint[]) and unite=$2', [retirer, nom]);
    await client.query('update produits set unite=$1, updated_at=now() where id = any($2::bigint[]) and unite=$3', [PIECE, retirer, nom]);
    await client.query('update produits set unite=$1, updated_at=now() where id = any($2::bigint[])', [nom, ajouter]);
    return (await listeUnites(client)).find((u) => u.id === id);
  });
  res.json(unite);
});

unitesRouter.delete('/:id', async (req, res) => {
  const id = lireId(req);
  await req.withTenantTransaction(async (client) => {
    const { nom } = await verrouiller(client, id);
    const { rows } = await client.query('select count(*)::int as n from produits where unite=$1', [nom]);
    const { n } = rows[0];
    if (n > 0) throw erreur(409, `${n} ${n > 1 ? 'produits utilisent' : 'produit utilise'} « ${nom} ». Change d'abord leur unité.`);
    await client.query('delete from unites where id=$1', [id]);
  });
  res.status(204).send();
});

