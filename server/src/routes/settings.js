import { Router } from 'express';
import { estUnite } from '../unites.js';

export const settingsRouter = Router();

// logo_url n'y est pas : seule la route de dépôt ci-dessous la fixe. Une adresse libre serait
// chargée par le navigateur du serveur au moment de générer une facture PDF.
const COLUMNS = [
  'nom_site', 'slogan', 'email', 'telephone', 'ifu', 'rrcm', 'localite',
  'print_format_default', 'ticket_show_logo', 'ticket_show_vendeur', 'ticket_show_adresse',
  'ticket_show_ifu', 'ticket_show_qrcode', 'ticket_footer_message', 'sound_enabled',
  'whatsapp_enabled', 'whatsapp_custom_message', 'whatsapp_auto_open',
  'receipt_template_id', 'afficher_remise', 'unites',
];

// Lignes de la table settings telles qu'envoyées au navigateur : sans l'image du logo
// (logo_data), servie à part par /logo/:slug, et avec le prix toujours saisi à la vente — les
// versions du site encore en cache sur un téléphone lisent ce réglage, retiré depuis.
const pourClient = ({ logo_data, logo_mime, ...settings }) => ({ ...settings, saisie_prix_a_la_vente: true });

// Unités proposées dans les formulaires de la boutique (voir unites.js). null tant que
// l'administrateur n'a pas répondu à la question posée à sa première ouverture.
function lireUnites(unites) {
  const valides = Array.isArray(unites) ? [...new Set(unites)].filter(estUnite) : [];
  if (valides.length === 0) throw Object.assign(new Error('Choisis au moins une unité de vente.'), { status: 400 });
  return JSON.stringify(valides);
}

settingsRouter.get('/', async (req, res) => {
  const { rows } = await req.tenantPool.query("select * from settings where id='principale'");
  res.json(pourClient(rows[0] || { id: 'principale', nom_site: 'iVente Pro' }));
});

// Dépôt du logo depuis Réglages : image déjà réduite côté navigateur, envoyée en data URL.
// Stockée dans la base de la boutique (sauvegardée avec le reste de ses données) ; logo_url
// pointe ensuite vers la route publique /logo/:slug, avec un ?v= qui change à chaque dépôt.
const LOGO_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const LOGO_MAX_BYTES = 1024 * 1024;

settingsRouter.post('/logo', async (req, res) => {
  const match = /^data:([a-z/]+);base64,(.+)$/i.exec(req.body?.dataUrl || '');
  if (!match || !LOGO_MIMES.has(match[1].toLowerCase())) {
    return res.status(400).json({ error: 'Format non pris en charge — choisis une image PNG, JPEG ou WebP.' });
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > LOGO_MAX_BYTES) {
    return res.status(400).json({ error: 'Image trop lourde (1 Mo maximum).' });
  }
  const logoUrl = `${req.protocol}://${req.get('host')}/logo/${req.boutique.slug}?v=${Date.now()}`;
  await req.tenantPool.query(
    `insert into settings (id, logo_data, logo_mime, logo_url) values ('principale', $1, $2, $3)
     on conflict (id) do update set logo_data=excluded.logo_data, logo_mime=excluded.logo_mime, logo_url=excluded.logo_url`,
    [buffer, match[1].toLowerCase(), logoUrl]
  );
  res.json({ logo_url: logoUrl });
});

settingsRouter.delete('/logo', async (req, res) => {
  await req.tenantPool.query(
    "update settings set logo_data=null, logo_mime=null, logo_url=null where id='principale'"
  );
  res.status(204).end();
});

// Seuls les champs envoyés sont modifiés : enregistrer une section des réglages (ou une version
// du site plus ancienne, qui ne connaît pas encore un réglage) n'efface jamais les autres.
settingsRouter.put('/', async (req, res) => {
  const body = req.body || {};
  const colonnes = COLUMNS.filter((c) => body[c] !== undefined);
  if (colonnes.length === 0) return res.status(400).json({ error: 'Aucun réglage à enregistrer.' });
  const valeurs = colonnes.map((c) => (c === 'unites' ? lireUnites(body.unites) : body[c]));
  const { rows } = await req.tenantPool.query(
    `insert into settings (id,${colonnes.join(',')}) values ('principale',${colonnes.map((_, i) => `$${i + 1}`).join(',')})
     on conflict (id) do update set ${colonnes.map((c) => `${c}=excluded.${c}`).join(',')}
     returning *`,
    valeurs
  );
  res.json(pourClient(rows[0]));
});
