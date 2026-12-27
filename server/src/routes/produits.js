import { Router } from 'express';
import { PIECE, arrondiQuantite, lireFractions, quantiteValide, uniteExiste } from '../unites.js';

export const produitsRouter = Router();

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
const texte = (value, max) => (value == null ? null : String(value).trim().slice(0, max) || null);

const montantOuNull = (value, champ) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw badRequest(`${champ} invalide.`);
  return value;
};

const stockValide = (value, fraction, champ) => {
  const quantite = value ?? 0;
  if (!quantiteValide(quantite, fraction, { zero: true })) {
    throw badRequest(fraction ? `${champ} : nombre invalide (3 chiffres après la virgule au maximum).` : `${champ} : écris un nombre entier.`);
  }
  return arrondiQuantite(quantite);
};

const json = (value) => (value == null ? null : JSON.stringify(value));

// Variantes d'un produit. `actuelles` : celles déjà en base. Leur stock n'est JAMAIS repris du
// formulaire : il n'évolue que par une vente, un retour, un achat ou un ajustement. Sinon,
// enregistrer une fiche ouverte avant une vente remettait en stock ce qui venait d'être vendu.
function lireVariantes(variantes, fraction, actuelles = []) {
  if (!Array.isArray(variantes)) return null;
  const enBase = new Map(actuelles.map((v) => [v.id, v]));
  const vues = new Set();
  return variantes.map((v, index) => {
    if (!v || typeof v.id !== 'string' || !v.id || vues.has(v.id)) throw badRequest(`Variante ${index + 1} invalide.`);
    vues.add(v.id);
    const existante = enBase.get(v.id);
    return {
      id: v.id,
      attributs: v.attributs && typeof v.attributs === 'object' ? v.attributs : {},
      prix: existante?.prix ?? montantOuNull(v.prix, `Prix de la variante ${index + 1}`) ?? 0,
      stock: existante
        ? stockValide(existante.stock, fraction, `Stock de la variante ${index + 1}`)
        : stockValide(v.stock, fraction, `Stock de la variante ${index + 1}`),
      cout_achat_unitaire: montantOuNull(v.cout_achat_unitaire, `Prix d'achat de la variante ${index + 1}`) ?? undefined,
      code_barres: texte(v.code_barres, 80) ?? undefined,
      image_url: v.image_url || undefined,
    };
  });
}

const UNITE_INCONNUE = "Cette unité n'existe pas ou plus. Choisis-en une autre.";

const totalStock = (variantes) => arrondiQuantite(variantes.reduce((sum, v) => sum + v.stock, 0));

// Le prix d'achat (donc la marge) ne concerne pas un caissier : il n'est pas envoyé du tout,
// plutôt que simplement masqué à l'écran.
const sansCouts = ({ cout_achat_unitaire, ...p }) => ({
  ...p,
  variantes_detaillees: p.variantes_detaillees?.map(({ cout_achat_unitaire: _cout, ...v }) => v) ?? p.variantes_detaillees,
});
const pourRole = (req, rows) => (req.callerPersonnel?.role === 'caissier' ? rows.map(sansCouts) : rows);

// GET /produits — liste complète, filtrable par zone (?zone_id=)
produitsRouter.get('/', async (req, res) => {
  const { zone_id } = req.query;
  const params = [];
  let where = '';
  if (zone_id) {
    params.push(zone_id);
    where = `where zone_id = $${params.length}`;
  }
  const { rows } = await req.tenantPool.query(`select * from produits ${where} order by nom asc`, params);
  res.json(pourRole(req, rows));
});

// POST /produits — création. Le prix de vente n'est pas demandé : il se saisit à la vente, et la
// caisse garde le dernier prix pratiqué dans `prix` (voir ventes.js).
produitsRouter.post('/', async (req, res) => {
  const p = req.body || {};
  const nom = texte(p.nom, 200);
  if (!nom) throw badRequest('Le nom du produit est requis.');
  const unite = p.unite ?? PIECE;
  if (!(await uniteExiste(req.tenantPool, unite))) throw badRequest(UNITE_INCONNUE);
  const fraction = (await lireFractions(req.tenantPool))(unite);

  const variantes = p.is_variable ? lireVariantes(p.variantes_detaillees, fraction) : null;
  const { rows } = await req.tenantPool.query(
    `insert into produits
      (nom, unite, prix, cout_achat_unitaire, stock, code_barres, categorie, min_stock, image_url,
       variantes, is_variable, attributs, variantes_detaillees, zone_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     returning *`,
    [
      nom, unite, montantOuNull(p.prix, 'Prix') ?? 0, montantOuNull(p.cout_achat_unitaire, "Prix d'achat"),
      variantes?.length ? totalStock(variantes) : stockValide(p.stock, fraction, 'Stock'),
      texte(p.code_barres, 80), texte(p.categorie, 120), stockValide(p.min_stock, fraction, "Seuil d'alerte"),
      p.image_url ?? null, json(p.variantes), Boolean(p.is_variable), json(p.attributs), json(variantes), p.zone_id ?? null,
    ]
  );
  res.status(201).json(rows[0]);
});

// PUT /produits/:id — mise à jour PARTIELLE : seuls les champs envoyés changent. (Avant, tout
// champ absent était remis à zéro : renommer une catégorie, qui n'envoie que `categorie`,
// échouait sur le nom manquant.) Le stock envoyé est ignoré, voir lireVariantes ci-dessus.
produitsRouter.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw badRequest('Identifiant invalide.');
  const p = req.body || {};

  const produit = await req.withTenantTransaction(async (client) => {
    const { rows } = await client.query('select * from produits where id=$1 for update', [id]);
    const actuel = rows[0];
    if (!actuel) throw Object.assign(new Error('Produit introuvable.'), { status: 404 });

    const champs = {};
    const garder = (nom, valeur) => { if (p[nom] !== undefined) champs[nom] = valeur(); };

    garder('nom', () => {
      const nom = texte(p.nom, 200);
      if (!nom) throw badRequest('Le nom du produit est requis.');
      return nom;
    });
    const unite = p.unite ?? actuel.unite;
    const fraction = (await lireFractions(client))(unite);
    if (unite !== actuel.unite) {
      if (!(await uniteExiste(client, unite))) throw badRequest(UNITE_INCONNUE);
      champs.unite = unite;
      // 2,5 kg en stock ne veulent rien dire à la pièce : il faut d'abord ajuster le stock.
      if (![actuel.stock, ...(actuel.variantes_detaillees || []).map((v) => v.stock)].every((n) => quantiteValide(n || 0, fraction, { zero: true }))) {
        throw badRequest(`Le stock actuel (${actuel.stock}) ne convient pas à cette unité. Ajuste-le d'abord à un nombre entier.`);
      }
    }
    garder('cout_achat_unitaire', () => montantOuNull(p.cout_achat_unitaire, "Prix d'achat"));
    garder('code_barres', () => texte(p.code_barres, 80));
    garder('categorie', () => texte(p.categorie, 120));
    garder('min_stock', () => stockValide(p.min_stock, fraction, "Seuil d'alerte"));
    garder('image_url', () => p.image_url || null);
    garder('variantes', () => json(p.variantes));
    garder('attributs', () => json(p.attributs));
    garder('zone_id', () => p.zone_id ?? null);
    garder('is_variable', () => Boolean(p.is_variable));

    const estVariable = champs.is_variable ?? actuel.is_variable;
    if (!estVariable && actuel.is_variable) {
      champs.variantes_detaillees = null;
      champs.attributs = null;
    } else if (estVariable && p.variantes_detaillees !== undefined) {
      const variantes = lireVariantes(p.variantes_detaillees, fraction, actuel.variantes_detaillees || []);
      champs.variantes_detaillees = json(variantes);
      if (variantes?.length) champs.stock = totalStock(variantes);
    }

    const noms = Object.keys(champs);
    if (noms.length === 0) return actuel;
    const { rows: maj } = await client.query(
      `update produits set ${noms.map((c, i) => `${c}=$${i + 1}`).join(',')}, updated_at=now()
       where id=$${noms.length + 1} returning *`,
      [...noms.map((c) => champs[c]), id]
    );
    return maj[0];
  });
  res.json(produit);
});

// DELETE /produits/:id
produitsRouter.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const { rowCount } = await req.tenantPool.query('delete from produits where id=$1', [id]);
  if (rowCount === 0) return res.status(404).json({ error: 'Produit introuvable.' });
  res.status(204).send();
});
