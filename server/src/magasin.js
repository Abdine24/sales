// Magasin (zone) d'une vente, d'un retour ou d'un règlement.

/**
 * Un employé rattaché à un magasin enregistre toujours pour ce magasin, quoi qu'envoie son
 * appareil. Sinon : le magasin choisi, à défaut celui des produits, à défaut le seul magasin de
 * la boutique.
 */
export async function magasinPour(client, personne, demande, produits = []) {
  if (personne.role !== 'admin' && personne.zone_id) return personne.zone_id;
  if (demande) return demande;
  const zones = new Set(produits.map((p) => p.zone_id ?? null));
  if (zones.size === 1 && !zones.has(null)) return [...zones][0];
  const { rows } = await client.query('select id from zones limit 2');
  return rows.length === 1 ? rows[0].id : null;
}

/**
 * Les ventes d'un caissier ont longtemps été enregistrées sans magasin : son gérant ne les voyait
 * pas. À la lecture, on leur donne le magasin de leur vendeur, ou le seul de la boutique.
 */
export async function completerMagasins(pool, lignes) {
  if (lignes.every((l) => l.zone_id)) return lignes;
  const [zones, equipe] = await Promise.all([
    pool.query('select id from zones limit 2'),
    pool.query('select id, zone_id from personnel where zone_id is not null'),
  ]);
  const seul = zones.rows.length === 1 ? zones.rows[0].id : null;
  const duVendeur = new Map(equipe.rows.map((p) => [String(p.id), p.zone_id]));
  return lignes.map((l) => (l.zone_id ? l : { ...l, zone_id: duVendeur.get(String(l.vendeur_id)) ?? seul }));
}
