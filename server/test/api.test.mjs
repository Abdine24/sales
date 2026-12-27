// Tests de bout en bout de l'API : unités de vente, montants, droits et cloisonnement des
// boutiques. Lance la vraie API contre un serveur Postgres JETABLE :
//
//   TEST_DATABASE_URL=postgres://vente:vente@127.0.0.1:5432/postgres npm test
//
// Refuse de démarrer si une base control_plane existe déjà : ces tests créent puis suppriment
// des bases, ils ne doivent jamais viser un serveur qui contient de vraies boutiques.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { generateKeyPair } from 'jose';
import { CLE_SERVICE, demarrerFauxSupabase } from './fauxSupabase.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ICI, '..', 'src');
const DATABASE_URL = process.env.TEST_DATABASE_URL;
const PORT_API = 3977;
const PORT_AUTH = 3978;
const API = `http://127.0.0.1:${PORT_API}`;
const BASES = ['control_plane', 'tenant_alpha', 'tenant_beta', 'tenant_dormante'];

if (!DATABASE_URL) throw new Error('TEST_DATABASE_URL manquant (serveur Postgres jetable).');

const urlPour = (base) => Object.assign(new URL(DATABASE_URL), { pathname: `/${base}` }).toString();
const sql = async (base, requete, params) => {
  const client = new pg.Client({ connectionString: urlPour(base) });
  await client.connect();
  try {
    return (await client.query(requete, params)).rows;
  } finally {
    await client.end();
  }
};

let auth;
let api;
let journal = '';
const jetons = {};

// Appelle l'API au nom d'un compte. Renvoie { status, data }.
async function appel(qui, methode, chemin, body, { boutique = 'alpha', jeton } = {}) {
  const reponse = await fetch(`${API}${chemin}`, {
    method: methode,
    headers: {
      'content-type': 'application/json',
      'x-tenant-host': `${boutique}.azanga.tech`,
      ...(jeton || jetons[qui] ? { authorization: `Bearer ${jeton || jetons[qui]}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const texte = await reponse.text();
  return { status: reponse.status, data: texte ? JSON.parse(texte) : null, headers: reponse.headers };
}

async function creerProduit(champs) {
  const { status, data } = await appel('admin', 'POST', '/produits', champs);
  assert.equal(status, 201, JSON.stringify(data));
  return data;
}
const lireProduit = async (id) => (await appel('admin', 'GET', '/produits')).data.find((p) => p.id === id);
const vendre = (lignes, extra = {}, qui = 'admin') =>
  appel(qui, 'POST', '/ventes', { methode_paiement: 'especes', montant_paye: 10_000_000, lignes, ...extra });

before(async () => {
  const existantes = await sql('postgres', 'select datname from pg_database where datname = any($1)', [BASES]);
  if (existantes.length > 0) {
    throw new Error(`Ce serveur contient déjà ${existantes.map((b) => b.datname).join(', ')} : tests refusés.`);
  }
  for (const base of BASES) await sql('postgres', `create database ${base}`);

  auth = await demarrerFauxSupabase(PORT_AUTH);
  await sql('control_plane', fs.readFileSync(path.join(SRC, 'controlPlaneSchema.sql'), 'utf8'));

  // Chaque boutique part de l'ANCIEN schéma (quantités entières, pas d'unité) : le démarrage de
  // l'API doit la mettre à niveau, comme les boutiques déjà en production.
  const schema = fs.readFileSync(path.join(SRC, 'schema.sql'), 'utf8');
  const retourArriere = `
    alter table produits drop column unite, alter column stock type integer, alter column min_stock type integer;
    alter table lignes_vente drop column unite, alter column quantite type integer;
    alter table achats_stock drop column unite, alter column quantite type integer;
    alter table ajustements_stock drop column unite, alter column ancien_stock type integer,
      alter column nouveau_stock type integer, alter column delta type integer;
    insert into produits (nom, prix, cout_achat_unitaire, stock) values ('Produit historique', 750, 500, 12);
    insert into licence (cle, duree_jours, expire_le) values ('TEST', 365, now() + interval '100 days');
    insert into settings (id, nom_site, saisie_prix_a_la_vente) values ('principale', 'Boutique de test', false);`;
  // La boutique « dormante » vient de la version intermédiaire : liste d'unités fixe, dans settings.
  const listeFixe = `
    drop table unites;
    alter table settings add column unites jsonb;
    insert into settings (id, unites) values ('principale', '["piece","kg","metre"]');
    insert into produits (nom, unite, stock) values ('Tissu', 'metre', 2.5), ('Huile', 'litre', 4), ('Savon', 'piece', 3);`;

  const equipe = { alpha: { admin: 'admin', gerant: 'gerant', caissier: 'caissier', inactif: 'caissier' }, beta: { adminBeta: 'admin' }, dormante: {} };
  for (const [slug, membres] of Object.entries(equipe)) {
    await sql(`tenant_${slug}`, schema);
    await sql(`tenant_${slug}`, slug === 'dormante' ? listeFixe : retourArriere);
    const [boutique] = await sql(
      'control_plane',
      'insert into boutiques (slug, nom, db_name, status) values ($1,$1,$2,$3) returning id',
      [slug, `tenant_${slug}`, slug === 'dormante' ? 'suspended' : 'active']
    );
    for (const [nom, role] of Object.entries(membres)) {
      const compte = auth.creer(`${nom.toLowerCase()}@test.test`, 'mot-de-passe-test');
      jetons[nom] = await auth.jeton(compte);
      await sql(
        `tenant_${slug}`,
        `insert into personnel (identifiant, nom, username, email, supabase_user_id, role, actif, principal)
         values ($1,$1,$2,$3,$4,$5,$6,$7)`,
        [nom, nom.toLowerCase(), compte.email, compte.id, role, nom !== 'inactif', role === 'admin']
      );
      await sql('control_plane', 'insert into utilisateurs_boutiques (supabase_user_id, boutique_id) values ($1,$2)', [compte.id, boutique.id]);
    }
  }
  jetons.inconnu = await auth.jeton(auth.creer('inconnu@test.test', 'x'));

  api = spawn(process.execPath, [path.join(SRC, 'index.js')], {
    env: {
      ...process.env,
      DATABASE_URL,
      PORT: String(PORT_API),
      SUPABASE_URL: `http://localhost:${PORT_AUTH}`,
      SUPABASE_SERVICE_ROLE_KEY: CLE_SERVICE,
      LICENSE_SECRET: 'secret-de-test',
      PLATFORM_OWNER_PASSWORD: 'proprietaire-de-test',
      PLATFORM_OWNER_SECRET: 'secret-proprietaire-de-test',
    },
  });
  api.stdout.on('data', (d) => (journal += d));
  api.stderr.on('data', (d) => (journal += d));
  for (let essai = 0; ; essai += 1) {
    try {
      if ((await fetch(`${API}/health`)).ok) break;
    } catch {
      // API pas encore prête
    }
    if (essai > 100) throw new Error(`L'API ne démarre pas :\n${journal}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}, { timeout: 60_000 });

after(async () => {
  if (api) {
    api.kill();
    await new Promise((resolve) => api.once('exit', resolve));
    for (const base of BASES) await sql('postgres', `drop database if exists ${base} with (force)`);
  }
  await auth?.arreter();
});

describe('mise à niveau des boutiques existantes', () => {
  test('les produits déjà en base passent à la pièce, stock intact', async () => {
    const produit = (await appel('admin', 'GET', '/produits')).data.find((p) => p.nom === 'Produit historique');
    assert.equal(produit.unite, 'piece');
    assert.equal(produit.stock, 12);
  });

  test("reprend la liste d'unités fixe de la version précédente, même boutique suspendue", async () => {
    assert.deepEqual((await sql('tenant_dormante', 'select nom from unites order by nom')).map((u) => u.nom).sort(), ['kg', 'litre', 'mètre']);
    assert.deepEqual((await sql('tenant_dormante', 'select unite from produits order by id')).map((p) => p.unite), ['mètre', 'litre', 'piece']);
    assert.equal((await sql('tenant_dormante', "select 1 from information_schema.columns where table_name='settings' and column_name='unites'")).length, 0);
  });

  test('rejouer le schéma sur une base à jour ne change rien', async () => {
    const avant = await sql('tenant_beta', 'select * from produits order by id');
    await sql('tenant_beta', fs.readFileSync(path.join(SRC, 'schema.sql'), 'utf8'));
    assert.deepEqual(await sql('tenant_beta', 'select * from produits order by id'), avant);
  });
});

describe('unités de vente', () => {
  before(async () => {
    for (const [nom, fractionnable] of [['kg', true], ['litre', true], ['mètre', true], ['carton', false]]) {
      const { status, data } = await appel('admin', 'POST', '/unites', { nom, fractionnable });
      assert.equal(status, 201, JSON.stringify(data));
    }
  });

  test('vend au kilo, au litre et au mètre, stock exact', async () => {
    for (const [unite, stock, quantite, reste] of [['kg', 10, 1.255, 8.745], ['litre', 5.5, 0.75, 4.75], ['mètre', 30, 2.4, 27.6]]) {
      const p = await creerProduit({ nom: `Produit ${unite}`, unite, stock });
      const { status, data } = await vendre([{ produit_id: p.id, quantite, prix_unitaire: 1000 }]);
      assert.equal(status, 201, JSON.stringify(data));
      assert.equal(data.lignes[0].unite, unite);
      assert.equal(data.lignes[0].quantite, quantite);
      assert.equal((await lireProduit(p.id)).stock, reste);
    }
  });

  test('0,1 + 0,2 kg vident exactement un stock de 0,3 kg', async () => {
    const p = await creerProduit({ nom: 'Epices', unite: 'kg', stock: 0.3 });
    assert.equal((await vendre([{ produit_id: p.id, quantite: 0.1, prix_unitaire: 500 }, { produit_id: p.id, quantite: 0.2, prix_unitaire: 500 }])).status, 201);
    assert.equal((await lireProduit(p.id)).stock, 0);
  });

  test('refuse une fraction de pièce et une précision trop fine', async () => {
    const piece = await creerProduit({ nom: 'Savon', stock: 10 });
    const kilo = await creerProduit({ nom: 'Riz', unite: 'kg', stock: 10 });
    const carton = await creerProduit({ nom: 'Bière', unite: 'carton', stock: 10 });
    for (const [p, quantite] of [[piece, 1.5], [kilo, 0.0005], [carton, 0.5]]) {
      const { status } = await vendre([{ produit_id: p.id, quantite, prix_unitaire: 100 }]);
      assert.equal(status, 400);
      assert.equal((await lireProduit(p.id)).stock, 10);
    }
  });

  test('refuse zéro, négatif, texte et infini', async () => {
    const p = await creerProduit({ nom: 'Huile', unite: 'litre', stock: 10 });
    for (const quantite of [0, -1, -0.5, '2', null, 1e12]) {
      const { status } = await vendre([{ produit_id: p.id, quantite, prix_unitaire: 100 }]);
      assert.ok([400, 409].includes(status), `quantité ${quantite} : ${status}`);
    }
    assert.equal((await lireProduit(p.id)).stock, 10);
  });

  test('le message de stock insuffisant donne la quantité avec son unité', async () => {
    const p = await creerProduit({ nom: 'Sucre', unite: 'kg', stock: 1.5 });
    const { status, data } = await vendre([{ produit_id: p.id, quantite: 2, prix_unitaire: 100 }]);
    assert.equal(status, 409);
    assert.match(data.error, /1,5\u00a0kg/);
  });

  test("changer d'unité : refusé vers la pièce tant que le stock n'est pas entier", async () => {
    const p = await creerProduit({ nom: 'Farine', unite: 'kg', stock: 2.5 });
    assert.equal((await appel('admin', 'PUT', `/produits/${p.id}`, { unite: 'piece' })).status, 400);
    assert.equal((await appel('admin', 'PUT', `/produits/${p.id}`, { unite: 'litre' })).data.unite, 'litre');
    assert.equal((await appel('admin', 'PUT', `/produits/${p.id}`, { unite: 'tonne' })).status, 400);
  });

  test('achats et ajustements acceptent les décimales du produit', async () => {
    const p = await creerProduit({ nom: 'Mil', unite: 'kg', stock: 1 });
    const achat = await appel('gerant', 'POST', '/achats-stock', { produit_id: p.id, quantite: 12.5, cout_total: 5000 });
    assert.equal(achat.status, 201);
    assert.equal(achat.data.unite, 'kg');
    assert.equal((await lireProduit(p.id)).stock, 13.5);
    const ajustement = await appel('gerant', 'POST', '/ajustements-stock', { produit_id: p.id, nouveau_stock: 13.2, motif: 'perte_vol' });
    assert.equal(ajustement.status, 201);
    assert.equal(ajustement.data.delta, -0.3);
    assert.equal(ajustement.data.auteur, 'gerant');
    assert.equal((await appel('gerant', 'POST', '/ajustements-stock', { produit_id: p.id, nouveau_stock: -1, motif: 'autre' })).status, 400);
    assert.equal((await appel('gerant', 'POST', '/achats-stock', { produit_id: p.id, quantite: '5' })).status, 400);
  });

  test('variantes : la ligne vendue baisse, le total suit', async () => {
    const p = await creerProduit({
      nom: 'Pagne', unite: 'mètre', is_variable: true, attributs: [{ nom: 'Couleur', valeurs: ['Bleu', 'Rouge'] }],
      variantes_detaillees: [{ id: 'b', attributs: { Couleur: 'Bleu' }, stock: 10.5 }, { id: 'r', attributs: { Couleur: 'Rouge' }, stock: 4 }],
    });
    assert.equal(p.stock, 14.5);
    assert.equal((await vendre([{ produit_id: p.id, quantite: 1, prix_unitaire: 900 }])).status, 400, 'variante obligatoire');
    assert.equal((await vendre([{ produit_id: p.id, variant_id: 'b', quantite: 2.25, prix_unitaire: 900 }])).status, 201);
    const apres = await lireProduit(p.id);
    assert.equal(apres.stock, 12.25);
    assert.equal(apres.variantes_detaillees.find((v) => v.id === 'b').stock, 8.25);
  });

  test("l'administrateur saisit ses unités, sans doublon ni nom vide", async () => {
    const { status, data } = await appel('admin', 'POST', '/unites', { nom: '  m²  ' });
    assert.equal(status, 201);
    assert.deepEqual({ ...data, id: 0 }, { id: 0, nom: 'm²', fractionnable: true, produits: 0 });
    for (const [nom, attendu] of [['KG', 409], ['Pièce', 409], ['piece', 409], ['   ', 400], [undefined, 400], [12, 400], ['x'.repeat(25), 400]]) {
      assert.equal((await appel('admin', 'POST', '/unites', { nom })).status, attendu, String(nom));
    }
    for (const qui of ['gerant', 'caissier']) {
      assert.equal((await appel(qui, 'POST', '/unites', { nom: 'sac' })).status, 403);
      assert.equal((await appel(qui, 'GET', '/unites')).status, 200);
    }
    const { data: reglages } = await appel('caissier', 'GET', '/settings');
    assert.deepEqual(reglages.unites.map((u) => u.nom), ['carton', 'kg', 'litre', 'm²', 'mètre']);
    assert.equal((await appel('adminBeta', 'GET', '/settings', undefined, { boutique: 'beta' })).data.unites.length, 0, 'chaque boutique a ses unités');
  });

  test("renommer une unité suit les produits, pas l'historique", async () => {
    const { data: sac } = await appel('admin', 'POST', '/unites', { nom: 'sac', fractionnable: false });
    const p = await creerProduit({ nom: 'Maïs', unite: 'sac', stock: 9 });
    const { data: vente } = await vendre([{ produit_id: p.id, quantite: 2, prix_unitaire: 100 }]);
    const { status, data } = await appel('admin', 'PUT', `/unites/${sac.id}`, { nom: 'sac de 50 kg' });
    assert.equal(status, 200);
    assert.deepEqual(data, { id: sac.id, nom: 'sac de 50 kg', fractionnable: false, produits: 1 });
    assert.equal((await lireProduit(p.id)).unite, 'sac de 50 kg');
    assert.equal((await sql('tenant_alpha', 'select unite from lignes_vente where vente_id=$1', [vente.vente.id]))[0].unite, 'sac');
    // L'ancienne vente reste retournable malgré l'unité renommée.
    assert.equal((await appel('admin', 'POST', '/retours', { vente_id: vente.vente.id, mode_remboursement: 'especes', motif: 'autre', lignes: [{ produit_id: p.id, quantite: 1 }] })).status, 201);
    assert.equal((await appel('admin', 'PUT', `/unites/${sac.id}`, { nom: 'Kg' })).status, 409);
    const trop = await vendre([{ produit_id: p.id, quantite: 50, prix_unitaire: 100 }]);
    assert.match(trop.data.error, /il reste 8\u00a0sacs de 50 kg/);
  });

  test('une unité utilisée ne se supprime pas, une unité libre oui', async () => {
    const { data: bidon } = await appel('admin', 'POST', '/unites', { nom: 'bidon' });
    const p = await creerProduit({ nom: 'Eau', unite: 'bidon', stock: 1.5 });
    const refus = await appel('admin', 'DELETE', `/unites/${bidon.id}`);
    assert.equal(refus.status, 409);
    assert.match(refus.data.error, /1 produit utilise/);
    // Stock à virgule : l'unité ne peut pas devenir entière.
    assert.equal((await appel('admin', 'PUT', `/unites/${bidon.id}`, { fractionnable: false })).status, 409);
    await appel('admin', 'POST', '/ajustements-stock', { produit_id: p.id, nouveau_stock: 2, motif: 'autre' });
    assert.equal((await appel('admin', 'PUT', `/unites/${bidon.id}`, { fractionnable: false })).data.fractionnable, false);
    assert.equal((await appel('admin', 'PUT', `/produits/${p.id}`, { unite: 'piece' })).status, 200);
    assert.equal((await appel('admin', 'DELETE', `/unites/${bidon.id}`)).status, 204);
    assert.equal((await appel('admin', 'DELETE', `/unites/${bidon.id}`)).status, 404);
  });

  test("associer des produits à une unité en une fois, tout ou rien", async () => {
    const { data: boite } = await appel('admin', 'POST', '/unites', { nom: 'boîte', fractionnable: false });
    const [a, b, demi] = await Promise.all([
      creerProduit({ nom: 'Craie', stock: 4 }), creerProduit({ nom: 'Agrafes', stock: 5 }), creerProduit({ nom: 'Colle', unite: 'kg', stock: 2.5 }),
    ]);
    const unites = async () => (await Promise.all([a, b, demi].map((p) => lireProduit(p.id)))).map((p) => p.unite);
    const associer = (corps, qui = 'admin') => appel(qui, 'PUT', `/unites/${boite.id}/produits`, corps);
    assert.equal((await associer({ ajouter: [a.id, b.id] })).data.produits, 2);
    const refus = await associer({ ajouter: [demi.id], retirer: [a.id] });
    assert.equal(refus.status, 409);
    assert.match(refus.data.error, /Colle/);
    assert.deepEqual(await unites(), ['boîte', 'boîte', 'kg']);
    // Retirer un produit qui a changé d'unité entre-temps ne le touche pas.
    assert.equal((await associer({ retirer: [a.id, demi.id] })).data.produits, 1);
    assert.deepEqual(await unites(), ['piece', 'boîte', 'kg']);
    assert.equal((await associer({ ajouter: [a.id] }, 'gerant')).status, 403);
    assert.equal((await associer({ ajouter: ['1; drop table produits'] })).status, 400);
  });

  test("un réglage enregistré n'efface pas les autres", async () => {
    const { data } = await appel('admin', 'PUT', '/settings', { slogan: 'Toujours frais' });
    assert.equal(data.nom_site, 'Boutique de test');
    assert.ok(data.unites.length > 0);
  });
});

describe('montants', () => {
  test('arrondit chaque ligne au franc : pas de dette de quelques centimes', async () => {
    const p = await creerProduit({ nom: 'Viande', unite: 'kg', stock: 10 });
    const { data } = await vendre([{ produit_id: p.id, quantite: 1.25, prix_unitaire: 333 }], { montant_paye: 416 });
    assert.equal(data.vente.total, 416);
    assert.equal(data.vente.reste_a_payer, 0);
    assert.equal(data.vente.statut, 'paye');
  });

  test('rendre en plusieurs fois rembourse exactement le prix payé', async () => {
    const p = await creerProduit({ nom: 'Poisson', unite: 'kg', stock: 10 });
    const { data } = await vendre([{ produit_id: p.id, quantite: 1.25, prix_unitaire: 333 }]);
    let rembourse = 0;
    for (const quantite of [0.5, 0.5, 0.25]) {
      const r = await appel('caissier', 'POST', '/retours', { vente_id: data.vente.id, mode_remboursement: 'especes', motif: 'autre', lignes: [{ produit_id: p.id, quantite }] });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      rembourse += r.data.retour.montant_total;
    }
    assert.equal(rembourse, 416);
    assert.equal((await lireProduit(p.id)).stock, 10);
    const trop = await appel('caissier', 'POST', '/retours', { vente_id: data.vente.id, mode_remboursement: 'especes', motif: 'autre', lignes: [{ produit_id: p.id, quantite: 0.1 }] });
    assert.equal(trop.status, 409);
  });

  test('un retour rend le prix payé, remise déduite', async () => {
    const p = await creerProduit({ nom: 'Pagne', unite: 'mètre', stock: 20 });
    const { data } = await vendre([{ produit_id: p.id, quantite: 3, prix_unitaire: 1000 }], { remise: 500, montant_paye: 2500 });
    const rendre = async (quantite) =>
      (await appel('caissier', 'POST', '/retours', { vente_id: data.vente.id, mode_remboursement: 'especes', motif: 'autre', lignes: [{ produit_id: p.id, quantite }] })).data.retour.montant_total;
    const parts = [await rendre(1), await rendre(1), await rendre(1)];
    assert.equal(parts[0], 833);
    assert.equal(parts.reduce((a, b) => a + b, 0), 2500);
  });

  test('un règlement ne dépasse pas la dette et ne se fait pas passer pour un retour', async () => {
    const { data: client } = await appel('caissier', 'POST', '/clients', { nom: 'Awa', telephone: '71000000' });
    const p = await creerProduit({ nom: 'Seau', stock: 5 });
    await vendre([{ produit_id: p.id, quantite: 1, prix_unitaire: 3000 }], { client_id: client.id, montant_paye: 1000 });
    const regler = (body) => appel('caissier', 'POST', '/reglements', { client_id: client.id, type: 'paiement_dette', ...body });
    assert.equal((await regler({ montant: 2001 })).status, 409);
    assert.equal((await regler({ montant: 100, type: 'remboursement_retour' })).status, 400);
    assert.equal((await regler({ montant: 100, mode_paiement: 'cheque' })).status, 400);
    const { data } = await regler({ montant: 2000, mode_paiement: 'mobile_money' });
    assert.deepEqual([data.dette_avant, data.dette_apres], [2000, 0]);
  });

  test('la caisse retient le dernier prix pratiqué', async () => {
    const p = await creerProduit({ nom: 'Tomate', unite: 'kg', stock: 10 });
    assert.equal(p.prix, 0);
    await vendre([{ produit_id: p.id, quantite: 1, prix_unitaire: 650 }]);
    assert.equal((await lireProduit(p.id)).prix, 650);
  });

  test('ignore le total, le vendeur et le coût envoyés par le navigateur', async () => {
    const p = await creerProduit({ nom: 'Lampe', stock: 5, cout_achat_unitaire: 700 });
    const { data } = await vendre(
      [{ produit_id: p.id, quantite: 2, prix_unitaire: 1000, cout_unitaire: 1, produit_nom: 'Autre chose' }],
      { total: 1, statut: 'paye', vendeur_id: 1, vendeur_nom: 'Quelqu’un d’autre' },
      'caissier'
    );
    assert.equal(data.vente.total, 2000);
    assert.equal(data.vente.vendeur_nom, 'caissier');
    const [ligne] = (await appel('admin', 'GET', '/ventes/lignes/all')).data.filter((l) => l.vente_id === data.vente.id);
    assert.equal(ligne.cout_unitaire, 700);
    assert.equal(ligne.produit_nom, 'Lampe');
  });

  test("renvoyer la même vente ne l'enregistre qu'une fois", async () => {
    const p = await creerProduit({ nom: 'Pain', stock: 10 });
    const id = crypto.randomUUID();
    const reponses = await Promise.all([1, 2, 3].map(() => vendre([{ produit_id: p.id, quantite: 6, prix_unitaire: 150 }], { id })));
    assert.deepEqual(reponses.map((r) => r.status), [201, 201, 201]);
    assert.equal(new Set(reponses.map((r) => r.data.numero_facture)).size, 1);
    assert.equal((await lireProduit(p.id)).stock, 4);
  });

  test('deux ventes simultanées ne survendent pas', async () => {
    const p = await creerProduit({ nom: 'Dernier', unite: 'kg', stock: 1 });
    const statuts = (await Promise.all(Array.from({ length: 6 }, () => vendre([{ produit_id: p.id, quantite: 0.4, prix_unitaire: 100 }])))).map((r) => r.status);
    assert.equal(statuts.filter((s) => s === 201).length, 2);
    assert.equal((await lireProduit(p.id)).stock, 0.2);
  });
});

describe('fiche produit', () => {
  test('un champ envoyé seul ne modifie que lui', async () => {
    const p = await creerProduit({ nom: 'Lait', stock: 8, categorie: 'Frais', min_stock: 2, cout_achat_unitaire: 300 });
    const { status, data } = await appel('admin', 'PUT', `/produits/${p.id}`, { categorie: 'Crèmerie' });
    assert.equal(status, 200);
    assert.deepEqual([data.nom, data.stock, data.min_stock, data.categorie, data.cout_achat_unitaire], ['Lait', 8, 2, 'Crèmerie', 300]);
  });

  test("enregistrer une fiche ouverte avant une vente ne remet pas l'ancien stock", async () => {
    const p = await creerProduit({ nom: 'Cahier', stock: 10 });
    await vendre([{ produit_id: p.id, quantite: 4, prix_unitaire: 200 }]);
    const { data } = await appel('gerant', 'PUT', `/produits/${p.id}`, { nom: 'Cahier 96 pages', stock: 10 });
    assert.equal(data.stock, 6);
  });

  test('refuse un nom vide, un coût négatif et un stock négatif', async () => {
    for (const champs of [{ nom: '  ' }, { nom: 'X', cout_achat_unitaire: -5 }, { nom: 'X', stock: -1 }, { nom: 'X', stock: 'abc' }]) {
      assert.equal((await appel('admin', 'POST', '/produits', champs)).status, 400, JSON.stringify(champs));
    }
  });
});

describe('magasins', () => {
  test('une vente appartient toujours à un magasin, et le gérant la voit', async () => {
    const [nord] = await sql('tenant_alpha', "insert into zones (nom, code) values ('Nord', 'NRD') returning id");
    const p = await creerProduit({ nom: 'Produit de magasin', unite: 'piece', stock: 50 });
    const zoneDe = async (id, qui = 'gerant') => (await appel(qui, 'GET', '/ventes')).data.find((v) => v.id === id)?.zone_id;
    const ligne = [{ produit_id: p.id, quantite: 1, prix_unitaire: 100 }];

    // Un seul magasin : l'administrateur n'a rien à choisir.
    assert.equal(await zoneDe((await vendre(ligne)).data.vente.id), nord.id);

    // Plusieurs magasins : celui du vendeur, même si l'appareil en envoie un autre.
    const [sud] = await sql('tenant_alpha', "insert into zones (nom, code) values ('Sud', 'SUD') returning id");
    await sql('tenant_alpha', "update personnel set zone_id=$1 where role in ('caissier', 'gerant')", [sud.id]);
    const duCaissier = (await vendre(ligne, { zone_id: nord.id }, 'caissier')).data.vente;
    assert.equal(await zoneDe(duCaissier.id), sud.id);

    // Ancienne vente du caissier, enregistrée sans magasin.
    await sql('tenant_alpha', 'update ventes set zone_id=null where id=$1', [duCaissier.id]);
    assert.equal(await zoneDe(duCaissier.id), sud.id);
    assert.ok((await appel('admin', 'GET', `/ventes?zone_id=${sud.id}`)).data.some((v) => v.id === duCaissier.id));

    // Le retour reste dans le magasin de la vente.
    const duNord = (await vendre(ligne, { zone_id: nord.id })).data.vente;
    const retour = await appel('caissier', 'POST', '/retours', {
      vente_id: duNord.id, lignes: [{ produit_id: p.id, quantite: 1 }], mode_remboursement: 'especes', motif: 'autre',
    });
    assert.equal(retour.data.retour.zone_id, nord.id);
    await sql('tenant_alpha', 'update personnel set zone_id=null');
  });
});

describe('sécurité', () => {
  test('sans jeton, avec un faux jeton ou un jeton expiré : refusé partout', async () => {
    const { privateKey } = await generateKeyPair('ES256');
    const compte = [...auth.comptes.values()][0];
    const faux = [
      undefined,
      'n.importe.quoi',
      await auth.jeton(compte, { cle: privateKey }),
      await auth.jeton(compte, { emetteur: 'https://ailleurs.test/auth/v1' }),
      await auth.jeton(compte, { expiration: Math.floor(Date.now() / 1000) - 60 }),
    ];
    const chemins = ['/produits', '/ventes', '/ventes/lignes/all', '/clients', '/personnel', '/personnel/me', '/settings', '/licence', '/achats-stock',
      '/ajustements-stock', '/retours', '/reglements', '/notifications', '/paniers-en-attente', '/factures/apercu.pdf', '/plateforme/boutiques', '/plateforme/licences'];
    for (const chemin of chemins) {
      const statuts = await Promise.all(faux.map((jeton) => appel(null, 'GET', chemin, undefined, { jeton }).then((r) => r.status)));
      assert.deepEqual(statuts, faux.map(() => 401), chemin);
    }
  });

  test('un compte ne lit ni ne modifie une autre boutique', async () => {
    for (const [qui, boutique] of [['adminBeta', 'alpha'], ['admin', 'beta'], ['inconnu', 'alpha']]) {
      for (const [methode, chemin, body] of [['GET', '/produits'], ['GET', '/clients'], ['GET', '/personnel'], ['POST', '/produits', { nom: 'Intrus' }], ['DELETE', '/produits/1'], ['PUT', '/settings', { nom_site: 'Pirate' }]]) {
        assert.equal((await appel(qui, methode, chemin, body, { boutique })).status, 403, `${qui} → ${boutique} ${methode} ${chemin}`);
      }
    }
  });

  test('un compte désactivé est refusé', async () => {
    assert.equal((await appel('inactif', 'GET', '/produits')).status, 403);
  });

  test("le caissier n'a que la caisse, les ventes et les clients", async () => {
    const interdits = [
      ['POST', '/produits', { nom: 'X' }], ['PUT', '/produits/1', { nom: 'X' }], ['DELETE', '/produits/1'],
      ['GET', '/achats-stock'], ['POST', '/achats-stock', { produit_id: 1, quantite: 1 }], ['POST', '/ajustements-stock', { produit_id: 1, nouveau_stock: 99, motif: 'autre' }],
      ['GET', '/personnel'], ['POST', '/personnel', { nom: 'x', username: 'x', role: 'admin' }], ['PUT', '/personnel/1', { role: 'admin' }], ['PUT', '/personnel/1/mot-de-passe', { password: 'pirate123' }],
      ['PUT', '/settings', { nom_site: 'X' }], ['POST', '/categories', { nom: 'X' }], ['POST', '/zones', { nom: 'X', code: 'X' }], ['POST', '/licence/activer', { cle: 'X' }],
    ];
    for (const [methode, chemin, body] of interdits) {
      assert.equal((await appel('caissier', methode, chemin, body)).status, 403, `${methode} ${chemin}`);
    }
  });

  test("le caissier ne reçoit pas les prix d'achat", async () => {
    const p = await creerProduit({ nom: 'Secret', stock: 1, cout_achat_unitaire: 123, is_variable: true, variantes_detaillees: [{ id: 'a', stock: 1, cout_achat_unitaire: 456 }] });
    const vu = (await appel('caissier', 'GET', '/produits')).data.find((x) => x.id === p.id);
    assert.doesNotMatch(JSON.stringify(vu), /cout_achat_unitaire/);
    assert.match(JSON.stringify(await lireProduit(p.id)), /456/);
    assert.doesNotMatch(JSON.stringify((await appel('caissier', 'GET', '/ventes/lignes/all')).data), /cout_unitaire/);
  });

  test("personne ne peut effacer une dette en modifiant ou supprimant la fiche client", async () => {
    const { data: client } = await appel('caissier', 'POST', '/clients', { nom: 'Issa', telephone: '70000000', total_dette: 999 });
    assert.equal(client.total_dette, 0);
    const p = await creerProduit({ nom: 'Crédit', stock: 5 });
    assert.equal((await vendre([{ produit_id: p.id, quantite: 1, prix_unitaire: 5000 }], { client_id: client.id, montant_paye: 0 })).status, 201);
    const { data } = await appel('caissier', 'PUT', `/clients/${client.id}`, { nom: 'Issa O.', total_dette: 0 });
    assert.equal(data.total_dette, 5000);
    assert.equal((await appel('caissier', 'DELETE', `/clients/${client.id}`)).status, 409);
    for (const montant of ['5000', -100, 0]) {
      assert.equal((await appel('caissier', 'POST', '/reglements', { client_id: client.id, montant, type: 'paiement_dette' })).status, 400);
    }
    const reglement = await appel('caissier', 'POST', '/reglements', { client_id: client.id, montant: 5000, type: 'paiement_dette', vendeur_nom: 'admin' });
    assert.equal(reglement.data.dette_apres, 0);
    assert.equal(reglement.data.vendeur_nom, 'caissier');
    assert.equal((await appel('caissier', 'DELETE', `/clients/${client.id}`)).status, 204);
  });

  test("un admin ne peut pas s'emparer du compte d'une autre boutique", async () => {
    const victime = [...auth.comptes.values()].find((c) => c.email === 'adminbeta@test.test');
    const ajout = await appel('admin', 'POST', '/personnel', { nom: 'Piège', username: 'piege', email: 'piege@test.test', password: 'secret123', role: 'caissier', supabase_user_id: victime.id });
    assert.equal(ajout.status, 201);
    assert.notEqual(ajout.data.supabase_user_id, victime.id);
    assert.equal((await appel('admin', 'PUT', `/personnel/${ajout.data.id}/mot-de-passe`, { password: 'nouveau123' })).status, 200);
    assert.equal(victime.password, 'mot-de-passe-test');
  });

  test("le principal ne peut être ni rétrogradé, ni supprimé, ni dupliqué", async () => {
    const principal = (await appel('admin', 'GET', '/personnel')).data.find((p) => p.principal);
    assert.equal((await appel('admin', 'PUT', `/personnel/${principal.id}`, { role: 'caissier' })).status, 409);
    assert.equal((await appel('admin', 'DELETE', `/personnel/${principal.id}`)).status, 409);
    assert.equal((await appel('inconnu', 'POST', '/personnel', { nom: 'x', username: 'x', role: 'admin', principal: true })).status, 403);
  });

  test("les tentatives d'injection SQL sont traitées comme du texte", async () => {
    const attaque = "x'); drop table produits; --";
    const p = await creerProduit({ nom: attaque, categorie: attaque });
    assert.equal(p.nom, attaque);
    assert.equal((await appel('admin', 'GET', `/produits?zone_id=${encodeURIComponent('1 or 1=1')}`)).status, 400);
    assert.equal((await appel('admin', 'GET', `/produits?zone_id=${encodeURIComponent('1;drop table ventes')}`)).status, 400);
    assert.ok((await appel('admin', 'GET', '/produits')).data.length > 0);
  });

  test('une requête mal formée renvoie une erreur propre, sans détail interne', async () => {
    const reponse = await fetch(`${API}/ventes`, { method: 'POST', headers: { authorization: `Bearer ${jetons.admin}`, 'content-type': 'application/json', 'x-tenant-host': 'alpha.azanga.tech' }, body: '{"lignes":' });
    assert.equal(reponse.status, 400);
    assert.doesNotMatch(await reponse.text(), /at |node_modules|\.js/);
    assert.equal((await fetch(`${API}/health`)).status, 200);
  });

  test("l'API annonce sa version et ses en-têtes de sécurité", async () => {
    const reponse = await fetch(`${API}/health`);
    // Le site refuse d'écrire si cette version est plus ancienne que la sienne.
    assert.deepEqual(await reponse.json(), { status: 'ok', version: 3 });
    assert.equal(reponse.headers.get('x-powered-by'), null);
    assert.equal(reponse.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(reponse.headers.get('cache-control'), 'no-store');
  });

  test('licence expirée : lecture possible, écriture refusée', async () => {
    await sql('tenant_beta', "update licence set expire_le = now() - interval '1 day'");
    assert.equal((await appel('adminBeta', 'GET', '/produits', undefined, { boutique: 'beta' })).status, 200);
    assert.equal((await appel('adminBeta', 'POST', '/produits', { nom: 'X' }, { boutique: 'beta' })).status, 402);
  });

  test("l'adresse du logo ne se change que par le dépôt d'une image", async () => {
    await appel('admin', 'PUT', '/settings', { slogan: 'x', logo_url: 'http://127.0.0.1:5432/' });
    assert.equal((await appel('admin', 'GET', '/settings')).data.logo_url, null);
    assert.equal((await appel('admin', 'POST', '/settings/logo', { dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
  });

  test("l'espace propriétaire bloque après cinq mots de passe faux", async () => {
    const statuts = [];
    for (let i = 0; i < 7; i += 1) statuts.push((await appel(null, 'POST', '/plateforme/login', { password: `faux${i}` })).status);
    assert.deepEqual(statuts, [401, 401, 401, 401, 401, 429, 429]);
  });

  test("l'API n'a pas planté pendant les tests", () => {
    assert.equal(api.exitCode, null);
    assert.doesNotMatch(journal, /Erreur serveur/);
  });
});
